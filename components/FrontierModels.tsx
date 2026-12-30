import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useRef} from 'react';
import * as THREE from 'three';

/**
 * Alpine Surveyor player avatar (third-person view).
 * Authored facing -Z with boots resting strictly at local y = 0.
 */
export const SurveyorAvatar = forwardRef<
  THREE.Group,
  {moving?: boolean; swinging?: boolean}
>(function SurveyorAvatar({moving = false, swinging = false}, ref) {
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    const amp = moving ? 0.52 : 0;
    if (leftLeg.current) leftLeg.current.rotation.x = Math.sin(t * 9) * amp;
    if (rightLeg.current) rightLeg.current.rotation.x = -Math.sin(t * 9) * amp;
    if (leftArm.current) leftArm.current.rotation.x = -Math.sin(t * 9) * amp;
    if (rightArm.current) {
      rightArm.current.rotation.x = swinging
        ? -Math.abs(Math.sin(t * 18)) * 1.4
        : Math.sin(t * 9) * amp;
    }
  });

  return (
    <group ref={ref}>
      {/* Boots & legs (hip pivot at y=0.68 -> foot sole sits at y=0) */}
      <group ref={leftLeg} position={[-0.14, 0.68, 0]}>
        <mesh position={[0, -0.31, 0]} castShadow>
          <boxGeometry args={[0.17, 0.58, 0.19]} />
          <meshStandardMaterial color="#3c4452" roughness={0.85} />
        </mesh>
        <mesh position={[0, -0.63, -0.04]} castShadow>
          <boxGeometry args={[0.19, 0.1, 0.28]} />
          <meshStandardMaterial color="#272b33" roughness={0.9} />
        </mesh>
      </group>
      <group ref={rightLeg} position={[0.14, 0.68, 0]}>
        <mesh position={[0, -0.31, 0]} castShadow>
          <boxGeometry args={[0.17, 0.58, 0.19]} />
          <meshStandardMaterial color="#3c4452" roughness={0.85} />
        </mesh>
        <mesh position={[0, -0.63, -0.04]} castShadow>
          <boxGeometry args={[0.19, 0.1, 0.28]} />
          <meshStandardMaterial color="#272b33" roughness={0.9} />
        </mesh>
      </group>

      {/* Quilted rust-orange surveyor jacket */}
      <mesh position={[0, 1.0, 0]} castShadow>
        <boxGeometry args={[0.5, 0.64, 0.34]} />
        <meshStandardMaterial color="#d45d2a" roughness={0.78} />
      </mesh>
      {/* Cream scarf collar */}
      <mesh position={[0, 1.32, 0]} castShadow>
        <boxGeometry args={[0.42, 0.12, 0.36]} />
        <meshStandardMaterial color="#f4e6cf" roughness={0.9} />
      </mesh>

      {/* Brass lantern pack on +Z (back) */}
      <group position={[0, 1.02, 0.24]}>
        <mesh castShadow>
          <boxGeometry args={[0.34, 0.44, 0.18]} />
          <meshStandardMaterial color="#6b4426" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.18, 0.08]}>
          <octahedronGeometry args={[0.09, 0]} />
          <meshStandardMaterial
            color="#ffcf70"
            emissive="#ffaa33"
            emissiveIntensity={1.6}
          />
        </mesh>
      </group>

      {/* Head & explorer hat with visor facing -Z */}
      <group position={[0, 1.56, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.38, 0.38, 0.38]} />
          <meshStandardMaterial color="#f0c4a0" roughness={0.75} />
        </mesh>
        {/* Eyes / goggles on -Z */}
        <mesh position={[-0.09, 0.04, -0.195]}>
          <boxGeometry args={[0.1, 0.07, 0.03]} />
          <meshStandardMaterial color="#24e2d5" emissive="#0ea5a0" emissiveIntensity={0.6} />
        </mesh>
        <mesh position={[0.09, 0.04, -0.195]}>
          <boxGeometry args={[0.1, 0.07, 0.03]} />
          <meshStandardMaterial color="#24e2d5" emissive="#0ea5a0" emissiveIntensity={0.6} />
        </mesh>
        {/* Wide brim surveyor hat */}
        <mesh position={[0, 0.21, -0.02]} castShadow>
          <boxGeometry args={[0.56, 0.06, 0.56]} />
          <meshStandardMaterial color="#593a24" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.31, 0]} castShadow>
          <boxGeometry args={[0.36, 0.18, 0.36]} />
          <meshStandardMaterial color="#6e482c" roughness={0.9} />
        </mesh>
      </group>

      {/* Left Arm */}
      <group ref={leftArm} position={[-0.34, 1.24, 0]}>
        <mesh position={[0, -0.24, 0]} castShadow>
          <boxGeometry args={[0.16, 0.52, 0.16]} />
          <meshStandardMaterial color="#d45d2a" roughness={0.8} />
        </mesh>
      </group>

      {/* Right Arm + Copper Quarry Maul facing -Z */}
      <group ref={rightArm} position={[0.34, 1.24, 0]}>
        <mesh position={[0, -0.24, 0]} castShadow>
          <boxGeometry args={[0.16, 0.52, 0.16]} />
          <meshStandardMaterial color="#d45d2a" roughness={0.8} />
        </mesh>
        <group position={[0, -0.44, -0.18]} rotation={[0.45, 0, 0]}>
          <mesh position={[0, 0, -0.22]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.04, 0.72, 6]} />
            <meshStandardMaterial color="#7b4a26" roughness={0.88} />
          </mesh>
          <mesh position={[0, 0, -0.52]} castShadow>
            <boxGeometry args={[0.46, 0.16, 0.16]} />
            <meshStandardMaterial color="#d97b43" metalness={0.68} roughness={0.3} />
          </mesh>
        </group>
      </group>
    </group>
  );
});

/**
 * Friendly Woolly Ridge Yak quadruped wildlife authored facing -Z.
 * Hooves rest strictly at local y = 0.
 */
export const RidgeYak = forwardRef<THREE.Group, {key?: React.Key; phase?: number}>(
  function RidgeYak({phase = 0}, ref) {
    const legA = useRef<THREE.Group>(null);
    const legB = useRef<THREE.Group>(null);
    const legC = useRef<THREE.Group>(null);
    const legD = useRef<THREE.Group>(null);

    useFrame(({clock}) => {
      const s = Math.sin(clock.getElapsedTime() * 5 + phase) * 0.25;
      if (legA.current) legA.current.rotation.x = s;
      if (legD.current) legD.current.rotation.x = s;
      if (legB.current) legB.current.rotation.x = -s;
      if (legC.current) legC.current.rotation.x = -s;
    });

    return (
      <group ref={ref}>
        {/* Legs (height 0.42 -> resting at y=0) */}
        <group ref={legA} position={[-0.24, 0.42, -0.32]}>
          <mesh position={[0, -0.21, 0]} castShadow>
            <boxGeometry args={[0.16, 0.42, 0.16]} />
            <meshStandardMaterial color="#593f2f" roughness={0.95} />
          </mesh>
        </group>
        <group ref={legB} position={[0.24, 0.42, -0.32]}>
          <mesh position={[0, -0.21, 0]} castShadow>
            <boxGeometry args={[0.16, 0.42, 0.16]} />
            <meshStandardMaterial color="#593f2f" roughness={0.95} />
          </mesh>
        </group>
        <group ref={legC} position={[-0.24, 0.42, 0.32]}>
          <mesh position={[0, -0.21, 0]} castShadow>
            <boxGeometry args={[0.16, 0.42, 0.16]} />
            <meshStandardMaterial color="#593f2f" roughness={0.95} />
          </mesh>
        </group>
        <group ref={legD} position={[0.24, 0.42, 0.32]}>
          <mesh position={[0, -0.21, 0]} castShadow>
            <boxGeometry args={[0.16, 0.42, 0.16]} />
            <meshStandardMaterial color="#593f2f" roughness={0.95} />
          </mesh>
        </group>
        {/* Woolly torso */}
        <mesh position={[0, 0.68, 0]} castShadow>
          <boxGeometry args={[0.72, 0.56, 1.04]} />
          <meshStandardMaterial color="#ede0cb" roughness={0.95} />
        </mesh>
        {/* Shoulder mantle */}
        <mesh position={[0, 0.84, -0.14]} castShadow>
          <boxGeometry args={[0.78, 0.36, 0.56]} />
          <meshStandardMaterial color="#a6724c" roughness={0.92} />
        </mesh>
        {/* Head facing -Z */}
        <group position={[0, 0.78, -0.66]}>
          <mesh castShadow>
            <boxGeometry args={[0.44, 0.38, 0.42]} />
            <meshStandardMaterial color="#875d3f" roughness={0.9} />
          </mesh>
          {/* Curved ivory horns */}
          <mesh position={[-0.27, 0.16, 0]} rotation={[0, 0, 0.45]}>
            <boxGeometry args={[0.16, 0.08, 0.08]} />
            <meshStandardMaterial color="#f5ecd7" roughness={0.7} />
          </mesh>
          <mesh position={[0.27, 0.16, 0]} rotation={[0, 0, -0.45]}>
            <boxGeometry args={[0.16, 0.08, 0.08]} />
            <meshStandardMaterial color="#f5ecd7" roughness={0.7} />
          </mesh>
          <mesh position={[-0.12, 0.04, -0.215]}>
            <boxGeometry args={[0.07, 0.07, 0.02]} />
            <meshStandardMaterial color="#1f1b18" />
          </mesh>
          <mesh position={[0.12, 0.04, -0.215]}>
            <boxGeometry args={[0.07, 0.07, 0.02]} />
            <meshStandardMaterial color="#1f1b18" />
          </mesh>
        </group>
      </group>
    );
  },
);

/**
 * Hostile Ember Shard Drone — hovering obsidian octahedron with rotating
 * ember-orange gyro rings. Authored facing -Z.
 */
export const ShardDrone = forwardRef<
  THREE.Group,
  {key?: React.Key; phase?: number; hitFlash?: boolean}
>(function ShardDrone({phase = 0, hitFlash = false}, ref) {
  const ringRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime() + phase;
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 2.2;
      ringRef.current.rotation.x = Math.sin(t * 1.4) * 0.45;
    }
    if (coreRef.current) {
      coreRef.current.rotation.y = t * 1.8;
    }
  });

  return (
    <group ref={ref}>
      <mesh ref={coreRef} castShadow>
        <octahedronGeometry args={[0.52, 0]} />
        <meshStandardMaterial
          color={hitFlash ? '#ffffff' : '#262936'}
          roughness={0.35}
          metalness={0.75}
        />
      </mesh>
      <mesh ref={ringRef}>
        <torusGeometry args={[0.78, 0.06, 6, 16]} />
        <meshStandardMaterial
          color={hitFlash ? '#fff2cc' : '#ff6b2b'}
          emissive={hitFlash ? '#ffffff' : '#ff4d14'}
          emissiveIntensity={1.6}
          roughness={0.2}
        />
      </mesh>
      {/* Sensor eye facing -Z */}
      <mesh position={[0, 0.05, -0.45]}>
        <boxGeometry args={[0.24, 0.14, 0.12]} />
        <meshStandardMaterial
          color="#ffb703"
          emissive="#ff7b00"
          emissiveIntensity={2.0}
        />
      </mesh>
    </group>
  );
});

/**
 * Hostile Basalt Beetle Crawler — segmented stone-shelled quadruped
 * with glowing ember fissures. Authored facing -Z, bottom at y = 0.
 */
export const BasaltBeetle = forwardRef<
  THREE.Group,
  {key?: React.Key; phase?: number; hitFlash?: boolean}
>(function BasaltBeetle({phase = 0, hitFlash = false}, ref) {
  const legsRef = useRef<THREE.Group>(null);
  useFrame(({clock}) => {
    const t = clock.getElapsedTime() + phase;
    if (legsRef.current) {
      legsRef.current.rotation.z = Math.sin(t * 10) * 0.06;
    }
  });

  return (
    <group ref={ref}>
      {/* Armored basalt shell */}
      <mesh position={[0, 0.42, 0.04]} castShadow>
        <boxGeometry args={[0.76, 0.42, 0.92]} />
        <meshStandardMaterial
          color={hitFlash ? '#ffffff' : '#3a414e'}
          roughness={0.8}
          metalness={0.35}
        />
      </mesh>
      {/* Glowing magma fissure stripe */}
      <mesh position={[0, 0.64, 0.04]}>
        <boxGeometry args={[0.22, 0.06, 0.72]} />
        <meshStandardMaterial
          color="#ff9933"
          emissive="#ff4d00"
          emissiveIntensity={1.8}
        />
      </mesh>
      {/* Head + mandibles facing -Z */}
      <mesh position={[0, 0.36, -0.52]} castShadow>
        <boxGeometry args={[0.52, 0.3, 0.32]} />
        <meshStandardMaterial color={hitFlash ? '#ffffff' : '#2a2f3a'} roughness={0.75} />
      </mesh>
      <mesh position={[-0.16, 0.3, -0.72]}>
        <boxGeometry args={[0.1, 0.1, 0.22]} />
        <meshStandardMaterial color="#ff6b2b" emissive="#ff3b00" emissiveIntensity={1.2} />
      </mesh>
      <mesh position={[0.16, 0.3, -0.72]}>
        <boxGeometry args={[0.1, 0.1, 0.22]} />
        <meshStandardMaterial color="#ff6b2b" emissive="#ff3b00" emissiveIntensity={1.2} />
      </mesh>
      {/* Four stubby armored legs resting at y=0 */}
      <group ref={legsRef}>
        <mesh position={[-0.44, 0.14, -0.26]} castShadow>
          <boxGeometry args={[0.18, 0.28, 0.18]} />
          <meshStandardMaterial color="#2c313b" roughness={0.85} />
        </mesh>
        <mesh position={[0.44, 0.14, -0.26]} castShadow>
          <boxGeometry args={[0.18, 0.28, 0.18]} />
          <meshStandardMaterial color="#2c313b" roughness={0.85} />
        </mesh>
        <mesh position={[-0.44, 0.14, 0.28]} castShadow>
          <boxGeometry args={[0.18, 0.28, 0.18]} />
          <meshStandardMaterial color="#2c313b" roughness={0.85} />
        </mesh>
        <mesh position={[0.44, 0.14, 0.28]} castShadow>
          <boxGeometry args={[0.18, 0.28, 0.18]} />
          <meshStandardMaterial color="#2c313b" roughness={0.85} />
        </mesh>
      </group>
    </group>
  );
});

/**
 * Elevated Summit Beacon core + soaring azure guide beam visible across the canyon.
 */
export function BeaconShrine({
  position,
  chargedRatio,
  ignited,
}: {
  position: [number, number, number];
  chargedRatio: number;
  ignited: boolean;
}) {
  const coreRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    if (coreRef.current) {
      coreRef.current.rotation.y = t * (ignited ? 3.2 : 1.0 + chargedRatio * 1.4);
      coreRef.current.position.y = 1.2 + Math.sin(t * 2.4) * 0.16;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = -t * (ignited ? 2.8 : 0.8);
      ringRef.current.position.y = 1.2 + Math.sin(t * 2.4) * 0.16;
    }
  });

  const beamOpacity = ignited ? 0.55 : 0.18 + chargedRatio * 0.22;
  const beamRadius = ignited ? 0.62 : 0.28 + chargedRatio * 0.16;

  return (
    <group position={position}>
      {/* Spinning turquoise core crystal */}
      <mesh ref={coreRef} position={[0, 1.2, 0]}>
        <octahedronGeometry args={[0.48 + chargedRatio * 0.16, 0]} />
        <meshStandardMaterial
          color="#a5f3fc"
          emissive="#24e2d5"
          emissiveIntensity={ignited ? 3.0 : 1.4 + chargedRatio * 1.0}
          roughness={0.1}
        />
      </mesh>
      <mesh ref={ringRef} position={[0, 1.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.82, 0.05, 6, 20]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#24e2d5"
          emissiveIntensity={ignited ? 2.6 : 1.1}
        />
      </mesh>
      {/* Translucent vertical skyward guide beam */}
      <mesh position={[0, 18, 0]}>
        <cylinderGeometry args={[beamRadius, beamRadius * 1.2, 36, 10, 1, true]} />
        <meshBasicMaterial
          color={ignited ? '#a5f3fc' : '#24e2d5'}
          transparent
          opacity={beamOpacity}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <pointLight
        color="#24e2d5"
        intensity={ignited ? 60 : 24 + chargedRatio * 20}
        distance={22}
        decay={1.4}
        position={[0, 1.8, 0]}
        castShadow={false}
      />
    </group>
  );
}
