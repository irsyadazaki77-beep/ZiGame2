// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeSyncStateDigest,
  hydrateCloudSyncCache,
  clearCloudSyncCache,
  mergeUserData,
  fetchCloudDataDetailed,
  syncDataToCloud,
  DEFAULT_AVATARS,
  DEFAULT_THEMES,
} from '../../services/sync';
import { storageService } from '../../services/storageService';
import { ThreeStageController } from '../../utils/threeStage';
import { PlayerProfile, GameStats, Achievement, DailyMission } from '../../types';

const makeSampleProfile = (overrides: Partial<PlayerProfile> = {}): PlayerProfile => ({
  name: 'NeoPlayer',
  avatar: DEFAULT_AVATARS[0],
  colorTheme: DEFAULT_THEMES[0],
  coins: 500,
  xp: 120,
  level: 2,
  streak: 3,
  totalPlaytimeSec: 600,
  unlockedAvatars: [...DEFAULT_AVATARS],
  unlockedThemes: [...DEFAULT_THEMES],
  ...overrides,
});

const makeSampleGames = (): GameStats[] => [
  {
    id: 'neon-pong',
    title: 'Neon Pong',
    genre: 'Arcade',
    description: 'Neon 3D pong',
    highScore: 1500,
    plays: 4,
    icon: '🏓',
    themeColor: 'from-cyan-500 to-blue-600',
    accentShadow: 'shadow-cyan-500/20',
  },
];

const makeSampleAchievements = (): Achievement[] => [
  {
    id: 'first-play',
    title: 'First Play',
    description: 'Play once',
    gameId: 'neon-pong',
    icon: '🎮',
    unlocked: true,
    unlockedAt: '2026-12-01T00:00:00.000Z',
    rewardCoins: 50,
  },
];

const makeSampleMissions = (): DailyMission[] => [
  {
    id: 'play-3',
    type: 'play_count',
    description: 'Play 3 games today',
    target: 3,
    progress: 1,
    rewardCoins: 100,
    completed: false,
    date: '2026-12-04',
  },
];

describe('Firestore Security Rules, Blueprint Sync & Adaptive 3D Engine', () => {
  beforeEach(() => {
    localStorage.clear();
    clearCloudSyncCache();
  });

  describe('Firestore Rules & Blueprint Audit (Eight Pillars)', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
    const rulesText = fs.readFileSync(rulesPath, 'utf-8');
    const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));

    it('contains default deny-all catch-all, strict hasOnly schema checks, and verified email admin guard', () => {
      expect(rulesText).toContain('match /{document=**}');
      expect(rulesText).toContain('allow read, write: if false;');
      expect(rulesText).toContain('request.auth.token.email_verified == true');
      expect(rulesText).toContain("data.keys().hasOnly([");
      expect(rulesText).toContain('incoming().diff(existing()).affectedKeys().hasOnly([');
      expect(rulesText).toContain("isValidId(id)");
    });

    it('covers every root collection declared in firebase-blueprint.json inside firestore.rules', () => {
      const firestoreCollections = Object.keys(blueprint.firestore || {});
      expect(firestoreCollections.length).toBeGreaterThanOrEqual(15);

      for (const collectionPath of firestoreCollections) {
        const rootSegment = collectionPath.replace(/^\//, '').split('/')[0];
        expect(rulesText).toContain(`match /${rootSegment}/`);
      }
    });

    it('locks sensitive server-authoritative collections against client SDK writes', () => {
      const serverWriteProtectedRoots = [
        'admins',
        'userEconomy',
        'userProgression',
        'userInventory',
        'spinCooldowns',
        'economyTransactions',
        'userClaimedRewards',
        'userGameHistory',
        'leaderboards',
        'rankedLeaderboards',
        'seasonalLeaderboards',
        'competitiveProfiles',
        'seasons',
        'rankedSessions',
        'gameSessions',
        'suspiciousScores',
        'userSecurity',
        'securityEvents',
        'rateLimits',
        'processedActions',
      ];

      for (const root of serverWriteProtectedRoots) {
        const matchIdx = rulesText.indexOf(`match /${root}/`);
        expect(matchIdx).toBeGreaterThan(-1);
        const blockSlice = rulesText.slice(matchIdx, matchIdx + 400);
        expect(blockSlice).toMatch(/allow\s+(?:read,\s*)?write:\s*if\s*false;|allow\s+list,\s*write:\s*if\s*false;/);
      }
    });
  });

  describe('Cloud Sync Digest, Offline Recovery & Authoritative Merge', () => {
    it('produces deterministic state digests that ignore coin inflation attempts and detect real changes', () => {
      const profile = makeSampleProfile();
      const games = makeSampleGames();
      const achievements = makeSampleAchievements();
      const missions = makeSampleMissions();

      const d1 = computeSyncStateDigest(profile, games, achievements, missions, []);
      const d2 = computeSyncStateDigest({ ...profile, coins: 999999 }, games, achievements, missions, []);
      const d3 = computeSyncStateDigest({ ...profile, name: 'CyberAce' }, games, achievements, missions, []);

      expect(d1).toBe(d2);
      expect(d1).not.toBe(d3);
    });

    it('treats cloud state as authoritative over local guest inflation during mergeUserData', () => {
      const inflatedLocalProfile = makeSampleProfile({
        name: 'GuestCheater',
        coins: 999999,
        xp: 50000,
        unlockedAvatars: ['👑', ...DEFAULT_AVATARS],
      });
      const localGames = [{ ...makeSampleGames()[0], highScore: 999999, plays: 200 }];

      const merged = mergeUserData(
        {
          profile: inflatedLocalProfile,
          games: localGames,
          achievements: makeSampleAchievements(),
          missions: makeSampleMissions(),
          recentlyPlayed: [],
        },
        {
          profile: makeSampleProfile({
            name: 'VerifiedHero',
            coins: 550,
            xp: 300,
            level: 3,
          }),
          games: [{ ...makeSampleGames()[0], highScore: 2200, plays: 6 }],
          achievements: [],
          missions: [],
          recentlyPlayed: [],
        }
      );

      expect(merged.profile.coins).toBe(550);
      expect(merged.profile.xp).toBe(300);
      expect(merged.profile.name).toBe('VerifiedHero');
      expect(merged.profile.unlockedAvatars).not.toContain('👑');
      expect(merged.games[0].highScore).toBe(2200);
      expect(merged.games[0].plays).toBe(6);
    });

    it('tracks pending offline cloud sync flag cleanly and skips writes in guest/unauthenticated mode', async () => {
      expect(storageService.hasPendingCloudSync()).toBe(false);
      storageService.setPendingCloudSync(true);
      expect(storageService.hasPendingCloudSync()).toBe(true);

      storageService.clearOfflineMutations();
      expect(storageService.hasPendingCloudSync()).toBe(false);

      const detailed = await fetchCloudDataDetailed();
      expect(detailed.status).toBe('error');

      const synced = await syncDataToCloud(
        makeSampleProfile(),
        makeSampleGames(),
        makeSampleAchievements(),
        makeSampleMissions(),
        []
      );
      expect(synced).toBe(false);

      hydrateCloudSyncCache('uid_123', {
        profile: makeSampleProfile(),
        games: makeSampleGames(),
        achievements: makeSampleAchievements(),
        missions: makeSampleMissions(),
        recentlyPlayed: [],
      }, { markAsSynced: true });
      clearCloudSyncCache('uid_123');
    });
  });

  describe('ThreeStageController Adaptive AA Metrics Contract', () => {
    it('exposes adaptive quality, LOD, and metrics accessors on prototype', () => {
      expect(typeof ThreeStageController.prototype.getLodLevel).toBe('function');
      expect(typeof ThreeStageController.prototype.isPostProcessingActive).toBe('function');
      expect(typeof ThreeStageController.prototype.getAdaptiveMetrics).toBe('function');
    });
  });
});
