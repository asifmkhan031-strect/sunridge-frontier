import * as THREE from 'three';
import {BLOCK, type BlockId, type SectorSpec} from './constants';
import type {VoxelHit} from './types';
import {createSeededRandom} from './utils';

export const WORLD_W = 36;
export const WORLD_H = 22;
export const WORLD_D = 36;
export const WORLD_HALF_W = WORLD_W / 2;
export const WORLD_HALF_D = WORLD_D / 2;

export const SOLID_BLOCK_IDS: readonly BlockId[] = [
  BLOCK.LIMESTONE,
  BLOCK.TERRACOTTA,
  BLOCK.CEDAR,
  BLOCK.BASALT,
  BLOCK.LANTERN,
  BLOCK.SUNSTONE,
  BLOCK.OCHRE,
  BLOCK.FOLIAGE,
  BLOCK.BEACON_BASE,
];

export const BLOCK_NAMES: Record<number, string> = {
  [BLOCK.AIR]: 'Air',
  [BLOCK.LIMESTONE]: 'Limestone',
  [BLOCK.TERRACOTTA]: 'Terracotta',
  [BLOCK.CEDAR]: 'Cedar Timber',
  [BLOCK.BASALT]: 'Basalt',
  [BLOCK.LANTERN]: 'Brass Lantern',
  [BLOCK.SUNSTONE]: 'Sunstone Ore',
  [BLOCK.OCHRE]: 'Ochre Turf',
  [BLOCK.FOLIAGE]: 'Autumn Cedar',
  [BLOCK.WATER]: 'Oasis Water',
  [BLOCK.BEACON_BASE]: 'Beacon Stone',
};

export const BLOCK_CHIP_COLORS: Record<number, string> = {
  [BLOCK.LIMESTONE]: '#dfd2bc',
  [BLOCK.TERRACOTTA]: '#c45b33',
  [BLOCK.CEDAR]: '#8c5332',
  [BLOCK.BASALT]: '#4a5260',
  [BLOCK.LANTERN]: '#ffbf5e',
  [BLOCK.SUNSTONE]: '#24e2d5',
  [BLOCK.OCHRE]: '#d89b48',
  [BLOCK.FOLIAGE]: '#c83f22',
  [BLOCK.WATER]: '#2ca3b8',
  [BLOCK.BEACON_BASE]: '#6e7b8e',
};

export function isSolid(id: number): boolean {
  return id !== BLOCK.AIR && id !== BLOCK.WATER;
}

export function isBreakable(id: number): boolean {
  return id !== BLOCK.AIR && id !== BLOCK.WATER && id !== BLOCK.BEACON_BASE;
}

export function isOpaque(id: number): boolean {
  return id !== BLOCK.AIR && id !== BLOCK.WATER;
}

/** 2D value noise with FBM built cleanly from a seeded PRNG. */
function makeNoise2D(seed: number) {
  const rng = createSeededRandom(seed);
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a: number, b: number, t: number) => a + t * (b - a);
  const grad = (h: number, x: number, y: number) =>
    (h & 1 ? x : -x) + (h & 2 ? y : -y);

  const noise2 = (x: number, y: number) => {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);
    const A = perm[X] + Y;
    const B = perm[X + 1] + Y;
    return lerp(
      lerp(grad(perm[A], xf, yf), grad(perm[B], xf - 1, yf), u),
      lerp(grad(perm[A + 1], xf, yf - 1), grad(perm[B + 1], xf - 1, yf - 1), u),
      v,
    );
  };

  return (x: number, y: number, octaves = 3) => {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise2(x * freq, y * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  };
}

/** Represents the mutable 3D voxel canyon grid and key landmarks. */
export class VoxelWorld {
  readonly data: Uint8Array;
  readonly beaconPos: {x: number; y: number; z: number};
  readonly spawnPos: {x: number; y: number; z: number};
  readonly oreSpots: Array<{x: number; y: number; z: number}>;
  readonly sectorId: number;

  constructor(sector: SectorSpec) {
    this.data = new Uint8Array(WORLD_W * WORLD_H * WORLD_D);
    this.sectorId = sector.id;
    this.oreSpots = [];
    const {beaconPos, spawnPos} = this.generate(sector);
    this.beaconPos = beaconPos;
    this.spawnPos = spawnPos;
  }

  private idx(gx: number, gy: number, gz: number): number {
    return (gy * WORLD_D + gz) * WORLD_W + gx;
  }

  inBounds(wx: number, wy: number, wz: number): boolean {
    const gx = Math.floor(wx) + WORLD_HALF_W;
    const gy = Math.floor(wy);
    const gz = Math.floor(wz) + WORLD_HALF_D;
    return gx >= 0 && gx < WORLD_W && gy >= 0 && gy < WORLD_H && gz >= 0 && gz < WORLD_D;
  }

  get(wx: number, wy: number, wz: number): BlockId {
    const gx = Math.floor(wx) + WORLD_HALF_W;
    const gy = Math.floor(wy);
    const gz = Math.floor(wz) + WORLD_HALF_D;
    if (gx < 0 || gx >= WORLD_W || gy < 0 || gy >= WORLD_H || gz < 0 || gz >= WORLD_D) {
      return BLOCK.AIR;
    }
    return this.data[this.idx(gx, gy, gz)] as BlockId;
  }

  set(wx: number, wy: number, wz: number, id: BlockId): boolean {
    const gx = Math.floor(wx) + WORLD_HALF_W;
    const gy = Math.floor(wy);
    const gz = Math.floor(wz) + WORLD_HALF_D;
    if (gx < 0 || gx >= WORLD_W || gy < 0 || gy >= WORLD_H || gz < 0 || gz >= WORLD_D) {
      return false;
    }
    this.data[this.idx(gx, gy, gz)] = id;
    return true;
  }

  getSurfaceY(wx: number, wz: number): number {
    for (let y = WORLD_H - 1; y >= 0; y--) {
      const b = this.get(wx, y, wz);
      if (isSolid(b)) return y + 1;
    }
    return 1;
  }

  private placeTree(wx: number, wy: number, wz: number, rng: () => number) {
    const trunkH = 3 + Math.floor(rng() * 2);
    for (let dy = 0; dy < trunkH; dy++) {
      this.set(wx, wy + dy, wz, BLOCK.CEDAR);
    }
    const topY = wy + trunkH;
    // Layered autumn crimson cedar crown
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (Math.abs(dx) + Math.abs(dz) <= 3 && !(dx === 0 && dz === 0)) {
          if (this.get(wx + dx, topY - 1, wz + dz) === BLOCK.AIR) {
            this.set(wx + dx, topY - 1, wz + dz, BLOCK.FOLIAGE);
          }
        }
      }
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (Math.abs(dx) + Math.abs(dz) <= 2) {
          this.set(wx + dx, topY, wz + dz, BLOCK.FOLIAGE);
        }
      }
    }
    this.set(wx, topY + 1, wz, BLOCK.FOLIAGE);
  }

  private generate(sector: SectorSpec) {
    const rng = createSeededRandom(sector.seed);
    const fbm = makeNoise2D(sector.seed + 17);
    const waterLevel = 3;

    // Beacon sits on an elevated northern mesa terrace (-Z)
    const beaconX = 0;
    const beaconZ = -11;
    const spawnX = 0;
    const spawnZ = 10;

    // Build terraced mesa heightfield
    for (let gz = 0; gz < WORLD_D; gz++) {
      const wz = gz - WORLD_HALF_D;
      for (let gx = 0; gx < WORLD_W; gx++) {
        const wx = gx - WORLD_HALF_W;
        const distCenter = Math.hypot(wx, wz);
        const edgeDist = Math.max(Math.abs(wx) / WORLD_HALF_W, Math.abs(wz) / WORLD_HALF_D);
        const n = fbm(wx * 0.085, wz * 0.085, 3);
        const detail = fbm(wx * 0.22 + 12, wz * 0.22 - 7, 2);

        // Base elevation creates terraced sunlit mesas with a central oasis valley
        let h = 4 + Math.floor((n + 0.5) * 4.5 + detail * 1.4);

        // Sculpt canyon rim walls along the outer border for dramatic framing
        if (edgeDist > 0.78) {
          const rimBoost = (edgeDist - 0.78) / 0.22;
          h += Math.floor(rimBoost * rimBoost * (sector.id === 3 ? 8 : 6));
        }

        // Shallow turquoise oasis basin slightly off-center
        const oasisDist = Math.hypot(wx - 4.5, wz - 0.5);
        if (oasisDist < 4.8 && sector.id !== 3) {
          h = Math.min(h, waterLevel - 1);
        } else if (oasisDist < 6.2 && sector.id === 3) {
          h = Math.min(h, waterLevel - 1);
        }

        // Flatten a welcoming spawn terrace around south (+Z)
        const dSpawn = Math.hypot(wx - spawnX, wz - spawnZ);
        if (dSpawn < 4.5) {
          h = Math.round(h * 0.2 + 5 * 0.8);
        }

        // Elevate the Summit Beacon plateau on the north (-Z)
        const dBeacon = Math.hypot(wx - beaconX, wz - beaconZ);
        const targetBeaconH = sector.id === 1 ? 8 : sector.id === 2 ? 10 : 12;
        if (dBeacon < 4.2) {
          h = targetBeaconH;
        } else if (dBeacon < 7.2) {
          const t = 1 - (dBeacon - 4.2) / 3.0;
          h = Math.round(h * (1 - t) + targetBeaconH * t);
        }

        // Sector 2 twin ravine cut between spawn and beacon (invites building!)
        if (sector.id === 2 && wz > -5 && wz < 2 && Math.abs(wx) < 12) {
          h = Math.min(h, 2);
        }
        // Sector 3 deep moat around central citadel
        if (sector.id === 3 && dBeacon > 4.3 && dBeacon < 7.6) {
          h = Math.min(h, 2);
        }

        // Keep safe height bounds
        h = Math.max(1, Math.min(WORLD_H - 5, h));

        for (let y = 0; y < h; y++) {
          let block: BlockId = BLOCK.BASALT;
          if (y === 0) {
            block = BLOCK.BASALT;
          } else if (y === h - 1) {
            if (h <= waterLevel) {
              block = BLOCK.LIMESTONE;
            } else if (sector.id === 3 && y >= 10) {
              block = BLOCK.BASALT;
            } else {
              block = BLOCK.OCHRE;
            }
          } else if (y >= h - 3) {
            block = (y + Math.floor(distCenter * 0.35)) % 2 === 0 ? BLOCK.TERRACOTTA : BLOCK.LIMESTONE;
          } else {
            block = y % 3 === 0 ? BLOCK.TERRACOTTA : BLOCK.BASALT;
          }
          this.data[this.idx(gx, y, gz)] = block;
        }

        // Fill oasis water
        if (h < waterLevel) {
          for (let y = h; y < waterLevel; y++) {
            this.data[this.idx(gx, y, gz)] = BLOCK.WATER;
          }
        }
      }
    }

    // Add a scenic terracotta arch in Sector 2
    if (sector.id === 2) {
      for (let x = -5; x <= 5; x++) {
        const archY = Math.round(9 + Math.cos((x / 5) * (Math.PI / 2)) * 4);
        for (let dz = -1; dz <= 1; dz++) {
          this.set(x, archY, -2 + dz, BLOCK.TERRACOTTA);
          this.set(x, archY - 1, -2 + dz, BLOCK.LIMESTONE);
        }
      }
    }

    // Add a stepped stone staircase hint in Sector 1 toward the beacon
    if (sector.id === 1) {
      for (let z = 3; z >= -7; z--) {
        const baseY = this.getSurfaceY(0, z);
        const stepY = Math.min(8, Math.max(5, Math.round(5 + ((3 - z) / 10) * 3)));
        for (let x = -1; x <= 1; x++) {
          if (stepY > baseY) {
            for (let y = baseY; y < stepY; y++) {
              this.set(x, y, z, BLOCK.LIMESTONE);
            }
          }
        }
      }
    }

    // Build stepped Summit Beacon shrine platform (indestructible base blocks)
    const shrineY = this.getSurfaceY(beaconX, beaconZ);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        this.set(beaconX + dx, shrineY - 1, beaconZ + dz, BLOCK.BEACON_BASE);
        // Clear headroom above shrine
        for (let dy = 0; dy < 5; dy++) {
          this.set(beaconX + dx, shrineY + dy, beaconZ + dz, BLOCK.AIR);
        }
      }
    }
    // Central pedestal pillar
    this.set(beaconX, shrineY, beaconZ, BLOCK.BEACON_BASE);
    // Four corner lanterns framing the shrine
    this.set(beaconX - 2, shrineY, beaconZ - 2, BLOCK.LANTERN);
    this.set(beaconX + 2, shrineY, beaconZ - 2, BLOCK.LANTERN);
    this.set(beaconX - 2, shrineY, beaconZ + 2, BLOCK.LANTERN);
    this.set(beaconX + 2, shrineY, beaconZ + 2, BLOCK.LANTERN);

    // Place a welcoming camp lantern near spawn
    const spawnSurfaceY = this.getSurfaceY(spawnX, spawnZ);
    this.set(spawnX - 2, spawnSurfaceY, spawnZ - 1, BLOCK.CEDAR);
    this.set(spawnX - 2, spawnSurfaceY + 1, spawnZ - 1, BLOCK.LANTERN);

    // Guarantee accessible glowing Sunstone Ore veins on cliffs and near paths
    const minVeins = sector.requiredSunstone + 5;
    let placedVeins = 0;
    let attempts = 0;
    while (placedVeins < minVeins && attempts < 240) {
      attempts++;
      const wx = Math.floor((rng() - 0.5) * (WORLD_W - 10));
      const wz = Math.floor((rng() - 0.5) * (WORLD_D - 10));
      if (Math.hypot(wx - beaconX, wz - beaconZ) < 5) continue;
      if (Math.hypot(wx - spawnX, wz - spawnZ) < 4) continue;
      const sy = this.getSurfaceY(wx, wz);
      if (sy <= waterLevel) continue;
      if (this.get(wx, sy - 1, wz) === BLOCK.BEACON_BASE) continue;

      // Place a gleaming Sunstone crystal cluster popping clearly from the rock
      this.set(wx, sy, wz, BLOCK.SUNSTONE);
      if (rng() > 0.35 && sy > 2) {
        this.set(wx + (rng() > 0.5 ? 1 : -1), sy - 1, wz, BLOCK.SUNSTONE);
      }
      this.oreSpots.push({x: wx + 0.5, y: sy + 0.5, z: wz + 0.5});
      placedVeins++;
    }

    // Place one easy introductory Sunstone vein right in sightline from spawn!
    const introX = 3;
    const introZ = 5;
    const introY = this.getSurfaceY(introX, introZ);
    this.set(introX, introY, introZ, BLOCK.SUNSTONE);
    this.set(introX, introY - 1, introZ, BLOCK.BASALT);
    this.oreSpots.push({x: introX + 0.5, y: introY + 0.5, z: introZ + 0.5});

    // Scatter autumn crimson cedar trees along sunlit terraces
    let treesPlaced = 0;
    for (let i = 0; i < 160 && treesPlaced < 16; i++) {
      const wx = Math.floor((rng() - 0.5) * (WORLD_W - 8));
      const wz = Math.floor((rng() - 0.5) * (WORLD_D - 8));
      if (Math.hypot(wx - beaconX, wz - beaconZ) < 5.5) continue;
      if (Math.hypot(wx - spawnX, wz - spawnZ) < 4.5) continue;
      const sy = this.getSurfaceY(wx, wz);
      if (sy <= waterLevel || sy >= WORLD_H - 6) continue;
      const top = this.get(wx, sy - 1, wz);
      if (top !== BLOCK.OCHRE && top !== BLOCK.LIMESTONE) continue;
      if (this.get(wx, sy, wz) !== BLOCK.AIR) continue;
      this.placeTree(wx, sy, wz, rng);
      treesPlaced++;
    }

    return {
      beaconPos: {x: beaconX + 0.5, y: shrineY + 1, z: beaconZ + 0.5},
      spawnPos: {x: spawnX + 0.5, y: spawnSurfaceY + 0.05, z: spawnZ + 0.5},
    };
  }
}

/**
 * Generates crisp procedural CanvasTextures for each voxel material
 * (zero external image files; authentic low-poly voxel grit & strata bands).
 */
export function createVoxelMaterials(): Record<number, THREE.MeshStandardMaterial> {
  const makeTex = (
    draw: (ctx: CanvasRenderingContext2D, s: number) => void,
    pixelated = true,
  ) => {
    const s = 64;
    const canvas = document.createElement('canvas');
    canvas.width = s;
    canvas.height = s;
    const ctx = canvas.getContext('2d')!;
    draw(ctx, s);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (pixelated) {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestMipmapLinearFilter;
    }
    tex.needsUpdate = true;
    return tex;
  };

  const addNoise = (
    ctx: CanvasRenderingContext2D,
    s: number,
    rng: () => number,
    palette: string[],
    count: number,
    size = 4,
  ) => {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      const x = Math.floor((rng() * s) / size) * size;
      const y = Math.floor((rng() * s) / size) * size;
      ctx.fillRect(x, y, size, size);
    }
  };

  const addBorder = (ctx: CanvasRenderingContext2D, s: number, rgba: string) => {
    ctx.strokeStyle = rgba;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, s - 4, s - 4);
  };

  const rng = createSeededRandom(9001);

  const limestoneTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#ddd0ba';
    ctx.fillRect(0, 0, s, s);
    addNoise(ctx, s, rng, ['#e8dcc8', '#cfc0a6', '#c5b498', '#ede3d1'], 220, 4);
    ctx.fillStyle = 'rgba(130, 108, 78, 0.25)';
    ctx.fillRect(0, 20, s, 4);
    ctx.fillRect(0, 46, s, 4);
    addBorder(ctx, s, 'rgba(120, 100, 72, 0.22)');
  });

  const terracottaTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#c45b33';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#b14b26';
    ctx.fillRect(0, 12, s, 12);
    ctx.fillStyle = '#d46c3e';
    ctx.fillRect(0, 34, s, 10);
    ctx.fillStyle = '#9c3e1d';
    ctx.fillRect(0, 52, s, 12);
    addNoise(ctx, s, rng, ['#d97b4c', '#9c3d1e', '#c96238'], 180, 4);
    addBorder(ctx, s, 'rgba(82, 28, 12, 0.25)');
  });

  const cedarTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#8b5130';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? '#7b4527' : '#9c5d38';
      ctx.fillRect(x, 0, 6, s);
    }
    addNoise(ctx, s, rng, ['#68381e', '#a96a43'], 90, 4);
    ctx.strokeStyle = 'rgba(54, 24, 10, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, s - 2, s - 2);
  });

  const basaltTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#474f5d';
    ctx.fillRect(0, 0, s, s);
    addNoise(ctx, s, rng, ['#555e6e', '#39404c', '#616b7c', '#2e333e'], 260, 4);
    ctx.strokeStyle = 'rgba(20, 24, 32, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 32);
    ctx.lineTo(s, 32);
    ctx.moveTo(32, 0);
    ctx.lineTo(32, 32);
    ctx.stroke();
    addBorder(ctx, s, 'rgba(24, 28, 36, 0.35)');
  });

  const lanternTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#ffb84d';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#fff0b3';
    ctx.fillRect(10, 10, s - 20, s - 20);
    ctx.strokeStyle = '#6b4220';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, s - 8, s - 8);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(s / 2, 0);
    ctx.lineTo(s / 2, s);
    ctx.moveTo(0, s / 2);
    ctx.lineTo(s, s / 2);
    ctx.stroke();
  });

  const sunstoneTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#384654';
    ctx.fillRect(0, 0, s, s);
    addNoise(ctx, s, rng, ['#475769', '#2b3642'], 150, 4);
    // Glowing turquoise crystalline veins
    ctx.fillStyle = '#24e2d5';
    ctx.fillRect(10, 10, 18, 16);
    ctx.fillRect(36, 18, 16, 20);
    ctx.fillRect(14, 38, 22, 16);
    ctx.fillStyle = '#a5f3fc';
    ctx.fillRect(14, 14, 8, 8);
    ctx.fillRect(40, 24, 8, 8);
    ctx.fillRect(20, 42, 10, 8);
    addBorder(ctx, s, 'rgba(13, 148, 136, 0.45)');
  });

  const ochreTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#d69c47';
    ctx.fillRect(0, 0, s, s);
    addNoise(ctx, s, rng, ['#e2af5c', '#c38735', '#cfa04c', '#be8e3e'], 260, 4);
    addBorder(ctx, s, 'rgba(122, 74, 22, 0.22)');
  });

  const foliageTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#c43b22';
    ctx.fillRect(0, 0, s, s);
    addNoise(ctx, s, rng, ['#e06a2c', '#9e2716', '#ef8c35', '#b5311c'], 320, 4);
    addBorder(ctx, s, 'rgba(92, 18, 10, 0.25)');
  });

  const beaconBaseTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#536073';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#24e2d5';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, s - 20, s - 20);
    addNoise(ctx, s, rng, ['#66758c', '#424d5c'], 120, 4);
    addBorder(ctx, s, 'rgba(18, 28, 38, 0.45)');
  });

  const waterTex = makeTex((ctx, s) => {
    ctx.fillStyle = '#2ea7be';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(186, 245, 255, 0.35)';
    ctx.fillRect(6, 14, 22, 4);
    ctx.fillRect(32, 34, 24, 4);
    ctx.fillRect(14, 50, 18, 4);
  });

  return {
    [BLOCK.LIMESTONE]: new THREE.MeshStandardMaterial({
      map: limestoneTex,
      roughness: 0.9,
      metalness: 0.02,
      vertexColors: true,
    }),
    [BLOCK.TERRACOTTA]: new THREE.MeshStandardMaterial({
      map: terracottaTex,
      roughness: 0.88,
      metalness: 0.03,
      vertexColors: true,
    }),
    [BLOCK.CEDAR]: new THREE.MeshStandardMaterial({
      map: cedarTex,
      roughness: 0.85,
      metalness: 0.02,
      vertexColors: true,
    }),
    [BLOCK.BASALT]: new THREE.MeshStandardMaterial({
      map: basaltTex,
      roughness: 0.84,
      metalness: 0.08,
      vertexColors: true,
    }),
    [BLOCK.LANTERN]: new THREE.MeshStandardMaterial({
      map: lanternTex,
      emissive: new THREE.Color('#ffaa33'),
      emissiveIntensity: 1.45,
      roughness: 0.35,
      vertexColors: true,
    }),
    [BLOCK.SUNSTONE]: new THREE.MeshStandardMaterial({
      map: sunstoneTex,
      emissive: new THREE.Color('#14d8cb'),
      emissiveIntensity: 1.15,
      roughness: 0.3,
      metalness: 0.25,
      vertexColors: true,
    }),
    [BLOCK.OCHRE]: new THREE.MeshStandardMaterial({
      map: ochreTex,
      roughness: 0.92,
      metalness: 0.02,
      vertexColors: true,
    }),
    [BLOCK.FOLIAGE]: new THREE.MeshStandardMaterial({
      map: foliageTex,
      roughness: 0.82,
      metalness: 0.0,
      vertexColors: true,
    }),
    [BLOCK.BEACON_BASE]: new THREE.MeshStandardMaterial({
      map: beaconBaseTex,
      emissive: new THREE.Color('#0ea5a0'),
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.35,
      vertexColors: true,
    }),
    [BLOCK.WATER]: new THREE.MeshStandardMaterial({
      map: waterTex,
      color: '#46c6d9',
      roughness: 0.18,
      metalness: 0.12,
      transparent: true,
      opacity: 0.72,
      vertexColors: true,
    }),
  };
}

interface FaceDef {
  dir: [number, number, number];
  /** Four CCW vertices seen from outside the face. */
  corners: Array<[number, number, number]>;
  uvs: Array<[number, number]>;
  /** Ambient occlusion tangent axes. */
  shade: number;
}

const FACES: readonly FaceDef[] = [
  // +X (right)
  {
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.9,
  },
  // -X (left)
  {
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.85,
  },
  // +Y (top)
  {
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 1.0,
  },
  // -Y (bottom)
  {
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.68,
  },
  // +Z (front/south)
  {
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.94,
  },
  // -Z (back/north)
  {
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.82,
  },
];

function computeCornerAO(
  world: VoxelWorld,
  wx: number,
  wy: number,
  wz: number,
  dir: [number, number, number],
  corner: [number, number, number],
): number {
  const [nx, ny, nz] = dir;
  const cx = corner[0] === 1 ? 1 : -1;
  const cy = corner[1] === 1 ? 1 : -1;
  const cz = corner[2] === 1 ? 1 : -1;

  let s1 = 0;
  let s2 = 0;
  let c = 0;
  if (nx !== 0) {
    s1 = isOpaque(world.get(wx + nx, wy + cy, wz)) ? 1 : 0;
    s2 = isOpaque(world.get(wx + nx, wy, wz + cz)) ? 1 : 0;
    c = isOpaque(world.get(wx + nx, wy + cy, wz + cz)) ? 1 : 0;
  } else if (ny !== 0) {
    s1 = isOpaque(world.get(wx + cx, wy + ny, wz)) ? 1 : 0;
    s2 = isOpaque(world.get(wx, wy + ny, wz + cz)) ? 1 : 0;
    c = isOpaque(world.get(wx + cx, wy + ny, wz + cz)) ? 1 : 0;
  } else {
    s1 = isOpaque(world.get(wx + cx, wy, wz + nz)) ? 1 : 0;
    s2 = isOpaque(world.get(wx, wy + cy, wz + nz)) ? 1 : 0;
    c = isOpaque(world.get(wx + cx, wy + cy, wz + nz)) ? 1 : 0;
  }
  const occ = s1 && s2 ? 3 : s1 + s2 + c;
  return 1.0 - occ * 0.14;
}

/**
 * Builds face-culled BufferGeometries grouped by BlockId, including baked
 * per-vertex ambient occlusion so terraces and block seams look crisp and deep.
 */
export function buildVoxelGeometries(
  world: VoxelWorld,
): Record<number, THREE.BufferGeometry> {
  const buckets = new Map<
    number,
    {pos: number[]; norm: number[]; uv: number[]; col: number[]; idx: number[]}
  >();

  const ensure = (id: number) => {
    let b = buckets.get(id);
    if (!b) {
      b = {pos: [], norm: [], uv: [], col: [], idx: []};
      buckets.set(id, b);
    }
    return b;
  };

  for (let gy = 0; gy < WORLD_H; gy++) {
    for (let gz = 0; gz < WORLD_D; gz++) {
      const wz = gz - WORLD_HALF_D;
      for (let gx = 0; gx < WORLD_W; gx++) {
        const wx = gx - WORLD_HALF_W;
        const id = world.get(wx, gy, wz);
        if (id === BLOCK.AIR) continue;

        const isWater = id === BLOCK.WATER;
        const bucket = ensure(id);

        for (let f = 0; f < FACES.length; f++) {
          const face = FACES[f];
          const [dx, dy, dz] = face.dir;
          const neighbor = world.get(wx + dx, gy + dy, wz + dz);

          if (isWater) {
            if (neighbor === BLOCK.WATER || isOpaque(neighbor)) continue;
            // Water only renders top surface clearly for clean reflection
            if (dy !== 1) continue;
          } else {
            if (isOpaque(neighbor)) continue;
          }

          const baseVertex = bucket.pos.length / 3;
          const aoValues: number[] = [];

          for (let ci = 0; ci < 4; ci++) {
            const c = face.corners[ci];
            const vy = isWater && c[1] === 1 ? gy + 0.84 : gy + c[1];
            bucket.pos.push(wx + c[0], vy, wz + c[2]);
            bucket.norm.push(dx, dy, dz);
            bucket.uv.push(face.uvs[ci][0], face.uvs[ci][1]);

            const ao =
              isWater || id === BLOCK.LANTERN || id === BLOCK.SUNSTONE
                ? 1.0
                : computeCornerAO(world, wx, gy, wz, face.dir, c);
            aoValues.push(ao);
            const bright = face.shade * ao;
            bucket.col.push(bright, bright, bright);
          }

          // Flip quad diagonal when AO demands smoother interpolation
          if (aoValues[0] + aoValues[2] > aoValues[1] + aoValues[3]) {
            bucket.idx.push(
              baseVertex,
              baseVertex + 1,
              baseVertex + 2,
              baseVertex,
              baseVertex + 2,
              baseVertex + 3,
            );
          } else {
            bucket.idx.push(
              baseVertex + 1,
              baseVertex + 2,
              baseVertex + 3,
              baseVertex + 1,
              baseVertex + 3,
              baseVertex,
            );
          }
        }
      }
    }
  }

  const out: Record<number, THREE.BufferGeometry> = {};
  buckets.forEach((b, id) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    geo.setIndex(b.idx);
    geo.computeBoundingSphere();
    out[id] = geo;
  });
  return out;
}

/**
 * Fast Amanatides-Woo 3D DDA raycast against the voxel world.
 * Returns exact hit voxel, face normal, and adjacent placement voxel.
 */
export function raycastVoxels(
  world: VoxelWorld,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
): VoxelHit | null {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dir.z) : Infinity;

  let tMaxX =
    stepX > 0
      ? (x + 1 - origin.x) * tDeltaX
      : stepX < 0
        ? (origin.x - x) * tDeltaX
        : Infinity;
  let tMaxY =
    stepY > 0
      ? (y + 1 - origin.y) * tDeltaY
      : stepY < 0
        ? (origin.y - y) * tDeltaY
        : Infinity;
  let tMaxZ =
    stepZ > 0
      ? (z + 1 - origin.z) * tDeltaZ
      : stepZ < 0
        ? (origin.z - z) * tDeltaZ
        : Infinity;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let dist = 0;

  for (let i = 0; i < 48; i++) {
    if (dist > maxDist) return null;
    const blockId = world.get(x, y, z);
    if (isSolid(blockId)) {
      return {
        x,
        y,
        z,
        nx,
        ny,
        nz,
        px: x + nx,
        py: y + ny,
        pz: z + nz,
        blockId,
        dist,
      };
    }
    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        x += stepX;
        dist = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else {
        z += stepZ;
        dist = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    } else {
      if (tMaxY < tMaxZ) {
        y += stepY;
        dist = tMaxY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        dist = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    }
  }
  return null;
}

/** Tests whether an axis-aligned box overlaps any solid voxel. */
export function boxOverlapsSolid(
  world: VoxelWorld,
  cx: number,
  cy: number,
  cz: number,
  halfW: number,
  height: number,
): boolean {
  const minX = Math.floor(cx - halfW);
  const maxX = Math.floor(cx + halfW);
  const minY = Math.floor(cy + 0.001);
  const maxY = Math.floor(cy + height - 0.001);
  const minZ = Math.floor(cz - halfW);
  const maxZ = Math.floor(cz + halfW);
  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (isSolid(world.get(x, y, z))) return true;
      }
    }
  }
  return false;
}
