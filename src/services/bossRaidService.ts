import { PlayerProfile } from '../types';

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

export interface WorldBossState {
  weekKey: string;
  bossId: string;
  bossName: string;
  bossTitle: string;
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

export const WORLD_BOSS_META = {
  bossId: 'chrono_titan_omega',
  bossName: 'Chrono-Titan Omega',
  bossTitle: 'Sentinel Reaktor Kuantum Sektor-09',
  baseMaxHp: 500_000,
};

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

function createInitialState(weekKey: string, seedDamage = 0): WorldBossState {
  const safeDamage = Math.max(0, Math.floor(seedDamage));
  const maxHp = WORLD_BOSS_META.baseMaxHp;
  const cycle = Math.floor(safeDamage / maxHp) + 1;
  const remainder = safeDamage % maxHp;
  // Ambient community progress baseline (deterministic per week) so the live boss feels alive
  const weekHash = weekKey.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 19, 0);
  const ambientChip = (weekHash % 140_000) + 65_000;
  const effectiveDamage = remainder + ambientChip;
  const hpLeft = Math.max(25_000, maxHp - (effectiveDamage % maxHp));

  return {
    weekKey,
    bossId: WORLD_BOSS_META.bossId,
    bossName: WORLD_BOSS_META.bossName,
    bossTitle: WORLD_BOSS_META.bossTitle,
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
  const profileDamage = Math.max(0, Math.floor(Number(profile?.bossRaidDamage) || 0));

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WorldBossState;
        if (parsed && parsed.weekKey === weekKey && typeof parsed.bossMaxHp === 'number') {
          if (profileDamage > parsed.playerTotalDamage) {
            const delta = profileDamage - parsed.playerTotalDamage;
            const nextHp = parsed.bossHpRemaining - delta;
            const wrapped =
              nextHp <= 0
                ? {
                    bossHpRemaining: parsed.bossMaxHp + (nextHp % parsed.bossMaxHp),
                    bossOverclockCycle: parsed.bossOverclockCycle + Math.ceil(Math.abs(nextHp) / parsed.bossMaxHp) + 1,
                  }
                : { bossHpRemaining: nextHp, bossOverclockCycle: parsed.bossOverclockCycle };
            const synced: WorldBossState = {
              ...parsed,
              ...wrapped,
              playerTotalDamage: profileDamage,
              updatedAt: new Date().toISOString(),
            };
            saveState(synced);
            return synced;
          }
          return parsed;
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
