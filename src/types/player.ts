export interface SocialPrivacySettings {
  allowFriendRequests: 'everyone' | 'none';
  showActivityFeed: 'public' | 'friends_only' | 'private';
}

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GameMastery {
  gameId: string;
  xp: number;
  level: number;
  milestonesUnlocked: string[];
  highestScore: number;
  totalPlays: number;
  lastEarnedAt?: number;
}

export type HangarChassisId = 'interceptor' | 'hypercar' | 'vanguard-mech';
export type HangarFinishId = 'anodized-carbon' | 'chrome-mirror' | 'brushed-gold' | 'matte-stealth' | 'prism-glass';
export type HangarTrailId = 'cyan-ion' | 'solar-flare' | 'crimson-pulse' | 'emerald-matrix' | 'void-prism';

export type HangarSkillBranchId = 'offense' | 'chrono' | 'bastion';
export type HangarSkillNodeId =
  | 'plasma_overclock'
  | 'emp_capacitor'
  | 'titan_breaker'
  | 'chrono_catalyst'
  | 'vector_thrusters'
  | 'hyper_combo'
  | 'aegis_plating'
  | 'phase_graze'
  | 'dash_capacitor';

export interface HangarSkillModifiers {
  totalTiers: number;
  fireRateMult: number;
  bossDamageMult: number;
  staggerDamageMult: number;
  shockwaveScaleMult: number;
  overdriveChargeMult: number;
  overdriveDurationBonusSec: number;
  scoreMultiplierBonus: number;
  moveSpeedMult: number;
  dashCooldownMult: number;
  bonusShields: number;
  invulnBonusSec: number;
  grazeRadiusMult: number;
  grazeOverdriveBonus: number;
}

export interface PlayerLoadout3D {
  chassisId: HangarChassisId;
  pilotAvatarId: string;
  materialFinish: HangarFinishId;
  primaryHex: string;
  accentHex: string;
  trailEffectId: HangarTrailId;
  announcerEnabled: boolean;
  spatialAudioEnabled: boolean;
  unlockedChassis?: string[];
  unlockedFinishes?: string[];
  unlockedTrails?: string[];
  skillTree?: Partial<Record<HangarSkillNodeId, number>>;
}

export interface PlayerProfile {
  uid?: string;
  username?: string;
  name: string;
  avatar: string;
  colorTheme: string;
  coins: number;
  hasCompletedOnboarding?: boolean;
  onboardingStep?: number;
  favoriteGenre?: string;
  favoriteGames?: string[];
  streak?: number;
  lastPlayDate?: string;
  unlockedAvatars?: string[];
  unlockedThemes?: string[];
  
  // Profile 2.0 additions
  level?: number;
  xp?: number;
  selectedTitle?: string;
  selectedBadges?: string[];
  achievementShowcase?: [string, string, string]; // 3 customizable showcase slots (achievement IDs)
  isPublicProfile?: boolean;
  totalPlaytimeSec?: number;
  socialPrivacy?: SocialPrivacySettings;
  mastery?: Record<string, GameMastery>;

  // ZIGAME 3.0 Prestige, Identity, Guild, Battle Pass & Boss Raid additions
  prestigeLevel?: number;
  selectedBanner?: string;
  unlockedBanners?: string[];
  rareBadges?: string[];
  guildId?: string;
  guildContributedXp?: number;
  battlePassPremium?: boolean;
  claimedBattlePassIds?: string[];
  bossRaidDamage?: number;
  unlockedVfx?: string[];
  equippedVfxColor?: number;

  // ZIGAME 4.0 3D Hangar Loadout & Dynamic Audio Preferences
  loadout3D?: PlayerLoadout3D;

  settings?: {
    reducedMotion?: boolean;
    disableParticles?: boolean;
    disableScreenShake?: boolean;
    musicVolume?: number;
    sfxVolume?: number;
    graphicsQuality?: GraphicsQuality;
  };
}

export interface MasteryTierReward {
  level: number;
  title: string;
  badge: string;
  rewardType: 'title' | 'badge' | 'avatar' | 'theme' | 'coins';
  rewardValue: string | number;
}

export interface RecentlyPlayedEntry {
  gameId: string;
  lastPlayedAt: number;
  lastScore?: number;
  highScore?: number;
  sessionDuration?: number;
  playCount?: number;
}
