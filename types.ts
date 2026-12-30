// tslint:disable
/* eslint-disable */
import type {BlockId} from './constants';

/** 3D Vector. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 3D Position as a tuple. */
export type Position3D = [number, number, number];

/** Represents an object in the 3D scene. */
export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

/** Represents a particle in a particle system. */
export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

/** Result of a 3D DDA raycast against the voxel world. */
export interface VoxelHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  px: number;
  py: number;
  pz: number;
  blockId: BlockId;
  dist: number;
}

/** Hostile construct archetype. */
export type ConstructKind = 'drone' | 'beetle';

/** Snapshot of gameplay HUD values emitted throttled from Game -> App. */
export interface HudSnapshot {
  health: number;
  maxHealth: number;
  sunstoneCharged: number;
  sunstoneRequired: number;
  sectorName: string;
  phaseLabel: 'Day' | 'Dusk' | 'Night' | 'Dawn';
  dayProgress: number;
  selectedSlot: number;
  inventory: number[];
  cameraMode: 'first' | 'third';
  targetLabel: string;
  canDepositBeacon: boolean;
  blocksBroken: number;
  blocksPlaced: number;
  constructsCleared: number;
  statusBanner: string;
}

/** Discrete touch control state shared between TouchControls and Game. */
export interface TouchState {
  stickX: number;
  stickY: number;
  stickActive: boolean;
  held: Record<string, boolean>;
  taps: Record<string, number>;
  usingTouch: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
}

/** Control command bridge from UI (e.g. satchel clicks) into Game. */
export interface GameBridge {
  selectSlot: (slotIndex: number) => void;
  toggleCameraMode: () => void;
}
