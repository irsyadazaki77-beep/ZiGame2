import { PlayerProfile } from '../types';
import type { ActiveSkillId } from '../utils/hangarRuntime3D';

export interface BossRaidMilestone {
  id: string;
  tier: number;
  title: string;
  damageRequired: number;
  rewardCoins: number;
  rewardXp: number;
  rewardBannerId?: string;
  rewardBadgeId?: string;
}

export interface WeeklyBossDefinition {
  bossId: string;
  bossName: string;
  bossTitle: string;
  bossElement: 'Chrono' | 'Solaris' | 'Void' | 'Apex';
  weakSkillId: ActiveSkillId;
  modifierName: string;
  modifierDesc: string;
  accentHex: string;
  accentNum: number;
  armorColor: number;
  coreColor: number;
  recommendedPower: number;
  baseMaxHp: number;
  projectileSpeedMult: number;
}

export interface WorldBossState {
  weekKey: string;
  bossId: string;
  bossName: string;
  bossTitle: string;
  bossElement: 'Chrono' | 'Solaris' | 'Void' | 'Apex';
  weakSkillId: ActiveSkillId;
  modifierName: string;
  modifierDesc: string;
  accentHex: string;
  accentNum: number;
  armorColor: number;
  coreColor: number;
  recommendedPower: number;
  bossMaxHp: number;
  bossHpRemaining: number;
  bossOverclockCycle: number;
  playerTotalDamage: number;
  bestSingleRaidDamage: number;
  sessionsCount: number;
  claimedMilestones: string[];
  updatedAt: string;
}

const STORAGE_KEY = 'zigame_world_boss_raid_v1';
export const WORLD_BOSS_UPDATED_EVENT = 'zigame:boss-raid-updated';

export const ROTATING_WEEKLY_BOSSES: WeeklyBossDefinition[] = [
  {
    bossId: 'chrono_titan_omega',
    bossName: 'Chrono-Titan Omega',
    bossTitle: 'Sentinel Reaktor Kuantum Sektor-09',
    bossElement: 'Chrono',
    weakSkillId: 'chrono',
    modifierName: 'Overclock Salvo',
    modifierDesc: 'Pylon menembakkan salvo beruntun dengan jendela Stagger lebar saat Chrono Overdrive aktif.',
    accentHex: '#22d3ee',
    accentNum: 0x22d3ee,
    armorColor: 0x1e1b4b,
    coreColor: 0xf59e0b,
    recommendedPower: 3,
    baseMaxHp: 500_000,
    projectileSpeedMult: 1.0,
  },
  {
    bossId: 'solaris_leviathan',
    bossName: 'Solaris Leviathan',
    bossTitle: 'Dreadnought Plasma Korona Sektor-04',
    bossElement: 'Solaris',
    weakSkillId: 'emp',
    modifierName: 'Solar Flare Sweep',
    modifierDesc: 'Pancaran laser menyapu lebih cepat; Ion EMP memutus muatan korona dan menggandakan Stagger.',
    accentHex: '#f59e0b',
    accentNum: 0xf59e0b,
    armorColor: 0x451a03,
    coreColor: 0xfef08a,
    recommendedPower: 4,
    baseMaxHp: 520_000,
    projectileSpeedMult: 1.08,
  },
  {
    bossId: 'aegis_void_warden',
    bossName: 'Aegis Void Warden',
    bossTitle: 'Benteng Gravitasi Dimensi Nol',
    bossElement: 'Void',
    weakSkillId: 'aegis',
    modifierName: 'Phase Shield Matrix',
    modifierDesc: 'Perisai orbital berotasi rapat; Aegis Shield menghancurkan pelat pelindung secara instan.',
    accentHex: '#a855f7',
    accentNum: 0xa855f7,
    armorColor: 0x2e1065,
    coreColor: 0xc084fc,
    recommendedPower: 4,
    baseMaxHp: 540_000,
    projectileSpeedMult: 1.04,
  },
  {
    bossId: 'apex_mecha_hydra',
    bossName: 'Apex Mecha Hydra',
    bossTitle: 'Kolosus Kembar Protokol Omega',
    bossElement: 'Apex',
    weakSkillId: 'emp',
    modifierName: 'Twin Pylon Overload',
    modifierDesc: 'Tembakan menyilang lebih padat di Fase 2 & 3 dengan hadiah bounty skor tinggi.',
    accentHex: '#f43f5e',
    accentNum: 0xf43f5e,
    armorColor: 0x31102f,
    coreColor: 0xfb7185,
    recommendedPower: 5,
    baseMaxHp: 560_000,
    projectileSpeedMult: 1.12,
  },
];

export function getWeeklyBossMetaForWeek(weekKey: string): WeeklyBossDefinition {
  const match = /-W(\d+)$/.exec(weekKey);
  const weekNum = match ? Number(match[1]) : 1;
  const idx = Math.abs(weekNum) % ROTATING_WEEKLY_BOSSES.length;
  return ROTATING_WEEKLY_BOSSES[idx] || ROTATING_WEEKLY_BOSSES[0];
}

export const WORLD_BOSS_META = getWeeklyBossMetaForWeek(getCurrentBossWeekKey());

export const BOSS_RAID_MILESTONES: BossRaidMilestone[] = [
  {
    id: 'boss_raid_tier_1',
    tier: 1,
    title: 'Penembus Perisai',
    damageRequired: 5_000,
    rewardCoins: 120,
    rewardXp: 220,
  },
  {
    id: 'boss_raid_tier_2',
    tier: 2,
    title: 'Penghancur Reaktor',
    damageRequired: 20_000,
    rewardCoins: 240,
    rewardXp: 450,
    rewardBannerId: 'banner_titan_breaker',
  },
  {
    id: 'boss_raid_tier_3',
    tier: 3,
    title: 'Titan Breaker',
    damageRequired: 50_000,
    rewardCoins: 380,
    rewardXp: 800,
    rewardBadgeId: 'badge_titan_breaker',
  },
  {
    id: 'boss_raid_tier_4',
    tier: 4,
    title: 'Komandan Omega',
    damageRequired: 100_000,
    rewardCoins: 500,
    rewardXp: 1250,
  },
];

export function getCurrentBossWeekKey(date = new Date()): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getWeeklyResetCountdown(now = new Date()): {
  days: number;
  hours: number;
  label: string;
} {
  const utcNow = now.getTime();
  const day = now.getUTCDay() || 7; // Mon=1 .. Sun=7
  const daysToNextMonday = 8 - day;
  const nextReset = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysToNextMonday,
    0,
    0,
    0
  );
  const diffMs = Math.max(0, nextReset - utcNow);
  const totalHours = Math.floor(diffMs / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return {
    days,
    hours,
    label: `${days}h ${hours}j`,
  };
}

function createInitialState(weekKey: string, seedDamage = 0): WorldBossState {
  const safeDamage = Math.max(0, Math.floor(seedDamage));
  const meta = getWeeklyBossMetaForWeek(weekKey);
  const maxHp = meta.baseMaxHp;
  const cycle = Math.floor(safeDamage / maxHp) + 1;
  const remainder = safeDamage % maxHp;
  // Ambient community progress baseline (deterministic per week)
  const weekHash = weekKey.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 19, 0);
  const ambientChip = (weekHash % 140_000) + 65_000;
  const effectiveDamage = remainder + ambientChip;
  const hpLeft = Math.max(25_000, maxHp - (effectiveDamage % maxHp));

  return {
    weekKey,
    bossId: meta.bossId,
    bossName: meta.bossName,
    bossTitle: meta.bossTitle,
    bossElement: meta.bossElement,
    weakSkillId: meta.weakSkillId,
    modifierName: meta.modifierName,
    modifierDesc: meta.modifierDesc,
    accentHex: meta.accentHex,
    accentNum: meta.accentNum,
    armorColor: meta.armorColor,
    coreColor: meta.coreColor,
    recommendedPower: meta.recommendedPower,
    bossMaxHp: maxHp,
    bossHpRemaining: hpLeft,
    bossOverclockCycle: cycle,
    playerTotalDamage: safeDamage,
    bestSingleRaidDamage: 0,
    sessionsCount: 0,
    claimedMilestones: [],
    updatedAt: new Date().toISOString(),
  };
}

function saveState(state: WorldBossState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(WORLD_BOSS_UPDATED_EVENT, { detail: state }));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getWorldBossState(profile?: Partial<PlayerProfile> | null): WorldBossState {
  const weekKey = getCurrentBossWeekKey();
  const meta = getWeeklyBossMetaForWeek(weekKey);
  const profileDamage = Math.max(0, Math.floor(Number(profile?.bossRaidDamage) || 0));

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WorldBossState;
        if (parsed && parsed.weekKey === weekKey && typeof parsed.bossMaxHp === 'number') {
          const enriched: WorldBossState = {
            ...parsed,
            bossId: meta.bossId,
            bossName: meta.bossName,
            bossTitle: meta.bossTitle,
            bossElement: meta.bossElement,
            weakSkillId: meta.weakSkillId,
            modifierName: meta.modifierName,
            modifierDesc: meta.modifierDesc,
            accentHex: meta.accentHex,
            accentNum: meta.accentNum,
            armorColor: meta.armorColor,
            coreColor: meta.coreColor,
            recommendedPower: meta.recommendedPower,
          };
          if (profileDamage > enriched.playerTotalDamage) {
            const delta = profileDamage - enriched.playerTotalDamage;
            const nextHp = enriched.bossHpRemaining - delta;
            const wrapped =
              nextHp <= 0
                ? {
                    bossHpRemaining: enriched.bossMaxHp + (nextHp % enriched.bossMaxHp),
                    bossOverclockCycle:
                      enriched.bossOverclockCycle + Math.ceil(Math.abs(nextHp) / enriched.bossMaxHp) + 1,
                  }
                : { bossHpRemaining: nextHp, bossOverclockCycle: enriched.bossOverclockCycle };
            const synced: WorldBossState = {
              ...enriched,
              ...wrapped,
              playerTotalDamage: profileDamage,
              updatedAt: new Date().toISOString(),
            };
            saveState(synced);
            return synced;
          }
          return enriched;
        }
      }
    }
  } catch {
    // fallback to fresh state
  }

  const fresh = createInitialState(weekKey, profileDamage);
  saveState(fresh);
  return fresh;
}

export function recordBossRaidDamage(
  damage: number,
  options: { countAsSession?: boolean; profileDamage?: number } = {}
): { state: WorldBossState; bossDefeatedNow: boolean } {
  const cleanDamage = Math.max(0, Math.floor(damage));
  const current = getWorldBossState({ bossRaidDamage: options.profileDamage });
  if (cleanDamage === 0 && !options.countAsSession) {
    return { state: current, bossDefeatedNow: false };
  }

  let nextHp = current.bossHpRemaining - cleanDamage;
  let nextCycle = current.bossOverclockCycle;
  let defeated = false;

  if (nextHp <= 0) {
    defeated = true;
    while (nextHp <= 0) {
      nextHp += current.bossMaxHp;
      nextCycle += 1;
    }
  }

  const nextState: WorldBossState = {
    ...current,
    bossHpRemaining: nextHp,
    bossOverclockCycle: nextCycle,
    playerTotalDamage: current.playerTotalDamage + cleanDamage,
    bestSingleRaidDamage: Math.max(current.bestSingleRaidDamage, cleanDamage),
    sessionsCount: current.sessionsCount + (options.countAsSession ? 1 : 0),
    updatedAt: new Date().toISOString(),
  };

  saveState(nextState);
  return { state: nextState, bossDefeatedNow: defeated };
}

export function claimBossRaidMilestone(milestoneId: string): {
  success: boolean;
  milestone?: BossRaidMilestone;
  state: WorldBossState;
} {
  const milestone = BOSS_RAID_MILESTONES.find((m) => m.id === milestoneId);
  const current = getWorldBossState();
  if (!milestone) return { success: false, state: current };
  if (current.claimedMilestones.includes(milestoneId)) {
    return { success: false, state: current };
  }
  if (current.playerTotalDamage < milestone.damageRequired) {
    return { success: false, state: current };
  }

  const updated: WorldBossState = {
    ...current,
    claimedMilestones: [...current.claimedMilestones, milestoneId],
    updatedAt: new Date().toISOString(),
  };
  saveState(updated);
  return { success: true, milestone, state: updated };
}

export function getClaimableBossMilestonesCount(profile?: Partial<PlayerProfile> | null): number {
  const state = getWorldBossState(profile);
  return BOSS_RAID_MILESTONES.filter(
    (m) => state.playerTotalDamage >= m.damageRequired && !state.claimedMilestones.includes(m.id)
  ).length;
}
