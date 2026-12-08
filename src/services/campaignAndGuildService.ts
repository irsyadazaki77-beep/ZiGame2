import { GameStats } from '../types';

export interface CampaignMission {
  id: string;
  gameId: string;
  gameTitle: string;
  title: string;
  description: string;
  targetScore: number;
  targetPlays: number;
  recommendedMode: 'Normal' | 'Hardcore' | 'Boss Rush';
  rewardCoins: number;
  rewardXp: number;
}

export interface CampaignChapter {
  id: string;
  chapterNumber: number;
  title: string;
  subtitle: string;
  lore: string;
  badgeIcon: string;
  accentColor: string;
  completionBonusCoins: number;
  completionBonusXp: number;
  missions: CampaignMission[];
}

export interface CyberGuild {
  id: string;
  name: string;
  tag: string;
  motto: string;
  specialization: string;
  perkLabel: string;
  badge: string;
  accentHex: string;
  baseMembers: number;
  baseXp: number;
}

export interface GuildMemberState {
  guildId: string | null;
  contributedXp: number;
  contributionsCount: number;
  weeklySupplyClaimed: boolean;
}

export interface TournamentDivision {
  id: 'bronze' | 'silver' | 'gold' | 'apex';
  name: string;
  minRating: number;
  badge: string;
  rewardCoins: number;
  rewardXp: number;
}

export interface TournamentEntry {
  rank: number;
  name: string;
  guildTag: string;
  rating: number;
  isPlayer?: boolean;
}

const STORAGE_CAMPAIGN_CLAIMS = 'zigame_campaign_claimed_v1';
const STORAGE_GUILD_STATE = 'zigame_cyber_guild_state_v1';
const STORAGE_TOURNAMENT_CLAIMED = 'zigame_tournament_claimed_v1';

export const CAMPAIGN_CHAPTERS: CampaignChapter[] = [
  {
    id: 'chap_1_neon_awakening',
    chapterNumber: 1,
    title: 'Bab 1: Kebangkitan Neon',
    subtitle: 'Inisiasi Inti Arkade 3D',
    lore: 'Aktifkan generator utama ZIGAME dengan menaklukkan tiga arena refleks klasik dalam ruang tiga dimensi.',
    badgeIcon: '⚡',
    accentColor: '#22d3ee',
    completionBonusCoins: 250,
    completionBonusXp: 400,
    missions: [
      {
        id: 'm_c1_brick',
        gameId: 'brick-breaker',
        gameTitle: 'Brick Neon 3D',
        title: 'Penghancur Dinding Siber',
        description: 'Capai skor minimal 120 atau selesaikan 1 sesi di Brick Neon 3D.',
        targetScore: 120,
        targetPlays: 1,
        recommendedMode: 'Normal',
        rewardCoins: 100,
        rewardXp: 150,
      },
      {
        id: 'm_c1_snake',
        gameId: 'snake',
        gameTitle: 'Pixel Snake 3D',
        title: 'Sirkuit Ular Voxel',
        description: 'Kumpulkan energi hingga skor 80 atau mainkan 1 sesi Pixel Snake 3D.',
        targetScore: 80,
        targetPlays: 1,
        recommendedMode: 'Normal',
        rewardCoins: 100,
        rewardXp: 150,
      },
      {
        id: 'm_c1_pong',
        gameId: 'neon-pong',
        gameTitle: 'Neon Pong 3D',
        title: 'Duel Pantulan Foton',
        description: 'Raih skor 50 atau selesaikan 1 pertandingan di Neon Pong 3D.',
        targetScore: 50,
        targetPlays: 1,
        recommendedMode: 'Normal',
        rewardCoins: 120,
        rewardXp: 180,
      },
    ],
  },
  {
    id: 'chap_2_tactician_matrix',
    chapterNumber: 2,
    title: 'Bab 2: Matriks Taktis',
    subtitle: 'Strategi & Logika Tingkat Tinggi',
    lore: 'Pertahanan AI Sentinel mengunci jaringan logika. Gunakan strategi catur dan penguasaan heksagonal untuk membuka jalur.',
    badgeIcon: '♟️',
    accentColor: '#a855f7',
    completionBonusCoins: 350,
    completionBonusXp: 550,
    missions: [
      {
        id: 'm_c2_chess',
        gameId: 'wizard-chess',
        gameTitle: 'Wizard Chess 3D',
        title: 'Grandmaster Katedral',
        description: 'Raih skor 150 atau mainkan 1 duel taktis di Wizard Chess 3D.',
        targetScore: 150,
        targetPlays: 1,
        recommendedMode: 'Normal',
        rewardCoins: 140,
        rewardXp: 220,
      },
      {
        id: 'm_c2_hex',
        gameId: 'hex-dominion',
        gameTitle: 'Hex Dominion 3D',
        title: 'Ekspansi Heksagon',
        description: 'Kuasai sektor dengan skor 120 atau mainkan 1 sesi Hex Dominion 3D.',
        targetScore: 120,
        targetPlays: 1,
        recommendedMode: 'Normal',
        rewardCoins: 130,
        rewardXp: 200,
      },
      {
        id: 'm_c2_memory',
        gameId: 'memory-grid',
        gameTitle: 'Memory Grid 3D',
        title: 'Sinkronisasi Memori',
        description: 'Dekode pola matriks hingga skor 100 di Memory Grid 3D.',
        targetScore: 100,
        targetPlays: 1,
        recommendedMode: 'Normal',
        rewardCoins: 130,
        rewardXp: 200,
      },
    ],
  },
  {
    id: 'chap_3_velocity_overdrive',
    chapterNumber: 3,
    title: 'Bab 3: Akselerasi Overdrive',
    subtitle: 'Kecepatan & Navigasi Labirin',
    lore: 'Pacu mesin mikro dan kapsul penjelajah menembus lintasan meja 3D serta labirin katedral bertekanan tinggi.',
    badgeIcon: '🏎️',
    accentColor: '#f59e0b',
    completionBonusCoins: 450,
    completionBonusXp: 700,
    missions: [
      {
        id: 'm_c3_deskracer',
        gameId: 'desk-racer',
        gameTitle: 'Desk Racer 3D',
        title: 'Drift Meja Kerja',
        description: 'Capai skor 180 atau pacu 1 balapan penuh di Desk Racer 3D.',
        targetScore: 180,
        targetPlays: 1,
        recommendedMode: 'Hardcore',
        rewardCoins: 160,
        rewardXp: 250,
      },
      {
        id: 'm_c3_maze',
        gameId: 'maze-runner',
        gameTitle: 'Maze Runner 3D',
        title: 'Penembus Phase Breaker',
        description: 'Taklukkan sektor labirin dengan skor 150 di Maze Runner 3D.',
        targetScore: 150,
        targetPlays: 1,
        recommendedMode: 'Hardcore',
        rewardCoins: 160,
        rewardXp: 250,
      },
      {
        id: 'm_c3_vapor',
        gameId: 'vaporwave-racer',
        gameTitle: 'Vaporwave Racer 3D',
        title: 'Horizon Synthwave',
        description: 'Melaju di jalan raya neon hingga skor 160 di Vaporwave Racer 3D.',
        targetScore: 160,
        targetPlays: 1,
        recommendedMode: 'Hardcore',
        rewardCoins: 160,
        rewardXp: 250,
      },
    ],
  },
  {
    id: 'chap_4_void_and_voxel',
    chapterNumber: 4,
    title: 'Bab 4: Dimensi Voxel & Kosmik',
    subtitle: 'Penciptaan Dunia & Pertahanan Orbit',
    lore: 'Bentuk ekosistem terarium 3D dan lindungi koloni luar angkasa dari badai asteroid serta armada invasi.',
    badgeIcon: '🌍',
    accentColor: '#10b981',
    completionBonusCoins: 550,
    completionBonusXp: 850,
    missions: [
      {
        id: 'm_c4_worldbox',
        gameId: 'world-box',
        gameTitle: 'World Box 3D',
        title: 'Arsitek Peradaban',
        description: 'Bangun biosfer dengan skor perkembangan 150 di World Box 3D.',
        targetScore: 150,
        targetPlays: 1,
        recommendedMode: 'Normal',
        rewardCoins: 180,
        rewardXp: 280,
      },
      {
        id: 'm_c4_spacedef',
        gameId: 'space-defender',
        gameTitle: 'Space Defender 3D',
        title: 'Perisai Galaksi',
        description: 'Hancurkan gelombang invasi hingga skor 200 di Space Defender 3D.',
        targetScore: 200,
        targetPlays: 1,
        recommendedMode: 'Hardcore',
        rewardCoins: 180,
        rewardXp: 280,
      },
      {
        id: 'm_c4_asteroid',
        gameId: 'cosmic-asteroid',
        gameTitle: 'Cosmic Asteroid 3D',
        title: 'Sabuk Meteorit',
        description: 'Bersihkan sabuk kosmik dengan skor 180 di Cosmic Asteroid 3D.',
        targetScore: 180,
        targetPlays: 1,
        recommendedMode: 'Hardcore',
        rewardCoins: 180,
        rewardXp: 280,
      },
    ],
  },
  {
    id: 'chap_5_apex_boss_rush',
    chapterNumber: 5,
    title: 'Bab 5: Puncak Boss Rush',
    subtitle: 'Ujian Terakhir Cyber Sentinel',
    lore: 'Hadapi inti Cyber Sentinel pada intensitas penuh. Hanya legenda arkade yang mampu bertahan di bab puncak ini.',
    badgeIcon: '👑',
    accentColor: '#f43f5e',
    completionBonusCoins: 800,
    completionBonusXp: 1200,
    missions: [
      {
        id: 'm_c5_void',
        gameId: 'void-survivor',
        gameTitle: 'Void Survivor 3D',
        title: 'Penyintas Kehampaan',
        description: 'Bertahan hidup dari kepungan boss hingga skor 250 di Void Survivor 3D.',
        targetScore: 250,
        targetPlays: 1,
        recommendedMode: 'Boss Rush',
        rewardCoins: 240,
        rewardXp: 350,
      },
      {
        id: 'm_c5_slasher',
        gameId: 'cyber-slasher',
        gameTitle: 'Cyber Slasher 3D',
        title: 'Pedang Plasma',
        description: 'Tebas inti pertahanan lawan hingga skor 220 di Cyber Slasher 3D.',
        targetScore: 220,
        targetPlays: 1,
        recommendedMode: 'Boss Rush',
        rewardCoins: 240,
        rewardXp: 350,
      },
      {
        id: 'm_c5_orbital',
        gameId: 'orbital-defense',
        gameTitle: 'Orbital Defense 3D',
        title: 'Benteng Terakhir',
        description: 'Pertahankan kubah orbit hingga skor 250 di Orbital Defense 3D.',
        targetScore: 250,
        targetPlays: 1,
        recommendedMode: 'Boss Rush',
        rewardCoins: 260,
        rewardXp: 400,
      },
      {
        id: 'm_c5_bossraid',
        gameId: 'boss-raid',
        gameTitle: 'Titan Boss Raid 3D',
        title: 'Penakluk Chrono-Titan',
        description: 'Serbu Chrono-Titan Omega di Arena 3D hingga skor 500 atau selesaikan 1 raid.',
        targetScore: 500,
        targetPlays: 1,
        recommendedMode: 'Boss Rush',
        rewardCoins: 300,
        rewardXp: 480,
      },
    ],
  },
];

export const CYBER_GUILDS: CyberGuild[] = [
  {
    id: 'aegis-vanguard',
    name: 'Aegis Vanguard',
    tag: 'AEGIS',
    motto: 'Perisai Taktis Tak Tertembus',
    specialization: 'Strategi, Catur 3D & Pertahanan Orbit',
    perkLabel: '+12% Bonus Koin Misi & Pertahanan',
    badge: '🛡️',
    accentHex: '#38bdf8',
    baseMembers: 1420,
    baseXp: 284500,
  },
  {
    id: 'nova-syndicate',
    name: 'Nova Syndicate',
    tag: 'NOVA',
    motto: 'Kecepatan Cahaya, Serangan Presisi',
    specialization: 'Balap 3D, Brick Neon & Refleks Cepat',
    perkLabel: '+15% Bonus XP Turnamen & Balapan',
    badge: '⚡',
    accentHex: '#f59e0b',
    baseMembers: 1680,
    baseXp: 312000,
  },
  {
    id: 'void-walkers',
    name: 'Void Walkers',
    tag: 'VOID',
    motto: 'Menari di Antara Bintang & Bahaya',
    specialization: 'Boss Raid 3D, Space Shooter & Survival',
    perkLabel: '+10% Skor Multiplier Mode Boss Rush',
    badge: '🌌',
    accentHex: '#a855f7',
    baseMembers: 1290,
    baseXp: 269800,
  },
  {
    id: 'chronos-protocol',
    name: 'Chronos Protocol',
    tag: 'CRON',
    motto: 'Arsitek Waktu & Dimensi Voxel',
    specialization: 'World Box 3D, UGC Creator & Puzzle',
    perkLabel: '+250 Koin Supply Drop Mingguan',
    badge: '⏳',
    accentHex: '#10b981',
    baseMembers: 1150,
    baseXp: 248900,
  },
];

export const TOURNAMENT_DIVISIONS: TournamentDivision[] = [
  { id: 'bronze', name: 'Bronze Circuit', minRating: 0, badge: '🥉', rewardCoins: 150, rewardXp: 200 },
  { id: 'silver', name: 'Silver Matrix', minRating: 600, badge: '🥈', rewardCoins: 300, rewardXp: 400 },
  { id: 'gold', name: 'Gold Overdrive', minRating: 1500, badge: '🥇', rewardCoins: 450, rewardXp: 700 },
  { id: 'apex', name: 'Cyber Apex League', minRating: 3000, badge: '💎', rewardCoins: 500, rewardXp: 1200 },
];

export interface GuildTeamChallenge {
  id: string;
  title: string;
  description: string;
  target: number;
  current: number;
  rewardCoins: number;
  rewardXp: number;
  rewardBadgeId?: string;
  claimed: boolean;
}

const STORAGE_GUILD_TEAM_CLAIMS = 'zigame_guild_team_claimed_v1';

export function getWeeklyResetCountdown(now = new Date()): {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
  weekKey: string;
} {
  const utcNow = new Date(now.getTime());
  const day = utcNow.getUTCDay(); // 0 Sun .. 6 Sat, reset Monday 00:00 UTC
  const daysUntilMon = day === 0 ? 1 : 8 - day;
  const nextReset = new Date(
    Date.UTC(utcNow.getUTCFullYear(), utcNow.getUTCMonth(), utcNow.getUTCDate() + daysUntilMon, 0, 0, 0)
  );
  const diffMs = Math.max(0, nextReset.getTime() - utcNow.getTime());
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  const yearStart = new Date(Date.UTC(utcNow.getUTCFullYear(), 0, 1));
  const isoDate = new Date(Date.UTC(utcNow.getUTCFullYear(), utcNow.getUTCMonth(), utcNow.getUTCDate()));
  const isoDay = isoDate.getUTCDay() || 7;
  isoDate.setUTCDate(isoDate.getUTCDate() + 4 - isoDay);
  const weekNo = Math.ceil(((isoDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const weekKey = `${isoDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  return {
    days,
    hours,
    minutes,
    seconds,
    formatted: `${days}h ${String(hours).padStart(2, '0')}j ${String(minutes).padStart(2, '0')}m`,
    weekKey,
  };
}

export class CampaignAndGuildService {
  public getClaimedCampaignIds(): string[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_CAMPAIGN_CLAIMS);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  public isMissionCompleted(mission: CampaignMission, games: GameStats[]): boolean {
    const stat = games.find((g) => g.id === mission.gameId);
    if (!stat) return false;
    return stat.highScore >= mission.targetScore || stat.plays >= mission.targetPlays;
  }

  public claimCampaignReward(id: string): boolean {
    const claimed = this.getClaimedCampaignIds();
    if (claimed.includes(id)) return false;
    const updated = [...claimed, id];
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_CAMPAIGN_CLAIMS, JSON.stringify(updated));
      } catch {}
    }
    return true;
  }

  public getGuildState(): GuildMemberState {
    const fallback: GuildMemberState = {
      guildId: 'nova-syndicate',
      contributedXp: 0,
      contributionsCount: 0,
      weeklySupplyClaimed: false,
    };
    if (typeof localStorage === 'undefined') return fallback;
    try {
      const raw = localStorage.getItem(STORAGE_GUILD_STATE);
      if (!raw) return fallback;
      return { ...fallback, ...JSON.parse(raw) };
    } catch {
      return fallback;
    }
  }

  public saveGuildState(state: GuildMemberState): GuildMemberState {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_GUILD_STATE, JSON.stringify(state));
      } catch {}
    }
    return state;
  }

  public joinGuild(guildId: string): GuildMemberState {
    const current = this.getGuildState();
    return this.saveGuildState({
      ...current,
      guildId,
    });
  }

  public contributeToGuild(xpAdded = 250): GuildMemberState {
    const current = this.getGuildState();
    return this.saveGuildState({
      ...current,
      contributedXp: current.contributedXp + xpAdded,
      contributionsCount: current.contributionsCount + 1,
    });
  }

  public recordGameplayForGuild(xpEarned: number): GuildMemberState {
    const current = this.getGuildState();
    const guildXp = Math.max(15, Math.round(xpEarned * 0.5));
    return this.saveGuildState({
      ...current,
      contributedXp: current.contributedXp + guildXp,
    });
  }

  public claimGuildWeeklySupply(): GuildMemberState {
    const current = this.getGuildState();
    return this.saveGuildState({
      ...current,
      weeklySupplyClaimed: true,
    });
  }

  public getGuildTeamChallenges(games: GameStats[], bossRaidDamage = 0): GuildTeamChallenge[] {
    const { weekKey } = getWeeklyResetCountdown();
    const guildState = this.getGuildState();
    let claimedIds: string[] = [];
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_GUILD_TEAM_CLAIMS);
        if (raw) claimedIds = JSON.parse(raw);
      } catch {}
    }

    const totalPlays = games.reduce((sum, g) => sum + (g.plays || 0), 0);
    // Syndicate community baseline + player direct contribution
    const teamSessions = 42 + totalPlays;
    const teamBossDamage = 18_500 + Math.max(0, Math.floor(bossRaidDamage));
    const teamGuildXp = 1_650 + guildState.contributedXp;

    const id1 = `guild_chal_${weekKey}_1`;
    const id2 = `guild_chal_${weekKey}_2`;
    const id3 = `guild_chal_${weekKey}_3`;

    return [
      {
        id: id1,
        title: 'Mobilisasi Arena Sindikat',
        description: 'Kumpulkan 50 sesi permainan kolektif bersama anggota Sindikat minggu ini.',
        target: 50,
        current: Math.min(50, teamSessions),
        rewardCoins: 200,
        rewardXp: 350,
        claimed: claimedIds.includes(id1),
      },
      {
        id: id2,
        title: 'Operasi Gempur Chrono-Titan',
        description: 'Hasilkan 25.000 Total Damage ke Chrono-Titan Omega di Titan Boss Raid 3D.',
        target: 25_000,
        current: Math.min(25_000, teamBossDamage),
        rewardCoins: 320,
        rewardXp: 500,
        rewardBadgeId: 'badge_syndicate_champion',
        claimed: claimedIds.includes(id2),
      },
      {
        id: id3,
        title: 'Supremasi Energi Sindikat',
        description: 'Kumpulkan 2.000 Kontribusi XP Sindikat dari sesi bermain atau donasi energi.',
        target: 2_000,
        current: Math.min(2_000, teamGuildXp),
        rewardCoins: 350,
        rewardXp: 600,
        claimed: claimedIds.includes(id3),
      },
    ];
  }

  public claimGuildTeamChallenge(challengeId: string): boolean {
    let claimed: string[] = [];
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_GUILD_TEAM_CLAIMS);
        if (raw) claimed = JSON.parse(raw);
      } catch {}
    }
    if (claimed.includes(challengeId)) return false;
    const updated = [...claimed, challengeId];
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_GUILD_TEAM_CLAIMS, JSON.stringify(updated));
      } catch {}
    }
    return true;
  }

  public computeTournamentRating(games: GameStats[], playerLevel = 1): number {
    const totalHigh = games.reduce((sum, g) => sum + (g.highScore || 0), 0);
    const totalPlays = games.reduce((sum, g) => sum + (g.plays || 0), 0);
    return Math.round(totalHigh * 0.45 + totalPlays * 35 + playerLevel * 120);
  }

  public getDivisionForRating(rating: number): TournamentDivision {
    let active = TOURNAMENT_DIVISIONS[0];
    for (const div of TOURNAMENT_DIVISIONS) {
      if (rating >= div.minRating) active = div;
    }
    return active;
  }

  public getWeeklyTournamentStandings(playerName: string, games: GameStats[], playerLevel = 1): {
    rating: number;
    division: TournamentDivision;
    standings: TournamentEntry[];
    claimedDivisions: string[];
  } {
    const rating = this.computeTournamentRating(games, playerLevel);
    const division = this.getDivisionForRating(rating);
    const guildState = this.getGuildState();
    const guild = CYBER_GUILDS.find((g) => g.id === guildState.guildId) || CYBER_GUILDS[0];

    const rivals: Array<{ name: string; guildTag: string; rating: number; isPlayer?: boolean }> = [
      { name: 'Kaelen_VFX', guildTag: 'NOVA', rating: 3420 },
      { name: 'AetherQueen', guildTag: 'AEGIS', rating: 2890 },
      { name: 'CipherBlade', guildTag: 'VOID', rating: 2150 },
      { name: 'ZeroLatency', guildTag: 'CRON', rating: 1640 },
      { name: 'Valkyrie3D', guildTag: 'NOVA', rating: 1180 },
      { name: 'PixelPhantom', guildTag: 'AEGIS', rating: 790 },
      { name: 'NeonDrifter', guildTag: 'VOID', rating: 420 },
      { name: playerName || 'Commander', guildTag: guild.tag, rating, isPlayer: true },
    ];

    rivals.sort((a, b) => b.rating - a.rating);
    const standings: TournamentEntry[] = rivals.map((r, idx) => ({
      rank: idx + 1,
      name: r.name,
      guildTag: r.guildTag,
      rating: r.rating,
      isPlayer: r.isPlayer,
    }));

    let claimedDivisions: string[] = [];
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_TOURNAMENT_CLAIMED);
        if (raw) claimedDivisions = JSON.parse(raw);
      } catch {}
    }

    return { rating, division, standings, claimedDivisions };
  }

  public claimTournamentDivision(divisionId: string): boolean {
    let claimed: string[] = [];
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_TOURNAMENT_CLAIMED);
        if (raw) claimed = JSON.parse(raw);
      } catch {}
    }
    if (claimed.includes(divisionId)) return false;
    const updated = [...claimed, divisionId];
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_TOURNAMENT_CLAIMED, JSON.stringify(updated));
      } catch {}
    }
    return true;
  }
}

export const campaignAndGuildService = new CampaignAndGuildService();
