import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Bloom, EffectComposer} from '@react-three/postprocessing';
import {Physics} from '@react-three/rapier';
import type {MutableRefObject} from 'react';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {
  BasaltBeetle,
  BeaconShrine,
  RidgeYak,
  ShardDrone,
  SurveyorAvatar,
} from './components/FrontierModels';
import {
  BLOCK,
  type BlockId,
  getConfig,
  SATCHEL_SLOTS,
  SECTORS,
  TOTAL_LEVELS,
} from './constants';
import {type InputSnapshot, useInput} from './input';
import {approach, shapeStick} from './TouchControls';
import type {
  ConstructKind,
  GameBridge,
  HudSnapshot,
  TouchState,
  VoxelHit,
} from './types';
import {createSeededRandom, gameAudio, type GameState, usePageVisibility} from './utils';
import {
  BLOCK_CHIP_COLORS,
  BLOCK_NAMES,
  boxOverlapsSolid,
  buildVoxelGeometries,
  createVoxelMaterials,
  isBreakable,
  isSolid,
  raycastVoxels,
  VoxelWorld,
  WORLD_HALF_D,
  WORLD_HALF_W,
} from './voxelEngine';

declare interface PlaygroundWindow extends Window {
  __PLAYGROUND_RENDER_ON_CAPTURE__?: boolean;
  __PLAYGROUND_WRAP_WEBGL_RENDERER__?: unknown;
}

// --- Module-scope scratch math objects (zero allocations in useFrame) ---
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camEye = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _skyDay = new THREE.Color('#8ec5ea');
const _skyDusk = new THREE.Color('#e39764');
const _skyNight = new THREE.Color('#273154');
const _fogDay = new THREE.Color('#e2c099');
const _fogDusk = new THREE.Color('#d88c5e');
const _fogNight = new THREE.Color('#2d3354');
const _sunDay = new THREE.Color('#fff4db');
const _sunDusk = new THREE.Color('#ffb26b');
const _sunNight = new THREE.Color('#9ab3e8');
const _dummy = new THREE.Object3D();
const _up = new THREE.Vector3(0, 1, 0);
const _rayEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const STATIC_CAMERA_CFG = {
  fov: 72,
  near: 0.1,
  far: 240,
  position: [0, 8, 14] as [number, number, number],
};

const PLAYER_HALF_W = 0.34;
const PLAYER_HEIGHT = 1.72;
const PLAYER_EYE = 1.48;
const MAX_PARTICLES = 90;
const DUST_COUNT = 64;
const MAX_ORBS = 16;

interface EnemyEntity {
  id: number;
  kind: ConstructKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  hp: number;
  maxHp: number;
  phase: number;
  hitTimer: number;
  attackCooldown: number;
  homeX: number;
  homeZ: number;
  alive: boolean;
}

interface YakEntity {
  id: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  phase: number;
  turnTimer: number;
}

interface BerryEntity {
  id: number;
  x: number;
  y: number;
  z: number;
  bobPhase: number;
  alive: boolean;
}

interface EnemyOrb {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface DebrisParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

/** A camera-locked unlit cube used to prove whether the active camera can render geometry. */
function CameraRenderProbe() {
  const {camera} = useThree();
  const probeRef = useRef<THREE.Group>(null);
  useFrame(() => {
    const probe = probeRef.current;
    if (!probe) return;
    probe.position.copy(camera.position);
    probe.quaternion.copy(camera.quaternion);
  });
  return (
    <group ref={probeRef} renderOrder={999}>
      <mesh position={[0, 0, -3]} frustumCulled={false} renderOrder={999}>
        <boxGeometry args={[0.8, 0.8, 0.8]} />
        <meshBasicMaterial
          color="#ff00ff"
          side={THREE.DoubleSide}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/** Atmospheric gradient haze cylinder dissolving outer canyon edges into fog. */
function HazeWall({colorRef}: {colorRef: MutableRefObject<THREE.Color>}) {
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 128, 0, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 128);
    return new THREE.CanvasTexture(c);
  }, []);

  useEffect(() => () => tex.dispose(), [tex]);

  useFrame(() => {
    if (matRef.current) {
      matRef.current.color.copy(colorRef.current);
    }
  });

  return (
    <mesh position={[0, 12, 0]}>
      <cylinderGeometry args={[48, 48, 36, 36, 1, true]} />
      <meshBasicMaterial
        ref={matRef}
        map={tex}
        transparent
        side={THREE.DoubleSide}
        fog={false}
        depthWrite={false}
      />
    </mesh>
  );
}

/** First-person swinging Copper Quarry Maul + held voxel indicator. */
function FirstPersonTool({
  cameraMode,
  selectedSlot,
  swingRef,
  bobRef,
  yawRef,
  pitchRef,
  visible,
}: {
  cameraMode: 'first' | 'third';
  selectedSlot: number;
  swingRef: MutableRefObject<number>;
  bobRef: MutableRefObject<number>;
  yawRef: MutableRefObject<number>;
  pitchRef: MutableRefObject<number>;
  visible: boolean;
}) {
  const {camera} = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const toolRef = useRef<THREE.Group>(null);
  const slotSpec = SATCHEL_SLOTS[selectedSlot] ?? SATCHEL_SLOTS[0];

  useFrame(() => {
    const g = groupRef.current;
    const t = toolRef.current;
    if (!g || !t) return;
    g.visible = visible && cameraMode === 'first';
    if (!g.visible) return;

    // Position firmly in camera local space (lower-right viewport corner)
    g.position.copy(camera.position);
    g.quaternion.copy(camera.quaternion);

    const swing = swingRef.current;
    const swingArc = Math.sin(swing * Math.PI);
    const bob = bobRef.current;

    t.position.set(
      0.34 - swingArc * 0.08,
      -0.29 + Math.sin(bob * 2) * 0.015 - swingArc * 0.06,
      -0.54 - swingArc * 0.14,
    );
    t.rotation.set(
      -0.25 - swingArc * 1.15 + pitchRef.current * 0.0,
      -0.28 + swingArc * 0.22 + yawRef.current * 0.0,
      0.16,
    );
  });

  return (
    <group ref={groupRef}>
      <group ref={toolRef}>
        {/* Copper Quarry Maul handle */}
        <mesh position={[0, -0.06, 0]} rotation={[0.25, 0, 0]}>
          <cylinderGeometry args={[0.022, 0.026, 0.44, 6]} />
          <meshStandardMaterial color="#7b4a26" roughness={0.85} />
        </mesh>
        {/* Forged copper maul head */}
        <mesh position={[0, 0.14, -0.06]} rotation={[0.25, 0, 0]}>
          <boxGeometry args={[0.24, 0.095, 0.095]} />
          <meshStandardMaterial color="#d97b43" metalness={0.68} roughness={0.28} />
        </mesh>
        {/* Turquoise Sunstone inlay on hammer side */}
        <mesh position={[0, 0.14, -0.112]} rotation={[0.25, 0, 0]}>
          <boxGeometry args={[0.08, 0.05, 0.016]} />
          <meshStandardMaterial
            color="#24e2d5"
            emissive="#14d8cb"
            emissiveIntensity={1.4}
          />
        </mesh>
        {/* Held material mini-swatch badge mounted beside maul */}
        <mesh position={[-0.14, 0.02, -0.06]} rotation={[0.3, 0.6, 0.15]}>
          <boxGeometry args={[0.095, 0.095, 0.095]} />
          <meshStandardMaterial
            color={slotSpec.swatch}
            emissive={slotSpec.emissive ? slotSpec.swatch : '#000000'}
            emissiveIntensity={slotSpec.emissive ? 1.1 : 0}
            roughness={slotSpec.emissive ? 0.3 : 0.85}
          />
        </mesh>
      </group>
    </group>
  );
}

interface SceneProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  inputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  gameStateRef: MutableRefObject<GameState>;
  isPaused: boolean;
  assistOn: boolean;
  onTogglePause: () => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  bridgeRef: MutableRefObject<GameBridge | null>;
}

function FrontierScene({
  gameState,
  setGameState,
  inputRef,
  touchRef,
  gameStateRef,
  isPaused,
  assistOn,
  onTogglePause,
  onHudUpdate,
  bridgeRef,
}: SceneProps) {
  const {camera, scene, size, gl} = useThree();

  const sectorIdx = Math.max(0, Math.min(TOTAL_LEVELS - 1, (Number(gameState.level) || 1) - 1));
  const sector = SECTORS[sectorIdx];

  // Build mutable voxel world once per mounted sector
  const worldRef = useRef<VoxelWorld | null>(null);
  if (!worldRef.current) {
    worldRef.current = new VoxelWorld(sector);
  }
  const world = worldRef.current;

  const materials = useMemo(() => createVoxelMaterials(), []);
  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
    };
  }, [materials]);

  const [meshVersion, setMeshVersion] = useState(0);
  const geosRef = useRef<Record<number, THREE.BufferGeometry>>({});
  const geometries = useMemo(() => {
    Object.values(geosRef.current).forEach((g) => g.dispose());
    const built = buildVoxelGeometries(world);
    const report = Object.entries(built).map(([id, geo]) => ({
      id,
      vertices: geo.attributes.position?.count ?? 0,
      indices: geo.index?.count ?? 0,
    }));
    console.log("SUNRIDGE WORLD GEOMETRY:", JSON.stringify(report));
    console.log("SUNRIDGE CANVAS SIZE:", size.width, size.height);
    geosRef.current = built;
    return built;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, meshVersion]);
  useEffect(() => {
    const panel = document.createElement("div");
    panel.id = "sunridge-debug-panel";
    panel.style.cssText = "position:fixed;top:8px;left:8px;z-index:99999;background:#111;color:#0f0;padding:10px;font:12px monospace;max-width:95%;white-space:pre-wrap;pointer-events:none;";
    const rows = Object.entries(geometries).map(([id, geo]) =>
      "Block " + id + ": vertices=" + (geo.attributes.position?.count ?? 0) + ", indices=" + (geo.index?.count ?? 0)
    );
    let renderer = "unknown";
    try {
      const ctx = gl.getContext();
      renderer = gl.getContext().getParameter(ctx.RENDERER);
    } catch (e) {
      renderer = String(e);
    }
    panel.textContent = "SUNRIDGE DEBUG\\nCanvas: " + size.width + " x " + size.height + "\\nRenderer: " + renderer + "\\n" + rows.join("\\n");
    document.body.appendChild(panel);
    return () => panel.remove();
  }, [geometries, size.width, size.height, gl]);


  useEffect(() => {
    return () => {
      Object.values(geosRef.current).forEach((g) => g.dispose());
    };
  }, []);

  // Core simulation refs (all mutated imperatively in useFrame)
  const playerRef = useRef({
    x: world.spawnPos.x,
    y: world.spawnPos.y,
    z: world.spawnPos.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0, // facing -Z toward Summit Beacon!
    pitch: -0.08,
    grounded: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
    health: getConfig('maxHealth'),
    invulnTimer: 0,
    shakeTimer: 0,
    bobPhase: 0,
    stepTimer: 0,
    swingTimer: 0,
    swingCooldown: 0,
  });

  const statsRef = useRef({
    sunstoneCharged: 0,
    blocksBroken: 0,
    blocksPlaced: 0,
    constructsCleared: 0,
    inventory: SATCHEL_SLOTS.map((s) => s.startCount),
    selectedSlot: 0,
    dayTime: 0.14, // bright morning sun at start
    beaconIgnited: false,
    igniteTimer: 0,
    statusBanner: '',
    bannerTimer: 0,
  });

  const [cameraMode, setCameraMode] = useState<'first' | 'third'>('first');
  const cameraModeRef = useRef<'first' | 'third'>('first');
  cameraModeRef.current = cameraMode;

  const [selectedSlotState, setSelectedSlotState] = useState(0);
  const [beaconRatio, setBeaconRatio] = useState(0);
  const [beaconIgnited, setBeaconIgnited] = useState(false);

  // Assist & pause refs for zero-stale closures
  const assistRef = useRef(assistOn);
  assistRef.current = assistOn;
  const pausedRef = useRef(isPaused);
  pausedRef.current = isPaused;

  // Initialize entities deterministically per sector
  const enemiesRef = useRef<EnemyEntity[]>([]);
  const yaksRef = useRef<YakEntity[]>([]);
  const berriesRef = useRef<BerryEntity[]>([]);
  const [enemyIds, setEnemyIds] = useState<Array<{id: number; kind: ConstructKind; phase: number}>>([]);
  const [yakIds, setYakIds] = useState<Array<{id: number; phase: number}>>([]);
  const [berryList, setBerryList] = useState<Array<{id: number; x: number; y: number; z: number}>>([]);
  const [hitFlashIds, setHitFlashIds] = useState<Record<number, boolean>>({});
  const [playerMoving, setPlayerMoving] = useState(false);
  const [playerSwinging, setPlayerSwinging] = useState(false);

  const enemyGroupRefs = useRef<Record<number, THREE.Group | null>>({});
  const yakGroupRefs = useRef<Record<number, THREE.Group | null>>({});
  const berryGroupRefs = useRef<Record<number, THREE.Group | null>>({});
  const avatarGroupRef = useRef<THREE.Group>(null);
  const playerLightRef = useRef<THREE.PointLight>(null);
  const toolSwingRef = useRef(0);
  const toolBobRef = useRef(0);
  const toolYawRef = useRef(0);
  const toolPitchRef = useRef(0);

  // Highlight wireframe + placement ghost
  const targetWireRef = useRef<THREE.Mesh>(null);
  const targetGhostRef = useRef<THREE.Mesh>(null);
  const currentHitRef = useRef<VoxelHit | null>(null);

  // Dynamic sky & light refs
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const ambientLightRef = useRef<THREE.AmbientLight>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const fogColorRef = useRef(new THREE.Color('#e2c099'));

  // Pooled InstancedMesh particles, dust motes, and enemy orbs
  const particleMeshRef = useRef<THREE.InstancedMesh>(null);
  const dustMeshRef = useRef<THREE.InstancedMesh>(null);
  const orbMeshRef = useRef<THREE.InstancedMesh>(null);
  const particlesRef = useRef<DebrisParticle[]>(
    Array.from({length: MAX_PARTICLES}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.6,
      size: 0.14,
      color: '#dfd2bc',
    })),
  );
  const orbsRef = useRef<EnemyOrb[]>(
    Array.from({length: MAX_ORBS}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
    })),
  );

  const dustData = useMemo(() => {
    const rng = createSeededRandom(sector.seed + 555);
    return Array.from({length: DUST_COUNT}, () => ({
      x: (rng() - 0.5) * 34,
      y: 4 + rng() * 14,
      z: (rng() - 0.5) * 34,
      speed: 0.25 + rng() * 0.4,
      phase: rng() * Math.PI * 2,
      scale: 0.06 + rng() * 0.07,
    }));
  }, [sector.seed]);

  // Spawn sector wildlife & hostile constructs once
  useEffect(() => {
    const rng = createSeededRandom(sector.seed + 313);
    const enemies: EnemyEntity[] = [];
    let eid = 1;

    for (let i = 0; i < sector.droneCount; i++) {
      const ang = (i / Math.max(1, sector.droneCount)) * Math.PI * 2 + 0.5;
      const dist = 7 + rng() * 7;
      const x = Math.max(-13, Math.min(13, Math.cos(ang) * dist));
      const z = Math.max(-13, Math.min(6, Math.sin(ang) * dist - 3));
      const sy = world.getSurfaceY(x, z);
      enemies.push({
        id: eid++,
        kind: 'drone',
        x,
        y: sy + 2.8,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: 0,
        hp: 3,
        maxHp: 3,
        phase: rng() * Math.PI * 2,
        hitTimer: 0,
        attackCooldown: 1.5 + rng() * 1.5,
        homeX: x,
        homeZ: z,
        alive: true,
      });
    }

    for (let i = 0; i < sector.beetleCount; i++) {
      const x = (rng() - 0.5) * 20;
      const z = -10 + rng() * 14;
      const sy = world.getSurfaceY(x, z);
      enemies.push({
        id: eid++,
        kind: 'beetle',
        x,
        y: sy,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: rng() * Math.PI * 2,
        hp: 3,
        maxHp: 3,
        phase: rng() * Math.PI * 2,
        hitTimer: 0,
        attackCooldown: 0.9,
        homeX: x,
        homeZ: z,
        alive: true,
      });
    }

    const yaks: YakEntity[] = [];
    for (let i = 0; i < sector.yakCount; i++) {
      const x = (rng() - 0.5) * 18;
      const z = -6 + rng() * 16;
      const sy = world.getSurfaceY(x, z);
      yaks.push({
        id: i + 1,
        x,
        y: sy,
        z,
        rotY: rng() * Math.PI * 2,
        phase: rng() * Math.PI * 2,
        turnTimer: 1.5 + rng() * 3,
      });
    }

    enemiesRef.current = enemies;
    yaksRef.current = yaks;
    setEnemyIds(enemies.map((e) => ({id: e.id, kind: e.kind, phase: e.phase})));
    setYakIds(yaks.map((y) => ({id: y.id, phase: y.phase})));
  }, [sector, world]);

  // Helper: spawn 3D debris particles
  const spawnBurst = useCallback(
    (x: number, y: number, z: number, color: string, count = 12, speed = 4.5) => {
      const pool = particlesRef.current;
      let spawned = 0;
      for (let i = 0; i < pool.length && spawned < count; i++) {
        const p = pool[i];
        if (!p.active) {
          p.active = true;
          p.x = x + (Math.random() - 0.5) * 0.4;
          p.y = y + (Math.random() - 0.5) * 0.4;
          p.z = z + (Math.random() - 0.5) * 0.4;
          const a = Math.random() * Math.PI * 2;
          const sp = speed * (0.4 + Math.random() * 0.7);
          p.vx = Math.cos(a) * sp;
          p.vy = 1.5 + Math.random() * speed * 0.85;
          p.vz = Math.sin(a) * sp;
          p.life = 0;
          p.maxLife = 0.42 + Math.random() * 0.35;
          p.size = 0.1 + Math.random() * 0.1;
          p.color = color;
          spawned++;
        }
      }
    },
    [],
  );

  const showBanner = useCallback((msg: string, seconds = 2.6) => {
    statsRef.current.statusBanner = msg;
    statsRef.current.bannerTimer = seconds;
  }, []);

  // Deposit Sunstone into Summit Beacon
  const tryDepositBeacon = useCallback(() => {
    const st = statsRef.current;
    const panel = document.getElementById("sunridge-debug-panel");
    if (panel) {
      const info = gl.info.render;
      panel.textContent = "SUNRIDGE LIVE DEBUG\nDraw calls: " + info.calls + "\nTriangles: " + info.triangles + "\nCamera: " + camera.position.toArray().map(v => v.toFixed(1)).join(", ") + "\nStatus: " + gameStateRef.current.status;
    }
    if (st.beaconIgnited) return false;
    const sunstoneIdx = SATCHEL_SLOTS.findIndex((s) => s.blockId === BLOCK.SUNSTONE);
    if (sunstoneIdx < 0 || st.inventory[sunstoneIdx] <= 0) return false;

    const p = playerRef.current;
    const reachBonus = assistRef.current ? 1.8 : 0;
    const dist = Math.hypot(
      p.x - world.beaconPos.x,
      p.y + 0.9 - world.beaconPos.y,
      p.z - world.beaconPos.z,
    );
    if (dist > 4.6 + reachBonus) return false;

    const feed = Math.min(
      st.inventory[sunstoneIdx],
      sector.requiredSunstone - st.sunstoneCharged,
    );
    if (feed <= 0) return false;
    st.inventory[sunstoneIdx] -= feed;
    st.sunstoneCharged += feed;
    setBeaconRatio(st.sunstoneCharged / sector.requiredSunstone);
    spawnBurst(world.beaconPos.x, world.beaconPos.y + 1.0, world.beaconPos.z, '#24e2d5', 22, 6.2);

    if (st.sunstoneCharged >= sector.requiredSunstone) {
      st.beaconIgnited = true;
      st.igniteTimer = 1.65;
      setBeaconIgnited(true);
      gameAudio.playLevelUpStinger();
      showBanner('Summit Beacon Ignited!', 3.0);
      setGameState((prev) => ({...prev, score: prev.score + 350}));
    } else {
      gameAudio.playPowerupChime();
      showBanner(
        `Beacon Charged ${st.sunstoneCharged}/${sector.requiredSunstone}`,
        2.0,
      );
      setGameState((prev) => ({...prev, score: prev.score + feed * 60}));
    }
    return true;
  }, [sector.requiredSunstone, setGameState, showBanner, spawnBurst, world.beaconPos]);

  // Dig block OR strike hostile construct
  const performDigOrStrike = useCallback(() => {
    if (gameStateRef.current.status !== 'PLAYING' || pausedRef.current) return;
    const p = playerRef.current;
    if (p.swingCooldown > 0) return;

    p.swingTimer = 1.0;
    p.swingCooldown = 0.24;

    // 1. Check beacon deposit shortcut if player stands next to shrine holding Sunstone
    const sunstoneIdx = SATCHEL_SLOTS.findIndex((s) => s.blockId === BLOCK.SUNSTONE);
    const hasSunstone = sunstoneIdx >= 0 && statsRef.current.inventory[sunstoneIdx] > 0;
    const beaconDist = Math.hypot(
      p.x - world.beaconPos.x,
      p.y + 0.8 - world.beaconPos.y,
      p.z - world.beaconPos.z,
    );
    if (hasSunstone && beaconDist < 3.6 && !statsRef.current.beaconIgnited) {
      tryDepositBeacon();
      return;
    }

    // 2. Check hostile constructs along camera look ray (with slight aim assist on touch)
    const reach = getConfig('reachDistance') + (assistRef.current ? 1.5 : 0);
    _camEye.set(p.x, p.y + PLAYER_EYE, p.z);
    camera.getWorldDirection(_camDir);
    const coneDot = touchRef.current.usingTouch ? 0.86 : 0.94;
    let bestEnemy: EnemyEntity | null = null;
    let bestDist = reach * 0.95;

    for (const e of enemiesRef.current) {
      if (!e.alive) continue;
      _tmpVec.set(e.x - _camEye.x, e.y + (e.kind === 'drone' ? 0 : 0.4) - _camEye.y, e.z - _camEye.z);
      const d = _tmpVec.length();
      if (d > bestDist || d < 0.01) continue;
      const dot = _tmpVec.divideScalar(d).dot(_camDir);
      if (dot >= coneDot) {
        bestDist = d;
        bestEnemy = e;
      }
    }

    if (bestEnemy) {
      bestEnemy.hp -= 1;
      bestEnemy.hitTimer = 0.2;
      const dx = bestEnemy.x - p.x;
      const dz = bestEnemy.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      bestEnemy.vx += (dx / d) * 6.5;
      bestEnemy.vz += (dz / d) * 6.5;
      if (bestEnemy.kind === 'beetle') bestEnemy.vy = 3.5;

      gameAudio.playMeleePunch();
      spawnBurst(bestEnemy.x, bestEnemy.y + 0.4, bestEnemy.z, '#ff7b3b', 10, 4.0);
      const hitId = bestEnemy.id;
      setHitFlashIds((prev) => ({...prev, [hitId]: true}));
      window.setTimeout(() => {
        setHitFlashIds((prev) => {
          const next = {...prev};
          delete next[hitId];
          return next;
        });
      }, 110);

      if (bestEnemy.hp <= 0) {
        bestEnemy.alive = false;
        statsRef.current.constructsCleared += 1;
        gameAudio.playChiptuneExplosion();
        spawnBurst(bestEnemy.x, bestEnemy.y + 0.4, bestEnemy.z, '#ffb74d', 20, 6.0);
        setGameState((prev) => ({
          ...prev,
          score: prev.score + getConfig('scorePerConstruct'),
        }));
        // Drop an Energy Berry to restore integrity
        const berry: BerryEntity = {
          id: Date.now() + Math.floor(Math.random() * 999),
          x: bestEnemy.x,
          y: Math.max(bestEnemy.y, world.getSurfaceY(bestEnemy.x, bestEnemy.z) + 0.25),
          z: bestEnemy.z,
          bobPhase: Math.random() * Math.PI * 2,
          alive: true,
        };
        berriesRef.current.push(berry);
        setBerryList(
          berriesRef.current
            .filter((b) => b.alive)
            .map((b) => ({id: b.id, x: b.x, y: b.y, z: b.z})),
        );
        setEnemyIds(
          enemiesRef.current
            .filter((e) => e.alive)
            .map((e) => ({id: e.id, kind: e.kind, phase: e.phase})),
        );
        showBanner('Construct Cleared! Berry Dropped', 1.8);
      }
      return;
    }

    // 3. Otherwise excavate the highlighted voxel
    const hit = currentHitRef.current;
    if (!hit || !isBreakable(hit.blockId)) {
      gameAudio.playMeleePunch();
      return;
    }

    const oldId = hit.blockId;
    world.set(hit.x, hit.y, hit.z, BLOCK.AIR);
    setMeshVersion((v) => v + 1);
    statsRef.current.blocksBroken += 1;

    spawnBurst(
      hit.x + 0.5,
      hit.y + 0.5,
      hit.z + 0.5,
      BLOCK_CHIP_COLORS[oldId] ?? '#dfd2bc',
      14,
      4.5,
    );

    // Refill matching satchel slot (ochre refills limestone, foliage refills cedar)
    const mappedId: BlockId =
      oldId === BLOCK.OCHRE
        ? BLOCK.LIMESTONE
        : oldId === BLOCK.FOLIAGE
          ? BLOCK.CEDAR
          : oldId;
    const slotIdx = SATCHEL_SLOTS.findIndex((s) => s.blockId === mappedId);
    if (slotIdx >= 0) {
      statsRef.current.inventory[slotIdx] += 1;
    }

    if (oldId === BLOCK.SUNSTONE) {
      gameAudio.playCoinPickup();
      setGameState((prev) => ({
        ...prev,
        score: prev.score + getConfig('scorePerOre'),
      }));
      showBanner('Sunstone Harvested! Bring to Beacon', 2.4);
    } else {
      gameAudio.playFootstepStone();
      setGameState((prev) => ({...prev, score: prev.score + 10}));
    }
  }, [camera, gameStateRef, setGameState, showBanner, spawnBurst, touchRef, tryDepositBeacon, world]);

  // Place selected material voxel onto highlighted face
  const performPlace = useCallback(() => {
    if (gameStateRef.current.status !== 'PLAYING' || pausedRef.current) return;
    if (tryDepositBeacon()) return;

    const hit = currentHitRef.current;
    if (!hit) return;

    const st = statsRef.current;
    const slotSpec = SATCHEL_SLOTS[st.selectedSlot];
    if (!slotSpec || st.inventory[st.selectedSlot] <= 0) {
      showBanner(`No ${slotSpec?.name ?? 'material'} left`, 1.4);
      return;
    }

    const {px, py, pz} = hit;
    if (!world.inBounds(px, py, pz)) return;
    if (isSolid(world.get(px, py, pz))) return;

    // Prevent trapping player inside newly placed block
    const p = playerRef.current;
    const overlapsPlayer =
      p.x + PLAYER_HALF_W > px &&
      p.x - PLAYER_HALF_W < px + 1 &&
      p.y + PLAYER_HEIGHT > py &&
      p.y < py + 1 &&
      p.z + PLAYER_HALF_W > pz &&
      p.z - PLAYER_HALF_W < pz + 1;
    if (overlapsPlayer) return;

    world.set(px, py, pz, slotSpec.blockId);
    st.inventory[st.selectedSlot] -= 1;
    st.blocksPlaced += 1;
    p.swingTimer = 0.7;
    setMeshVersion((v) => v + 1);
    gameAudio.playJumpLandingThud();
    spawnBurst(px + 0.5, py + 0.5, pz + 0.5, slotSpec.swatch, 7, 2.8);
    setGameState((prev) => ({...prev, score: prev.score + 5}));
  }, [gameStateRef, setGameState, showBanner, spawnBurst, tryDepositBeacon, world]);

  const selectSlot = useCallback((idx: number) => {
    const safeIdx = Math.max(0, Math.min(SATCHEL_SLOTS.length - 1, idx));
    statsRef.current.selectedSlot = safeIdx;
    setSelectedSlotState(safeIdx);
    gameAudio.playCrispClick();
  }, []);

  const toggleCameraMode = useCallback(() => {
    setCameraMode((prev) => (prev === 'first' ? 'third' : 'first'));
    gameAudio.playCrispClick();
  }, []);

  // Expose bridge methods for App.tsx Satchel Dock clicks
  useEffect(() => {
    bridgeRef.current = {
      selectSlot,
      toggleCameraMode,
    };
    return () => {
      bridgeRef.current = null;
    };
  }, [bridgeRef, selectSlot, toggleCameraMode]);

  // One-shot keyboard shortcuts & pointer look/click handling
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastX: number;
    lastY: number;
    totalMove: number;
    button: number;
  }>({active: false, pointerId: null, lastX: 0, lastY: 0, totalMove: 0, button: 0});

  useEffect(() => {
    const dom = gl.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (gameStateRef.current.status !== 'PLAYING' || pausedRef.current) return;
      if (e.button === 2) {
        e.preventDefault();
        performPlace();
        return;
      }
      dragStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
        totalMove: 0,
        button: e.button,
      };
    };
    const onPointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds.active || ds.pointerId !== e.pointerId) return;
      if (gameStateRef.current.status !== 'PLAYING' || pausedRef.current) return;
      const dx = e.clientX - ds.lastX;
      const dy = e.clientY - ds.lastY;
      ds.lastX = e.clientX;
      ds.lastY = e.clientY;
      ds.totalMove += Math.abs(dx) + Math.abs(dy);
      const sens = getConfig('lookSensitivity');
      playerRef.current.yaw -= dx * sens;
      playerRef.current.pitch = THREE.MathUtils.clamp(
        playerRef.current.pitch - dy * sens,
        -1.32,
        1.25,
      );
    };
    const onPointerUp = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds.active || ds.pointerId !== e.pointerId) return;
      const wasClick = ds.totalMove < 10 && e.pointerType === 'mouse' && ds.button === 0;
      ds.active = false;
      ds.pointerId = null;
      if (wasClick && gameStateRef.current.status === 'PLAYING' && !pausedRef.current) {
        performDigOrStrike();
      }
    };
    const onContext = (e: MouseEvent) => e.preventDefault();
    const onWheel = (e: WheelEvent) => {
      if (gameStateRef.current.status !== 'PLAYING' || pausedRef.current) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      const next = (statsRef.current.selectedSlot + dir + SATCHEL_SLOTS.length) % SATCHEL_SLOTS.length;
      selectSlot(next);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape' || e.code === 'Escape') {
        if (gameStateRef.current.status === 'PLAYING') {
          onTogglePause();
        }
        return;
      }
      if (gameStateRef.current.status !== 'PLAYING' || pausedRef.current) return;
      if (e.key >= '1' && e.key <= '6') {
        selectSlot(parseInt(e.key, 10) - 1);
      } else if (e.code === 'KeyQ') {
        selectSlot((statsRef.current.selectedSlot + 1) % SATCHEL_SLOTS.length);
      } else if (e.code === 'KeyE') {
        performPlace();
      } else if (e.code === 'KeyF') {
        performDigOrStrike();
      } else if (e.code === 'KeyV') {
        toggleCameraMode();
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('contextmenu', onContext);
    dom.addEventListener('wheel', onWheel, {passive: true});
    window.addEventListener('keydown', onKeyDown);
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('contextmenu', onContext);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [gl.domElement, gameStateRef, onTogglePause, performDigOrStrike, performPlace, selectSlot, toggleCameraMode]);

  // Throttled HUD emitter
  const hudTimerRef = useRef(0);
  const lastJumpKeyRef = useRef(false);
  const prevMoveRef = useRef(false);
  const prevSwingRef = useRef(false);

  // Main 60Hz game loop
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const p = playerRef.current;
    const st = statsRef.current;

    // Responsive portrait camera FOV widening (aspect < 1)
    if (camera instanceof THREE.PerspectiveCamera) {
      const aspect = size.width / Math.max(1, size.height);
      const baseFov = getConfig('fov');
      const targetFov =
        aspect < 1
          ? Math.min(84, baseFov / Math.pow(Math.max(aspect, 0.45), 0.42))
          : baseFov;
      if (Math.abs(camera.fov - targetFov) > 0.25) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
    }

    // Gentle panoramic idle orbit on START screen so the canyon looks alive immediately!
    if (gameStateRef.current.status === 'START') {
      const t = state.clock.elapsedTime * 0.14;
      camera.position.set(
        Math.sin(t) * 18,
        13.5 + Math.sin(t * 0.7) * 1.2,
        Math.cos(t) * 18,
      );
      camera.lookAt(world.beaconPos.x, world.beaconPos.y - 1.5, world.beaconPos.z + 4);
      if (targetWireRef.current) targetWireRef.current.visible = false;
      if (targetGhostRef.current) targetGhostRef.current.visible = false;
      return;
    }

    if (gameStateRef.current.status !== 'PLAYING' || pausedRef.current) return;

    // Handle beacon ignition celebration timer -> next sector or victory!
    if (st.beaconIgnited) {
      st.igniteTimer -= dt;
      if (st.igniteTimer <= 0) {
        if (sector.id >= TOTAL_LEVELS) {
          setGameState((prev) => ({...prev, status: 'VICTORY'}));
        } else {
          setGameState((prev) => ({
            ...prev,
            status: 'LEVEL_COMPLETE',
          }));
        }
        return;
      }
    }

    // Banner timer
    if (st.bannerTimer > 0) {
      st.bannerTimer -= dt;
      if (st.bannerTimer <= 0) st.statusBanner = '';
    }

    // --- Day-to-Twilight cycle lighting ---
    const cycleSec = getConfig('dayCycleSeconds');
    st.dayTime = (st.dayTime + dt / cycleSec) % 1;
    const sunElev = Math.sin(st.dayTime * Math.PI * 2); // +1 noon, 0 dusk, -1 midnight
    const dayBlend = THREE.MathUtils.clamp((sunElev + 0.15) / 0.55, 0, 1);
    const duskBand = THREE.MathUtils.clamp(1 - Math.abs(sunElev) / 0.35, 0, 1);
    const phaseLabel: HudSnapshot['phaseLabel'] =
      sunElev > 0.3 ? 'Day' : sunElev > -0.15 ? (st.dayTime < 0.5 ? 'Dawn' : 'Dusk') : 'Night';

    // Keep shadowed canyon walls always legible even at night!
    _tmpColor.copy(_skyNight).lerp(_skyDay, dayBlend).lerp(_skyDusk, duskBand * 0.65);
    scene.background = _tmpColor;
    fogColorRef.current.copy(_fogNight).lerp(_fogDay, dayBlend).lerp(_fogDusk, duskBand * 0.72);
    if (fogRef.current) {
      fogRef.current.color.copy(fogColorRef.current);
    }
    if (sunLightRef.current) {
      sunLightRef.current.color.copy(_sunNight).lerp(_sunDay, dayBlend).lerp(_sunDusk, duskBand * 0.6);
      sunLightRef.current.intensity = THREE.MathUtils.lerp(1.9, getConfig('sunIntensity'), dayBlend);
      sunLightRef.current.position.set(
        Math.cos(st.dayTime * Math.PI * 2) * 26,
        14 + Math.max(0.2, sunElev) * 22,
        16,
      );
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(1.05, getConfig('hemiIntensity'), dayBlend);
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = THREE.MathUtils.lerp(1.25, getConfig('ambientIntensity'), dayBlend);
    }
    if (playerLightRef.current) {
      playerLightRef.current.intensity = THREE.MathUtils.lerp(36, 12, dayBlend);
      playerLightRef.current.position.set(p.x, p.y + 1.4, p.z);
    }

    // --- Process virtual touch taps & look deltas ---
    const touch = touchRef.current;
    if ((touch.taps.dig ?? 0) > 0) {
      touch.taps.dig = 0;
      performDigOrStrike();
    }
    if ((touch.taps.place ?? 0) > 0) {
      touch.taps.place = 0;
      performPlace();
    }
    if ((touch.taps.jump ?? 0) > 0) {
      touch.taps.jump = 0;
      p.jumpBuffer = touch.usingTouch ? 0.16 : 0.1;
    }
    if (touch.lookDeltaX !== 0 || touch.lookDeltaY !== 0) {
      const sens = getConfig('lookSensitivity') * 1.15;
      p.yaw -= touch.lookDeltaX * sens;
      p.pitch = THREE.MathUtils.clamp(
        p.pitch - touch.lookDeltaY * sens,
        -1.32,
        1.25,
      );
      touch.lookDeltaX = 0;
      touch.lookDeltaY = 0;
    }

    // --- Player movement relative to camera yaw (-Z is forward!) ---
    const actions = inputRef.current.actions;
    const kbRight = (actions.right ? 1 : 0) - (actions.left ? 1 : 0);
    const kbForward = (actions.up ? 1 : 0) - (actions.down ? 1 : 0);

    let inputX = kbRight;
    let inputFwd = kbForward;
    if (touch.stickActive) {
      const shaped = shapeStick(
        touch.stickX,
        touch.stickY,
        getConfig('touchDeadZone'),
        getConfig('touchSteerExpo'),
      );
      inputX += shaped.x;
      inputFwd -= shaped.y; // stickY negative is up/forward
    }
    const len = Math.hypot(inputX, inputFwd);
    if (len > 1) {
      inputX /= len;
      inputFwd /= len;
    }

    // Forward vector in Three.js +Y up, -Z forward at yaw = 0
    _fwd.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    _right.crossVectors(_fwd, _up).normalize();
    const speed = getConfig('playerSpeed');
    const targetVx = (_fwd.x * inputFwd + _right.x * inputX) * speed;
    const targetVz = (_fwd.z * inputFwd + _right.z * inputX) * speed;
    const rate = len > 0.04 ? getConfig('steerRate') : getConfig('steerReturnRate');
    p.vx = approach(p.vx, targetVx, rate, dt);
    p.vz = approach(p.vz, targetVz, rate, dt);

    // Jump edge from Spacebar (mapped to actions.confirm in input.ts)
    const jumpDown = actions.confirm;
    if (jumpDown && !lastJumpKeyRef.current) {
      p.jumpBuffer = touch.usingTouch ? 0.16 : 0.11;
    }
    lastJumpKeyRef.current = jumpDown;

    if (p.grounded) {
      p.coyoteTimer = touch.usingTouch ? 0.16 : 0.11;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }
    if (p.jumpBuffer > 0) {
      p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
      if (p.coyoteTimer > 0) {
        p.vy = getConfig('jumpVelocity');
        p.grounded = false;
        p.coyoteTimer = 0;
        p.jumpBuffer = 0;
        gameAudio.playRetroJump();
      }
    }

    // Gravity (gentler buoyancy in shallow oasis water)
    const inWater = world.get(p.x, p.y + 0.35, p.z) === BLOCK.WATER;
    const gravity = getConfig('gravity') * (inWater ? 0.42 : 1.0);
    p.vy = Math.max(inWater ? -4.5 : -26, p.vy + gravity * dt);
    if (inWater && jumpDown) {
      p.vy = 4.6;
    }

    // Swept axis-separated AABB collision against voxel world
    const nextX = THREE.MathUtils.clamp(
      p.x + p.vx * dt,
      -WORLD_HALF_W + 1.1,
      WORLD_HALF_W - 1.1,
    );
    if (!boxOverlapsSolid(world, nextX, p.y, p.z, PLAYER_HALF_W, PLAYER_HEIGHT)) {
      p.x = nextX;
    } else if (
      p.grounded &&
      !boxOverlapsSolid(world, nextX, p.y + 1.05, p.z, PLAYER_HALF_W, PLAYER_HEIGHT)
    ) {
      // Smooth auto-step over single voxel ledges for great game feel
      p.y += 1.02;
      p.x = nextX;
    } else {
      p.vx = 0;
    }

    const nextZ = THREE.MathUtils.clamp(
      p.z + p.vz * dt,
      -WORLD_HALF_D + 1.1,
      WORLD_HALF_D - 1.1,
    );
    if (!boxOverlapsSolid(world, p.x, p.y, nextZ, PLAYER_HALF_W, PLAYER_HEIGHT)) {
      p.z = nextZ;
    } else if (
      p.grounded &&
      !boxOverlapsSolid(world, p.x, p.y + 1.05, nextZ, PLAYER_HALF_W, PLAYER_HEIGHT)
    ) {
      p.y += 1.02;
      p.z = nextZ;
    } else {
      p.vz = 0;
    }

    const nextY = p.y + p.vy * dt;
    if (!boxOverlapsSolid(world, p.x, nextY, p.z, PLAYER_HALF_W, PLAYER_HEIGHT)) {
      p.y = nextY;
      p.grounded = false;
    } else {
      if (p.vy < -10) {
        gameAudio.playJumpLandingThud();
      }
      if (p.vy < 0) {
        // Snap cleanly to top of voxel floor
        p.y = Math.floor(p.y + 0.05);
        while (boxOverlapsSolid(world, p.x, p.y, p.z, PLAYER_HALF_W, PLAYER_HEIGHT)) {
          p.y += 0.1;
        }
        p.grounded = true;
      }
      p.vy = 0;
    }

    // Abyss safety rescue (fallback damage if somehow below world floor)
    if (p.y < -4) {
      p.x = world.spawnPos.x;
      p.y = world.spawnPos.y + 1.5;
      p.z = world.spawnPos.z;
      p.vy = 0;
      p.health = Math.max(0, p.health - 20);
      gameAudio.playGeneralDamage();
    }

    // Walk bob & footstep cadence
    const moveSpeed = Math.hypot(p.vx, p.vz);
    const isMoving = moveSpeed > 0.6 && p.grounded;
    if (isMoving !== prevMoveRef.current) {
      prevMoveRef.current = isMoving;
      setPlayerMoving(isMoving);
    }
    if (isMoving) {
      p.bobPhase += dt * 7.5;
      p.stepTimer -= dt;
      if (p.stepTimer <= 0) {
        p.stepTimer = 0.36;
        gameAudio.playFootstepStone();
      }
    }

    if (p.swingTimer > 0) p.swingTimer = Math.max(0, p.swingTimer - dt * 3.8);
    if (p.swingCooldown > 0) p.swingCooldown = Math.max(0, p.swingCooldown - dt);
    const isSwinging = p.swingTimer > 0.05;
    if (isSwinging !== prevSwingRef.current) {
      prevSwingRef.current = isSwinging;
      setPlayerSwinging(isSwinging);
    }
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.shakeTimer > 0) p.shakeTimer = Math.max(0, p.shakeTimer - dt);

    // --- Camera positioning (First-Person vs Third-Person) ---
    const shakeX = p.shakeTimer > 0 ? (Math.random() - 0.5) * 0.24 : 0;
    const shakeY = p.shakeTimer > 0 ? (Math.random() - 0.5) * 0.24 : 0;

    camera.rotation.order = 'YXZ';
    if (cameraModeRef.current === 'first') {
      camera.position.set(
        p.x + shakeX,
        p.y + PLAYER_EYE + (isMoving ? Math.sin(p.bobPhase * 2) * 0.045 : 0) + shakeY,
        p.z,
      );
      camera.rotation.set(p.pitch, p.yaw, 0);
      if (avatarGroupRef.current) avatarGroupRef.current.visible = false;
    } else {
      const chaseDist = 5.4;
      const desiredX = p.x + Math.sin(p.yaw) * chaseDist * Math.cos(p.pitch * 0.5);
      const desiredZ = p.z + Math.cos(p.yaw) * chaseDist * Math.cos(p.pitch * 0.5);
      const desiredY = Math.max(
        world.getSurfaceY(desiredX, desiredZ) + 0.9,
        p.y + 2.6 - Math.sin(p.pitch) * 2.2,
      );
      camera.position.lerp(_tmpVec.set(desiredX, desiredY, desiredZ), Math.min(1, dt * 10));
      camera.lookAt(p.x, p.y + 1.35, p.z);
      if (avatarGroupRef.current) {
        avatarGroupRef.current.visible = true;
        avatarGroupRef.current.position.set(p.x, p.y, p.z);
        avatarGroupRef.current.rotation.y = p.yaw;
      }
    }

    // Sync live tool refs for zero-allocation first-person swing animation
    toolSwingRef.current = p.swingTimer;
    toolBobRef.current = p.bobPhase;
    toolYawRef.current = p.yaw;
    toolPitchRef.current = p.pitch;

    // --- Voxel Target Raycast & Wireframe Highlight ---
    _camEye.set(p.x, p.y + PLAYER_EYE, p.z);
    _rayEuler.set(p.pitch, p.yaw, 0, 'YXZ');
    _camDir.set(0, 0, -1).applyEuler(_rayEuler).normalize();
    const hit = raycastVoxels(world, _camEye, _camDir, getConfig('reachDistance'));
    currentHitRef.current = hit;
    if (hit && targetWireRef.current && targetGhostRef.current) {
      targetWireRef.current.visible = true;
      targetWireRef.current.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      const canShowGhost =
        world.inBounds(hit.px, hit.py, hit.pz) &&
        !isSolid(world.get(hit.px, hit.py, hit.pz)) &&
        (st.inventory[st.selectedSlot] ?? 0) > 0;
      targetGhostRef.current.visible = canShowGhost;
      if (canShowGhost) {
        targetGhostRef.current.position.set(
          hit.px + 0.5 + hit.nx * -0.02,
          hit.py + 0.5 + hit.ny * -0.02,
          hit.pz + 0.5 + hit.nz * -0.02,
        );
      }
    } else {
      if (targetWireRef.current) targetWireRef.current.visible = false;
      if (targetGhostRef.current) targetGhostRef.current.visible = false;
    }

    // --- Update Wildlife Yaks ---
    for (const yak of yaksRef.current) {
      yak.turnTimer -= dt;
      if (yak.turnTimer <= 0) {
        yak.turnTimer = 2.0 + Math.random() * 3.5;
        yak.rotY += (Math.random() - 0.5) * 1.8;
      }
      const nx = yak.x - Math.sin(yak.rotY) * 0.75 * dt;
      const nz = yak.z - Math.cos(yak.rotY) * 0.75 * dt;
      if (Math.abs(nx) < 13 && Math.abs(nz) < 13) {
        const sy = world.getSurfaceY(nx, nz);
        if (Math.abs(sy - yak.y) <= 1.2 && world.get(nx, sy - 1, nz) !== BLOCK.WATER) {
          yak.x = nx;
          yak.y = THREE.MathUtils.lerp(yak.y, sy, Math.min(1, dt * 8));
          yak.z = nz;
        } else {
          yak.rotY += Math.PI * 0.7;
        }
      } else {
        yak.rotY += Math.PI * 0.8;
      }
      const grp = yakGroupRefs.current[yak.id];
      if (grp) {
        grp.position.set(yak.x, yak.y, yak.z);
        grp.rotation.y = yak.rotY;
      }
    }

    // --- Update Hostile Constructs ---
    const threatScale =
      getConfig('enemyAggroMultiplier') *
      (assistRef.current ? 0.8 : 1.0) *
      (phaseLabel === 'Night' ? 1.25 : phaseLabel === 'Dusk' ? 1.1 : 0.92);
    const dmgVal = assistRef.current ? 10 : 14;

    for (const e of enemiesRef.current) {
      if (!e.alive) continue;
      if (e.hitTimer > 0) e.hitTimer -= dt;
      if (e.attackCooldown > 0) e.attackCooldown -= dt;

      const dx = p.x - e.x;
      const dy = p.y + 0.9 - e.y;
      const dz = p.z - e.z;
      const dist = Math.hypot(dx, dz);
      const aggroRange = (phaseLabel === 'Night' ? 13.5 : 9.5);

      if (e.kind === 'drone') {
        if (dist < aggroRange && !st.beaconIgnited) {
          e.rotY = Math.atan2(-dx, -dz);
          if (dist > 3.2) {
            e.x += (dx / dist) * 2.1 * threatScale * dt;
            e.z += (dz / dist) * 2.1 * threatScale * dt;
          }
          const targetY = p.y + 2.1 + Math.sin(state.clock.elapsedTime * 2 + e.phase) * 0.45;
          e.y = THREE.MathUtils.lerp(e.y, targetY, dt * 2.2);

          // Fire telegraphed ember energy pulse
          if (dist < 10.5 && e.attackCooldown <= 0) {
            e.attackCooldown = (assistRef.current ? 3.2 : 2.3) / threatScale;
            for (const orb of orbsRef.current) {
              if (!orb.active) {
                const len3 = Math.hypot(dx, dy, dz) || 1;
                const os = 7.2 * threatScale;
                orb.active = true;
                orb.x = e.x;
                orb.y = e.y;
                orb.z = e.z;
                orb.vx = (dx / len3) * os;
                orb.vy = (dy / len3) * os;
                orb.vz = (dz / len3) * os;
                orb.life = 3.0;
                break;
              }
            }
          }
        } else {
          // Calm ridge patrol orbit
          const t = state.clock.elapsedTime * 0.6 + e.phase;
          const tx = e.homeX + Math.cos(t) * 2.8;
          const tz = e.homeZ + Math.sin(t) * 2.8;
          e.rotY = Math.atan2(-(tx - e.x), -(tz - e.z));
          e.x = THREE.MathUtils.lerp(e.x, tx, dt * 1.4);
          e.z = THREE.MathUtils.lerp(e.z, tz, dt * 1.4);
          const sy = world.getSurfaceY(e.x, e.z);
          e.y = THREE.MathUtils.lerp(e.y, sy + 2.7 + Math.sin(t * 2) * 0.35, dt * 2);
        }
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        e.vx *= Math.exp(-5 * dt);
        e.vz *= Math.exp(-5 * dt);
      } else {
        // Basalt Beetle Crawler
        if (dist < aggroRange * 0.9 && !st.beaconIgnited) {
          e.rotY = Math.atan2(-dx, -dz);
          const spd = 2.45 * threatScale;
          const nx = e.x + (dx / (dist || 1)) * spd * dt + e.vx * dt;
          const nz = e.z + (dz / (dist || 1)) * spd * dt + e.vz * dt;
          const sy = world.getSurfaceY(nx, nz);
          if (Math.abs(sy - e.y) <= 1.25) {
            e.x = THREE.MathUtils.clamp(nx, -WORLD_HALF_W + 1.5, WORLD_HALF_W - 1.5);
            e.z = THREE.MathUtils.clamp(nz, -WORLD_HALF_D + 1.5, WORLD_HALF_D - 1.5);
            e.y = THREE.MathUtils.lerp(e.y, sy, Math.min(1, dt * 10));
          }
          if (dist < 1.25 && Math.abs(p.y - e.y) < 1.4 && p.invulnTimer <= 0) {
            p.health = Math.max(0, p.health - dmgVal);
            p.invulnTimer = 0.9;
            p.shakeTimer = 0.25;
            p.vx += (dx / (dist || 1)) * 5.0;
            p.vz += (dz / (dist || 1)) * 5.0;
            gameAudio.playGeneralDamage();
          }
        } else {
          const t = state.clock.elapsedTime * 0.55 + e.phase;
          const tx = e.homeX + Math.sin(t) * 2.4;
          const tz = e.homeZ + Math.cos(t) * 2.4;
          e.rotY = Math.atan2(-(tx - e.x), -(tz - e.z));
          const sy = world.getSurfaceY(tx, tz);
          if (Math.abs(sy - e.y) <= 1.25) {
            e.x = THREE.MathUtils.lerp(e.x, tx, dt * 1.1);
            e.z = THREE.MathUtils.lerp(e.z, tz, dt * 1.1);
            e.y = THREE.MathUtils.lerp(e.y, sy, Math.min(1, dt * 10));
          }
        }
        e.vx *= Math.exp(-6 * dt);
        e.vz *= Math.exp(-6 * dt);
      }

      const grp = enemyGroupRefs.current[e.id];
      if (grp) {
        grp.position.set(e.x, e.y, e.z);
        grp.rotation.y = e.rotY;
      }
    }

    // --- Update Enemy Projectiles (InstancedMesh) ---
    if (orbMeshRef.current) {
      const orbs = orbsRef.current;
      for (let i = 0; i < orbs.length; i++) {
        const o = orbs[i];
        if (!o.active) {
          _dummy.position.set(0, -100, 0);
          _dummy.scale.set(0, 0, 0);
        } else {
          o.life -= dt;
          o.x += o.vx * dt;
          o.y += o.vy * dt;
          o.z += o.vz * dt;
          if (o.life <= 0 || isSolid(world.get(o.x, o.y, o.z))) {
            if (o.life > 0) spawnBurst(o.x, o.y, o.z, '#ff6b2b', 5, 2.5);
            o.active = false;
          } else if (
            Math.hypot(o.x - p.x, o.y - (p.y + 0.9), o.z - p.z) < 0.85 &&
            p.invulnTimer <= 0
          ) {
            o.active = false;
            p.health = Math.max(0, p.health - dmgVal);
            p.invulnTimer = 0.85;
            p.shakeTimer = 0.25;
            gameAudio.playGeneralDamage();
          }
          _dummy.position.set(o.x, o.y, o.z);
          _dummy.scale.set(1, 1, 1);
        }
        _dummy.updateMatrix();
        orbMeshRef.current.setMatrixAt(i, _dummy.matrix);
      }
      orbMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // --- Update Energy Berry pickups ---
    let berryChanged = false;
    const pickupR = assistRef.current ? 2.4 : 1.7;
    for (const b of berriesRef.current) {
      if (!b.alive) continue;
      const grp = berryGroupRefs.current[b.id];
      if (grp) {
        grp.position.set(
          b.x,
          b.y + Math.sin(state.clock.elapsedTime * 4 + b.bobPhase) * 0.14,
          b.z,
        );
        grp.rotation.y += dt * 2.5;
      }
      if (Math.hypot(b.x - p.x, b.y - (p.y + 0.7), b.z - p.z) < pickupR) {
        b.alive = false;
        berryChanged = true;
        p.health = Math.min(getConfig('maxHealth'), p.health + 22);
        gameAudio.playCoinPickup();
        spawnBurst(b.x, b.y, b.z, '#4ade80', 10, 3.2);
        setGameState((prev) => ({...prev, score: prev.score + 40}));
        showBanner('Integrity Restored +22', 1.5);
      }
    }
    if (berryChanged) {
      setBerryList(
        berriesRef.current
          .filter((b) => b.alive)
          .map((b) => ({id: b.id, x: b.x, y: b.y, z: b.z})),
      );
    }

    // --- Check Game Over ---
    if (p.health <= 0 && !st.beaconIgnited) {
      setGameState((prev) => ({...prev, status: 'GAME_OVER'}));
      return;
    }

    // --- Update Voxel Debris Particles (InstancedMesh) ---
    if (particleMeshRef.current) {
      const pool = particlesRef.current;
      for (let i = 0; i < pool.length; i++) {
        const pt = pool[i];
        if (!pt.active) {
          _dummy.position.set(0, -100, 0);
          _dummy.scale.set(0, 0, 0);
        } else {
          pt.life += dt;
          if (pt.life >= pt.maxLife) {
            pt.active = false;
            _dummy.scale.set(0, 0, 0);
          } else {
            pt.vy -= 18 * dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.z += pt.vz * dt;
            const s = pt.size * (1 - pt.life / pt.maxLife);
            _dummy.position.set(pt.x, pt.y, pt.z);
            _dummy.rotation.set(pt.life * 6, pt.life * 5, 0);
            _dummy.scale.set(s, s, s);
            _tmpColor.set(pt.color);
            particleMeshRef.current.setColorAt(i, _tmpColor);
          }
        }
        _dummy.updateMatrix();
        particleMeshRef.current.setMatrixAt(i, _dummy.matrix);
      }
      particleMeshRef.current.instanceMatrix.needsUpdate = true;
      if (particleMeshRef.current.instanceColor) {
        particleMeshRef.current.instanceColor.needsUpdate = true;
      }
    }

    // --- Update Floating Sunlit Dust Motes ---
    if (dustMeshRef.current) {
      const t = state.clock.elapsedTime;
      for (let i = 0; i < DUST_COUNT; i++) {
        const d = dustData[i];
        _dummy.position.set(
          d.x + Math.sin(t * d.speed + d.phase) * 0.9,
          d.y + Math.cos(t * d.speed * 0.8 + d.phase) * 0.6,
          d.z + Math.cos(t * d.speed * 0.6 + d.phase) * 0.9,
        );
        _dummy.scale.setScalar(d.scale);
        _dummy.updateMatrix();
        dustMeshRef.current.setMatrixAt(i, _dummy.matrix);
      }
      dustMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // --- Emit throttled HUD snapshot (~10 Hz) ---
    hudTimerRef.current += dt;
    if (hudTimerRef.current >= 0.1) {
      hudTimerRef.current = 0;
      const sunstoneIdx = SATCHEL_SLOTS.findIndex((s) => s.blockId === BLOCK.SUNSTONE);
      const hasSun = sunstoneIdx >= 0 && st.inventory[sunstoneIdx] > 0;
      const bDist = Math.hypot(
        p.x - world.beaconPos.x,
        p.y + 0.8 - world.beaconPos.y,
        p.z - world.beaconPos.z,
      );
      onHudUpdate({
        health: Math.ceil(p.health),
        maxHealth: getConfig('maxHealth'),
        sunstoneCharged: st.sunstoneCharged,
        sunstoneRequired: sector.requiredSunstone,
        sectorName: sector.name,
        phaseLabel,
        dayProgress: st.dayTime,
        selectedSlot: st.selectedSlot,
        inventory: [...st.inventory],
        cameraMode: cameraModeRef.current,
        targetLabel: currentHitRef.current
          ? BLOCK_NAMES[currentHitRef.current.blockId] ?? ''
          : '',
        canDepositBeacon: hasSun && bDist < 4.6 + (assistRef.current ? 1.8 : 0) && !st.beaconIgnited,
        blocksBroken: st.blocksBroken,
        blocksPlaced: st.blocksPlaced,
        constructsCleared: st.constructsCleared,
        statusBanner: st.statusBanner,
      });
    }
  });

  const selectedSwatch = SATCHEL_SLOTS[selectedSlotState]?.swatch ?? '#dfd2bc';

  return (
    <group>
      {/* Dynamic Canyon Lighting Rig */}
      <fog ref={fogRef} attach="fog" args={['#e2c099', 26, 72]} />
      <ambientLight
        ref={ambientLightRef}
        color={getConfig('ambientColor')}
        intensity={getConfig('ambientIntensity')}
      />
      <hemisphereLight
        ref={hemiLightRef}
        color={getConfig('hemiSkyColor')}
        groundColor={getConfig('hemiGroundColor')}
        intensity={getConfig('hemiIntensity')}
      />
      <directionalLight
        ref={sunLightRef}
        intensity={getConfig('sunIntensity')}
        color={getConfig('sunColor')}
        position={[18, 28, 16]}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={95}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
      />
      {/* Player Brass Lantern Aura */}
      <pointLight
        ref={playerLightRef}
        color="#ffcf7d"
        intensity={16}
        distance={14}
        decay={1.4}
        castShadow={false}
      />

      {/* Atmospheric Horizon Cylinder */}
      <HazeWall colorRef={fogColorRef} />

      {/* Camera-locked render probe: visible in both START orbit and PLAYING views. */}
      <CameraRenderProbe />

      {/* Face-Culled Voxel World Meshes (one draw call per block material!) */}
      <group>
        {Object.entries(geometries).map(([idStr, geo]) => {
          const id = Number(idStr);
          const mat = materials[id];
          if (!mat) return null;
          return (
            <mesh
              key={id}
              geometry={geo}
              castShadow={id !== BLOCK.WATER}
              receiveShadow={id !== BLOCK.WATER}
            >
              {/* Use an unlit, double-sided material for reliable WebGL rendering on mobile GPUs. */}
              <meshBasicMaterial
                map={mat.map}
                vertexColors
                side={THREE.DoubleSide}
                transparent={id === BLOCK.WATER}
                opacity={id === BLOCK.WATER ? 0.72 : 1}
                depthWrite={id !== BLOCK.WATER}
              />
            </mesh>
          );
        })}
      </group>

      {/* Summit Beacon Shrine + Vertical Azure Guide Beam */}
      <BeaconShrine
        position={[world.beaconPos.x, world.beaconPos.y, world.beaconPos.z]}
        chargedRatio={beaconRatio}
        ignited={beaconIgnited}
      />

      {/* Wireframe Target Block Outline + Placement Preview */}
      <mesh ref={targetWireRef} visible={false}>
        <boxGeometry args={[1.02, 1.02, 1.02]} />
        <meshBasicMaterial color="#fff8e1" wireframe transparent opacity={0.9} />
      </mesh>
      <mesh ref={targetGhostRef} visible={false}>
        <boxGeometry args={[0.98, 0.98, 0.98]} />
        <meshBasicMaterial
          color={selectedSwatch}
          transparent
          opacity={0.28}
          depthWrite={false}
        />
      </mesh>

      {/* First-Person Quarry Maul / Held Swatch Viewmodel */}
      <FirstPersonTool
        cameraMode={cameraMode}
        selectedSlot={selectedSlotState}
        swingRef={toolSwingRef}
        bobRef={toolBobRef}
        yawRef={toolYawRef}
        pitchRef={toolPitchRef}
        visible={gameState.status === 'PLAYING'}
      />

      {/* Third-Person Alpine Surveyor Avatar */}
      <group ref={avatarGroupRef} visible={false}>
        <SurveyorAvatar moving={playerMoving} swinging={playerSwinging} />
      </group>

      {/* Friendly Woolly Ridge Yaks */}
      {yakIds.map((y) => (
        <RidgeYak
          key={y.id}
          phase={y.phase}
          ref={(el) => {
            yakGroupRefs.current[y.id] = el;
          }}
        />
      ))}

      {/* Hostile Ember Shard Drones & Basalt Beetle Crawlers */}
      {enemyIds.map((e) =>
        e.kind === 'drone' ? (
          <ShardDrone
            key={e.id}
            phase={e.phase}
            hitFlash={Boolean(hitFlashIds[e.id])}
            ref={(el) => {
              enemyGroupRefs.current[e.id] = el;
            }}
          />
        ) : (
          <BasaltBeetle
            key={e.id}
            phase={e.phase}
            hitFlash={Boolean(hitFlashIds[e.id])}
            ref={(el) => {
              enemyGroupRefs.current[e.id] = el;
            }}
          />
        ),
      )}

      {/* Dropped Energy Berry Pickups */}
      {berryList.map((b) => (
        <group
          key={b.id}
          position={[b.x, b.y, b.z]}
          ref={(el) => {
            berryGroupRefs.current[b.id] = el;
          }}>
          <mesh>
            <octahedronGeometry args={[0.24, 0]} />
            <meshStandardMaterial
              color="#4ade80"
              emissive="#22c55e"
              emissiveIntensity={1.6}
            />
          </mesh>
        </group>
      ))}

      {/* Pooled InstancedMesh: Voxel Chip Debris */}
      <instancedMesh ref={particleMeshRef} args={[undefined, undefined, MAX_PARTICLES]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>

      {/* Pooled InstancedMesh: Hostile Ember Orbs */}
      <instancedMesh ref={orbMeshRef} args={[undefined, undefined, MAX_ORBS]} frustumCulled={false}>
        <sphereGeometry args={[0.22, 8, 8]} />
        <meshBasicMaterial color="#ff7722" />
      </instancedMesh>

      {/* Drifting Sunlit Dust Motes */}
      <instancedMesh ref={dustMeshRef} args={[undefined, undefined, DUST_COUNT]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#ffe8b8" transparent opacity={0.55} />
      </instancedMesh>
    </group>
  );
}

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function WebGlUnavailableFallback(): React.ReactElement {
  return (
    <div
      role="alert"
      className="w-full h-full flex items-center justify-center bg-stone-950 text-amber-100 p-6 text-center text-sm">
      3D graphics unavailable on this device or browser tab.
    </div>
  );
}

const WEBGL_CONTEXT_ERROR_RE = /webgl2? context/i;

class CanvasErrorBoundary extends Component<
  {children: React.ReactNode},
  {error: Error | null}
> {
  state: {error: Error | null} = {error: null};
  static getDerivedStateFromError(error: Error) {
    return {error};
  }
  componentDidCatch(error: Error) {
    if (WEBGL_CONTEXT_ERROR_RE.test(error?.message ?? '')) {
      console.error(error);
    }
  }
  render() {
    if (this.state.error) {
      if (!WEBGL_CONTEXT_ERROR_RE.test(this.state.error.message ?? '')) {
        throw this.state.error;
      }
      return <WebGlUnavailableFallback />;
    }
    return this.props.children;
  }
}

/** Main Game container hosting the R3F Canvas, Physics, and post-processing. */
export function Game({
  gameState,
  setGameState,
  gameStateRef,
  externalInputRef,
  touchRef,
  isPaused,
  assistOn,
  onTogglePause,
  onHudUpdate,
  bridgeRef,
}: {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: MutableRefObject<GameState>;
  externalInputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  isPaused: boolean;
  assistOn: boolean;
  onTogglePause: () => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  bridgeRef: MutableRefObject<GameBridge | null>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useInput(containerRef, {enabled: true, externalInputRef});
  const [webGlAvailable, setWebGlAvailable] = useState(canCreateWebGLContext);
  const [renderDiagnostic, setRenderDiagnostic] = useState('Game mounted; checking WebGL2…');
  const isPageVisible = usePageVisibility();
  const pgWindow =
    typeof window !== 'undefined' ? (window as PlaygroundWindow) : undefined;
  const isHeadlessRenderThrottled =
    pgWindow?.__PLAYGROUND_RENDER_ON_CAPTURE__ === true ||
    typeof pgWindow?.__PLAYGROUND_WRAP_WEBGL_RENDERER__ === 'function';

  const createGlRenderer = useCallback(
    (defaultProps: Record<string, unknown>) => {
      try {
        const renderer = new THREE.WebGLRenderer({
          ...defaultProps,
          alpha: false,
          antialias: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
        });
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        setRenderDiagnostic('WebGL renderer created: ' + (renderer.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1'));
        console.log('SUNRIDGE DIAGNOSTIC: renderer created', renderer.capabilities.isWebGL2);
        return renderer;
      } catch (err) {
        console.error('SUNRIDGE DIAGNOSTIC: renderer creation failed', err);
        setRenderDiagnostic('WebGL renderer FAILED: ' + String(err));
        setWebGlAvailable(false);
        return new Promise<never>(() => {});
      }
    },
    [],
  );

  return (
    <div ref={containerRef} className="w-full h-full canvas-wrapper">
      <div id="sunridge-render-diagnostic" style={{position:"fixed",top:8,left:8,zIndex:999999,background:"#111",color:"#fff",padding:"8px 10px",fontSize:12,fontFamily:"monospace",maxWidth:"95%",pointerEvents:"none"}}>{renderDiagnostic}</div>
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            // Keep rendering active in Android WebView; visibility events can be
            // unreliable there and a false "hidden" state freezes the entire 3D scene.
            frameloop={
              isPaused && !isHeadlessRenderThrottled ? 'demand' : 'always'
            }
            shadows
            dpr={[1, 1.25]}
            camera={STATIC_CAMERA_CFG}
            gl={createGlRenderer}
            onCreated={({gl, size}) => {
              setRenderDiagnostic('Canvas created: ' + (gl.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1') + ' · ' + size.width + '×' + size.height);
              console.log('SUNRIDGE DIAGNOSTIC: R3F canvas created', size.width, size.height);
            }}>
            <Suspense fallback={null}>
              <Physics
                gravity={[0, getConfig('gravity'), 0]}
                paused={gameState.status !== 'PLAYING' || isPaused}
                timeStep={1 / 60}
                interpolate={false}>
                <FrontierScene
                  gameState={gameState}
                  setGameState={setGameState}
                  inputRef={inputRef}
                  touchRef={touchRef}
                  gameStateRef={gameStateRef}
                  isPaused={isPaused}
                  assistOn={assistOn}
                  onTogglePause={onTogglePause}
                  onHudUpdate={onHudUpdate}
                  bridgeRef={bridgeRef}
                />
              </Physics>

            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <WebGlUnavailableFallback />
      )}
    </div>
  );

}
