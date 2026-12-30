import {MusicTrack} from './utils/helper';

/** Visual theme palette and typography for Sunridge Frontier. */
export const THEME = {
  fontFamily: "'Space Grotesk', 'Rubik', system-ui, sans-serif",
  displayFont: "'Syne', 'Space Grotesk', system-ui, sans-serif",
  surface: '#1d1412',
  panel: '#281b17',
  border: '#a0522d',
  accent: '#24e2d5',
  warmAccent: '#f59e0b',
  danger: '#ef4444',
  textPrimary: '#fdf4e7',
  textMuted: '#d6b89a',
  borderRadius: '14px',
};

/** Total number of playable canyon sectors. */
export const TOTAL_LEVELS = 3;

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: 'Sunridge Frontier',
    type: 'string',
    label: 'Game Title',
    group: 'Game',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'Game',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'Game',
  },

  // --- Camera ---
  fov: {
    value: 72,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 50,
    max: 100,
    step: 2,
  },
  cameraX: {
    value: 0,
    type: 'number',
    label: 'Camera X',
    group: 'Camera',
  },
  cameraY: {
    value: 10,
    type: 'number',
    label: 'Camera Y',
    group: 'Camera',
  },
  cameraZ: {
    value: 14,
    type: 'number',
    label: 'Camera Z',
    group: 'Camera',
  },

  // --- Visuals & Lighting ---
  backgroundColor: {
    value: '#e2a973',
    type: 'color',
    label: 'Sky Horizon Color',
    group: 'Visuals',
  },
  primaryColor: {
    value: '#24e2d5',
    type: 'color',
    label: 'Beacon Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value: "'Space Grotesk', system-ui, sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },
  ambientColor: {
    value: '#ffd9b3',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 1.5,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 4,
    step: 0.1,
  },
  sunColor: {
    value: '#fff3d6',
    type: 'color',
    label: 'Sun Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 3.4,
    type: 'number',
    label: 'Sun Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 8,
    step: 0.1,
  },
  hemiSkyColor: {
    value: '#90c8f0',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#824d31',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 1.3,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0.2,
    max: 3,
    step: 0.1,
  },

  // --- Physics & Movement ---
  gravity: {
    value: -24.0,
    type: 'number',
    label: 'Gravity',
    group: 'Physics',
    min: -40,
    max: -8,
    step: 1,
  },
  playerSpeed: {
    value: 6.4,
    type: 'number',
    label: 'Walk Speed',
    group: 'Physics',
    min: 3,
    max: 12,
    step: 0.2,
  },
  jumpVelocity: {
    value: 8.6,
    type: 'number',
    label: 'Jump Strength',
    group: 'Physics',
    min: 5,
    max: 14,
    step: 0.2,
  },
  reachDistance: {
    value: 7.0,
    type: 'number',
    label: 'Excavate Reach',
    group: 'Physics',
    min: 4,
    max: 12,
    step: 0.5,
  },

  // --- Rules ---
  maxHealth: {
    value: 100,
    type: 'number',
    label: 'Max Integrity',
    group: 'Rules',
    min: 50,
    max: 200,
    step: 10,
  },
  dayCycleSeconds: {
    value: 95,
    type: 'number',
    label: 'Day-Dusk Cycle (s)',
    group: 'Rules',
    min: 40,
    max: 180,
    step: 5,
  },
  scorePerOre: {
    value: 150,
    type: 'number',
    label: 'Points per Sunstone',
    group: 'Rules',
    min: 50,
    max: 500,
    step: 25,
  },
  scorePerConstruct: {
    value: 120,
    type: 'number',
    label: 'Points per Construct',
    group: 'Rules',
    min: 50,
    max: 400,
    step: 10,
  },
  enemyAggroMultiplier: {
    value: 1.0,
    type: 'number',
    label: 'Enemy Threat Scale',
    group: 'Rules',
    min: 0.5,
    max: 1.8,
    step: 0.1,
  },

  // --- Controls (touch shaping) ---
  touchDeadZone: {
    value: 0.15,
    type: 'number',
    label: 'Touch Stick Dead Zone',
    group: 'CONTROLS',
  },
  touchSteerExpo: {
    value: 1.5,
    type: 'number',
    label: 'Touch Stick Curve',
    group: 'CONTROLS',
  },
  steerRate: {
    value: 14,
    type: 'number',
    label: 'Move Acceleration Rate',
    group: 'CONTROLS',
  },
  steerReturnRate: {
    value: 18,
    type: 'number',
    label: 'Move Stop Rate',
    group: 'CONTROLS',
  },
  lookSensitivity: {
    value: 0.0052,
    type: 'number',
    label: 'Look Sensitivity',
    group: 'CONTROLS',
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'System',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'System',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'System',
  },

  // --- Audio ---
  defaultMusicVolume: {
    value: 0.16,
    type: 'number',
    label: 'Default Music Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
  backgroundMusicUrl: {
    value:
      'https://storage.googleapis.com/assets-gen-playground/musiclibrary/meadow_morning.mp3',
    type: 'string',
    label: 'Background Music URL',
    group: 'Audio',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

/** Optional presets for the game. */
export const PRESETS = {};

/** Background music tracks available for the game to use. */
export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'meadow_morning',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/meadow_morning.mp3',
    description:
      'Cozy acoustic folk with guitar, ukulele and glockenspiel. Use this for farming, life sim or crafting games.',
  },
  {
    name: 'heroes_journey',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/heroes_journey.mp3',
    description:
      'Uplifting orchestral adventure with horns, flute and harp. Use this for fantasy, RPG or exploration games.',
  },
  {
    name: 'automated_dream',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/automated_dream.mp3',
    description:
      'An intellectually stimulating track with a concrete feel, but still peaceful. Good for puzzle games, especially ones focused on building or construction.',
  },
  {
    name: 'dusty_trail',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/dusty_trail.mp3',
    description:
      'Twangy western guitar, harmonica and whistle. Use this for western, cowboy or desert games.',
  },
];

/** Sector metadata for the 3 canyon regions. */
export interface SectorSpec {
  id: number;
  name: string;
  requiredSunstone: number;
  droneCount: number;
  beetleCount: number;
  yakCount: number;
  seed: number;
  accentColor: string;
  subtitle: string;
}

export const SECTORS: readonly SectorSpec[] = [
  {
    id: 1,
    name: 'Ochre Basin',
    requiredSunstone: 3,
    droneCount: 2,
    beetleCount: 2,
    yakCount: 4,
    seed: 104729,
    accentColor: '#24e2d5',
    subtitle: 'Carve the terraced basin and light the summit spire.',
  },
  {
    id: 2,
    name: 'Crimson Arches',
    requiredSunstone: 4,
    droneCount: 3,
    beetleCount: 3,
    yakCount: 4,
    seed: 229937,
    accentColor: '#38bdf8',
    subtitle: 'Bridge twin terracotta cliffs to charge the arch beacon.',
  },
  {
    id: 3,
    name: 'Twilight Citadel',
    requiredSunstone: 5,
    droneCount: 4,
    beetleCount: 4,
    yakCount: 3,
    seed: 481516,
    accentColor: '#2dd4bf',
    subtitle: 'Scale the obsidian mesa and ignite the final beacon.',
  },
];

/** Satchel voxel block definitions (IDs match voxel grid values). */
export const BLOCK = {
  AIR: 0,
  LIMESTONE: 1,
  TERRACOTTA: 2,
  CEDAR: 3,
  BASALT: 4,
  LANTERN: 5,
  SUNSTONE: 6,
  OCHRE: 7,
  FOLIAGE: 8,
  WATER: 9,
  BEACON_BASE: 10,
} as const;

export type BlockId = (typeof BLOCK)[keyof typeof BLOCK];

export interface SatchelSlotSpec {
  blockId: BlockId;
  name: string;
  shortName: string;
  swatch: string;
  border: string;
  emissive?: boolean;
  startCount: number;
}

export const SATCHEL_SLOTS: readonly SatchelSlotSpec[] = [
  {
    blockId: BLOCK.LIMESTONE,
    name: 'Limestone',
    shortName: 'Lime',
    swatch: '#dfd2bc',
    border: '#a8977a',
    startCount: 24,
  },
  {
    blockId: BLOCK.TERRACOTTA,
    name: 'Terracotta',
    shortName: 'Clay',
    swatch: '#c45b33',
    border: '#8c3718',
    startCount: 18,
  },
  {
    blockId: BLOCK.CEDAR,
    name: 'Cedar',
    shortName: 'Wood',
    swatch: '#8c5332',
    border: '#593018',
    startCount: 16,
  },
  {
    blockId: BLOCK.BASALT,
    name: 'Basalt',
    shortName: 'Rock',
    swatch: '#4a5260',
    border: '#2f3540',
    startCount: 12,
  },
  {
    blockId: BLOCK.LANTERN,
    name: 'Lantern',
    shortName: 'Lamp',
    swatch: '#ffb74d',
    border: '#f59e0b',
    emissive: true,
    startCount: 4,
  },
  {
    blockId: BLOCK.SUNSTONE,
    name: 'Sunstone',
    shortName: 'Ore',
    swatch: '#24e2d5',
    border: '#0d9488',
    emissive: true,
    startCount: 0,
  },
];
