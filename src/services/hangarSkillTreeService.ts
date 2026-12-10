import type {
  HangarSkillBranchId,
  HangarSkillModifiers,
  HangarSkillNodeId,
  PlayerProfile,
} from '../types';

export interface HangarSkillBranchMeta {
  id: HangarSkillBranchId;
  name: string;
  tagline: string;
  accentHex: string;
}

export interface HangarSkillNodeDef {
  id: HangarSkillNodeId;
  branch: HangarSkillBranchId;
  tierOrder: 1 | 2 | 3;
  name: string;
  module3DName: string;
  description: string;
  statSummaryPerTier: string;
  requires?: HangarSkillNodeId;
  maxTier: number;
  costsByTier: [number, number, number];
}

export const HANGAR_SKILL_BRANCHES: HangarSkillBranchMeta[] = [
  {
    id: 'offense',
    name: 'Valkyrie Offense',
    tagline: 'Cadence tembak, gelombang kejut EMP & daya hancur inti Boss',
    accentHex: '#22d3ee',
  },
  {
    id: 'chrono',
    name: 'Chrono Tempo',
    tagline: 'Isi Overdrive cepat, kelincahan manuver & pengganda skor',
    accentHex: '#f59e0b',
  },
  {
    id: 'bastion',
    name: 'Vanguard Bastion',
    tagline: 'Pelindung reaktif, radius Graze & pendinginan Phase Dash',
    accentHex: '#a855f7',
  },
];

export const HANGAR_SKILL_NODES: HangarSkillNodeDef[] = [
  // Branch 1: Offense
  {
    id: 'plasma_overclock',
    branch: 'offense',
    tierOrder: 1,
    name: 'Plasma Overclock',
    module3DName: 'Twin Wing Plasma Pods',
    description: 'Memasang pod plasma kembar untuk menaikkan kecepatan tembak dan damage Boss.',
    statSummaryPerTier: '+10% Cadence · +8% Boss DMG',
    maxTier: 3,
    costsByTier: [100, 200, 340],
  },
  {
    id: 'emp_capacitor',
    branch: 'offense',
    tierOrder: 2,
    name: 'EMP Arc Capacitor',
    module3DName: 'Dorsal Arc Coil',
    description: 'Kapasitor dorsal memperluas radius gelombang kejut skill aktif dan ledakan energi.',
    statSummaryPerTier: '+14% Radius Shockwave',
    requires: 'plasma_overclock',
    maxTier: 3,
    costsByTier: [140, 260, 420],
  },
  {
    id: 'titan_breaker',
    branch: 'offense',
    tierOrder: 3,
    name: 'Titan Core Breaker',
    module3DName: 'Ion Spear Emitter',
    description: 'Mengkalibrasi peluru plasma untuk memecah Stagger Gauge Boss mingguan lebih cepat.',
    statSummaryPerTier: '+15% Stagger & Core Crit',
    requires: 'emp_capacitor',
    maxTier: 3,
    costsByTier: [180, 320, 500],
  },

  // Branch 2: Chrono
  {
    id: 'chrono_catalyst',
    branch: 'chrono',
    tierOrder: 1,
    name: 'Chrono Catalyst',
    module3DName: 'Spinning Chrono Gyro',
    description: 'Giroskop kuantum mempercepat pengisian meteran Overdrive Skill dari setiap aksi.',
    statSummaryPerTier: '+14% Charge Overdrive',
    maxTier: 3,
    costsByTier: [100, 200, 340],
  },
  {
    id: 'vector_thrusters',
    branch: 'chrono',
    tierOrder: 2,
    name: 'Vector Thrusters',
    module3DName: 'Auxiliary Vector Thrusters',
    description: 'Pendorong vektor meningkatkan responsivitas gerak dan kecepatan menghindar di arena.',
    statSummaryPerTier: '+7% Kecepatan Manuver',
    requires: 'chrono_catalyst',
    maxTier: 3,
    costsByTier: [140, 260, 420],
  },
  {
    id: 'hyper_combo',
    branch: 'chrono',
    tierOrder: 3,
    name: 'Hyper Combo Link',
    module3DName: 'Aero Holo Stabilizer',
    description: 'Sirip stabilizer holografis meningkatkan bonus pengganda skor di semua arena 3D.',
    statSummaryPerTier: '+8% Bonus Skor Global',
    requires: 'vector_thrusters',
    maxTier: 3,
    costsByTier: [180, 320, 500],
  },

  // Branch 3: Bastion
  {
    id: 'aegis_plating',
    branch: 'bastion',
    tierOrder: 1,
    name: 'Aegis Reactive Armor',
    module3DName: 'Orbital Aegis Plates',
    description: 'Pelat perisai reaktif menambah daya tahan shield awal dan durasi kebal pasca-hit.',
    statSummaryPerTier: '+0.35s Kebal · +1 Shield (Lv.2+)',
    maxTier: 3,
    costsByTier: [110, 220, 360],
  },
  {
    id: 'phase_graze',
    branch: 'bastion',
    tierOrder: 2,
    name: 'Phase Graze Harvester',
    module3DName: 'Halo Sensor Array',
    description: 'Memperluas zona Near-Miss Graze dan menyerap energi proyektil menjadi muatan Skill.',
    statSummaryPerTier: '+16% Radius Graze · +2 Charge',
    requires: 'aegis_plating',
    maxTier: 3,
    costsByTier: [140, 260, 420],
  },
  {
    id: 'dash_capacitor',
    branch: 'bastion',
    tierOrder: 3,
    name: 'Phase Dash Capacitor',
    module3DName: 'Quantum Phase Capacitor',
    description: 'Memangkas cooldown Dash serta memperpanjang durasi aktif Skill Hangar.',
    statSummaryPerTier: '-12% Dash CD · +0.6s Durasi Skill',
    requires: 'phase_graze',
    maxTier: 3,
    costsByTier: [180, 320, 500],
  },
];

const STORAGE_SKILL_TREE_KEY = 'zigame_hangar_skill_tree_v1';
export const HANGAR_SKILL_TREE_UPDATED_EVENT = 'zigame:hangar-skill-tree-updated';

export const DEFAULT_SKILL_TREE_LEVELS: Record<HangarSkillNodeId, number> = {
  plasma_overclock: 0,
  emp_capacitor: 0,
  titan_breaker: 0,
  chrono_catalyst: 0,
  vector_thrusters: 0,
  hyper_combo: 0,
  aegis_plating: 0,
  phase_graze: 0,
  dash_capacitor: 0,
};

function sanitizeLevels(raw: unknown): Record<HangarSkillNodeId, number> {
  const out = { ...DEFAULT_SKILL_TREE_LEVELS };
  if (!raw || typeof raw !== 'object') return out;
  const record = raw as Record<string, unknown>;
  for (const def of HANGAR_SKILL_NODES) {
    const val = Number(record[def.id]);
    if (Number.isFinite(val) && val > 0) {
      out[def.id] = Math.min(def.maxTier, Math.max(0, Math.floor(val)));
    }
  }
  return out;
}

export function getSkillTreeLevels(
  profile?: Partial<PlayerProfile> | null
): Record<HangarSkillNodeId, number> {
  if (profile?.loadout3D?.skillTree) {
    return sanitizeLevels(profile.loadout3D.skillTree);
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_SKILL_TREE_KEY);
      if (raw) return sanitizeLevels(JSON.parse(raw));
    } catch {}
  }
  return { ...DEFAULT_SKILL_TREE_LEVELS };
}

function persistSkillTreeLevels(levels: Record<HangarSkillNodeId, number>): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_SKILL_TREE_KEY, JSON.stringify(levels));
    } catch {}
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(HANGAR_SKILL_TREE_UPDATED_EVENT, { detail: levels }));
  }
}

export function getSkillNodeUpgradeCost(
  nodeId: HangarSkillNodeId,
  currentTier: number
): number {
  const def = HANGAR_SKILL_NODES.find((n) => n.id === nodeId);
  if (!def || currentTier >= def.maxTier) return 0;
  return def.costsByTier[Math.max(0, currentTier)] ?? 0;
}

export function canUpgradeSkillNode(
  nodeId: HangarSkillNodeId,
  levels: Record<HangarSkillNodeId, number>,
  coins: number
): {
  canUpgrade: boolean;
  reason?: string;
  cost: number;
  currentTier: number;
  nextTier: number;
  maxed: boolean;
  prerequisiteMet: boolean;
} {
  const def = HANGAR_SKILL_NODES.find((n) => n.id === nodeId);
  if (!def) {
    return {
      canUpgrade: false,
      reason: 'Node tidak ditemukan',
      cost: 0,
      currentTier: 0,
      nextTier: 0,
      maxed: true,
      prerequisiteMet: false,
    };
  }
  const currentTier = levels[nodeId] || 0;
  const maxed = currentTier >= def.maxTier;
  const prerequisiteMet = !def.requires || (levels[def.requires] || 0) >= 1;
  const cost = maxed ? 0 : getSkillNodeUpgradeCost(nodeId, currentTier);

  if (maxed) {
    return {
      canUpgrade: false,
      reason: 'Level Maksimal',
      cost: 0,
      currentTier,
      nextTier: currentTier,
      maxed: true,
      prerequisiteMet,
    };
  }
  if (!prerequisiteMet) {
    const reqDef = HANGAR_SKILL_NODES.find((n) => n.id === def.requires);
    return {
      canUpgrade: false,
      reason: `Buka ${reqDef?.name || 'Node Sebelumnya'} Lv.1 dulu`,
      cost,
      currentTier,
      nextTier: currentTier + 1,
      maxed: false,
      prerequisiteMet: false,
    };
  }
  if (coins < cost) {
    return {
      canUpgrade: false,
      reason: `Butuh ${cost} koin`,
      cost,
      currentTier,
      nextTier: currentTier + 1,
      maxed: false,
      prerequisiteMet: true,
    };
  }

  return {
    canUpgrade: true,
    cost,
    currentTier,
    nextTier: currentTier + 1,
    maxed: false,
    prerequisiteMet: true,
  };
}

export function computeTotalInvestedCoins(levels: Record<HangarSkillNodeId, number>): number {
  let total = 0;
  for (const def of HANGAR_SKILL_NODES) {
    const tier = levels[def.id] || 0;
    for (let i = 0; i < tier; i++) {
      total += def.costsByTier[i] || 0;
    }
  }
  return total;
}

export function getTotalSkillPower(levels: Record<HangarSkillNodeId, number>): number {
  return Object.values(levels).reduce((sum, lvl) => sum + Math.max(0, lvl || 0), 0);
}

export function computeHangarSkillModifiers(
  levels: Record<HangarSkillNodeId, number>
): HangarSkillModifiers {
  const plasma = levels.plasma_overclock || 0;
  const emp = levels.emp_capacitor || 0;
  const breaker = levels.titan_breaker || 0;
  const catalyst = levels.chrono_catalyst || 0;
  const thrusters = levels.vector_thrusters || 0;
  const hyper = levels.hyper_combo || 0;
  const aegis = levels.aegis_plating || 0;
  const graze = levels.phase_graze || 0;
  const dash = levels.dash_capacitor || 0;

  return {
    totalTiers: getTotalSkillPower(levels),
    fireRateMult: Number((1 + plasma * 0.1).toFixed(2)),
    bossDamageMult: Number((1 + plasma * 0.08).toFixed(2)),
    staggerDamageMult: Number((1 + breaker * 0.15).toFixed(2)),
    shockwaveScaleMult: Number((1 + emp * 0.14).toFixed(2)),
    overdriveChargeMult: Number((1 + catalyst * 0.14).toFixed(2)),
    overdriveDurationBonusSec: Number((dash * 0.6).toFixed(2)),
    scoreMultiplierBonus: Number((hyper * 0.08).toFixed(2)),
    moveSpeedMult: Number((1 + thrusters * 0.07).toFixed(2)),
    dashCooldownMult: Number(Math.max(0.58, 1 - dash * 0.12).toFixed(2)),
    bonusShields: aegis >= 2 ? 1 : 0,
    invulnBonusSec: Number((aegis * 0.35).toFixed(2)),
    grazeRadiusMult: Number((1 + graze * 0.16).toFixed(2)),
    grazeOverdriveBonus: graze * 2,
  };
}

export function upgradeHangarSkillNode(
  nodeId: HangarSkillNodeId,
  profile: PlayerProfile,
  onUpdateProfile?: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void
): {
  success: boolean;
  message: string;
  levels: Record<HangarSkillNodeId, number>;
  spentCoins: number;
} {
  const levels = getSkillTreeLevels(profile);
  const check = canUpgradeSkillNode(nodeId, levels, profile.coins || 0);
  if (!check.canUpgrade) {
    return {
      success: false,
      message: check.reason || 'Upgrade tidak tersedia.',
      levels,
      spentCoins: 0,
    };
  }

  const nextLevels: Record<HangarSkillNodeId, number> = {
    ...levels,
    [nodeId]: check.nextTier,
  };
  persistSkillTreeLevels(nextLevels);

  if (onUpdateProfile) {
    onUpdateProfile((prev) => ({
      ...prev,
      coins: Math.max(0, (prev.coins || 0) - check.cost),
      loadout3D: {
        ...(prev.loadout3D || {
          chassisId: 'interceptor',
          pilotAvatarId: '⚡',
          materialFinish: 'anodized-carbon',
          primaryHex: '#1e293b',
          accentHex: '#22d3ee',
          trailEffectId: 'cyan-ion',
          announcerEnabled: true,
          spatialAudioEnabled: true,
        }),
        skillTree: nextLevels,
      },
    }));
  }

  const nodeDef = HANGAR_SKILL_NODES.find((n) => n.id === nodeId);
  return {
    success: true,
    message: `${nodeDef?.name || nodeId} naik ke Lv.${check.nextTier}! Modul 3D terpasang.`,
    levels: nextLevels,
    spentCoins: check.cost,
  };
}

export function resetHangarSkillTree(
  profile: PlayerProfile,
  onUpdateProfile?: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void
): { refundedCoins: number; levels: Record<HangarSkillNodeId, number> } {
  const levels = getSkillTreeLevels(profile);
  const refundedCoins = computeTotalInvestedCoins(levels);
  const resetLevels = { ...DEFAULT_SKILL_TREE_LEVELS };
  persistSkillTreeLevels(resetLevels);

  if (onUpdateProfile && refundedCoins > 0) {
    onUpdateProfile((prev) => ({
      ...prev,
      coins: (prev.coins || 0) + refundedCoins,
      loadout3D: {
        ...(prev.loadout3D || {
          chassisId: 'interceptor',
          pilotAvatarId: '⚡',
          materialFinish: 'anodized-carbon',
          primaryHex: '#1e293b',
          accentHex: '#22d3ee',
          trailEffectId: 'cyan-ion',
          announcerEnabled: true,
          spatialAudioEnabled: true,
        }),
        skillTree: resetLevels,
      },
    }));
  }

  return { refundedCoins, levels: resetLevels };
}
