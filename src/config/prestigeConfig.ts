import { PlayerProfile } from '../types';

export interface PrestigeTierMeta {
  level: number;
  name: string;
  badgeIcon: string;
  accentHex: string;
  xpMultiplier: number;
  rewardBannerId: string;
  rewardBadgeId: string;
  bonusCoins: number;
}

export interface ProfileBannerDefinition {
  id: string;
  name: string;
  subtitle: string;
  gradientCss: string;
  accentHex: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  unlockHint: string;
}

export interface RareBadgeDefinition {
  id: string;
  name: string;
  icon: string;
  description: string;
  rarity: 'rare' | 'epic' | 'legendary' | 'mythic';
  accentHex: string;
  unlockHint: string;
}

export const PRESTIGE_UNLOCK_LEVEL = 25;
export const MAX_PRESTIGE_LEVEL = 10;

export const PRESTIGE_TIERS: PrestigeTierMeta[] = [
  {
    level: 1,
    name: 'Neon Initiate',
    badgeIcon: '✦',
    accentHex: '#22d3ee',
    xpMultiplier: 1.15,
    rewardBannerId: 'banner_cyan_overdrive',
    rewardBadgeId: 'badge_prestige_1',
    bonusCoins: 300,
  },
  {
    level: 2,
    name: 'Cyber Ascendant',
    badgeIcon: '❖',
    accentHex: '#818cf8',
    xpMultiplier: 1.3,
    rewardBannerId: 'banner_indigo_nebula',
    rewardBadgeId: 'badge_prestige_2',
    bonusCoins: 450,
  },
  {
    level: 3,
    name: 'Solar Vanguard',
    badgeIcon: '❂',
    accentHex: '#f59e0b',
    xpMultiplier: 1.45,
    rewardBannerId: 'banner_amber_sentinel',
    rewardBadgeId: 'badge_prestige_3',
    bonusCoins: 600,
  },
  {
    level: 4,
    name: 'Void Sovereign',
    badgeIcon: '✪',
    accentHex: '#d946ef',
    xpMultiplier: 1.6,
    rewardBannerId: 'banner_synthwave_crown',
    rewardBadgeId: 'badge_prestige_4',
    bonusCoins: 800,
  },
  {
    level: 5,
    name: 'Apex Singularity',
    badgeIcon: '👑',
    accentHex: '#f43f5e',
    xpMultiplier: 1.75,
    rewardBannerId: 'banner_apex_singularity',
    rewardBadgeId: 'badge_prestige_5',
    bonusCoins: 1000,
  },
];

export const PROFILE_BANNERS: ProfileBannerDefinition[] = [
  {
    id: 'banner_obsidian_grid',
    name: 'Obsidian Grid',
    subtitle: 'Standar Arena Siber ZIGAME',
    gradientCss: 'linear-gradient(125deg, #090e1b 0%, #101d3b 55%, #071b2e 100%)',
    accentHex: '#38bdf8',
    rarity: 'common',
    unlockHint: 'Tersedia sejak awal',
  },
  {
    id: 'banner_cyan_overdrive',
    name: 'Cyan Overdrive',
    subtitle: 'Arus Foton Kecepatan Tinggi',
    gradientCss: 'linear-gradient(125deg, #041322 0%, #0e7490 52%, #1e1b4b 100%)',
    accentHex: '#22d3ee',
    rarity: 'rare',
    unlockHint: 'Prestige 1 atau Cyber Pass Tier 15',
  },
  {
    id: 'banner_indigo_nebula',
    name: 'Indigo Nebula',
    subtitle: 'Kabut Kosmik Sektor Dalam',
    gradientCss: 'linear-gradient(125deg, #0c0a24 0%, #3730a3 52%, #581c87 100%)',
    accentHex: '#818cf8',
    rarity: 'epic',
    unlockHint: 'Prestige 2 atau Liga Gold',
  },
  {
    id: 'banner_amber_sentinel',
    name: 'Amber Sentinel',
    subtitle: 'Perisai Emas Reaktor Titan',
    gradientCss: 'linear-gradient(125deg, #170d06 0%, #b45309 50%, #7c2d12 100%)',
    accentHex: '#f59e0b',
    rarity: 'epic',
    unlockHint: 'Prestige 3 atau Cyber Pass Tier 30',
  },
  {
    id: 'banner_titan_breaker',
    name: 'Titan Slayer Holo',
    subtitle: 'Trofi Penakluk Chrono-Titan Omega',
    gradientCss: 'linear-gradient(125deg, #081226 0%, #0284c7 45%, #be123c 100%)',
    accentHex: '#22d3ee',
    rarity: 'legendary',
    unlockHint: 'Beri 25.000+ Damage di Titan Boss Raid 3D',
  },
  {
    id: 'banner_synthwave_crown',
    name: 'Synthwave Horizon',
    subtitle: 'Cakrawala Neon Abadi',
    gradientCss: 'linear-gradient(125deg, #1a0624 0%, #a21caf 50%, #4338ca 100%)',
    accentHex: '#e879f9',
    rarity: 'legendary',
    unlockHint: 'Prestige 4 atau Cyber Pass Tier 45',
  },
  {
    id: 'banner_cyber_matrix',
    name: 'Matriks Siber S3',
    subtitle: 'Jalur Neon Hijau Season 3 Tier 35',
    gradientCss: 'linear-gradient(125deg, #04150f 0%, #059669 48%, #0f172a 100%)',
    accentHex: '#10b981',
    rarity: 'epic',
    unlockHint: 'Battle Pass Season 3 Tier 35 (Free Track)',
  },
  {
    id: 'banner_neon_ascension',
    name: 'Neon Ascension S3',
    subtitle: 'Edisi Eksklusif Season 3 Cyber Pass',
    gradientCss: 'linear-gradient(125deg, #061428 0%, #06b6d4 45%, #4f46e5 100%)',
    accentHex: '#22d3ee',
    rarity: 'epic',
    unlockHint: 'Battle Pass Season 3 Tier 20 (Cyber Pass)',
  },
  {
    id: 'banner_apex_singularity',
    name: 'Apex Singularity',
    subtitle: 'Edisi Mitologi Juara Musim 3',
    gradientCss: 'linear-gradient(125deg, #14050c 0%, #be123c 42%, #f59e0b 100%)',
    accentHex: '#fb7185',
    rarity: 'legendary',
    unlockHint: 'Prestige 5+ atau Cyber Pass Tier 50',
  },
];

export const RARE_BADGES: RareBadgeDefinition[] = [
  {
    id: 'badge_first_step',
    name: 'Neon Recruit',
    icon: '🎮',
    description: 'Lencana perintis arena ZIGAME 3.0.',
    rarity: 'rare',
    accentHex: '#38bdf8',
    unlockHint: 'Tersedia sejak awal',
  },
  {
    id: 'badge_titan_breaker',
    name: 'Titan Breaker',
    icon: '⚔️',
    description: 'Menembus inti reaktor Chrono-Titan Omega di Arena Boss Raid 3D.',
    rarity: 'legendary',
    accentHex: '#22d3ee',
    unlockHint: 'Raih skor 2.500+ di Titan Boss Raid 3D',
  },
  {
    id: 'badge_prestige_1',
    name: 'Star Ascendant I',
    icon: '✦',
    description: 'Melakukan Ascension Prestige pertama dengan pengali XP permanen.',
    rarity: 'epic',
    accentHex: '#22d3ee',
    unlockHint: 'Capai Prestige 1',
  },
  {
    id: 'badge_prestige_2',
    name: 'Star Ascendant II',
    icon: '❖',
    description: 'Veteran ganda yang menaklukkan batas level berkali-kali.',
    rarity: 'epic',
    accentHex: '#818cf8',
    unlockHint: 'Capai Prestige 2',
  },
  {
    id: 'badge_prestige_3',
    name: 'Solar Vanguard',
    icon: '❂',
    description: 'Komandan elite berenergi surya tingkat tiga.',
    rarity: 'legendary',
    accentHex: '#f59e0b',
    unlockHint: 'Capai Prestige 3',
  },
  {
    id: 'badge_prestige_4',
    name: 'Void Sovereign',
    icon: '✪',
    description: 'Penguasa dimensi kehampaan dengan aura neon ungu.',
    rarity: 'legendary',
    accentHex: '#d946ef',
    unlockHint: 'Capai Prestige 4',
  },
  {
    id: 'badge_prestige_5',
    name: 'Apex Singularity',
    icon: '👑',
    description: 'Lencana tertinggi bagi legenda abadi ZIGAME.',
    rarity: 'mythic',
    accentHex: '#f43f5e',
    unlockHint: 'Capai Prestige 5+',
  },
  {
    id: 'badge_s3_sovereign',
    name: 'S3 Pass Sovereign',
    icon: '💠',
    description: 'Menyelesaikan seluruh jalur Season 3: Neon Ascension.',
    rarity: 'mythic',
    accentHex: '#10b981',
    unlockHint: 'Capai Battle Pass Tier 50',
  },
  {
    id: 'badge_syndicate_champion',
    name: 'Syndicate Champion',
    icon: '🛡️',
    description: 'Menyelesaikan tantangan tim Sindikat mingguan.',
    rarity: 'epic',
    accentHex: '#f59e0b',
    unlockHint: 'Klaim peti tantangan tim Guild',
  },
  {
    id: 'badge_apex_league',
    name: 'Apex League Elite',
    icon: '🏆',
    description: 'Tembus divisi Gold atau Cyber Apex di Turnamen Mingguan.',
    rarity: 'legendary',
    accentHex: '#fbbf24',
    unlockHint: 'Capai Divisi Gold / Apex Turnamen',
  },
  {
    id: 'badge_season_3_ascension',
    name: 'Sovereign S3 Ascension',
    icon: '💠',
    description: 'Penakluk jalur premium Season 3: Neon Ascension Tier 45.',
    rarity: 'mythic',
    accentHex: '#22d3ee',
    unlockHint: 'Battle Pass Season 3 Tier 45 (Cyber Pass)',
  },
];

export const DEFAULT_BANNER_ID = 'banner_obsidian_grid';
export const DEFAULT_RARE_BADGES = ['badge_first_step'];

export function getBannerDefinition(bannerId?: string): ProfileBannerDefinition {
  return (
    PROFILE_BANNERS.find((b) => b.id === bannerId) || PROFILE_BANNERS[0]
  );
}

export function getRareBadgeDefinition(badgeId: string): RareBadgeDefinition | undefined {
  return RARE_BADGES.find((b) => b.id === badgeId);
}

export function getPrestigeTierMeta(prestigeLevel: number): PrestigeTierMeta {
  if (prestigeLevel <= 0) {
    return {
      level: 0,
      name: 'Standard',
      badgeIcon: '◇',
      accentHex: '#64748b',
      xpMultiplier: 1.0,
      rewardBannerId: DEFAULT_BANNER_ID,
      rewardBadgeId: 'badge_first_step',
      bonusCoins: 0,
    };
  }
  const exact = PRESTIGE_TIERS.find((t) => t.level === prestigeLevel);
  if (exact) return exact;
  const last = PRESTIGE_TIERS[PRESTIGE_TIERS.length - 1];
  return {
    ...last,
    level: prestigeLevel,
    name: `Apex Singularity +${prestigeLevel - last.level}`,
    xpMultiplier: Number((1 + prestigeLevel * 0.15).toFixed(2)),
  };
}

export function canPlayerPrestige(profile: PlayerProfile): boolean {
  const level = profile.level || 1;
  const currentPrestige = profile.prestigeLevel || 0;
  return level >= PRESTIGE_UNLOCK_LEVEL && currentPrestige < MAX_PRESTIGE_LEVEL;
}

export function getPlayerXpMultiplier(profile: PlayerProfile): number {
  const prestige = Math.max(0, Math.min(MAX_PRESTIGE_LEVEL, profile.prestigeLevel || 0));
  return Number((1 + prestige * 0.15).toFixed(2));
}
