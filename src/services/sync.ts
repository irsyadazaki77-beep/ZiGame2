import { isFirebaseReady, auth, db, doc, getDoc, setDoc, handleFirestoreError, OperationType } from './firebase';
import { PlayerProfile, GameStats, Achievement, DailyMission, RecentlyPlayedEntry } from '../types';
import { storageService } from './storageService';
import { withRetry, classifyError } from '../utils/resilience';
import { logger } from '../utils/logger';
import { ECONOMY_BALANCE_CONFIG } from '../config/balanceConfig';
import { DEFAULT_BANNER_ID, DEFAULT_RARE_BADGES, MAX_PRESTIGE_LEVEL } from '../config/prestigeConfig';
import { DEFAULT_VFX_IDS, DEFAULT_VFX_COLOR } from '../config/shopCatalog';

export interface CloudSavePayload {
  schemaVersion: number;
  revision: number;
  updatedAt: number;
  userId: string;
  deviceId: string;
  profile: PlayerProfile;
  games: GameStats[];
  achievements: Achievement[];
  missions: DailyMission[];
  recentlyPlayed: RecentlyPlayedEntry[];
}

export interface CloudFetchResult {
  status: 'found' | 'not_found' | 'error';
  data: Record<string, any> | null;
  error?: unknown;
}

export interface SyncToCloudOptions {
  force?: boolean;
}

interface CachedCloudSyncState {
  lastSyncedDigest: string | null;
  coins: number | null;
  unlockedAvatars: string[] | null;
  unlockedThemes: string[] | null;
}

const cloudSyncCache = new Map<string, CachedCloudSyncState>();

function fnv1aHash(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function computeSyncStateDigest(
  profile: PlayerProfile,
  games: GameStats[],
  achievements: Achievement[],
  missions: DailyMission[],
  recentlyPlayed: RecentlyPlayedEntry[] = []
): string {
  const canonical = {
    p: {
      name: (profile.name || 'PLAYER').slice(0, 64),
      avatar: (profile.avatar || '').slice(0, 32),
      colorTheme: (profile.colorTheme || '').slice(0, 32),
      xp: profile.xp || 0,
      level: profile.level || 1,
      streak: profile.streak || 0,
      lastPlayDate: profile.lastPlayDate || '',
      totalPlaytimeSec: profile.totalPlaytimeSec || 0,
      mastery: profile.mastery || {},
      hasCompletedOnboarding: Boolean(profile.hasCompletedOnboarding),
      onboardingStep: profile.onboardingStep || 0,
      favoriteGenre: profile.favoriteGenre || '',
      favoriteGames: profile.favoriteGames || [],
      selectedTitle: profile.selectedTitle || '',
      selectedBadges: profile.selectedBadges || [],
      prestigeLevel: profile.prestigeLevel || 0,
      selectedBanner: profile.selectedBanner || DEFAULT_BANNER_ID,
      unlockedBanners: profile.unlockedBanners || [DEFAULT_BANNER_ID],
      rareBadges: profile.rareBadges || DEFAULT_RARE_BADGES,
      guildId: profile.guildId || 'nova-syndicate',
      guildContributedXp: profile.guildContributedXp || 0,
      battlePassPremium: Boolean(profile.battlePassPremium),
      claimedBattlePassIds: profile.claimedBattlePassIds || [],
      bossRaidDamage: profile.bossRaidDamage || 0,
      unlockedVfx: profile.unlockedVfx || DEFAULT_VFX_IDS,
      equippedVfxColor: typeof profile.equippedVfxColor === 'number' ? profile.equippedVfxColor : DEFAULT_VFX_COLOR,
      loadout3D: profile.loadout3D || null,
      isPublicProfile: profile.isPublicProfile ?? true,
      settings: profile.settings || {}
    },
    g: games.slice(0, 100).map((g) => `${g.id}:${g.highScore}:${g.plays}`),
    a: achievements.slice(0, 300).map((a) => `${a.id}:${a.unlocked ? 1 : 0}`),
    m: missions.slice(0, 50).map((m) => `${m.id}:${m.progress}:${m.completed ? 1 : 0}`),
    r: recentlyPlayed.slice(0, 20).map((r) => `${r.gameId}:${r.lastPlayedAt}:${r.lastScore ?? ''}`)
  };
  return fnv1aHash(JSON.stringify(canonical));
}

export function hydrateCloudSyncCache(
  uid: string,
  state: {
    profile: PlayerProfile;
    games: GameStats[];
    achievements: Achievement[];
    missions: DailyMission[];
    recentlyPlayed: RecentlyPlayedEntry[];
  },
  options?: { markAsSynced?: boolean }
): void {
  if (!uid) return;
  const digest = options?.markAsSynced
    ? computeSyncStateDigest(
        state.profile,
        state.games,
        state.achievements,
        state.missions,
        state.recentlyPlayed
      )
    : cloudSyncCache.get(uid)?.lastSyncedDigest ?? null;

  cloudSyncCache.set(uid, {
    lastSyncedDigest: digest,
    coins: typeof state.profile.coins === 'number' ? Math.max(0, Math.floor(state.profile.coins)) : null,
    unlockedAvatars: Array.isArray(state.profile.unlockedAvatars)
      ? Array.from(new Set([...DEFAULT_AVATARS, ...state.profile.unlockedAvatars])).slice(0, 64)
      : null,
    unlockedThemes: Array.isArray(state.profile.unlockedThemes)
      ? Array.from(new Set([...DEFAULT_THEMES, ...state.profile.unlockedThemes])).slice(0, 64)
      : null
  });
}

export function clearCloudSyncCache(uid?: string): void {
  if (uid) {
    cloudSyncCache.delete(uid);
  } else {
    cloudSyncCache.clear();
  }
}

function getDeviceId(): string {
  let id = localStorage.getItem('zigame_device_id');
  if (!id) {
    id = 'dev_' + Math.random().toString(36).substring(2, 10) + '_' + Date.now().toString(36);
    localStorage.setItem('zigame_device_id', id);
  }
  return id.slice(0, 128);
}

export const DEFAULT_AVATARS = ['🤖', '🕹️', '👾', '🚀', '🦊', '🐱', '🐶', '🐼'];
export const DEFAULT_THEMES = ['indigo', 'purple', 'rose', 'emerald', '#6366f1', '#a855f7', '#f43f5e', '#10b981'];

/**
 * Safely merges only UI/accessibility/control preferences from local storage when cloud settings are unset.
 * Never carries over coins, XP, levels, scores, or inventory.
 */
function mergeSafeUiSettings(
  localSettings: PlayerProfile['settings'] | undefined,
  cloudSettings: PlayerProfile['settings'] | undefined
): PlayerProfile['settings'] | undefined {
  if (!localSettings && !cloudSettings) return undefined;
  return {
    ...(localSettings || {}),
    ...(cloudSettings || {})
  };
}

/**
 * Resolves cloud state as the single authoritative source of truth for authenticated users.
 * Local guest coins, inventory, XP, levels, ranked/high scores, achievements, and missions
 * NEVER overwrite or inflate Firestore cloud state upon login.
 */
export function mergeUserData(
  local: {
    profile: PlayerProfile;
    games: GameStats[];
    achievements: Achievement[];
    missions: DailyMission[];
    recentlyPlayed: RecentlyPlayedEntry[];
  },
  cloud: Partial<CloudSavePayload>
): {
  profile: PlayerProfile;
  games: GameStats[];
  achievements: Achievement[];
  missions: DailyMission[];
  recentlyPlayed: RecentlyPlayedEntry[];
} {
  const cloudProfile = cloud?.profile || ({} as Partial<PlayerProfile>);
  const hasCloudProfile = Boolean(cloud && cloud.profile);

  // Inventory / Cosmetics: strictly authoritative from cloud (or starter defaults for new cloud accounts)
  const authoritativeAvatars = hasCloudProfile && Array.isArray(cloudProfile.unlockedAvatars)
    ? Array.from(new Set([...DEFAULT_AVATARS, ...cloudProfile.unlockedAvatars])).slice(0, 64)
    : [...DEFAULT_AVATARS];

  const authoritativeThemes = hasCloudProfile && Array.isArray(cloudProfile.unlockedThemes)
    ? Array.from(new Set([...DEFAULT_THEMES, ...cloudProfile.unlockedThemes])).slice(0, 64)
    : [...DEFAULT_THEMES];

  const selectedAvatar = hasCloudProfile && cloudProfile.avatar && authoritativeAvatars.includes(cloudProfile.avatar)
    ? cloudProfile.avatar.slice(0, 32)
    : DEFAULT_AVATARS[0];

  const selectedTheme = hasCloudProfile && cloudProfile.colorTheme && authoritativeThemes.includes(cloudProfile.colorTheme)
    ? cloudProfile.colorTheme.slice(0, 32)
    : DEFAULT_THEMES[0];

  // Economy & Progression: strictly cloud authoritative, never trust localStorage guest balances or XP
  const starterCoins = ECONOMY_BALANCE_CONFIG.starterCoins;
  const resolvedCoins = hasCloudProfile && typeof cloudProfile.coins === 'number'
    ? Math.max(0, Math.floor(cloudProfile.coins))
    : starterCoins;

  const safeSettings = mergeSafeUiSettings(local.profile.settings, cloudProfile.settings);

  const authoritativeBanners = hasCloudProfile && Array.isArray(cloudProfile.unlockedBanners)
    ? Array.from(new Set([
        DEFAULT_BANNER_ID,
        ...cloudProfile.unlockedBanners.filter((b): b is string => typeof b === 'string').map((b) => b.slice(0, 64))
      ])).slice(0, 32)
    : [DEFAULT_BANNER_ID];

  const selectedBanner = hasCloudProfile && typeof cloudProfile.selectedBanner === 'string' && authoritativeBanners.includes(cloudProfile.selectedBanner)
    ? cloudProfile.selectedBanner.slice(0, 64)
    : DEFAULT_BANNER_ID;

  const authoritativeRareBadges = hasCloudProfile && Array.isArray(cloudProfile.rareBadges)
    ? Array.from(new Set([
        ...DEFAULT_RARE_BADGES,
        ...cloudProfile.rareBadges.filter((b): b is string => typeof b === 'string').map((b) => b.slice(0, 64))
      ])).slice(0, 32)
    : [...DEFAULT_RARE_BADGES];

  const safeSelectedBadges = hasCloudProfile && Array.isArray(cloudProfile.selectedBadges)
    ? cloudProfile.selectedBadges.filter((b): b is string => typeof b === 'string').map((b) => b.slice(0, 64)).slice(0, 10)
    : [];

  const safePrestigeLevel = hasCloudProfile && typeof cloudProfile.prestigeLevel === 'number' && Number.isFinite(cloudProfile.prestigeLevel)
    ? Math.max(0, Math.min(MAX_PRESTIGE_LEVEL, Math.floor(cloudProfile.prestigeLevel)))
    : 0;

  const safeGuildId = hasCloudProfile && typeof cloudProfile.guildId === 'string' && cloudProfile.guildId.trim()
    ? cloudProfile.guildId.slice(0, 64)
    : 'nova-syndicate';

  const safeGuildContributedXp = hasCloudProfile && typeof cloudProfile.guildContributedXp === 'number' && Number.isFinite(cloudProfile.guildContributedXp)
    ? Math.max(0, Math.floor(cloudProfile.guildContributedXp))
    : 0;

  const safeClaimedBattlePassIds = hasCloudProfile && Array.isArray(cloudProfile.claimedBattlePassIds)
    ? Array.from(new Set(cloudProfile.claimedBattlePassIds.filter((id): id is string => typeof id === 'string').map((id) => id.slice(0, 64)))).slice(0, 150)
    : [];

  const safeBossRaidDamage = hasCloudProfile && typeof cloudProfile.bossRaidDamage === 'number' && Number.isFinite(cloudProfile.bossRaidDamage)
    ? Math.max(0, Math.floor(cloudProfile.bossRaidDamage))
    : 0;

  const authoritativeVfx = hasCloudProfile && Array.isArray(cloudProfile.unlockedVfx)
    ? Array.from(new Set([
        ...DEFAULT_VFX_IDS,
        ...cloudProfile.unlockedVfx.filter((v): v is string => typeof v === 'string').map((v) => v.slice(0, 64))
      ])).slice(0, 32)
    : [...DEFAULT_VFX_IDS];

  const safeEquippedVfxColor = hasCloudProfile && typeof cloudProfile.equippedVfxColor === 'number' && Number.isFinite(cloudProfile.equippedVfxColor)
    ? Math.max(0, Math.min(0xffffff, Math.floor(cloudProfile.equippedVfxColor)))
    : DEFAULT_VFX_COLOR;

  const mergedProfile: PlayerProfile = {
    uid: hasCloudProfile ? cloudProfile.uid : undefined,
    username: hasCloudProfile ? cloudProfile.username : undefined,
    name: (hasCloudProfile && cloudProfile.name ? cloudProfile.name : (local.profile.name || 'PLAYER')).slice(0, 64),
    avatar: selectedAvatar,
    colorTheme: selectedTheme,
    coins: resolvedCoins,
    xp: hasCloudProfile && typeof cloudProfile.xp === 'number' ? cloudProfile.xp : 0,
    level: hasCloudProfile && typeof cloudProfile.level === 'number' ? cloudProfile.level : 1,
    streak: hasCloudProfile && typeof cloudProfile.streak === 'number' ? cloudProfile.streak : 0,
    lastPlayDate: hasCloudProfile ? cloudProfile.lastPlayDate : undefined,
    totalPlaytimeSec: hasCloudProfile && typeof cloudProfile.totalPlaytimeSec === 'number' ? cloudProfile.totalPlaytimeSec : 0,
    mastery: hasCloudProfile && cloudProfile.mastery ? cloudProfile.mastery : {},
    hasCompletedOnboarding: hasCloudProfile ? cloudProfile.hasCompletedOnboarding : local.profile.hasCompletedOnboarding,
    onboardingStep: hasCloudProfile ? cloudProfile.onboardingStep : local.profile.onboardingStep,
    favoriteGenre: hasCloudProfile ? cloudProfile.favoriteGenre : local.profile.favoriteGenre,
    favoriteGames: hasCloudProfile && Array.isArray(cloudProfile.favoriteGames) ? cloudProfile.favoriteGames : [],
    selectedTitle: hasCloudProfile && typeof cloudProfile.selectedTitle === 'string' ? cloudProfile.selectedTitle.slice(0, 64) : undefined,
    selectedBadges: safeSelectedBadges,
    achievementShowcase: hasCloudProfile ? cloudProfile.achievementShowcase : undefined,
    isPublicProfile: hasCloudProfile ? cloudProfile.isPublicProfile : true,
    socialPrivacy: hasCloudProfile ? cloudProfile.socialPrivacy : local.profile.socialPrivacy,
    settings: safeSettings,
    unlockedAvatars: authoritativeAvatars,
    unlockedThemes: authoritativeThemes,
    prestigeLevel: safePrestigeLevel,
    selectedBanner,
    unlockedBanners: authoritativeBanners,
    rareBadges: authoritativeRareBadges,
    guildId: safeGuildId,
    guildContributedXp: safeGuildContributedXp,
    battlePassPremium: hasCloudProfile ? Boolean(cloudProfile.battlePassPremium) : false,
    claimedBattlePassIds: safeClaimedBattlePassIds,
    bossRaidDamage: safeBossRaidDamage,
    unlockedVfx: authoritativeVfx,
    equippedVfxColor: safeEquippedVfxColor,
    loadout3D: hasCloudProfile && cloudProfile.loadout3D ? cloudProfile.loadout3D : local.profile.loadout3D,
  };

  // Strip any administrative or privilege-escalating fields
  delete (mergedProfile as any).isAdmin;
  delete (mergedProfile as any).isBanned;
  delete (mergedProfile as any).role;
  delete (mergedProfile as any).verifiedBalance;

  // Games: strictly cloud authoritative high scores & play counts (zero out unverified local guest progress)
  const cloudGames = Array.isArray(cloud?.games) ? cloud.games : [];
  const mergedGames = local.games.map(localG => {
    const cloudG = cloudGames.find(cg => cg.id === localG.id);
    return {
      ...localG,
      highScore: cloudG ? Math.max(0, Number(cloudG.highScore) || 0) : 0,
      plays: cloudG ? Math.max(0, Number(cloudG.plays) || 0) : 0
    };
  });

  // Achievements: strictly cloud authoritative unlocked state
  const cloudAch = Array.isArray(cloud?.achievements) ? cloud.achievements : [];
  const mergedAchievements = local.achievements.map(localA => {
    const cloudA = cloudAch.find(ca => ca.id === localA.id);
    const isUnlocked = Boolean(cloudA?.unlocked);
    return {
      ...localA,
      unlocked: isUnlocked,
      unlockedAt: isUnlocked ? cloudA?.unlockedAt : undefined
    };
  });

  // Missions & Recently Played: strictly from cloud
  const mergedMissions = Array.isArray(cloud?.missions) ? cloud.missions.slice(0, 50) : [];
  const mergedRecentlyPlayed = Array.isArray(cloud?.recentlyPlayed)
    ? [...cloud.recentlyPlayed].sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 20)
    : [];

  return {
    profile: mergedProfile,
    games: mergedGames,
    achievements: mergedAchievements,
    missions: mergedMissions,
    recentlyPlayed: mergedRecentlyPlayed
  };
}

/**
 * Backward compatibility alias for resolveCloudConflict
 */
export const resolveCloudConflict = mergeUserData;

export const syncDataToCloud = async (
  profile: PlayerProfile,
  games: GameStats[],
  achievements: Achievement[],
  missions: DailyMission[],
  recentlyPlayed: RecentlyPlayedEntry[] = [],
  options: SyncToCloudOptions = {}
): Promise<boolean> => {
  // Never persist offline guest snapshots or enqueue them to overwrite authenticated cloud accounts
  if (!isFirebaseReady() || !auth?.currentUser || !db) {
    return false;
  }

  const uid = auth.currentUser.uid;
  const userPath = `users/${uid}`;
  const stateDigest = computeSyncStateDigest(profile, games, achievements, missions, recentlyPlayed);
  const cached = cloudSyncCache.get(uid);

  if (!options.force && cached?.lastSyncedDigest === stateDigest && !storageService.hasPendingCloudSync()) {
    return true;
  }

  try {
    const userRef = doc(db, 'users', uid);

    await withRetry(async () => {
      let cloudCoins: number | null = cached?.coins ?? null;
      let cloudUnlockedAvatars: string[] | null = cached?.unlockedAvatars ?? null;
      let cloudUnlockedThemes: string[] | null = cached?.unlockedThemes ?? null;

      // Only perform a pre-write read if authoritative economy cache hasn't been hydrated yet for this UID
      if (cloudCoins === null || cloudUnlockedAvatars === null || cloudUnlockedThemes === null) {
        try {
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            const currentData = snap.data();
            if (currentData?.profile) {
              if (typeof currentData.profile.coins === 'number') {
                cloudCoins = currentData.profile.coins;
              }
              if (Array.isArray(currentData.profile.unlockedAvatars)) {
                cloudUnlockedAvatars = currentData.profile.unlockedAvatars;
              }
              if (Array.isArray(currentData.profile.unlockedThemes)) {
                cloudUnlockedThemes = currentData.profile.unlockedThemes;
              }
            }
          }
        } catch (readErr) {
          const classified = classifyError(readErr);
          if (classified.code === 'PERMISSION_DENIED' || classified.code === 'AUTH_EXPIRED') {
            handleFirestoreError(readErr, OperationType.GET, userPath);
            throw classified;
          }
        }
      }

      const safeCoins = cloudCoins !== null
        ? Math.max(0, Math.floor(cloudCoins))
        : ECONOMY_BALANCE_CONFIG.starterCoins;

      const safeUnlockedAvatars = cloudUnlockedAvatars !== null
        ? Array.from(new Set([...DEFAULT_AVATARS, ...cloudUnlockedAvatars])).slice(0, 64)
        : [...DEFAULT_AVATARS];

      const safeUnlockedThemes = cloudUnlockedThemes !== null
        ? Array.from(new Set([...DEFAULT_THEMES, ...cloudUnlockedThemes])).slice(0, 64)
        : [...DEFAULT_THEMES];

      const safeAvatar = (profile.avatar && safeUnlockedAvatars.includes(profile.avatar)
        ? profile.avatar
        : DEFAULT_AVATARS[0]).slice(0, 32);

      const safeTheme = (profile.colorTheme && safeUnlockedThemes.includes(profile.colorTheme)
        ? profile.colorTheme
        : DEFAULT_THEMES[0]).slice(0, 32);

      const safeUnlockedBanners = Array.from(new Set([
        DEFAULT_BANNER_ID,
        ...(Array.isArray(profile.unlockedBanners)
          ? profile.unlockedBanners.filter((b): b is string => typeof b === 'string').map((b) => b.slice(0, 64))
          : [])
      ])).slice(0, 32);

      const safeSelectedBanner = (typeof profile.selectedBanner === 'string' && safeUnlockedBanners.includes(profile.selectedBanner)
        ? profile.selectedBanner
        : DEFAULT_BANNER_ID).slice(0, 64);

      const safeRareBadges = Array.from(new Set([
        ...DEFAULT_RARE_BADGES,
        ...(Array.isArray(profile.rareBadges)
          ? profile.rareBadges.filter((b): b is string => typeof b === 'string').map((b) => b.slice(0, 64))
          : [])
      ])).slice(0, 32);

      const safeSelectedBadges = Array.isArray(profile.selectedBadges)
        ? profile.selectedBadges.filter((b): b is string => typeof b === 'string').map((b) => b.slice(0, 64)).slice(0, 10)
        : [];

      const safeClaimedBattlePassIds = Array.isArray(profile.claimedBattlePassIds)
        ? Array.from(new Set(profile.claimedBattlePassIds.filter((id): id is string => typeof id === 'string').map((id) => id.slice(0, 64)))).slice(0, 150)
        : [];

      const safeUnlockedVfx = Array.from(new Set([
        ...DEFAULT_VFX_IDS,
        ...(Array.isArray(profile.unlockedVfx)
          ? profile.unlockedVfx.filter((v): v is string => typeof v === 'string').map((v) => v.slice(0, 64))
          : [])
      ])).slice(0, 32);

      const safeEquippedVfxColor = typeof profile.equippedVfxColor === 'number' && Number.isFinite(profile.equippedVfxColor)
        ? Math.max(0, Math.min(0xffffff, Math.floor(profile.equippedVfxColor)))
        : DEFAULT_VFX_COLOR;

      const sanitizedProfile: PlayerProfile = {
        ...profile,
        name: (profile.name || 'PLAYER').slice(0, 64),
        avatar: safeAvatar,
        colorTheme: safeTheme,
        coins: safeCoins,
        unlockedAvatars: safeUnlockedAvatars,
        unlockedThemes: safeUnlockedThemes,
        ...(typeof profile.selectedTitle === 'string' ? { selectedTitle: profile.selectedTitle.slice(0, 64) } : {}),
        selectedBadges: safeSelectedBadges,
        prestigeLevel: Math.max(0, Math.min(MAX_PRESTIGE_LEVEL, Math.floor(Number(profile.prestigeLevel) || 0))),
        selectedBanner: safeSelectedBanner,
        unlockedBanners: safeUnlockedBanners,
        rareBadges: safeRareBadges,
        guildId: (typeof profile.guildId === 'string' && profile.guildId.trim() ? profile.guildId : 'nova-syndicate').slice(0, 64),
        guildContributedXp: Math.max(0, Math.floor(Number(profile.guildContributedXp) || 0)),
        battlePassPremium: Boolean(profile.battlePassPremium),
        claimedBattlePassIds: safeClaimedBattlePassIds,
        bossRaidDamage: Math.max(0, Math.floor(Number(profile.bossRaidDamage) || 0)),
        unlockedVfx: safeUnlockedVfx,
        equippedVfxColor: safeEquippedVfxColor,
      };

      delete (sanitizedProfile as any).isAdmin;
      delete (sanitizedProfile as any).isBanned;
      delete (sanitizedProfile as any).role;
      delete (sanitizedProfile as any).verifiedBalance;

      const payload: CloudSavePayload = {
        schemaVersion: Math.max(1, Math.min(1000, storageService.getSchemaVersion())),
        revision: Math.max(0, storageService.getStorageRevision()),
        updatedAt: Date.now(),
        userId: uid,
        deviceId: getDeviceId(),
        profile: sanitizedProfile,
        games: games.slice(0, 100),
        achievements: achievements.slice(0, 300),
        missions: missions.slice(0, 50),
        recentlyPlayed: recentlyPlayed.slice(0, 20)
      };

      await setDoc(userRef, payload, { merge: true });
      cloudSyncCache.set(uid, {
        lastSyncedDigest: stateDigest,
        coins: safeCoins,
        unlockedAvatars: safeUnlockedAvatars,
        unlockedThemes: safeUnlockedThemes
      });
      logger.info('Cloud state synchronized', { code: 'SYNC_OK', userId: uid });
    }, { maxRetries: 2, initialDelayMs: 450 });

    storageService.clearOfflineMutations();
    return true;
  } catch (error) {
    const classified = classifyError(error);
    if (classified.code === 'PERMISSION_DENIED') {
      try {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      } catch {
        // Error already logged with structured context
      }
      logger.warn('Cloud sync skipped due to permissions', { code: classified.code });
    } else if (classified.code === 'AUTH_EXPIRED') {
      logger.warn('Cloud sync skipped due to expired session', { code: classified.code });
    } else {
      storageService.setPendingCloudSync(true);
      logger.warn('Cloud sync queued for next reconnect after offline/network failure', {
        code: 'CLOUD_SYNC_QUEUED',
        error: error as Error
      });
    }
    return false;
  }
};

export const fetchCloudDataDetailed = async (): Promise<CloudFetchResult> => {
  if (!isFirebaseReady() || !auth?.currentUser || !db) {
    return { status: 'error', data: null };
  }

  const uid = auth.currentUser.uid;
  const userPath = `users/${uid}`;

  try {
    const userRef = doc(db, 'users', uid);

    const docSnap = await withRetry(async () => {
      return await getDoc(userRef);
    }, { maxRetries: 2, initialDelayMs: 350 });

    if (docSnap.exists()) {
      return { status: 'found', data: docSnap.data() };
    }
    return { status: 'not_found', data: null };
  } catch (error) {
    const classified = classifyError(error);
    if (classified.code === 'PERMISSION_DENIED') {
      try {
        handleFirestoreError(error, OperationType.GET, userPath);
      } catch {
        // Error logged with structured context
      }
      logger.warn('Cloud fetch skipped due to permissions', { code: classified.code });
    } else if (classified.code === 'AUTH_EXPIRED') {
      logger.warn('Cloud fetch skipped due to expired session', { code: classified.code });
    } else {
      logger.warn('Failed to fetch from cloud (offline fallback active)', {
        code: 'CLOUD_FETCH_FAILED',
        error: error as Error
      });
    }
    return { status: 'error', data: null, error };
  }
};

export const fetchCloudData = async (): Promise<any | null> => {
  const res = await fetchCloudDataDetailed();
  return res.status === 'found' ? res.data : null;
};
