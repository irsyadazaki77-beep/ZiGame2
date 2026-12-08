import { PlayerProfile } from '../types';

export type BattlePassRewardType =
  | 'coins'
  | 'avatar'
  | 'theme'
  | 'title'
  | 'xp-boost'
  | 'banner'
  | 'badge';

export interface BattlePassReward {
  id: string;
  tier: number;
  track: 'free' | 'cyber' | 'prestige';
  type: BattlePassRewardType;
  name: string;
  icon: string;
  value: string | number;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
}

export interface BattlePassTier {
  tier: number;
  requiredXp: number;
  freeReward: BattlePassReward;
  cyberReward: BattlePassReward;
}

const SPECIAL_CYBER_REWARDS: Record<number, Partial<BattlePassReward>> = {
  1: { type: 'avatar', name: '🤖 Mecha Vanguard', icon: '🤖', value: '🤖', rarity: 'rare' },
  5: { type: 'theme', name: '⚡ Volt Cyan Theme', icon: '⚡', value: '#22d3ee', rarity: 'rare' },
  10: { type: 'avatar', name: '🐉 Cyber Dragon', icon: '🐉', value: '🐉', rarity: 'epic' },
  15: { type: 'title', name: 'Gelar: Neon Ronin', icon: '🗡️', value: 'NEON RONIN', rarity: 'rare' },
  20: {
    type: 'banner',
    name: 'Banner: Neon Ascension',
    icon: '🌌',
    value: 'banner_neon_ascension',
    rarity: 'epic',
  },
  25: { type: 'avatar', name: '👁️ Singularity AI', icon: '👁️', value: '👁️', rarity: 'epic' },
  30: { type: 'title', name: 'Gelar: Chrono Architect', icon: '⏳', value: 'CHRONO ARCHITECT', rarity: 'epic' },
  35: { type: 'theme', name: '🟣 Plasma Violet', icon: '🟣', value: '#8b5cf6', rarity: 'epic' },
  40: { type: 'theme', name: '🟢 Matrix Overlord', icon: '🟢', value: '#10b981', rarity: 'legendary' },
  45: {
    type: 'badge',
    name: 'Lencana: Sovereign S3',
    icon: '💠',
    value: 'badge_season_3_ascension',
    rarity: 'legendary',
  },
  50: { type: 'avatar', name: '👑 Celestial Sovereign', icon: '👑', value: '👑', rarity: 'legendary' },
};

export const BATTLE_PASS_SEASON_META = {
  id: 'season_3_neon_ascension',
  seasonNumber: 3,
  name: 'Season 3: Neon Ascension',
  maxTier: 50,
  xpPerTier: 120,
  prestigeBonusXpPerTier: 150,
  prestigeBonusCoins: 75,
  premiumUnlockCostCoins: 450,
};

export const BATTLE_PASS_TIERS: BattlePassTier[] = Array.from(
  { length: BATTLE_PASS_SEASON_META.maxTier },
  (_, idx) => {
    const tier = idx + 1;
    const requiredXp = tier * BATTLE_PASS_SEASON_META.xpPerTier;
    const isMilestone = tier % 5 === 0;
    const freeCoins = isMilestone ? 45 + tier * 2 : 15 + (tier % 5) * 5;

    const freeReward: BattlePassReward =
      tier === 10
        ? {
            id: `bp_free_${tier}`,
            tier,
            track: 'free',
            type: 'avatar',
            name: '🦊 Holo Kitsune',
            icon: '🦊',
            value: '🦊',
            rarity: 'rare',
          }
        : tier === 25
          ? {
              id: `bp_free_${tier}`,
              tier,
              track: 'free',
              type: 'theme',
              name: '🔵 Deep Horizon',
              icon: '🔵',
              value: '#3b82f6',
              rarity: 'epic',
            }
          : tier === 35
            ? {
                id: `bp_free_${tier}`,
                tier,
                track: 'free',
                type: 'banner',
                name: 'Banner: Matriks Siber',
                icon: '🟩',
                value: 'banner_cyber_matrix',
                rarity: 'epic',
              }
            : tier === 50
              ? {
                  id: `bp_free_${tier}`,
                  tier,
                  track: 'free',
                  type: 'avatar',
                  name: '⚡ Apex Striker',
                  icon: '⚡',
                  value: '⚡',
                  rarity: 'legendary',
                }
              : {
                  id: `bp_free_${tier}`,
                  tier,
                  track: 'free',
                  type: 'coins',
                  name: `${freeCoins} Koin Arkade`,
                  icon: '🪙',
                  value: freeCoins,
                  rarity: isMilestone ? 'rare' : 'common',
                };

    const special = SPECIAL_CYBER_REWARDS[tier];
    const cyberCoins = 35 + tier * 3;
    const cyberReward: BattlePassReward = special
      ? {
          id: `bp_cyber_${tier}`,
          tier,
          track: 'cyber',
          type: special.type || 'coins',
          name: special.name || `${cyberCoins} Koin`,
          icon: special.icon || '✨',
          value: special.value ?? cyberCoins,
          rarity: special.rarity || 'epic',
        }
      : {
          id: `bp_cyber_${tier}`,
          tier,
          track: 'cyber',
          type: 'coins',
          name: `${cyberCoins} Koin Siber`,
          icon: '💎',
          value: cyberCoins,
          rarity: isMilestone ? 'epic' : 'rare',
        };

    return {
      tier,
      requiredXp,
      freeReward,
      cyberReward,
    };
  }
);

const STORAGE_KEY_CLAIMED = 'zigame_bp_s3_claimed';
const STORAGE_KEY_PREMIUM = 'zigame_bp_s3_premium';

export function computeBattlePassProgress(totalXp: number): {
  currentTier: number;
  currentTierXp: number;
  nextTierXp: number;
  progressPercent: number;
  prestigeBonusTiers: number;
  bonusTierProgressPercent: number;
  maxCoreXp: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp || 0));
  const xpPerTier = BATTLE_PASS_SEASON_META.xpPerTier;
  const maxCoreXp = BATTLE_PASS_SEASON_META.maxTier * xpPerTier;
  const rawTier = Math.floor(safeXp / xpPerTier);
  const currentTier = Math.min(BATTLE_PASS_SEASON_META.maxTier, rawTier);
  const currentTierXp = safeXp >= maxCoreXp ? xpPerTier : safeXp % xpPerTier;
  const progressPercent =
    currentTier >= BATTLE_PASS_SEASON_META.maxTier
      ? 100
      : Math.min(100, Math.round((currentTierXp / xpPerTier) * 100));

  const overflowXp = Math.max(0, safeXp - maxCoreXp);
  const prestigeBonusTiers = Math.floor(overflowXp / BATTLE_PASS_SEASON_META.prestigeBonusXpPerTier);
  const bonusCurrent = overflowXp % BATTLE_PASS_SEASON_META.prestigeBonusXpPerTier;
  const bonusTierProgressPercent = Math.min(
    100,
    Math.round((bonusCurrent / BATTLE_PASS_SEASON_META.prestigeBonusXpPerTier) * 100)
  );

  return {
    currentTier,
    currentTierXp,
    nextTierXp: xpPerTier,
    progressPercent,
    prestigeBonusTiers,
    bonusTierProgressPercent,
    maxCoreXp,
  };
}

export function getPrestigeBonusRewards(bonusTierCount: number): BattlePassReward[] {
  const capped = Math.min(25, Math.max(0, bonusTierCount));
  return Array.from({ length: capped }, (_, idx) => {
    const tierNumber = BATTLE_PASS_SEASON_META.maxTier + idx + 1;
    return {
      id: `bp_bonus_${tierNumber}`,
      tier: tierNumber,
      track: 'prestige',
      type: 'coins',
      name: `${BATTLE_PASS_SEASON_META.prestigeBonusCoins} Koin Overclock`,
      icon: '💠',
      value: BATTLE_PASS_SEASON_META.prestigeBonusCoins,
      rarity: 'legendary',
    };
  });
}

export function getClaimedBattlePassRewardIds(profile?: Partial<PlayerProfile> | null): string[] {
  const localIds = (() => {
    if (typeof localStorage === 'undefined') return [] as string[];
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CLAIMED);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  })();

  const profileIds = Array.isArray(profile?.claimedBattlePassIds) ? profile!.claimedBattlePassIds : [];
  return Array.from(new Set([...localIds, ...profileIds]));
}

export function markBattlePassRewardClaimed(rewardIds: string | string[]): string[] {
  const toAdd = Array.isArray(rewardIds) ? rewardIds : [rewardIds];
  const current = getClaimedBattlePassRewardIds();
  const updated = Array.from(new Set([...current, ...toAdd]));
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_CLAIMED, JSON.stringify(updated));
    } catch {}
  }
  return updated;
}

export function isCyberPassPremiumUnlocked(profile?: Partial<PlayerProfile> | null): boolean {
  if (profile?.battlePassPremium === true) return true;
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(STORAGE_KEY_PREMIUM) === 'true';
  } catch {
    return false;
  }
}

export function unlockCyberPassPremium(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_PREMIUM, 'true');
  } catch {}
}

export function getClaimableBattlePassRewards(profile?: Partial<PlayerProfile> | null): BattlePassReward[] {
  const progress = computeBattlePassProgress(profile?.xp || 0);
  const claimed = new Set(getClaimedBattlePassRewardIds(profile));
  const isPremium = isCyberPassPremiumUnlocked(profile);

  const list: BattlePassReward[] = [];
  for (const tierItem of BATTLE_PASS_TIERS) {
    if (tierItem.tier > progress.currentTier) break;
    if (!claimed.has(tierItem.freeReward.id)) list.push(tierItem.freeReward);
    if (isPremium && !claimed.has(tierItem.cyberReward.id)) list.push(tierItem.cyberReward);
  }
  if (progress.prestigeBonusTiers > 0) {
    for (const bonus of getPrestigeBonusRewards(progress.prestigeBonusTiers)) {
      if (!claimed.has(bonus.id)) list.push(bonus);
    }
  }
  return list;
}
