import React, { useMemo, useState } from 'react';
import { Sparkles, Lock, Check, Crown, Gift, Layers, Zap } from 'lucide-react';
import { PlayerProfile } from '../../types';
import {
  BATTLE_PASS_SEASON_META,
  BATTLE_PASS_TIERS,
  BattlePassReward,
  computeBattlePassProgress,
  getClaimableBattlePassRewards,
  getClaimedBattlePassRewardIds,
  getPrestigeBonusRewards,
  isCyberPassPremiumUnlocked,
  markBattlePassRewardClaimed,
  unlockCyberPassPremium,
} from '../../config/battlePassConfig';
import { economyService } from '../../services/economyService';
import { audioController } from '../../sdk/audioController';
import { useToast } from '../../utils/ToastContext';

interface BattlePassTrackProps {
  profile: PlayerProfile;
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

function applyRewardToProfile(prev: PlayerProfile, reward: BattlePassReward): PlayerProfile {
  const next: PlayerProfile = { ...prev };
  if (reward.type === 'coins' && typeof reward.value === 'number') {
    next.coins = (prev.coins || 0) + reward.value;
  } else if (reward.type === 'avatar' && typeof reward.value === 'string') {
    const avs = prev.unlockedAvatars || [];
    next.unlockedAvatars = avs.includes(reward.value) ? avs : [...avs, reward.value];
    next.avatar = reward.value;
  } else if (reward.type === 'theme' && typeof reward.value === 'string') {
    const ths = prev.unlockedThemes || [];
    next.unlockedThemes = ths.includes(reward.value) ? ths : [...ths, reward.value];
    next.colorTheme = reward.value;
  } else if (reward.type === 'banner' && typeof reward.value === 'string') {
    const banners = prev.unlockedBanners || ['banner_obsidian_grid'];
    next.unlockedBanners = banners.includes(reward.value) ? banners : [...banners, reward.value];
    next.selectedBanner = reward.value;
  } else if (reward.type === 'badge' && typeof reward.value === 'string') {
    const badges = prev.rareBadges || ['badge_first_step'];
    next.rareBadges = badges.includes(reward.value) ? badges : [...badges, reward.value];
  } else if (reward.type === 'title' && typeof reward.value === 'string') {
    next.selectedTitle = reward.value;
  }
  return next;
}

export const BattlePassTrack: React.FC<BattlePassTrackProps> = ({ profile, onUpdateProfile }) => {
  const { showToast } = useToast();
  const [localClaimedIds, setLocalClaimedIds] = useState<string[]>(() =>
    getClaimedBattlePassRewardIds(profile)
  );
  const [localPremium, setLocalPremium] = useState<boolean>(() =>
    isCyberPassPremiumUnlocked(profile)
  );
  const [pageRange, setPageRange] = useState<number>(0);
  const [tierFilter, setTierFilter] = useState<'all' | 'claimable' | 'milestones'>('all');
  const [isBusy, setIsBusy] = useState<boolean>(false);

  const claimedIds = useMemo(
    () => Array.from(new Set([...localClaimedIds, ...(profile.claimedBattlePassIds || [])])),
    [localClaimedIds, profile.claimedBattlePassIds]
  );
  const isPremium = Boolean(localPremium || profile.battlePassPremium);

  const progress = useMemo(() => computeBattlePassProgress(profile.xp || 0), [profile.xp]);
  const visibleTiers = useMemo(() => {
    if (tierFilter === 'claimable') {
      return BATTLE_PASS_TIERS.filter((item) => {
        if (progress.currentTier < item.tier) return false;
        const canFree = !claimedIds.includes(item.freeReward.id);
        const canCyber = isPremium && !claimedIds.includes(item.cyberReward.id);
        return canFree || canCyber;
      });
    }
    if (tierFilter === 'milestones') {
      return BATTLE_PASS_TIERS.filter(
        (item) =>
          item.freeReward.type !== 'coins' || item.cyberReward.type !== 'coins'
      );
    }
    return BATTLE_PASS_TIERS.slice(pageRange * 10, (pageRange + 1) * 10);
  }, [pageRange, tierFilter, progress.currentTier, claimedIds, isPremium]);

  const bonusRewards = useMemo(
    () => getPrestigeBonusRewards(Math.max(5, progress.prestigeBonusTiers + 1)),
    [progress.prestigeBonusTiers]
  );

  const claimableRewards = useMemo(
    () => getClaimableBattlePassRewards({ ...profile, claimedBattlePassIds: claimedIds, battlePassPremium: isPremium }),
    [profile, claimedIds, isPremium]
  );

  const handleUnlockPremium = async () => {
    if (isBusy || isPremium) return;
    const cost = BATTLE_PASS_SEASON_META.premiumUnlockCostCoins;
    if ((profile.coins || 0) < cost) {
      audioController.playHit();
      showToast('Koin Kurang', `Dibutuhkan ${cost} koin untuk membuka Cyber Pass Season 3.`, 'error');
      return;
    }

    setIsBusy(true);
    try {
      const res = await economyService.buyItem('cyber_pass_s3_premium');
      if (!res.success && !res.message?.toLowerCase().includes('sudah')) {
        audioController.playHit();
        showToast('Gagal Membuka Pass', res.message || 'Transaksi tidak dapat diproses.', 'error');
        return;
      }

      audioController.playLevelUp();
      unlockCyberPassPremium();
      setLocalPremium(true);
      onUpdateProfile((prev) => ({
        ...prev,
        coins: typeof res.remainingCoins === 'number' ? res.remainingCoins : Math.max(0, (prev.coins || 0) - cost),
        battlePassPremium: true,
      }));
      showToast('Cyber Pass S3 Aktif', 'Jalur hadiah Neon Ascension (50 Tier) resmi terbuka.', 'success', '👑');
    } finally {
      setIsBusy(false);
    }
  };

  const handleClaimReward = async (reward: BattlePassReward) => {
    if (isBusy) return;
    if (claimedIds.includes(reward.id)) return;
    if (reward.track === 'prestige') {
      if (progress.currentTier < 50 || 50 + progress.prestigeBonusTiers < reward.tier) return;
    } else {
      if (progress.currentTier < reward.tier) return;
      if (reward.track === 'cyber' && !isPremium) return;
    }

    setIsBusy(true);
    try {
      const ecoRes = await economyService.claimReward(reward.id, 'battle_pass', profile.name);
      audioController.playCoin();

      const updatedClaimed = markBattlePassRewardClaimed(reward.id);
      setLocalClaimedIds(updatedClaimed);

      onUpdateProfile((prev) => {
        const applied = applyRewardToProfile(prev, reward);
        const mergedClaimed = Array.from(
          new Set([...(prev.claimedBattlePassIds || []), ...updatedClaimed, reward.id])
        );
        return {
          ...applied,
          coins:
            ecoRes.success && typeof ecoRes.newBalance === 'number' && reward.type === 'coins'
              ? ecoRes.newBalance
              : applied.coins,
          claimedBattlePassIds: mergedClaimed,
          battlePassPremium: isPremium || prev.battlePassPremium,
        };
      });

      showToast('Hadiah Tier Diklaim', `Tier ${reward.tier}: ${reward.name} ditambahkan ke akun.`, 'success', reward.icon);
    } finally {
      setIsBusy(false);
    }
  };

  const handleClaimAll = async () => {
    if (isBusy || claimableRewards.length === 0) return;
    setIsBusy(true);
    try {
      let latestCoins: number | undefined;
      for (const reward of claimableRewards) {
        const res = await economyService.claimReward(reward.id, 'battle_pass', profile.name);
        if (res.success && typeof res.newBalance === 'number') {
          latestCoins = res.newBalance;
        }
      }

      const batchIds = claimableRewards.map((r) => r.id);
      const updatedClaimed = markBattlePassRewardClaimed(batchIds);
      setLocalClaimedIds(updatedClaimed);
      audioController.playWin();

      onUpdateProfile((prev) => {
        let next = { ...prev };
        for (const reward of claimableRewards) {
          next = applyRewardToProfile(next, reward);
        }
        return {
          ...next,
          coins: typeof latestCoins === 'number' ? latestCoins : next.coins,
          claimedBattlePassIds: Array.from(new Set([...(prev.claimedBattlePassIds || []), ...updatedClaimed])),
          battlePassPremium: isPremium || prev.battlePassPremium,
        };
      });

      showToast(
        'Semua Hadiah Diklaim',
        `${claimableRewards.length} hadiah Season 3 berhasil ditambahkan ke inventori.`,
        'success',
        '💠'
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="battle-pass-track">
      {/* Season 3: Neon Ascension Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-surface-card border border-border-subtle flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-cyan-400">
            <span className="font-bold tracking-wider uppercase">Season 3</span>
            <span aria-hidden="true" className="text-text-muted">·</span>
            <span className="text-text-secondary tabular-nums">50 Core Tiers + Prestige Loop</span>
            {isPremium && (
              <>
                <span aria-hidden="true" className="text-text-muted">·</span>
                <span className="text-amber-400 font-bold inline-flex items-center gap-1">
                  <Crown size={12} /> Cyber Pass Aktif
                </span>
              </>
            )}
          </div>
          <h2 className="text-lg sm:text-2xl font-display font-black text-text-primary uppercase tracking-wide">
            {BATTLE_PASS_SEASON_META.name}
          </h2>
          <p className="text-xs sm:text-sm text-text-secondary max-w-2xl">
            Kumpulkan XP dari setiap arena 3D, Boss Raid, dan misi harian untuk membuka banner profil holografis, lencana langka, tema neon, dan bonus Overclock Tier 51+.
          </p>
        </div>

        {/* Tier Progress & Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto shrink-0">
          <div className="px-4 py-3 rounded-2xl bg-surface-subtle border border-border-subtle min-w-[205px]">
            <div className="flex items-center justify-between text-xs font-mono font-bold mb-1.5 tabular-nums">
              <span className="text-cyan-400">
                TIER {progress.currentTier} / {BATTLE_PASS_SEASON_META.maxTier}
              </span>
              <span className="text-text-secondary">
                {progress.currentTierXp}/{progress.nextTierXp} XP
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-surface-sunken overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-indigo-500 rounded-full transition-all duration-300"
                style={{ width: `${progress.progressPercent}%` }}
              />
            </div>
            {progress.prestigeBonusTiers > 0 && (
              <div className="mt-1.5 text-[11px] font-mono text-amber-400 tabular-nums">
                Overclock Bonus: +{progress.prestigeBonusTiers} Tier
              </div>
            )}
          </div>

          {claimableRewards.length > 0 && (
            <button
              onClick={handleClaimAll}
              disabled={isBusy}
              data-testid="bp-claim-all-btn"
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-mono font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Zap size={14} />
              <span>Klaim Semua ({claimableRewards.length})</span>
            </button>
          )}

          {!isPremium && (
            <button
              onClick={handleUnlockPremium}
              disabled={isBusy}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 font-mono font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer active:scale-95 transition whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Crown size={15} />
              <span>Buka Cyber Pass ({BATTLE_PASS_SEASON_META.premiumUnlockCostCoins} 🪙)</span>
            </button>
          )}
        </div>
      </div>

      {/* Tier Range & Smart Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[0, 1, 2, 3, 4].map((idx) => {
            const start = idx * 10 + 1;
            const end = (idx + 1) * 10;
            const active = tierFilter === 'all' && pageRange === idx;
            return (
              <button
                key={idx}
                onClick={() => {
                  audioController.playClick();
                  setTierFilter('all');
                  setPageRange(idx);
                }}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-mono font-bold transition cursor-pointer whitespace-nowrap shrink-0 border tabular-nums ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/50'
                    : 'bg-surface-card text-text-secondary hover:text-text-primary border-border-subtle'
                }`}
              >
                Tier {start}–{end}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'claimable' as const, label: `Siap Diklaim (${claimableRewards.length})` },
            { id: 'milestones' as const, label: 'Kosmetik & Banner' },
          ].map((flt) => (
            <button
              key={flt.id}
              onClick={() => {
                audioController.playClick();
                setTierFilter((prev) => (prev === flt.id ? 'all' : flt.id));
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-mono font-bold transition cursor-pointer whitespace-nowrap border tabular-nums ${
                tierFilter === flt.id
                  ? 'bg-amber-500/15 text-amber-300 border-amber-400/50'
                  : 'bg-surface-card text-text-secondary hover:text-text-primary border-border-subtle'
              }`}
            >
              {flt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Core 50 Tiers Grid */}
      {visibleTiers.length === 0 ? (
        <div className="p-8 rounded-2xl bg-surface-card border border-border-subtle text-center text-xs font-mono text-text-secondary">
          Semua hadiah yang sudah terbuka pada filter ini telah diklaim. Mainkan arena 3D untuk naik ke Tier berikutnya!
        </div>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {visibleTiers.map((item) => {
          const isUnlocked = progress.currentTier >= item.tier;
          const freeClaimed = claimedIds.includes(item.freeReward.id);
          const cyberClaimed = claimedIds.includes(item.cyberReward.id);

          return (
            <div
              key={item.tier}
              className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                isUnlocked
                  ? 'bg-surface-card border-cyan-500/35'
                  : 'bg-surface-card/60 border-border-subtle opacity-80'
              }`}
            >
              {/* Tier Header */}
              <div className="flex items-center justify-between border-b border-border-subtle pb-2 tabular-nums">
                <span className="font-display font-black text-xs text-text-primary">
                  TIER {item.tier}
                </span>
                <span className="text-[11px] font-mono text-text-muted">
                  {item.requiredXp} XP
                </span>
              </div>

              {/* Free Track Reward */}
              <div className="p-2.5 rounded-xl bg-surface-subtle border border-border-subtle space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold uppercase text-text-muted flex items-center gap-1">
                    <Gift size={10} /> Free Pass
                  </span>
                  {freeClaimed && <Check size={12} className="text-emerald-400" />}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-lg shrink-0">{item.freeReward.icon}</span>
                  <span className="text-xs font-bold text-text-primary truncate">{item.freeReward.name}</span>
                </div>
                <button
                  disabled={!isUnlocked || freeClaimed || isBusy}
                  onClick={() => handleClaimReward(item.freeReward)}
                  className={`w-full py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition whitespace-nowrap ${
                    freeClaimed
                      ? 'bg-emerald-500/10 text-emerald-400 cursor-default'
                      : isUnlocked
                        ? 'bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer'
                        : 'bg-surface-sunken text-text-muted cursor-not-allowed'
                  }`}
                >
                  {freeClaimed ? 'Diklaim' : isUnlocked ? 'Klaim Gratis' : 'Terkunci'}
                </button>
              </div>

              {/* Cyber Pass Track Reward */}
              <div className="p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/25 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold uppercase text-amber-400 flex items-center gap-1">
                    <Sparkles size={10} /> Cyber Pass
                  </span>
                  {!isPremium ? (
                    <Lock size={11} className="text-amber-500/70" />
                  ) : (
                    cyberClaimed && <Check size={12} className="text-emerald-400" />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-lg shrink-0">{item.cyberReward.icon}</span>
                  <span className="text-xs font-bold text-text-primary truncate">{item.cyberReward.name}</span>
                </div>
                <button
                  disabled={!isUnlocked || !isPremium || cyberClaimed || isBusy}
                  onClick={() => handleClaimReward(item.cyberReward)}
                  className={`w-full py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition whitespace-nowrap ${
                    cyberClaimed
                      ? 'bg-emerald-500/10 text-emerald-400 cursor-default'
                      : isUnlocked && isPremium
                        ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer'
                        : 'bg-surface-sunken text-text-muted cursor-not-allowed'
                  }`}
                >
                  {cyberClaimed
                    ? 'Diklaim'
                    : !isPremium
                      ? 'Butuh Cyber Pass'
                      : isUnlocked
                        ? 'Klaim Cyber'
                        : 'Terkunci'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Prestige Bonus Loop Section (Tier 51+) */}
      <div className="p-5 rounded-3xl bg-surface-card border border-border-subtle space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-amber-400 font-bold uppercase">
              <Layers size={13} />
              <span>Prestige Overclock Track (Tier 51+)</span>
            </div>
            <p className="text-xs text-text-secondary">
              Setiap {BATTLE_PASS_SEASON_META.prestigeBonusXpPerTier} XP tambahan setelah Tier 50 membuka bonus {BATTLE_PASS_SEASON_META.prestigeBonusCoins} koin secara berulang.
            </p>
          </div>
          <div className="text-xs font-mono text-text-secondary tabular-nums">
            Terbuka: <span className="font-bold text-cyan-400">{progress.prestigeBonusTiers}</span> Tier Bonus ({progress.bonusTierProgressPercent}%)
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
          {bonusRewards.map((bonus) => {
            const isUnlocked = progress.currentTier >= 50 && 50 + progress.prestigeBonusTiers >= bonus.tier;
            const claimed = claimedIds.includes(bonus.id);
            return (
              <div
                key={bonus.id}
                className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-2.5 ${
                  isUnlocked ? 'bg-surface-subtle border-amber-500/35' : 'bg-surface-subtle/60 border-border-subtle opacity-75'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-black text-amber-400">TIER {bonus.tier}</span>
                  {claimed && <Check size={12} className="text-emerald-400" />}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-lg">{bonus.icon}</span>
                  <span className="text-xs font-bold text-text-primary truncate">{bonus.name}</span>
                </div>
                <button
                  disabled={!isUnlocked || claimed || isBusy}
                  onClick={() => handleClaimReward(bonus)}
                  className={`w-full py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition whitespace-nowrap ${
                    claimed
                      ? 'bg-emerald-500/10 text-emerald-400 cursor-default'
                      : isUnlocked
                        ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer'
                        : 'bg-surface-sunken text-text-muted cursor-not-allowed'
                  }`}
                >
                  {claimed ? 'Diklaim' : isUnlocked ? 'Klaim Bonus' : 'Capai Tier 50+'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
