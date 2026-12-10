import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Cpu, Crown, Flame, Play, ShieldAlert, Trophy } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { GameStats, PlayerProfile } from '../../types';
import { audioController } from '../../sdk/audioController';
import { getWeeklyResetCountdown, getWorldBossState } from '../../services/bossRaidService';
import { campaignAndGuildService } from '../../services/campaignAndGuildService';
import { getSkillTreeLevels, getTotalSkillPower } from '../../services/hangarSkillTreeService';
import { getResolvedHangarVisuals } from '../../utils/hangarRuntime3D';
import {
  BATTLE_PASS_SEASON_META,
  computeBattlePassProgress,
  getClaimableBattlePassRewards,
} from '../../config/battlePassConfig';
import keyartBoss from '../../assets/images/studio_keyart_boss_titan_1796774416282.jpg';
import keyartVapor from '../../assets/images/studio_keyart_arcade_arena_1796774414267.jpg';
import keyartSpace from '../../assets/images/studio_keyart_scifi_action_1796774415370.jpg';

interface SeasonalLiveHubProps {
  profile: PlayerProfile;
  games: GameStats[];
  onSelectGame: (id: string) => void;
  streakDays?: number;
  canClaimStreak?: boolean;
  onOpenStreak?: () => void;
}

type ConsoleSlideId = 'boss' | 'tournament' | 'hangar';

export const SeasonalLiveHub: React.FC<SeasonalLiveHubProps> = ({
  profile,
  games,
  onSelectGame,
  streakDays = 0,
  canClaimStreak = false,
  onOpenStreak,
}) => {
  const navigate = useNavigate();
  const [activeSlide, setActiveSlide] = useState<ConsoleSlideId>('boss');

  const flagshipGame =
    games.find((g) => g.id === 'boss-raid') ||
    games.find((g) => g.featured) ||
    games[0];

  const bossState = useMemo(() => getWorldBossState(profile), [profile]);
  const resetCountdown = useMemo(() => getWeeklyResetCountdown(), []);
  const bossHpPct = Math.max(
    0,
    Math.min(100, Math.round((bossState.bossHpRemaining / Math.max(1, bossState.bossMaxHp)) * 100))
  );

  const tournamentData = useMemo(
    () => campaignAndGuildService.getWeeklyTournamentStandings(profile.name, games, profile.level || 1),
    [profile.name, profile.level, games]
  );
  const playerStanding = tournamentData.standings.find((s) => s.isPlayer);

  const hangarVisuals = useMemo(() => getResolvedHangarVisuals(profile), [profile]);
  const skillPower = useMemo(() => getTotalSkillPower(getSkillTreeLevels(profile)), [profile]);

  const bpProgress = useMemo(() => computeBattlePassProgress(profile.xp || 0), [profile.xp]);
  const bpClaimableCount = useMemo(
    () => getClaimableBattlePassRewards(profile).length,
    [profile]
  );

  // Auto-advance spotlight gently if user hasn't switched recently (paused visually by user clicks)
  const [userInteracted, setUserInteracted] = useState(false);
  useEffect(() => {
    if (userInteracted) return;
    const order: ConsoleSlideId[] = ['boss', 'tournament', 'hangar'];
    const id = window.setInterval(() => {
      setActiveSlide((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 9000);
    return () => window.clearInterval(id);
  }, [userInteracted]);

  const slideContent = useMemo(() => {
    if (activeSlide === 'tournament') {
      return {
        eyebrow: `Liga Mingguan · Divisi ${tournamentData.division.name}`,
        title: 'Turnamen Liga & Sindikat',
        description: `Peringkat #${playerStanding?.rank ?? 1} dengan ${tournamentData.rating.toLocaleString()} Liga Rating. Kejar skor arena 3D untuk promosi divisi dan klaim suplai Sindikat.`,
        image: keyartVapor,
        primaryLabel: 'Buka Turnamen Liga',
        onPrimary: () => {
          audioController.playClick();
          navigate('/challenges?tab=tournament');
        },
        secondaryLabel: 'Arena PvP Live',
        onSecondary: () => {
          audioController.playClick();
          navigate('/arena');
        },
        statLabel: 'Liga Rating',
        statValue: tournamentData.rating.toLocaleString(),
      };
    }

    if (activeSlide === 'hangar') {
      return {
        eyebrow: `Studio PBR & Skill Tree · Power Lv.${skillPower}/27`,
        title: `Hangar 3D: ${hangarVisuals.skill.shortLabel}`,
        description: `Rakit chassis ${hangarVisuals.loadout.chassisId}, pasang modul fisik Skill Tree untuk mendongkrak Fire Rate & Stagger Break, lalu uji di seluruh 41 arena 3D.`,
        image: keyartSpace,
        primaryLabel: 'Buka Hangar & Skill Tree',
        onPrimary: () => {
          audioController.playPowerup();
          navigate('/hangar');
        },
        secondaryLabel: 'Jelajahi Katalog',
        onSecondary: () => {
          audioController.playClick();
          navigate('/games');
        },
        statLabel: 'Skill Terpasang',
        statValue: `Lv. ${skillPower}/27`,
      };
    }

    return {
      eyebrow: `Event Boss Mingguan · ${bossState.bossElement} · Reset ${resetCountdown.label}`,
      title: bossState.bossName,
      description: `${bossState.bossTitle}. Pecahkan Stagger Gauge untuk 2.2x damage (Integritas tersisa ${bossHpPct}% · Siklus #${bossState.bossOverclockCycle}).`,
      image: keyartBoss,
      primaryLabel: 'Serbu Boss Raid 3D',
      onPrimary: () => {
        audioController.playCoin();
        onSelectGame(flagshipGame?.id || 'boss-raid');
      },
      secondaryLabel: 'Info & Bounty Boss',
      onSecondary: () => {
        audioController.playClick();
        navigate('/challenges?tab=bossraid');
      },
      statLabel: 'Damage Anda',
      statValue: bossState.playerTotalDamage.toLocaleString(),
    };
  }, [
    activeSlide,
    bossHpPct,
    bossState,
    flagshipGame?.id,
    hangarVisuals.loadout.chassisId,
    hangarVisuals.skill.shortLabel,
    navigate,
    onSelectGame,
    playerStanding?.rank,
    resetCountdown.label,
    skillPower,
    tournamentData.division.name,
    tournamentData.rating,
  ]);

  return (
    <section
      data-testid="seasonal-live-hub"
      className="relative overflow-hidden rounded-[26px] bg-[#0e121b] ring-1 ring-white/[0.08] flex flex-col justify-between"
    >
      {/* Interactive Console Spotlight Stage */}
      <div className="relative min-h-[300px] sm:min-h-[350px] flex items-end">
        <img
          src={slideContent.image}
          alt={slideContent.title}
          className="absolute inset-0 w-full h-full object-cover object-[center_28%] scale-[1.01] transition-opacity duration-500"
        />

        {/* Cinematic Dark Studio Vignette Scrims */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#090b10]/96 via-[#090b10]/70 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090b10] via-[#090b10]/40 to-transparent" />

        {/* Top Console Switcher & Quiet Streak */}
        <div className="absolute top-4 left-4 right-4 sm:top-5 sm:left-6 sm:right-6 z-20 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl bg-[#090b10]/90 border border-white/[0.1] p-1">
            {[
              { id: 'boss' as const, label: '01 Boss Mingguan', icon: ShieldAlert },
              { id: 'tournament' as const, label: '02 Turnamen Liga', icon: Trophy },
              { id: 'hangar' as const, label: '03 Hangar Skill', icon: Cpu },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeSlide === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    audioController.playClick();
                    setUserInteracted(true);
                    setActiveSlide(tab.id);
                  }}
                  data-testid={`console-slide-${tab.id}`}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-white text-zinc-950 font-semibold'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon size={13} />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.label.split(' ')[1]}</span>
                </button>
              );
            })}
          </div>

          {onOpenStreak && (
            <button
              type="button"
              onClick={() => {
                audioController.playClick();
                onOpenStreak();
              }}
              className="min-h-[38px] inline-flex items-center gap-2 rounded-xl bg-[#090b10]/90 hover:bg-black border border-white/10 px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition cursor-pointer"
            >
              <Flame size={13} className={canClaimStreak ? 'text-amber-400' : 'text-zinc-400'} />
              <span className="tabular-nums">Streak {streakDays} hari</span>
              {canClaimStreak && <span className="text-amber-300 font-semibold">· Klaim</span>}
            </button>
          )}
        </div>

        {/* Hero Copy & Primary Focal CTA */}
        <div className="relative z-10 w-full px-6 pb-6 pt-20 sm:px-10 sm:pb-8 lg:px-12 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-xl space-y-3">
            <div className="text-xs font-medium tracking-[0.12em] uppercase text-cyan-300/90 tabular-nums">
              {slideContent.eyebrow}
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-tight text-white leading-[1.08]">
              {slideContent.title}
            </h1>

            <p className="text-sm sm:text-[15px] text-zinc-300/90 leading-relaxed max-w-lg line-clamp-2">
              {slideContent.description}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1.5">
              <button
                type="button"
                onClick={slideContent.onPrimary}
                data-testid="launch-boss-raid-btn"
                className="min-h-[44px] inline-flex items-center gap-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm px-6 py-2.5 transition cursor-pointer active:scale-[0.98]"
              >
                <Play size={15} fill="currentColor" />
                {slideContent.primaryLabel}
              </button>

              <button
                type="button"
                onClick={slideContent.onSecondary}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-full bg-[#121622]/90 hover:bg-[#1a2030] border border-white/15 text-white font-medium text-sm px-5 py-2.5 transition cursor-pointer"
              >
                {slideContent.secondaryLabel}
                <ArrowUpRight size={15} className="opacity-75" />
              </button>
            </div>
          </div>

          {/* Quiet Telemetry Footnotes (Desktop Only) */}
          <div className="hidden lg:flex items-center gap-6 text-right text-xs text-zinc-400 tabular-nums shrink-0">
            <div>
              <div className="text-zinc-500">{slideContent.statLabel}</div>
              <div className="text-base font-semibold text-white mt-0.5">{slideContent.statValue}</div>
            </div>
            <div className="h-7 w-px bg-white/10" />
            <div>
              <div className="text-zinc-500">Level Pemain</div>
              <div className="text-base font-semibold text-white mt-0.5">Lv. {profile.level || 1}</div>
            </div>
            <div className="h-7 w-px bg-white/10" />
            <div>
              <div className="text-zinc-500">Koleksi 3D</div>
              <div className="text-base font-semibold text-white mt-0.5">{games.length} Judul</div>
            </div>
          </div>
        </div>
      </div>

      {/* Console Season 3 Pass Quick-Dock Strip */}
      <div
        data-testid="home-season-pass-bar"
        className="border-t border-white/[0.08] bg-[#10141f] px-5 sm:px-8 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
            <Crown size={16} />
          </div>
          <div className="min-w-0 flex-1 max-w-md space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
              <span className="font-semibold text-white truncate">
                {BATTLE_PASS_SEASON_META.name} · Tier {bpProgress.currentTier}/{BATTLE_PASS_SEASON_META.maxTier}
              </span>
              <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                {bpProgress.currentTierXp}/{bpProgress.nextTierXp} XP
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-300"
                style={{ width: `${bpProgress.progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            audioController.playClick();
            navigate('/rewards?tab=battlepass');
          }}
          data-testid="home-open-battlepass-btn"
          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 tabular-nums ${
            bpClaimableCount > 0
              ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold'
              : 'bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white'
          }`}
        >
          {bpClaimableCount > 0
            ? `Klaim ${bpClaimableCount} Hadiah Season Pass`
            : 'Buka Season Pass'}
          <ArrowUpRight size={14} />
        </button>
      </div>
    </section>
  );
};
