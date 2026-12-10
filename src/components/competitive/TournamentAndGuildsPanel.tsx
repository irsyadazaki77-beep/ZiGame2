import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trophy, Users, Zap, Check, Play, Sparkles, Clock, Shield } from 'lucide-react';
import { GameStats, PlayerProfile } from '../../types';
import {
  CYBER_GUILDS,
  TOURNAMENT_DIVISIONS,
  campaignAndGuildService,
  getWeeklyResetCountdown,
} from '../../services/campaignAndGuildService';
import { progressionService } from '../../services/progressionService';
import { economyService } from '../../services/economyService';
import { audioController } from '../../sdk/audioController';
import { useToast } from '../../utils/ToastContext';

interface TournamentAndGuildsPanelProps {
  profile: PlayerProfile;
  games: GameStats[];
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

const FEATURED_TOURNAMENT_GAMES = [
  { id: 'boss-raid', title: 'Titan Boss Raid 3D', mode: 'Boss Raid 2.0x', badge: '🐉' },
  { id: 'neon-drift', title: 'Neon Drift 3D', mode: 'Hardcore 1.5x', badge: '🏎️' },
  { id: 'wizard-chess', title: 'Wizard Chess 3D', mode: 'Tactical Master', badge: '♟️' },
];

export const TournamentAndGuildsPanel: React.FC<TournamentAndGuildsPanelProps> = ({
  profile,
  games,
  onUpdateProfile,
}) => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [guildState, setGuildState] = useState(() => campaignAndGuildService.getGuildState());
  const [countdown, setCountdown] = useState(() => getWeeklyResetCountdown());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, setRefreshTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown(getWeeklyResetCountdown());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const tournamentData = campaignAndGuildService.getWeeklyTournamentStandings(
    profile.name,
    games,
    profile.level || 1
  );

  const nextDivision = TOURNAMENT_DIVISIONS.find((d) => d.minRating > tournamentData.rating) || null;
  const playerRankIdx = tournamentData.standings.findIndex((s) => s.isPlayer);
  const nearestRival = playerRankIdx > 0 ? tournamentData.standings[playerRankIdx - 1] : null;
  const ptsToNextDiv = nextDivision ? Math.max(0, nextDivision.minRating - tournamentData.rating) : 0;
  const ptsToRival = nearestRival ? Math.max(1, nearestRival.rating - tournamentData.rating + 1) : 0;

  const activeGuildId = profile.guildId || guildState.guildId || 'nova-syndicate';
  const activeGuild = CYBER_GUILDS.find((g) => g.id === activeGuildId) || CYBER_GUILDS[0];
  const guildChallenges = campaignAndGuildService.getGuildTeamChallenges(
    games,
    profile.bossRaidDamage || 0
  );

  const handleJoinGuild = (guildId: string) => {
    const target = CYBER_GUILDS.find((g) => g.id === guildId);
    if (!target) return;
    audioController.playPowerup();
    const updated = campaignAndGuildService.joinGuild(guildId);
    setGuildState(updated);
    onUpdateProfile((prev) => ({
      ...prev,
      guildId,
    }));
    showToast(
      `Bergabung ke ${target.name}`,
      `Perk Sindikat Aktif: ${target.perkLabel}`,
      'success',
      target.badge
    );
  };

  const handleContributeGuild = () => {
    const costCoins = 100;
    if ((profile.coins || 0) < costCoins) {
      audioController.playHit();
      showToast('Koin Tidak Cukup', 'Butuh 100 Koin untuk mendonasikan energi ke Sindikat.', 'error');
      return;
    }
    audioController.playCoin();
    const updated = campaignAndGuildService.contributeToGuild(250);
    setGuildState(updated);
    onUpdateProfile((prev) => {
      const nextXp = (prev.xp || 0) + 120;
      const nextLevel = progressionService.calculateLevel(nextXp).level;
      return {
        ...prev,
        coins: Math.max(0, (prev.coins || 0) - costCoins),
        xp: nextXp,
        level: nextLevel,
        guildId: updated.guildId || prev.guildId,
        guildContributedXp: Math.max(prev.guildContributedXp || 0, updated.contributedXp),
      };
    });
    showToast(
      'Kontribusi Sindikat Berhasil',
      `+250 XP Guild untuk ${activeGuild.name} & +120 XP Akun.`,
      'success',
      '⚡'
    );
  };

  const handleClaimGuildSupply = async () => {
    if (guildState.weeklySupplyClaimed || busyId) return;
    const supplyClaimId = `guild_supply_${countdown.weekKey}`;
    setBusyId(supplyClaimId);
    try {
      const res = await economyService.claimReward(supplyClaimId, 'guild_challenge', profile.name);
      audioController.playLevelUp();
      const updated = campaignAndGuildService.claimGuildWeeklySupply();
      setGuildState(updated);
      onUpdateProfile((prev) => {
        const nextXp = (prev.xp || 0) + 300;
        const nextLevel = progressionService.calculateLevel(nextXp).level;
        return {
          ...prev,
          coins: res.success && typeof res.newBalance === 'number' ? res.newBalance : (prev.coins || 0) + 250,
          xp: nextXp,
          level: nextLevel,
        };
      });
      showToast(
        'Supply Drop Sindikat Diklaim',
        `+250 Koin & +300 XP dari markas ${activeGuild.name}.`,
        'success',
        '🎁'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimGuildTeamChallenge = async (challengeId: string, rewardCoins: number, rewardXp: number, rewardBadgeId?: string, title?: string) => {
    if (busyId) return;
    setBusyId(challengeId);
    try {
      const res = await economyService.claimReward(challengeId, 'guild_challenge', profile.name);
      if (campaignAndGuildService.claimGuildTeamChallenge(challengeId)) {
        audioController.playWin();
        setRefreshTick((t) => t + 1);
        onUpdateProfile((prev) => {
          const nextXp = (prev.xp || 0) + rewardXp;
          const nextLevel = progressionService.calculateLevel(nextXp).level;
          const badges = prev.rareBadges || ['badge_first_step'];
          const nextBadges = rewardBadgeId && !badges.includes(rewardBadgeId) ? [...badges, rewardBadgeId] : badges;
          return {
            ...prev,
            coins: res.success && typeof res.newBalance === 'number' ? res.newBalance : (prev.coins || 0) + rewardCoins,
            xp: nextXp,
            level: nextLevel,
            rareBadges: nextBadges,
          };
        });
        showToast(
          'Misi Tim Sindikat Selesai',
          `${title || 'Tantangan Tim'}: +${rewardCoins} Koin & +${rewardXp} XP diklaim.`,
          'success',
          '🛡️'
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimDivisionReward = async (
    divId: string,
    rewardCoins: number,
    rewardXp: number,
    divName: string
  ) => {
    if (busyId) return;
    const claimId = `tourn_${divId}`;
    setBusyId(claimId);
    try {
      const res = await economyService.claimReward(claimId, 'tournament', profile.name);
      if (campaignAndGuildService.claimTournamentDivision(divId)) {
        audioController.playWin();
        setRefreshTick((t) => t + 1);
        onUpdateProfile((prev) => {
          const nextXp = (prev.xp || 0) + rewardXp;
          const nextLevel = progressionService.calculateLevel(nextXp).level;
          const badges = prev.rareBadges || ['badge_first_step'];
          const grantsApexBadge = (divId === 'gold' || divId === 'apex') && !badges.includes('badge_apex_league');
          return {
            ...prev,
            coins: res.success && typeof res.newBalance === 'number' ? res.newBalance : (prev.coins || 0) + rewardCoins,
            xp: nextXp,
            level: nextLevel,
            rareBadges: grantsApexBadge ? [...badges, 'badge_apex_league'] : badges,
          };
        });
        showToast(
          `Bounty ${divName} Diklaim`,
          `+${rewardCoins} Koin & +${rewardXp} XP dari Liga Turnamen 3D.`,
          'success',
          '🏆'
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="tournament-guilds-panel">
      {/* Live Weekly Reset Timer Bar */}
      <div className="px-5 py-3.5 rounded-2xl bg-surface-card border border-border-subtle flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono text-text-secondary">
          <Trophy size={14} className="text-amber-400 shrink-0" />
          <span className="font-bold text-text-primary">Siklus Kompetitif {countdown.weekKey}</span>
          <span aria-hidden="true">·</span>
          <span>Turnamen Mingguan &amp; Operasi Tim Sindikat</span>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-cyan-400 tabular-nums font-bold">
          <Clock size={14} className="shrink-0" />
          <span>Reset Mingguan: {countdown.formatted} ({String(countdown.seconds).padStart(2, '0')}d)</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Cols: Weekly 3D Tournament League */}
        <div className="lg:col-span-7 space-y-5">
          <div className="p-5 sm:p-6 rounded-3xl bg-surface-card border border-border-subtle space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono font-bold text-amber-400 uppercase flex items-center gap-1.5">
                  <Trophy size={12} /> Liga Kompetitif Mingguan
                </div>
                <h3 className="text-base sm:text-lg font-display font-black text-text-primary uppercase mt-1">
                  LIGA TURNAMEN 3D: <span className="text-amber-400">{tournamentData.division.name}</span>
                </h3>
              </div>

              <div className="px-4 py-2 rounded-2xl bg-surface-subtle border border-border-subtle text-right font-mono">
                <div className="text-[10px] text-text-muted uppercase">RATING KOMPETITIF</div>
                <div className="text-base font-black text-amber-400 tabular-nums">
                  {tournamentData.division.badge} {tournamentData.rating.toLocaleString()} PTS
                </div>
              </div>
            </div>

            {/* Target Promosi & Rival Terdekat */}
            <div
              className="p-3.5 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-wrap items-center justify-between gap-3"
              data-testid="tournament-promotion-strip"
            >
              <div className="space-y-0.5 text-xs font-mono tabular-nums">
                <div className="text-[11px] uppercase font-bold text-cyan-400">
                  Target Promosi &amp; Rival Terdekat
                </div>
                <div className="text-text-secondary">
                  {nearestRival
                    ? `Butuh +${ptsToRival.toLocaleString()} PTS untuk menyalip #${nearestRival.rank} ${nearestRival.name}`
                    : 'Anda memimpin klasemen bracket minggu ini!'}
                  {nextDivision ? ` · Promosi ke ${nextDivision.name}: +${ptsToNextDiv.toLocaleString()} PTS` : ' · Divisi Puncak Tercapai'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  audioController.playClick();
                  navigate(`/game/${FEATURED_TOURNAMENT_GAMES[0].id}`);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-mono font-black uppercase inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Play size={12} />
                Kejar Poin
              </button>
            </div>

            {/* Featured 3D Arena Brackets */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {FEATURED_TOURNAMENT_GAMES.map((fg) => {
                const gStat = games.find((g) => g.id === fg.id);
                return (
                  <div
                    key={fg.id}
                    className="p-3.5 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-lg">{fg.badge}</span>
                      <span className="text-[11px] font-semibold text-cyan-400">
                        {fg.mode}
                      </span>
                    </div>
                    <div>
                      <div className="text-xs font-bold text-text-primary truncate">{fg.title}</div>
                      <div className="text-[11px] font-mono text-text-muted tabular-nums">
                        Rekor: {(gStat?.highScore || 0).toLocaleString()}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        audioController.playClick();
                        navigate(`/game/${fg.id}`);
                      }}
                      className="w-full min-h-[36px] py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                    >
                      <Play size={12} /> Tanding
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Division Rewards Ladder */}
            <div className="space-y-2">
              <div className="text-xs font-mono font-bold text-text-secondary uppercase">
                Hadiah Divisi Liga (Terbuka Sesuai Rating)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TOURNAMENT_DIVISIONS.map((div) => {
                  const unlocked = tournamentData.rating >= div.minRating;
                  const claimed = tournamentData.claimedDivisions.includes(div.id);
                  const claimId = `tourn_${div.id}`;
                  return (
                    <div
                      key={div.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                        claimed
                          ? 'bg-surface-subtle/50 border-border-subtle opacity-75'
                          : unlocked
                          ? 'bg-amber-500/5 border-amber-500/30'
                          : 'bg-surface-subtle border-border-subtle'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xl shrink-0">{div.badge}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-text-primary truncate">{div.name}</div>
                          <div className="text-[11px] font-mono text-text-muted tabular-nums">
                            Min {div.minRating} PTS · +{div.rewardCoins} 🪙
                          </div>
                        </div>
                      </div>
                      {claimed ? (
                        <span className="text-[11px] font-mono font-bold text-emerald-400 flex items-center gap-1 shrink-0 whitespace-nowrap">
                          <Check size={12} /> Diklaim
                        </span>
                      ) : unlocked ? (
                        <button
                          disabled={busyId === claimId}
                          onClick={() =>
                            handleClaimDivisionReward(div.id, div.rewardCoins, div.rewardXp, div.name)
                          }
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-mono font-black uppercase cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50"
                        >
                          Klaim
                        </button>
                      ) : (
                        <span className="text-[11px] font-mono text-text-muted shrink-0">Terkunci</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Live League Bracket Standings */}
            <div className="space-y-2 pt-2">
              <div className="text-xs font-mono font-bold text-text-secondary uppercase">
                Klasemen Bracket Mingguan
              </div>
              <div className="divide-y divide-border-subtle rounded-2xl border border-border-subtle overflow-hidden bg-surface-subtle">
                {tournamentData.standings.map((entry) => (
                  <div
                    key={entry.name}
                    className={`px-3.5 py-2.5 flex items-center justify-between text-xs font-mono ${
                      entry.isPlayer ? 'bg-cyan-500/12 text-white font-bold' : 'text-text-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 text-center font-black text-amber-400 tabular-nums shrink-0">
                        #{entry.rank}
                      </span>
                      <span className="text-cyan-400 font-bold shrink-0">
                        [{entry.guildTag}]
                      </span>
                      <span className="truncate">{entry.name}</span>
                    </div>
                    <span className="tabular-nums font-bold text-text-primary shrink-0">
                      {entry.rating.toLocaleString()} PTS
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right 5 Cols: Cyber Guilds / Syndicates + Team Challenges */}
        <div className="lg:col-span-5 space-y-5">
          <div className="p-5 sm:p-6 rounded-3xl bg-surface-card border border-border-subtle space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-mono font-bold text-cyan-400 uppercase flex items-center gap-1.5">
                  <Users size={12} /> Faksi &amp; Sindikat Siber
                </div>
                <h3 className="text-base font-display font-black text-text-primary uppercase mt-1">
                  MARKAS GUILD: <span className="text-cyan-400">{activeGuild.name}</span>
                </h3>
              </div>
              <span className="text-2xl">{activeGuild.badge}</span>
            </div>

            {/* Active Guild Overview */}
            <div className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle space-y-3">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-cyan-400 font-bold">[{activeGuild.tag}] SINDIKAT AKTIF</span>
                <span className="text-text-muted">
                  {(activeGuild.baseXp + Math.max(guildState.contributedXp, profile.guildContributedXp || 0)).toLocaleString()} XP
                </span>
              </div>
              <p className="text-xs text-text-secondary italic">"{activeGuild.motto}"</p>
              <div className="text-xs font-mono text-emerald-400 font-semibold">
                Perk Aktif: {activeGuild.perkLabel}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  onClick={handleContributeGuild}
                  className="min-h-[40px] py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <Zap size={13} /> Donasi (100 🪙)
                </button>
                <button
                  onClick={handleClaimGuildSupply}
                  disabled={guildState.weeklySupplyClaimed || Boolean(busyId)}
                  className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-mono font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                    guildState.weeklySupplyClaimed
                      ? 'bg-surface-card text-text-muted border border-border-subtle cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                  }`}
                >
                  <Sparkles size={13} />
                  <span>{guildState.weeklySupplyClaimed ? 'Supply Diklaim' : 'Klaim Supply'}</span>
                </button>
              </div>
            </div>

            {/* Guild Team Challenges */}
            <div className="space-y-2.5 pt-1" data-testid="guild-team-challenges">
              <div className="text-xs font-mono font-bold text-text-secondary uppercase flex items-center gap-1.5">
                <Shield size={12} className="text-cyan-400" />
                Tantangan Tim Sindikat ({countdown.weekKey})
              </div>
              {guildChallenges.map((chal) => {
                const done = chal.current >= chal.target;
                const pct = Math.min(100, Math.round((chal.current / chal.target) * 100));
                return (
                  <div
                    key={chal.id}
                    className="p-3.5 rounded-2xl bg-surface-subtle border border-border-subtle space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-text-primary">{chal.title}</div>
                        <p className="text-[11px] text-text-muted mt-0.5">{chal.description}</p>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-amber-400 shrink-0 tabular-nums">
                        +{chal.rewardCoins} 🪙
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-mono text-text-muted tabular-nums">
                        <span>{chal.current.toLocaleString()} / {chal.target.toLocaleString()}</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-surface-sunken overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${done ? 'bg-emerald-400' : 'bg-cyan-400'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-mono text-cyan-400">
                        +{chal.rewardXp} XP {chal.rewardBadgeId ? '· +Lencana Langka' : ''}
                      </span>
                      {chal.claimed ? (
                        <span className="text-[11px] font-mono font-bold text-emerald-400 flex items-center gap-1">
                          <Check size={12} /> Diklaim
                        </span>
                      ) : done ? (
                        <button
                          disabled={busyId === chal.id}
                          onClick={() =>
                            handleClaimGuildTeamChallenge(
                              chal.id,
                              chal.rewardCoins,
                              chal.rewardXp,
                              chal.rewardBadgeId,
                              chal.title
                            )
                          }
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-mono font-black uppercase cursor-pointer whitespace-nowrap"
                        >
                          Klaim Peti Tim
                        </button>
                      ) : (
                        <span className="text-[11px] font-mono text-text-muted">Berlangsung</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Switch / Join Syndicate List */}
            <div className="space-y-2.5 pt-1">
              <div className="text-xs font-mono font-bold text-text-secondary uppercase">
                Pilih Faksi Sindikat ZIGAME
              </div>
              {CYBER_GUILDS.map((g) => {
                const isJoined = g.id === activeGuild.id;
                return (
                  <div
                    key={g.id}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition ${
                      isJoined
                        ? 'bg-indigo-500/10 border-indigo-500/40'
                        : 'bg-surface-subtle border-border-subtle hover:border-border-medium'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="text-xl shrink-0">{g.badge}</span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-bold text-text-primary truncate">{g.name}</span>
                          <span className="font-mono text-text-muted">[{g.tag}]</span>
                        </div>
                        <div className="text-[11px] text-emerald-400 font-mono truncate">{g.perkLabel}</div>
                        <div className="text-[10px] text-text-muted truncate">{g.specialization}</div>
                      </div>
                    </div>

                    {isJoined ? (
                      <span className="px-2.5 py-1 text-xs font-mono font-bold text-cyan-400 shrink-0 whitespace-nowrap">
                        Anggota
                      </span>
                    ) : (
                      <button
                        onClick={() => handleJoinGuild(g.id)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle text-xs font-mono font-bold cursor-pointer shrink-0 transition whitespace-nowrap"
                      >
                        Gabung
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
