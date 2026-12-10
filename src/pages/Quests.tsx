import { logger } from '../utils/logger';
import { useToast } from '../utils/ToastContext';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import { DailyMission, PlayerProfile as ProfileType } from '../types';
import { Target, Shield, Coins, Check, Gift, Lock, Trophy } from 'lucide-react';
import { audio } from '../utils/audio';
import { economyService } from '../services/economyService';
import { storageService } from '../services/storageService';
import { BattlePassTrack } from '../components/rewards/BattlePassTrack';

interface QuestsProps {
  dailyMissions: DailyMission[];
  profile: ProfileType;
  onUpdateProfile: (updates: Partial<ProfileType> | ((prev: ProfileType) => ProfileType)) => void;
  totalPlays: number;
}

interface PassTier {
  level: number;
  rewardName: string;
  rewardType: 'coins' | 'avatar';
  rewardValue: string | number;
  costXp: number;
  icon: string;
}

const PASS_TIERS: PassTier[] = [
  { level: 1, rewardName: '50 Koin Bonus', rewardType: 'coins', rewardValue: 50, costXp: 150, icon: '🪙' },
  { level: 2, rewardName: 'Avatar Neon Slime', rewardType: 'avatar', rewardValue: '🧼', costXp: 450, icon: '🧼' },
  { level: 3, rewardName: '75 Koin Bonus', rewardType: 'coins', rewardValue: 75, costXp: 900, icon: '🪙' },
  { level: 4, rewardName: 'Avatar Cyber Shark', rewardType: 'avatar', rewardValue: '🦈', costXp: 1500, icon: '🦈' },
  { level: 5, rewardName: '100 Koin Bonus', rewardType: 'coins', rewardValue: 100, costXp: 2250, icon: '🪙' },
  { level: 6, rewardName: 'Avatar Neon Overlord', rewardType: 'avatar', rewardValue: '😈', costXp: 3150, icon: '😈' },
  { level: 7, rewardName: '150 Koin Bonus', rewardType: 'coins', rewardValue: 150, costXp: 4200, icon: '🪙' },
  { level: 8, rewardName: 'Avatar Neon Phoenix', rewardType: 'avatar', rewardValue: '🦅', costXp: 5400, icon: '🦅' },
  { level: 9, rewardName: '200 Koin Bonus', rewardType: 'coins', rewardValue: 200, costXp: 6750, icon: '🪙' },
  { level: 10, rewardName: 'Avatar Neon Emperor', rewardType: 'avatar', rewardValue: '👑', costXp: 8250, icon: '👑' },
];

export default function Quests({ dailyMissions, profile, onUpdateProfile }: QuestsProps) {
  const xp = profile.xp || 0;
  const [passMode, setPassMode] = useState<'cyber50' | 'arcade10'>('cyber50');

  // Persist claimed rewards
  const [claimedTiers, setClaimedTiers] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('arcade_claimed_pass_tiers');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const { showToast } = useToast();
  const [particles, setParticles] = useState<{ id: number; emoji: string; left: number; top: number; driftX: number }[]>([]);
  const particleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('arcade_claimed_pass_tiers', JSON.stringify(claimedTiers));
    } catch (e) {
      logger.error('Failed to set claimed pass tiers', { error: e as Error });
    }
  }, [claimedTiers]);

  useEffect(() => {
    return () => {
      if (particleTimerRef.current) clearTimeout(particleTimerRef.current);
    };
  }, []);

  // Compute Battle Pass Level
  const playerPassLevel = useMemo(() => {
    let currentLvl = 1;
    for (const tier of PASS_TIERS) {
      if (xp >= tier.costXp) {
        currentLvl = tier.level + 1;
      }
    }
    return Math.min(currentLvl, 10);
  }, [xp]);

  // Next tier details
  const nextTier = useMemo(() => {
    return PASS_TIERS.find(t => xp < t.costXp) || null;
  }, [xp]);

  const progressPercentage = useMemo(() => {
    if (!nextTier) return 100;
    const currentTierIndex = PASS_TIERS.findIndex(t => t.level === nextTier.level);
    const baseLimit = currentTierIndex > 0 ? PASS_TIERS[currentTierIndex - 1].costXp : 0;
    const requiredForNext = nextTier.costXp - baseLimit;
    const currentProgress = xp - baseLimit;
    return Math.min(Math.max((currentProgress / requiredForNext) * 100, 0), 100);
  }, [xp, nextTier]);

  const spawnCelebrationParticles = () => {
    const emojis = ['🌟', '🪙', '✨', '⚡', '👑', '🎉'];
    const newParticles = Array.from({ length: 15 }).map((_, i) => ({
      id: Date.now() + i,
      emoji: emojis[Math.floor(Math.random() * emojis.length)],
      left: 30 + Math.random() * 40,
      top: 20 + Math.random() * 40,
      driftX: Math.random() * 20 - 10
    }));
    setParticles(newParticles);
    if (particleTimerRef.current) clearTimeout(particleTimerRef.current);
    particleTimerRef.current = setTimeout(() => setParticles([]), 2500);
  };

  const handleClaimTier = (tier: PassTier) => {
    if (xp < tier.costXp) {
      audio.playHit();
      showToast('Gagal', 'Level XP Anda belum mencukupi untuk membuka tier ini!', 'error');
      return;
    }

    if (claimedTiers.includes(tier.level)) {
      showToast('Gagal', 'Anda sudah mengklaim hadiah dari tier ini!', 'error');
      return;
    }

    // Call server-side authoritative claim reward
    economyService.claimReward(`quest_tier_${tier.level}`, 'quest_tier', profile.name).then(res => {
      if (res.success && res.newBalance !== undefined) {
        audio.playLevelUp();
        spawnCelebrationParticles();

        onUpdateProfile(prev => {
          const next: ProfileType = { ...prev, coins: res.newBalance! };
          if (tier.rewardType === 'avatar' && typeof tier.rewardValue === 'string') {
            const mergedAvatars = Array.from(
              new Set([...storageService.getUnlockedAvatars(), ...(prev.unlockedAvatars || []), tier.rewardValue])
            );
            storageService.saveUnlockedAvatars(mergedAvatars);
            next.unlockedAvatars = mergedAvatars;
            next.avatar = tier.rewardValue;
          }
          return next;
        });

        setClaimedTiers(prev => (prev.includes(tier.level) ? prev : [...prev, tier.level]));
        showToast('Klaim Berhasil', `Hadiah dari tier ${tier.level} berhasil diklaim.`, 'success', '✨');
      } else {
        showToast('Klaim Gagal', res.message || 'Gagal mengklaim hadiah.', 'error');
      }
    }).catch(() => {
      showToast('Klaim Gagal', 'Terjadi kesalahan koneksi ke server.', 'error');
    });
  };

  return (
    <div className="space-y-6 md:space-y-10 pb-12 relative">
      {/* Floating celebration particles */}
      <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden">
        {particles.map((p) => (
          <motion.div
            key={p.id}
            initial={{ scale: 0, opacity: 1, x: `${p.left}vw`, y: `${p.top}vh` }}
            animate={{
              scale: [1, 1.5, 0.5],
              opacity: [1, 1, 0],
              y: `${p.top - 20}vh`,
              x: `${p.left + p.driftX}vw`
            }}
            transition={{ duration: 2, ease: 'easeOut' }}
            className="absolute text-3xl filter drop-shadow-[0_0_8px_rgba(250,204,21,0.5)]"
          >
            {p.emoji}
          </motion.div>
        ))}
      </div>

      {/* Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-border-subtle bg-surface-card flex flex-col justify-center px-6 md:px-10 py-8 shadow-sm">
        <div className="relative z-20 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="max-w-xl space-y-2">
            <div className="text-indigo-600 dark:text-indigo-400 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5">
              <Shield size={13} className="shrink-0" />
              <span>ZIGAME 3.0 · SEASON 3: NEON ASCENSION</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-wide text-text-primary font-display uppercase">
              BATTLE PASS <span className="text-indigo-500">&amp; MISI HARIAN</span>
            </h1>
            <p className="text-text-secondary text-xs md:text-sm leading-relaxed max-w-md font-sans">
              Selesaikan misi harian untuk mengumpulkan XP, naikkan level Battle Pass Season 3, dan klaim bonus koin serta avatar eksklusif.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-surface-subtle p-1.5 rounded-2xl border border-border-subtle self-start shrink-0">
            <button
              onClick={() => {
                audio.playClick();
                setPassMode('cyber50');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold uppercase transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                passMode === 'cyber50'
                  ? 'bg-amber-500 text-zinc-950 font-black'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
              data-testid="quests-switch-cyber50"
            >
              <Trophy size={13} /> Cyber Pass S3 (50 Tier)
            </button>
            <button
              onClick={() => {
                audio.playClick();
                setPassMode('arcade10');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold uppercase transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                passMode === 'arcade10'
                  ? 'bg-indigo-600 text-white'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <Gift size={13} /> Arkade Pass (10 Tier)
            </button>
          </div>
        </div>
      </section>

      {passMode === 'cyber50' && (
        <BattlePassTrack profile={profile} onUpdateProfile={onUpdateProfile} />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Battle Pass Progress Area */}
        <div className="xl:col-span-2 space-y-6">
          <div className="bg-surface-card border border-border-subtle p-5 sm:p-6 rounded-2xl space-y-5 shadow-sm">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 border-b border-border-subtle pb-5">
              <div className="flex items-center gap-4">
                <div
                  className="w-14 h-14 rounded-2xl flex flex-col items-center justify-center text-white shadow-sm shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${profile.colorTheme || '#6366f1'}, #312e81)`
                  }}
                >
                  <span className="text-[10px] font-mono leading-none opacity-80 uppercase tracking-wider font-bold">LVL</span>
                  <span className="text-xl font-bold font-display leading-none mt-1 tabular-nums">{playerPassLevel}</span>
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm text-text-primary tracking-wide uppercase">TIKET ARKADE PASS</h3>
                  <p className="text-xs text-text-secondary mt-0.5 tabular-nums">{xp.toLocaleString()} Total XP • Mainkan game untuk terus meningkatkan level!</p>
                </div>
              </div>

              {nextTier && (
                <div className="text-right sm:block flex justify-between font-mono text-xs tabular-nums">
                  <span className="text-text-muted uppercase">Target Berikutnya:</span>
                  <span className="text-indigo-600 dark:text-indigo-400 font-bold block sm:mt-0.5">{(nextTier.costXp - xp).toLocaleString()} XP Menuju Tier {nextTier.level}</span>
                </div>
              )}
            </div>

            {/* Level Progress bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono tabular-nums">
                <span className="text-text-muted uppercase">Progres Level</span>
                <span className="text-text-primary font-bold">{Math.round(progressPercentage)}%</span>
              </div>
              <div className="h-3 bg-surface-subtle rounded-full border border-border-subtle p-[2px] overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${progressPercentage}%` }}
                  transition={{ duration: 0.8, ease: 'easeOut' }}
                  className="h-full rounded-full bg-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Tiers Rewards Path */}
          <div className="space-y-4">
            <h3 className="font-display font-bold text-sm text-text-primary tracking-wide uppercase flex items-center gap-2">
              <Gift size={16} className="text-indigo-500" />
              HADIAH JALUR TINGKATAN (TIER)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {PASS_TIERS.map((tier) => {
                const isUnlocked = xp >= tier.costXp;
                const isClaimed = claimedTiers.includes(tier.level);

                return (
                  <div
                    key={tier.level}
                    className={`p-4 rounded-2xl border flex items-center justify-between transition-all duration-200 shadow-sm ${
                      isClaimed
                        ? 'bg-surface-subtle border-border-subtle text-text-muted'
                        : isUnlocked
                        ? 'bg-surface-card border-emerald-500/40 text-text-primary'
                        : 'bg-surface-card border-border-subtle text-text-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-12 h-12 rounded-xl border flex items-center justify-center text-2xl relative shrink-0 ${
                        isClaimed
                          ? 'bg-surface-subtle border-border-subtle'
                          : isUnlocked
                          ? 'bg-emerald-500/15 border-emerald-500/30'
                          : 'bg-surface-subtle border-border-subtle'
                      }`}>
                        <span>{tier.icon}</span>
                        {!isUnlocked && (
                          <div className="absolute inset-0 bg-black/50 rounded-xl flex items-center justify-center">
                            <Lock size={12} className="text-zinc-300" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[10px] font-mono font-bold text-text-muted uppercase tracking-wider block tabular-nums">TIER {String(tier.level).padStart(2, '0')} • {tier.costXp.toLocaleString()} XP</span>
                        <h4 className="text-xs font-bold font-sans text-text-primary truncate">{tier.rewardName}</h4>
                      </div>
                    </div>

                    <div className="font-mono shrink-0 pl-2">
                      {isClaimed ? (
                        <span className="text-xs text-text-muted font-bold uppercase tracking-wider flex items-center gap-1 bg-surface-subtle px-2.5 py-1.5 rounded-lg border border-border-subtle whitespace-nowrap">
                          <Check size={12} /> DIKLAIM
                        </span>
                      ) : isUnlocked ? (
                        <button
                          onClick={() => handleClaimTier(tier)}
                          className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-1.5 rounded-lg shadow-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
                        >
                          KLAIM
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-text-muted flex items-center gap-1 uppercase tracking-wider bg-surface-subtle border border-border-subtle px-2.5 py-1.5 rounded-lg whitespace-nowrap">
                          <Lock size={11} /> TERKUNCI
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Daily Quests Panel */}
        <div className="xl:col-span-1 space-y-4">
          <div className="bg-surface-card border border-border-subtle p-5 sm:p-6 rounded-2xl space-y-4 shadow-sm">
            <div className="flex justify-between items-center border-b border-border-subtle pb-3.5">
              <div className="space-y-0.5">
                <h3 className="font-display font-bold text-sm text-text-primary tracking-wide uppercase">Misi Harian</h3>
                <p className="text-xs text-text-muted font-mono">SELESAIKAN HARI INI</p>
              </div>
              <Target size={18} className="text-indigo-500" />
            </div>

            <div className="space-y-3">
              {dailyMissions.length === 0 ? (
                <div className="text-center p-8 text-text-muted font-mono text-xs">BELUM ADA MISI HARI INI</div>
              ) : (
                dailyMissions.map((mission) => {
                  const percent = Math.min((mission.progress / mission.target) * 100, 100);
                  return (
                    <div
                      key={mission.id}
                      className="p-3.5 rounded-xl bg-surface-subtle border border-border-subtle space-y-2.5"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <p className="text-xs font-bold text-text-primary leading-snug">{mission.description}</p>
                        {mission.completed ? (
                          <span className="text-emerald-600 dark:text-emerald-400 text-[10px] font-mono font-bold uppercase tracking-wider shrink-0">
                            Selesai
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 text-[10px] font-mono font-bold uppercase tracking-wider shrink-0 flex items-center gap-1 tabular-nums">
                            <Coins size={10} /> +{mission.rewardCoins}
                          </span>
                        )}
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-mono text-text-muted tabular-nums">
                          <span>Progres</span>
                          <span>{mission.progress} / {mission.target}</span>
                        </div>
                        <div className="h-1.5 bg-surface-card rounded-full overflow-hidden border border-border-subtle">
                          <div
                            className="h-full rounded-full bg-indigo-500"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
