// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  PRESTIGE_UNLOCK_LEVEL,
  MAX_PRESTIGE_LEVEL,
  PRESTIGE_TIERS,
  PROFILE_BANNERS,
  RARE_BADGES,
  DEFAULT_BANNER_ID,
  DEFAULT_RARE_BADGES,
  canPlayerPrestige,
  getPlayerXpMultiplier,
  getPrestigeTierMeta,
  getBannerDefinition,
  getRareBadgeDefinition,
} from '../../config/prestigeConfig';
import {
  BATTLE_PASS_SEASON_META,
  BATTLE_PASS_TIERS,
  computeBattlePassProgress,
  getPrestigeBonusRewards,
  getClaimableBattlePassRewards,
  markBattlePassRewardClaimed,
  unlockCyberPassPremium,
} from '../../config/battlePassConfig';
import {
  BOSS_RAID_MILESTONES,
  WORLD_BOSS_META,
  getWorldBossState,
  recordBossRaidDamage,
  claimBossRaidMilestone,
  getClaimableBossMilestonesCount,
} from '../../services/bossRaidService';
import {
  TOURNAMENT_DIVISIONS,
  getWeeklyResetCountdown,
  campaignAndGuildService,
} from '../../services/campaignAndGuildService';
import {
  computeSyncStateDigest,
  mergeUserData,
  DEFAULT_AVATARS,
  DEFAULT_THEMES,
} from '../../services/sync';
import { PlayerProfile } from '../../types';

const makeProfile = (overrides: Partial<PlayerProfile> = {}): PlayerProfile => ({
  name: 'NeoVanguard',
  avatar: DEFAULT_AVATARS[0],
  colorTheme: DEFAULT_THEMES[0],
  coins: 500,
  xp: 0,
  level: 1,
  streak: 1,
  unlockedAvatars: [...DEFAULT_AVATARS],
  unlockedThemes: [...DEFAULT_THEMES],
  prestigeLevel: 0,
  selectedBanner: DEFAULT_BANNER_ID,
  unlockedBanners: [DEFAULT_BANNER_ID],
  rareBadges: [...DEFAULT_RARE_BADGES],
  selectedBadges: [],
  guildId: 'nova-syndicate',
  guildContributedXp: 0,
  battlePassPremium: false,
  claimedBattlePassIds: [],
  bossRaidDamage: 0,
  ...overrides,
});

describe('ZIGAME 3.0 Major Update — Comprehensive Unit Suite', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('Pillar 1 & 4: Prestige System, Banners & Rare Badges', () => {
    it('allows Prestige Ascension at Lv.25+ up to MAX_PRESTIGE_LEVEL and computes +15% XP multiplier per tier', () => {
      expect(canPlayerPrestige(makeProfile({ level: PRESTIGE_UNLOCK_LEVEL - 1, prestigeLevel: 0 }))).toBe(false);
      expect(canPlayerPrestige(makeProfile({ level: PRESTIGE_UNLOCK_LEVEL, prestigeLevel: 0 }))).toBe(true);
      expect(canPlayerPrestige(makeProfile({ level: 50, prestigeLevel: MAX_PRESTIGE_LEVEL }))).toBe(false);

      expect(getPlayerXpMultiplier(makeProfile({ prestigeLevel: 0 }))).toBe(1.0);
      expect(getPlayerXpMultiplier(makeProfile({ prestigeLevel: 1 }))).toBe(1.15);
      expect(getPlayerXpMultiplier(makeProfile({ prestigeLevel: 3 }))).toBe(1.45);
      expect(getPlayerXpMultiplier(makeProfile({ prestigeLevel: 10 }))).toBe(2.5);

      const metaP2 = getPrestigeTierMeta(2);
      expect(metaP2.name).toBe('Cyber Ascendant');
      expect(metaP2.xpMultiplier).toBe(1.3);
      expect(PRESTIGE_TIERS.length).toBeGreaterThanOrEqual(5);
    });

    it('resolves Profile Banners and Rare Badges definitions with safe defaults', () => {
      expect(PROFILE_BANNERS.length).toBeGreaterThanOrEqual(7);
      expect(RARE_BADGES.length).toBeGreaterThanOrEqual(10);

      expect(getBannerDefinition('banner_titan_breaker').rarity).toBe('legendary');
      expect(getBannerDefinition('unknown_banner').id).toBe(DEFAULT_BANNER_ID);

      expect(getRareBadgeDefinition('badge_titan_breaker')?.icon).toBe('⚔️');
      expect(getRareBadgeDefinition('missing_badge')).toBeUndefined();
    });
  });

  describe('Pillar 2: Season 3 Neon Ascension Battle Pass & Prestige Overclock Tiers', () => {
    it('supports 50 core tiers plus Prestige Overclock bonus tiers 51+ and batch claimable calculation', () => {
      expect(BATTLE_PASS_SEASON_META.id).toBe('season_3_neon_ascension');
      expect(BATTLE_PASS_TIERS).toHaveLength(50);

      const maxCoreXp = 50 * BATTLE_PASS_SEASON_META.xpPerTier;
      const overflow = computeBattlePassProgress(maxCoreXp + 2 * BATTLE_PASS_SEASON_META.prestigeBonusXpPerTier + 30);
      expect(overflow.currentTier).toBe(50);
      expect(overflow.progressPercent).toBe(100);
      expect(overflow.prestigeBonusTiers).toBe(2);
      expect(overflow.bonusTierProgressPercent).toBe(20);

      const bonusRewards = getPrestigeBonusRewards(2);
      expect(bonusRewards).toHaveLength(2);
      expect(bonusRewards[0].tier).toBe(51);
      expect(bonusRewards[1].tier).toBe(52);
    });

    it('filters claimable free, cyber premium, and prestige bonus rewards accurately', () => {
      const profile = makeProfile({
        xp: 2 * BATTLE_PASS_SEASON_META.xpPerTier,
        battlePassPremium: false,
        claimedBattlePassIds: [],
      });

      const freeOnly = getClaimableBattlePassRewards(profile);
      expect(freeOnly.map((r) => r.id)).toEqual(['bp_free_1', 'bp_free_2']);

      unlockCyberPassPremium();
      const withPremium = getClaimableBattlePassRewards({ ...profile, battlePassPremium: true });
      expect(withPremium.map((r) => r.id)).toEqual(['bp_free_1', 'bp_cyber_1', 'bp_free_2', 'bp_cyber_2']);

      markBattlePassRewardClaimed(['bp_free_1', 'bp_cyber_1']);
      const afterPartialClaim = getClaimableBattlePassRewards({ ...profile, battlePassPremium: true });
      expect(afterPartialClaim.map((r) => r.id)).toEqual(['bp_free_2', 'bp_cyber_2']);
    });
  });

  describe('Pillar 3: Titan Boss Raid 3D & Weekly Rotating World Bosses', () => {
    it('tracks damage, wraps overclock cycle on defeat, and enforces idempotent milestone claims', () => {
      const initial = getWorldBossState();
      expect(initial.bossName).toBe(WORLD_BOSS_META.bossName);
      expect(initial.bossOverclockCycle).toBe(1);

      const hit1 = recordBossRaidDamage(6_000, { countAsSession: true });
      expect(hit1.state.playerTotalDamage).toBe(6_000);
      expect(hit1.state.sessionsCount).toBe(1);
      expect(getClaimableBossMilestonesCount()).toBe(1);

      // Claim Tier 1 milestone (5,000 dmg)
      const c1 = claimBossRaidMilestone(BOSS_RAID_MILESTONES[0].id);
      expect(c1.success).toBe(true);
      expect(c1.milestone?.rewardCoins).toBe(120);

      // Double-claim rejected
      const c1Dup = claimBossRaidMilestone(BOSS_RAID_MILESTONES[0].id);
      expect(c1Dup.success).toBe(false);

      // Unmet milestone (20,000 dmg) rejected
      const c2Premature = claimBossRaidMilestone(BOSS_RAID_MILESTONES[1].id);
      expect(c2Premature.success).toBe(false);

      // Overkill wraps HP & increments overclock cycle
      const massive = recordBossRaidDamage(initial.bossHpRemaining + 10_000);
      expect(massive.bossDefeatedNow).toBe(true);
      expect(massive.state.bossOverclockCycle).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Pillar 5: Weekly Tournament Reset & Guild Team Challenges', () => {
    it('computes deterministic UTC weekly reset countdown and ISO weekKey', () => {
      const countdown = getWeeklyResetCountdown(new Date('2026-12-07T12:00:00Z'));
      expect(countdown.weekKey).toMatch(/^2026-W\d{2}$/);
      expect(countdown.days).toBeGreaterThanOrEqual(0);
      expect(countdown.formatted).toContain('h');
      expect(TOURNAMENT_DIVISIONS.map((d) => d.id)).toEqual(['bronze', 'silver', 'gold', 'apex']);
    });

    it('aggregates Guild Team Challenges from game plays, guild XP, and boss raid damage', () => {
      const games = [
        {
          id: 'boss-raid',
          title: 'Titan Boss Raid 3D',
          genre: 'Action',
          description: '',
          highScore: 4200,
          plays: 10,
          icon: '⚔️',
          themeColor: '',
          accentShadow: '',
        },
      ];
      campaignAndGuildService.contributeToGuild(400);

      const challenges = campaignAndGuildService.getGuildTeamChallenges(games, 7000);
      expect(challenges).toHaveLength(3);
      expect(challenges[0].current).toBe(50); // 42 + 10 capped at 50
      expect(challenges[1].current).toBe(25_000); // 18,500 + 7,000 capped at 25,000
      expect(challenges[2].current).toBe(2_000); // 1,650 + 400 capped at 2,000

      expect(campaignAndGuildService.claimGuildTeamChallenge(challenges[0].id)).toBe(true);
      expect(campaignAndGuildService.claimGuildTeamChallenge(challenges[0].id)).toBe(false);
    });
  });

  describe('Cloud Sync Digest & Authoritative Merge for ZIGAME 3.0 Fields', () => {
    it('detects changes to ZIGAME 3.0 fields in digest and safely bounds them in mergeUserData', () => {
      const base = makeProfile();
      const d1 = computeSyncStateDigest(base, [], [], [], []);
      const d2 = computeSyncStateDigest({ ...base, prestigeLevel: 2 }, [], [], [], []);
      const d3 = computeSyncStateDigest({ ...base, bossRaidDamage: 12000 }, [], [], [], []);
      expect(d1).not.toBe(d2);
      expect(d1).not.toBe(d3);

      const merged = mergeUserData(
        {
          profile: makeProfile({
            coins: 999999,
            prestigeLevel: 9,
            unlockedBanners: ['banner_apex_singularity'],
            battlePassPremium: true,
          }),
          games: [],
          achievements: [],
          missions: [],
          recentlyPlayed: [],
        },
        {
          profile: makeProfile({
            coins: 420,
            prestigeLevel: 3,
            selectedBanner: 'banner_amber_sentinel',
            unlockedBanners: ['banner_amber_sentinel'],
            rareBadges: ['badge_prestige_3'],
            selectedBadges: ['badge_prestige_3'],
            guildId: 'void-walkers',
            guildContributedXp: 900,
            battlePassPremium: false,
            claimedBattlePassIds: ['bp_free_1'],
            bossRaidDamage: 15500,
          }),
          games: [],
          achievements: [],
          missions: [],
          recentlyPlayed: [],
        }
      );

      expect(merged.profile.coins).toBe(420);
      expect(merged.profile.prestigeLevel).toBe(3);
      expect(merged.profile.selectedBanner).toBe('banner_amber_sentinel');
      expect(merged.profile.unlockedBanners).toContain(DEFAULT_BANNER_ID);
      expect(merged.profile.unlockedBanners).toContain('banner_amber_sentinel');
      expect(merged.profile.unlockedBanners).not.toContain('banner_apex_singularity');
      expect(merged.profile.rareBadges).toContain('badge_prestige_3');
      expect(merged.profile.guildId).toBe('void-walkers');
      expect(merged.profile.guildContributedXp).toBe(900);
      expect(merged.profile.battlePassPremium).toBe(false);
      expect(merged.profile.claimedBattlePassIds).toEqual(['bp_free_1']);
      expect(merged.profile.bossRaidDamage).toBe(15500);
    });
  });

  describe('ZIGAME 3.0 Polish & Critical Bug-Fix Regressions', () => {
    it('registers 3D Arena VFX items in authoritative shopCatalog and syncs unlockedVfx & equippedVfxColor cleanly', async () => {
      const { getAuthoritativeCatalogItem, DEFAULT_VFX_IDS, DEFAULT_VFX_COLOR } = await import('../../config/shopCatalog');
      const { economyService } = await import('../../services/economyService');
      const { storageService } = await import('../../services/storageService');

      const solar = getAuthoritativeCatalogItem('vfx_solar_nova');
      expect(solar).not.toBeNull();
      expect(solar?.type).toBe('vfx');
      expect(solar?.cost).toBe(140);

      storageService.saveProfile(makeProfile({ coins: 300 }));
      const buyRes = await economyService.buyItem('vfx_solar_nova');
      expect(buyRes.success).toBe(true);
      expect(buyRes.remainingCoins).toBe(160);

      const base = makeProfile({ unlockedVfx: [...DEFAULT_VFX_IDS], equippedVfxColor: DEFAULT_VFX_COLOR });
      const d1 = computeSyncStateDigest(base, [], [], [], []);
      const d2 = computeSyncStateDigest({ ...base, unlockedVfx: [...DEFAULT_VFX_IDS, 'vfx_solar_nova'], equippedVfxColor: 0xfacc15 }, [], [], [], []);
      expect(d1).not.toBe(d2);

      const merged = mergeUserData(
        {
          profile: makeProfile({ unlockedVfx: [...DEFAULT_VFX_IDS, 'vfx_magenta_flux'], equippedVfxColor: 0xec4899 }),
          games: [],
          achievements: [],
          missions: [],
          recentlyPlayed: [],
        },
        {
          profile: makeProfile({ unlockedVfx: ['vfx_solar_nova'], equippedVfxColor: 0xfacc15 }),
          games: [],
          achievements: [],
          missions: [],
          recentlyPlayed: [],
        }
      );
      expect(merged.profile.unlockedVfx).toContain('vfx_cyan_pulse');
      expect(merged.profile.unlockedVfx).toContain('vfx_solar_nova');
      expect(merged.profile.unlockedVfx).not.toContain('vfx_magenta_flux');
      expect(merged.profile.equippedVfxColor).toBe(0xfacc15);
    });

    it('generates Season 3 special challenge, tracks masteryLevel progress, and resolves authoritative reward', async () => {
      const { challengeService } = await import('../../services/challengeService');
      const { resolveAuthoritativeReward } = await import('../../config/rewardCatalog');
      const { getDefaultFallbackSeason } = await import('../../server/persistence/seasons');

      const fallbackSeason = getDefaultFallbackSeason(Date.now());
      expect(fallbackSeason.seasonId).toBe('season_3_neon_ascension');
      expect(fallbackSeason.name).toBe('Season 3: Neon Ascension');

      const generated = challengeService.generateChallengesIfOutdated([]);
      const special = generated.find((c) => c.frequency === 'special');
      expect(special).toBeDefined();
      expect(special?.id).toBe('special_season_3_neon_ascension');
      expect(special?.title).toBe('Neon Ascension Vanguard');
      expect(special?.description).toContain('Season 3');

      const rewardDef = resolveAuthoritativeReward('special_season_3_neon_ascension', 'challenge');
      expect(rewardDef).not.toBeNull();
      expect(rewardDef?.rewardCoins).toBe(500);
      expect(rewardDef?.rewardXp).toBe(1000);

      const { updatedChallenges, newlyCompleted } = challengeService.updateChallengeProgress({
        gameId: 'boss-raid',
        genre: 'Action',
        score: 2500,
        isPersonalBest: true,
        masteryLevel: 5,
      });

      const updatedSpecial = updatedChallenges.find((c) => c.id === 'special_season_3_neon_ascension');
      expect(updatedSpecial?.progress).toBe(5);
      expect(updatedSpecial?.completed).toBe(true);
      expect(newlyCompleted.some((c) => c.id === 'special_season_3_neon_ascension')).toBe(true);
    });

    it('releases all held virtual touch/keyboard actions via InputManager.releaseAllActions', async () => {
      const { inputManager } = await import('../../services/inputService');
      const released: string[] = [];
      const unsub = inputManager.subscribe({
        onActionUp: (action) => released.push(action),
      });

      inputManager.dispatchAction('LEFT', true, 'touch');
      inputManager.dispatchAction('PRIMARY', true, 'touch');
      inputManager.releaseAllActions('touch');

      expect(released).toContain('LEFT');
      expect(released).toContain('PRIMARY');
      unsub();
    });
  });
});

