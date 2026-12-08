import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, Crown, Play, Shield, Swords, Trophy } from 'lucide-react';
import { GameStats, PlayerProfile } from '../../types';
import {
  BATTLE_PASS_SEASON_META,
  computeBattlePassProgress,
  getClaimableBattlePassRewards,
} from '../../config/battlePassConfig';
import {
  CYBER_GUILDS,
  campaignAndGuildService,
  getWeeklyResetCountdown,
} from '../../services/campaignAndGuildService';
import {
  getClaimableBossMilestonesCount,
  getWorldBossState,
  WORLD_BOSS_UPDATED_EVENT,
  WorldBossState,
} from '../../services/bossRaidService';
import { getPlayerXpMultiplier, getPrestigeTierMeta } from '../../config/prestigeConfig';
import { audioController } from '../../sdk/audioController';

interface SeasonalLiveHubProps {
  profile: PlayerProfile;
  games: GameStats[];
  onSelectGame: (id: string) => void;
}

export const SeasonalLiveHub: React.FC<SeasonalLiveHubProps> = ({
  profile,
  games,
  onSelectGame,
}) => {
  const navigate = useNavigate();
  const [countdown, setCountdown] = useState(() => getWeeklyResetCountdown());
  const [bossState, setBossState] = useState<WorldBossState>(() => getWorldBossState(profile));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown(getWeeklyResetCountdown());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setBossState(getWorldBossState(profile));
  }, [profile.bossRaidDamage]);

  useEffect(() => {
    const onBossUpdated = () => setBossState(getWorldBossState(profile));
    window.addEventListener(WORLD_BOSS_UPDATED_EVENT, onBossUpdated);
    return () => window.removeEventListener(WORLD_BOSS_UPDATED_EVENT, onBossUpdated);
  }, [profile]);

  const bpProgress = useMemo(() => computeBattlePassProgress(profile.xp || 0), [profile.xp]);
  const bpClaimableCount = useMemo(() => getClaimableBattlePassRewards(profile).length, [profile]);
  const bossClaimableCount = useMemo(() => getClaimableBossMilestonesCount(profile), [profile, bossState]);

  const tournamentData = useMemo(
    () => campaignAndGuildService.getWeeklyTournamentStandings(profile.name, games, profile.level || 1),
    [profile.name, games, profile.level]
  );

  const guildState = useMemo(() => campaignAndGuildService.getGuildState(), [profile.guildId, profile.guildContributedXp]);
  const activeGuild = useMemo(
    () => CYBER_GUILDS.find((g) => g.id === (profile.guildId || guildState.guildId)) || CYBER_GUILDS[0],
    [profile.guildId, guildState.guildId]
  );
  const guildChallenges = useMemo(
    () => campaignAndGuildService.getGuildTeamChallenges(games, profile.bossRaidDamage || 0),
    [games, profile.bossRaidDamage]
  );
  const readyGuildChallenges = useMemo(
    () => guildChallenges.filter((c) => !c.claimed && c.current >= c.target).length,
    [guildChallenges]
  );

  const prestigeLevel = profile.prestigeLevel || 0;
  const prestigeMeta = getPrestigeTierMeta(prestigeLevel);
  const xpMult = getPlayerXpMultiplier(profile);

  const bossHpPct = Math.max(
    0,
    Math.min(100, Math.round((bossState.bossHpRemaining / bossState.bossMaxHp) * 100))
  );

  return (
    <section
      data-testid="seasonal-live-hub"
      className="rounded-3xl border border-cyan-500/30 bg-surface-card overflow-hidden shadow-xl"
      style={{
        backgroundImage:
          'radial-gradient(circle at 92% 12%, rgba(34, 211, 238, 0.14), transparent 48%), radial-gradient(circle at 8% 95%, rgba(99, 102, 241, 0.12), transparent 52%)',
      }}
    >
      {/* Top Seasonal Command Strip */}
      <div className="px-5 sm:px-7 py-3.5 border-b border-border-subtle flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="font-black text-cyan-400 uppercase tracking-wider">
            {BATTLE_PASS_SEASON_META.name}
          </span>
          <span aria-hidden="true" className="text-text-muted">·</span>
          <span className="text-text-secondary">
            [{activeGuild.tag}] {activeGuild.name}
          </span>
          {prestigeLevel > 0 && (
            <>
              <span aria-hidden="true" className="text-text-muted">·</span>
              <span className="text-amber-400 font-bold tabular-nums">
                {prestigeMeta.badgeIcon} Prestige {prestigeLevel} ({xpMult.toFixed(2)}x XP)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-cyan-400 font-bold tabular-nums">
          <Clock size={13} className="shrink-0" />
          <span>Reset Liga: {countdown.formatted}</span>
        </div>
      </div>

      {/* Main Command Grid */}
      <div className="p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Primary Anchor (7 cols): Live World Boss Raid */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-4 lg:pr-5 lg:border-r lg:border-border-subtle">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-rose-400 uppercase tracking-wider">
              <Swords size={14} />
              <span>Event Live · Boss Raid Arena 3D</span>
              <span aria-hidden="true" className="text-text-muted">·</span>
              <span className="text-cyan-400 tabular-nums">Siklus #{bossState.bossOverclockCycle}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-display font-black text-text-primary tracking-tight">
              Serbu {bossState.bossName}
            </h1>
            <p className="text-xs sm:text-sm text-text-secondary leading-relaxed max-w-xl">
              Arena tempur 3D flagship baru dengan mekanik fase dinamis, sapuan laser, dan Overdrive Ion Beam. Hancurkan reaktor Titan untuk meraih Banner eksklusif serta bounty mingguan.
            </p>
          </div>

          <div className="space-y-3">
            {/* Boss HP Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-text-secondary">
                  Damage Anda: <strong className="text-cyan-400">{bossState.playerTotalDamage.toLocaleString()}</strong>
                </span>
                <span className="text-rose-400 font-bold">
                  {bossState.bossHpRemaining.toLocaleString()} / {bossState.bossMaxHp.toLocaleString()} HP ({bossHpPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-surface-sunken overflow-hidden border border-border-subtle">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-cyan-400 transition-all duration-300"
                  style={{ width: `${bossHpPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={() => {
                  audioController.playPowerup();
                  onSelectGame('boss-raid');
                }}
                data-testid="hub-launch-boss-raid"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 hover:from-cyan-300 hover:to-indigo-400 text-slate-950 font-mono font-black text-xs sm:text-sm uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer whitespace-nowrap"
              >
                <Play size={15} fill="currentColor" />
                <span>Serbu Boss Raid 3D</span>
              </button>

              <button
                onClick={() => {
                  audioController.playClick();
                  navigate('/challenges?tab=bossraid');
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-subtle text-text-primary font-mono font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Bounty Raid{bossClaimableCount > 0 ? ` (${bossClaimableCount})` : ''}</span>
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* Right 5 cols: Battle Pass S3 + League & Guild Quick Widgets */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          {/* Battle Pass S3 Progress */}
          <div className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-cyan-400 uppercase">
                <Crown size={14} />
                <span>Battle Pass S3</span>
              </div>
              <span className="text-xs font-mono font-bold text-text-primary tabular-nums">
                Tier {bpProgress.currentTier} / {BATTLE_PASS_SEASON_META.maxTier}
                {bpProgress.prestigeBonusTiers > 0 ? ` (+${bpProgress.prestigeBonusTiers})` : ''}
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-surface-sunken overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-indigo-500 transition-all duration-300"
                style={{ width: `${bpProgress.progressPercent}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-text-muted tabular-nums">
                {bpClaimableCount > 0 ? `${bpClaimableCount} hadiah siap diklaim` : `${bpProgress.currentTierXp}/${bpProgress.nextTierXp} XP ke tier berikut`}
              </span>
              <button
                onClick={() => {
                  audioController.playClick();
                  navigate('/challenges?tab=battlepass');
                }}
                className="text-xs font-mono font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Buka Pass</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>

          {/* Weekly League & Guild Challenges */}
          <div className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-amber-400 uppercase">
                <Trophy size={14} />
                <span>Liga &amp; Sindikat</span>
              </div>
              <span className="text-xs font-mono font-bold text-text-primary tabular-nums">
                {tournamentData.division.badge} {tournamentData.division.name}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs font-mono text-text-secondary tabular-nums">
              <span>Rating: <strong className="text-amber-400">{tournamentData.rating.toLocaleString()} PTS</strong></span>
              <span className="flex items-center gap-1 text-emerald-400">
                <Shield size={12} />
                {readyGuildChallenges > 0 ? `${readyGuildChallenges} Peti Tim Siap` : '3 Misi Tim Aktif'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                onClick={() => {
                  audioController.playClick();
                  navigate('/profile');
                }}
                className="text-xs font-mono text-text-secondary hover:text-text-primary cursor-pointer whitespace-nowrap"
              >
                Prestige &amp; Banner
              </button>
              <button
                onClick={() => {
                  audioController.playClick();
                  navigate('/challenges?tab=league');
                }}
                className="text-xs font-mono font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Klasemen &amp; Klan</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
