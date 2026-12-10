import {
  HangarChassisId,
  HangarFinishId,
  HangarTrailId,
  PlayerLoadout3D,
  PlayerProfile,
} from '../types';

export interface HangarChassisOption {
  id: HangarChassisId;
  name: string;
  tagline: string;
  priceCoins: number;
  unlockKey: string;
}

export interface HangarFinishOption {
  id: HangarFinishId;
  name: string;
  tagline: string;
  priceCoins: number;
  unlockKey: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  emissiveIntensity: number;
}

export interface HangarTrailOption {
  id: HangarTrailId;
  name: string;
  tagline: string;
  priceCoins: number;
  unlockKey: string;
  hex: string;
  secondaryHex: string;
}

export const HANGAR_CHASSIS_CATALOG: HangarChassisOption[] = [
  {
    id: 'interceptor',
    name: 'Valkyrie Interceptor',
    tagline: 'Starfighter sayap delta dengan dua mesin ion kembar',
    priceCoins: 0,
    unlockKey: 'hangar_chassis_interceptor',
  },
  {
    id: 'hypercar',
    name: 'Apex GT Hypercar',
    tagline: 'Supercar aerodinamis sayap GT untuk arena balap 3D',
    priceCoins: 250,
    unlockKey: 'hangar_chassis_hypercar',
  },
  {
    id: 'vanguard-mech',
    name: 'Vanguard Titan Mech',
    tagline: 'Exosuit tempur berlapis armor berat dan pedang plasma',
    priceCoins: 450,
    unlockKey: 'hangar_chassis_vanguard-mech',
  },
];

export const HANGAR_FINISH_CATALOG: HangarFinishOption[] = [
  {
    id: 'anodized-carbon',
    name: 'Anodized Carbon',
    tagline: 'Logam satin anodized dengan kilau lembut presisi tinggi',
    priceCoins: 0,
    unlockKey: 'hangar_finish_anodized-carbon',
    metalness: 0.72,
    roughness: 0.34,
    clearcoat: 0.45,
    clearcoatRoughness: 0.25,
    emissiveIntensity: 0.25,
  },
  {
    id: 'matte-stealth',
    name: 'Matte Stealth',
    tagline: 'Lapisan taktis anti-pantul bertekstur keramik gelap',
    priceCoins: 150,
    unlockKey: 'hangar_finish_matte-stealth',
    metalness: 0.25,
    roughness: 0.78,
    clearcoat: 0.08,
    clearcoatRoughness: 0.65,
    emissiveIntensity: 0.15,
  },
  {
    id: 'chrome-mirror',
    name: 'Liquid Chrome',
    tagline: 'Pantulan cermin logam murni bergaya showroom flagship',
    priceCoins: 300,
    unlockKey: 'hangar_finish_chrome-mirror',
    metalness: 0.96,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    emissiveIntensity: 0.2,
  },
  {
    id: 'brushed-gold',
    name: 'Brushed Sovereign Gold',
    tagline: 'Paduan titanium emas mewah dengan refleksi hangat',
    priceCoins: 420,
    unlockKey: 'hangar_finish_brushed-gold',
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.8,
    clearcoatRoughness: 0.16,
    emissiveIntensity: 0.3,
  },
  {
    id: 'prism-glass',
    name: 'Quantum Prism Coat',
    tagline: 'Lapisan clearcoat kristalin reflektif dengan pendaran inti',
    priceCoins: 520,
    unlockKey: 'hangar_finish_prism-glass',
    metalness: 0.55,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    emissiveIntensity: 0.55,
  },
];

export const HANGAR_TRAIL_CATALOG: HangarTrailOption[] = [
  {
    id: 'cyan-ion',
    name: 'Cyan Ion Stream',
    tagline: 'Jejak plasma biru elektrik standar ZIGAME',
    priceCoins: 0,
    unlockKey: 'hangar_trail_cyan-ion',
    hex: '#22d3ee',
    secondaryHex: '#0284c7',
  },
  {
    id: 'solar-flare',
    name: 'Solar Flare Gold',
    tagline: 'Percikan korona surya hangat berenergi tinggi',
    priceCoins: 180,
    unlockKey: 'hangar_trail_solar-flare',
    hex: '#f59e0b',
    secondaryHex: '#ea580c',
  },
  {
    id: 'crimson-pulse',
    name: 'Crimson Overdrive',
    tagline: 'Gelombang kejut merah delima bergaya boss raid',
    priceCoins: 240,
    unlockKey: 'hangar_trail_crimson-pulse',
    hex: '#f43f5e',
    secondaryHex: '#be123c',
  },
  {
    id: 'emerald-matrix',
    name: 'Emerald Matrix',
    tagline: 'Jejak data kuantik hijau zamrud presisi tinggi',
    priceCoins: 240,
    unlockKey: 'hangar_trail_emerald-matrix',
    hex: '#10b981',
    secondaryHex: '#059669',
  },
  {
    id: 'void-prism',
    name: 'Void Prism Nova',
    tagline: 'Partikel spektrum kosmik ultraviolet langka',
    priceCoins: 360,
    unlockKey: 'hangar_trail_void-prism',
    hex: '#a855f7',
    secondaryHex: '#38bdf8',
  },
];

export const HANGAR_COLOR_PRESETS = [
  { name: 'Cyber Slate', primary: '#1e293b', accent: '#22d3ee' },
  { name: 'Cobalt Racing', primary: '#1d4ed8', accent: '#38bdf8' },
  { name: 'Crimson Apex', primary: '#9f1239', accent: '#fb7185' },
  { name: 'Titanium Gold', primary: '#78350f', accent: '#f59e0b' },
  { name: 'Emerald Ops', primary: '#065f46', accent: '#34d399' },
  { name: 'Obsidian Violet', primary: '#3b0764', accent: '#c084fc' },
  { name: 'Pearl White', primary: '#e2e8f0', accent: '#0ea5e9' },
];

export const DEFAULT_LOADOUT_3D: PlayerLoadout3D = {
  chassisId: 'interceptor',
  pilotAvatarId: '⚡',
  materialFinish: 'anodized-carbon',
  primaryHex: '#1e293b',
  accentHex: '#22d3ee',
  trailEffectId: 'cyan-ion',
  announcerEnabled: true,
  spatialAudioEnabled: true,
  unlockedChassis: ['interceptor'],
  unlockedFinishes: ['anodized-carbon'],
  unlockedTrails: ['cyan-ion'],
};

const STORAGE_LOADOUT_KEY = 'zigame_hangar_loadout_v1';
const STORAGE_UNLOCKED_KEY = 'zigame_hangar_unlocked_v1';

const FREE_UNLOCK_KEYS = [
  'hangar_chassis_interceptor',
  'hangar_finish_anodized-carbon',
  'hangar_trail_cyan-ion',
];

function hexToNumber(hex: string): number {
  const clean = hex.replace('#', '');
  const parsed = parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : 0x22d3ee;
}

export function getActiveLoadout3D(profile?: PlayerProfile | null): PlayerLoadout3D {
  if (profile?.loadout3D) {
    return {
      ...DEFAULT_LOADOUT_3D,
      ...profile.loadout3D,
    };
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_LOADOUT_KEY);
      if (raw) {
        return { ...DEFAULT_LOADOUT_3D, ...JSON.parse(raw) };
      }
    } catch {}
  }
  return { ...DEFAULT_LOADOUT_3D };
}

export function getUnlockedHangarKeys(profile?: PlayerProfile | null): Set<string> {
  const keys = new Set<string>(FREE_UNLOCK_KEYS);
  if (Array.isArray(profile?.unlockedVfx)) {
    profile.unlockedVfx.forEach((k) => keys.add(k));
  }
  if (Array.isArray(profile?.loadout3D?.unlockedChassis)) {
    profile.loadout3D.unlockedChassis.forEach((id) => keys.add(`hangar_chassis_${id}`));
  }
  if (Array.isArray(profile?.loadout3D?.unlockedFinishes)) {
    profile.loadout3D.unlockedFinishes.forEach((id) => keys.add(`hangar_finish_${id}`));
  }
  if (Array.isArray(profile?.loadout3D?.unlockedTrails)) {
    profile.loadout3D.unlockedTrails.forEach((id) => keys.add(`hangar_trail_${id}`));
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_UNLOCKED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) parsed.forEach((k) => keys.add(String(k)));
      }
    } catch {}
  }
  return keys;
}

export function isHangarItemUnlocked(unlockKey: string, profile?: PlayerProfile | null): boolean {
  return getUnlockedHangarKeys(profile).has(unlockKey);
}

export function persistHangarLoadout(
  loadout: PlayerLoadout3D,
  onUpdateProfile?: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void
): PlayerLoadout3D {
  const clean: PlayerLoadout3D = {
    ...DEFAULT_LOADOUT_3D,
    ...loadout,
    primaryHex: /^#[0-9a-fA-F]{6}$/.test(loadout.primaryHex) ? loadout.primaryHex : DEFAULT_LOADOUT_3D.primaryHex,
    accentHex: /^#[0-9a-fA-F]{6}$/.test(loadout.accentHex) ? loadout.accentHex : DEFAULT_LOADOUT_3D.accentHex,
  };

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_LOADOUT_KEY, JSON.stringify(clean));
    } catch {}
  }

  if (onUpdateProfile) {
    const trailMeta = HANGAR_TRAIL_CATALOG.find((t) => t.id === clean.trailEffectId);
    const vfxNum = hexToNumber(trailMeta?.hex || clean.accentHex);
    onUpdateProfile((prev) => ({
      ...prev,
      loadout3D: {
        ...(prev.loadout3D || DEFAULT_LOADOUT_3D),
        ...clean,
      },
      equippedVfxColor: vfxNum,
    }));
  }
  return clean;
}

export function unlockHangarItem(
  unlockKey: string,
  priceCoins: number,
  profile: PlayerProfile,
  onUpdateProfile?: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void
): { success: boolean; message: string } {
  if (isHangarItemUnlocked(unlockKey, profile)) {
    return { success: true, message: 'Sudah terbuka' };
  }
  if ((profile.coins || 0) < priceCoins) {
    return {
      success: false,
      message: `Koin belum cukup (butuh ${priceCoins.toLocaleString()} koin).`,
    };
  }

  const nextKeys = Array.from(new Set([...Array.from(getUnlockedHangarKeys(profile)), unlockKey]));
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify(nextKeys));
    } catch {}
  }

  if (onUpdateProfile) {
    onUpdateProfile((prev) => {
      const prevLoadout = prev.loadout3D || { ...DEFAULT_LOADOUT_3D };
      const unlockedChassis = new Set(prevLoadout.unlockedChassis || ['interceptor']);
      const unlockedFinishes = new Set(prevLoadout.unlockedFinishes || ['anodized-carbon']);
      const unlockedTrails = new Set(prevLoadout.unlockedTrails || ['cyan-ion']);

      if (unlockKey.startsWith('hangar_chassis_')) {
        unlockedChassis.add(unlockKey.replace('hangar_chassis_', ''));
      } else if (unlockKey.startsWith('hangar_finish_')) {
        unlockedFinishes.add(unlockKey.replace('hangar_finish_', ''));
      } else if (unlockKey.startsWith('hangar_trail_')) {
        unlockedTrails.add(unlockKey.replace('hangar_trail_', ''));
      }

      return {
        ...prev,
        coins: Math.max(0, (prev.coins || 0) - priceCoins),
        unlockedVfx: Array.from(new Set([...(prev.unlockedVfx || []), unlockKey])),
        loadout3D: {
          ...prevLoadout,
          unlockedChassis: Array.from(unlockedChassis),
          unlockedFinishes: Array.from(unlockedFinishes),
          unlockedTrails: Array.from(unlockedTrails),
        },
      };
    });
  }

  return { success: true, message: 'Item Hangar 3D berhasil dibuka!' };
}
