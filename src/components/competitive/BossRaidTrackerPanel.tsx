import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Cpu, Flame, Play, ShieldAlert, Swords, Trophy, Check } from 'lucide-react';
import { PlayerProfile } from '../../types';
import {
  BOSS_RAID_MILESTONES,
  claimBossRaidMilestone,
  getWeeklyResetCountdown,
  getWorldBossState,
  ROTATING_WEEKLY_BOSSES,
  WORLD_BOSS_UPDATED_EVENT,
  WorldBossState,
} from '../../services/bossRaidService';
import { getSkillTreeLevels, getTotalSkillPower } from '../../services/hangarSkillTreeService';
import { ACTIVE_SKILL_CATALOG } from '../../utils/hangarRuntime3D';
import { progressionService } from '../../services/progressionService';
import { economyService } from '../../services/economyService';
import { audioController } from '../../sdk/audioController';
import { useToast } from '../../utils/ToastContext';

interface BossRaidTrackerPanelProps {
  profile: PlayerProfile;
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

export const BossRaidTrackerPanel: React.FC<BossRaidTrackerPanelProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [bossState, setBossState] = useState<WorldBossState>(() => getWorldBossState(profile));
  const [claimingId, setClaimingId] = useState<string | null>(null);

  useEffect(() => {
    setBossState(getWorldBossState(profile));
  }, [profile.bossRaidDamage]);

  useEffect(() => {
    const onUpdated = () => {
      setBossState(getWorldBossState(profile));
    };
    window.addEventListener(WORLD_BOSS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(WORLD_BOSS_UPDATED_EVENT, onUpdated);
  }, [profile]);

  const hpPct = Math.max(0, Math.min(100, Math.round((bossState.bossHpRemaining / bossState.bossMaxHp) * 100)));
  const resetTimer = getWeeklyResetCountdown();
  const weakSkill = ACTIVE_SKILL_CATALOG[bossState.weakSkillId] || ACTIVE_SKILL_CATALOG.emp;
  const playerSkillPower = getTotalSkillPower(getSkillTreeLevels(profile));
  const nextBossPreview =
    ROTATING_WEEKLY_BOSSES[
      (ROTATING_WEEKLY_BOSSES.findIndex((b) => b.bossId === bossState.bossId) + 1) %
        ROTATING_WEEKLY_BOSSES.length
    ];

  const handleClaimMilestone = async (milestoneId: string) => {
    if (claimingId) return;
    setClaimingId(milestoneId);
    try {
      const resEco = await economyService.claimReward(milestoneId, 'boss_raid', profile.name);
      const result = claimBossRaidMilestone(milestoneId);
      if (result.success && result.milestone) {
        const m = result.milestone;
        setBossState(result.state);
        audioController.playWin();
        onUpdateProfile((prev) => {
          const nextXp = (prev.xp || 0) + m.rewardXp;
          const nextLevel = progressionService.calculateLevel(nextXp).level;
          const banners = prev.unlockedBanners || ['banner_obsidian_grid'];
          const badges = prev.rareBadges || ['badge_first_step'];
          return {
            ...prev,
            coins: resEco.success && typeof resEco.newBalance === 'number' ? resEco.newBalance : (prev.coins || 0) + m.rewardCoins,
            xp: nextXp,
            level: nextLevel,
            bossRaidDamage: Math.max(prev.bossRaidDamage || 0, result.state.playerTotalDamage),
            unlockedBanners:
              m.rewardBannerId && !banners.includes(m.rewardBannerId)
                ? [...banners, m.rewardBannerId]
                : banners,
            rareBadges:
              m.rewardBadgeId && !badges.includes(m.rewardBadgeId)
                ? [...badges, m.rewardBadgeId]
                : badges,
          };
        });
        showToast(
          'Bounty Boss Raid Diklaim',
          `${m.title}: +${m.rewardCoins} Koin & +${m.rewardXp} XP ditambahkan.`,
          'success',
          '🐉'
        );
      }
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="boss-raid-panel">
      {/* Live World Boss Arena Card */}
      <div className="p-6 rounded-3xl bg-surface-card border border-cyan-500/30 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-bold uppercase tabular-nums">
              <span className="inline-flex items-center gap-1 text-rose-400">
                <ShieldAlert size={14} />
                World Boss Mingguan ({bossState.bossElement})
              </span>
              <span aria-hidden="true" className="text-text-muted">·</span>
              <span style={{ color: bossState.accentHex }}>Siklus #{bossState.bossOverclockCycle}</span>
              <span aria-hidden="true" className="text-text-muted">·</span>
              <span className="inline-flex items-center gap-1 text-amber-400">
                <Clock size={12} />
                Reset {resetTimer.label}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-display font-black text-text-primary uppercase tracking-wide">
              {bossState.bossName}
            </h2>
            <p className="text-xs sm:text-sm text-text-secondary">
              {bossState.bossTitle}. Pecahkan Armor Stagger Gauge untuk 2.2x damage kritis dan klaim Banner &amp; Lencana Titan Slayer.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs font-mono">
              <span className="inline-flex items-center gap-1.5 text-text-secondary">
                <Flame size={13} style={{ color: weakSkill.accentHex }} />
                Kelemahan: <strong style={{ color: weakSkill.accentHex }}>{weakSkill.name}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-text-secondary">
                <Cpu size={13} className="text-cyan-400" />
                Modifikator: <strong className="text-text-primary">{bossState.modifierName}</strong>
              </span>
              <span className="text-text-muted tabular-nums">
                Skill Power Anda: Lv.{playerSkillPower} / Rec Lv.{bossState.recommendedPower}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              onClick={() => navigate('/hangar')}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-surface-subtle hover:bg-surface-hover border border-border-subtle text-text-primary font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Cpu size={15} className="text-cyan-400" />
              <span>Upgrade Skill</span>
            </button>
            <button
              onClick={() => {
                audioController.playPowerup();
                navigate('/game/boss-raid');
              }}
              data-testid="launch-boss-raid-btn"
              className="min-h-[48px] px-6 py-3 rounded-2xl bg-gradient-to-r from-cyan-400 to-indigo-500 hover:from-cyan-300 hover:to-indigo-400 text-slate-950 font-mono font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer whitespace-nowrap"
            >
              <Play size={16} fill="currentColor" />
              <span>Serbu Arena 3D</span>
            </button>
          </div>
        </div>

        {/* Boss HP & Player Contribution */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-border-subtle">
          <div className="md:col-span-2 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-text-secondary font-semibold">INTEGRITAS REAKTOR BOSS</span>
              <span className="text-rose-400 font-bold">
                {bossState.bossHpRemaining.toLocaleString()} / {bossState.bossMaxHp.toLocaleString()} HP ({hpPct}%)
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-surface-sunken overflow-hidden border border-border-subtle">
              <div
                className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-cyan-400 transition-all duration-300"
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <p className="text-[11px] font-mono text-text-muted">
              {bossState.modifierDesc} · Rotasi Berikutnya: <strong className="text-text-secondary">{nextBossPreview.bossName}</strong>
            </p>
          </div>

          <div className="px-4 py-3 rounded-2xl bg-surface-subtle border border-border-subtle flex items-center justify-between font-mono tabular-nums">
            <div>
              <div className="text-[11px] text-text-muted uppercase">Total Damage Anda</div>
              <div className="text-lg font-black text-cyan-400">
                {bossState.playerTotalDamage.toLocaleString()}
              </div>
            </div>
            <Swords size={20} className="text-cyan-400 shrink-0" />
          </div>
        </div>
      </div>

      {/* Boss Raid Bounty Milestones */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono font-bold text-text-secondary uppercase">
          <Trophy size={13} className="text-amber-400" />
          <span>Milestone Bounty Raid Mingguan</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {BOSS_RAID_MILESTONES.map((m) => {
            const pct = Math.min(100, Math.round((bossState.playerTotalDamage / m.damageRequired) * 100));
            const unlocked = bossState.playerTotalDamage >= m.damageRequired;
            const claimed = bossState.claimedMilestones.includes(m.id);

            return (
              <div
                key={m.id}
                className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 ${
                  claimed
                    ? 'bg-surface-subtle/50 border-border-subtle opacity-75'
                    : unlocked
                      ? 'bg-cyan-500/5 border-cyan-500/35'
                      : 'bg-surface-card border-border-subtle'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono font-bold text-cyan-400 uppercase">
                      Tier {m.tier} · Target {m.damageRequired.toLocaleString()} Damage
                    </div>
                    <h3 className="text-sm font-display font-black text-text-primary mt-0.5">
                      {m.title}
                    </h3>
                    {(m.rewardBannerId || m.rewardBadgeId) && (
                      <div className="text-xs font-mono text-amber-400 mt-1">
                        Bonus Eksklusif: {m.rewardBannerId ? 'Banner Titan Slayer Holo' : 'Lencana Titan Breaker'}
                      </div>
                    )}
                  </div>
                  <div className="text-right font-mono text-xs shrink-0 tabular-nums">
                    <div className="font-black text-amber-400">+{m.rewardCoins} 🪙</div>
                    <div className="text-[11px] text-indigo-400">+{m.rewardXp} XP</div>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border-subtle">
                  <div className="flex justify-between text-[11px] font-mono text-text-muted tabular-nums">
                    <span>{Math.min(bossState.playerTotalDamage, m.damageRequired).toLocaleString()} / {m.damageRequired.toLocaleString()}</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-surface-sunken overflow-hidden">
                    <div
                      className={`h-full rounded-full ${unlocked ? 'bg-emerald-400' : 'bg-cyan-400'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-end pt-1">
                    {claimed ? (
                      <span className="text-xs font-mono font-bold text-emerald-400 flex items-center gap-1">
                        <Check size={13} /> Diklaim
                      </span>
                    ) : unlocked ? (
                      <button
                        disabled={claimingId === m.id}
                        onClick={() => handleClaimMilestone(m.id)}
                        className="min-h-[36px] px-4 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-mono font-black uppercase cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        {claimingId === m.id ? 'Memproses...' : 'Klaim Bounty'}
                      </button>
                    ) : (
                      <span className="text-xs font-mono text-text-muted">Terkunci</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
