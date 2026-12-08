import React, { useMemo, useState } from 'react';
import { Award, Check, Crown, Lock, Sparkles, Star, Zap } from 'lucide-react';
import { PlayerProfile } from '../../types';
import {
  DEFAULT_BANNER_ID,
  DEFAULT_RARE_BADGES,
  MAX_PRESTIGE_LEVEL,
  PRESTIGE_UNLOCK_LEVEL,
  PROFILE_BANNERS,
  RARE_BADGES,
  canPlayerPrestige,
  getBannerDefinition,
  getPlayerXpMultiplier,
  getPrestigeTierMeta,
} from '../../config/prestigeConfig';
import { economyService } from '../../services/economyService';
import { audioController } from '../../sdk/audioController';
import { useToast } from '../../utils/ToastContext';

interface PrestigeIdentityPanelProps {
  profile: PlayerProfile;
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

export const PrestigeIdentityPanel: React.FC<PrestigeIdentityPanelProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const { showToast } = useToast();
  const [isAscending, setIsAscending] = useState(false);

  const currentPrestige = profile.prestigeLevel || 0;
  const currentMeta = useMemo(() => getPrestigeTierMeta(currentPrestige), [currentPrestige]);
  const nextMeta = useMemo(
    () => getPrestigeTierMeta(Math.min(MAX_PRESTIGE_LEVEL, currentPrestige + 1)),
    [currentPrestige]
  );
  const xpMultiplier = useMemo(() => getPlayerXpMultiplier(profile), [profile]);
  const eligible = canPlayerPrestige(profile);
  const currentLevel = profile.level || 1;
  const levelProgressPct = Math.min(100, Math.round((currentLevel / PRESTIGE_UNLOCK_LEVEL) * 100));

  const unlockedBanners = useMemo(() => {
    const base = profile.unlockedBanners || [DEFAULT_BANNER_ID];
    return base.includes(DEFAULT_BANNER_ID) ? base : [DEFAULT_BANNER_ID, ...base];
  }, [profile.unlockedBanners]);

  const unlockedBadges = useMemo(() => {
    const base = profile.rareBadges || DEFAULT_RARE_BADGES;
    return base.includes('badge_first_step') ? base : ['badge_first_step', ...base];
  }, [profile.rareBadges]);

  const equippedBannerId = profile.selectedBanner || DEFAULT_BANNER_ID;
  const equippedBadges = useMemo(() => {
    if (Array.isArray(profile.selectedBadges) && profile.selectedBadges.length > 0) {
      return profile.selectedBadges.filter((id) => unlockedBadges.includes(id)).slice(0, 3);
    }
    return unlockedBadges.slice(0, 3);
  }, [profile.selectedBadges, unlockedBadges]);

  const activeBanner = getBannerDefinition(equippedBannerId);

  const handlePrestigeAscension = async () => {
    if (!eligible || isAscending) return;
    const nextPrestige = currentPrestige + 1;
    setIsAscending(true);
    try {
      const claimId = `prestige_rank_${nextPrestige}`;
      const res = await economyService.claimReward(claimId, 'prestige', profile.name);
      audioController.playWin();

      onUpdateProfile((prev) => {
        const banners = prev.unlockedBanners || [DEFAULT_BANNER_ID];
        const badges = prev.rareBadges || DEFAULT_RARE_BADGES;
        const nextBanners = banners.includes(nextMeta.rewardBannerId)
          ? banners
          : [...banners, nextMeta.rewardBannerId];
        const nextBadges = badges.includes(nextMeta.rewardBadgeId)
          ? badges
          : [...badges, nextMeta.rewardBadgeId];
        return {
          ...prev,
          prestigeLevel: nextPrestige,
          level: 1,
          xp: 0,
          coins:
            res.success && typeof res.newBalance === 'number'
              ? res.newBalance
              : (prev.coins || 0) + nextMeta.bonusCoins,
          unlockedBanners: nextBanners,
          selectedBanner: nextMeta.rewardBannerId,
          rareBadges: nextBadges,
          selectedBadges: Array.from(new Set([nextMeta.rewardBadgeId, ...(prev.selectedBadges || [])])).slice(0, 3),
        };
      });

      showToast(
        `Prestige ${nextPrestige} Tercapai`,
        `Gelombang XP permanen naik ke ${nextMeta.xpMultiplier}x dan Banner ${nextMeta.name} terbuka.`,
        'success',
        nextMeta.badgeIcon
      );
    } finally {
      setIsAscending(false);
    }
  };

  const handleEquipBanner = (bannerId: string) => {
    if (!unlockedBanners.includes(bannerId)) return;
    audioController.playClick();
    onUpdateProfile({ selectedBanner: bannerId });
    const def = getBannerDefinition(bannerId);
    showToast('Banner Dipasang', `Banner profil "${def.name}" kini aktif.`, 'success', '🖼️');
  };

  const handleToggleEquipBadge = (badgeId: string) => {
    if (!unlockedBadges.includes(badgeId)) return;
    audioController.playClick();
    const isEquipped = equippedBadges.includes(badgeId);
    let nextSelected: string[];
    if (isEquipped) {
      nextSelected = equippedBadges.filter((id) => id !== badgeId);
    } else if (equippedBadges.length >= 3) {
      nextSelected = [...equippedBadges.slice(1), badgeId];
    } else {
      nextSelected = [...equippedBadges, badgeId];
    }
    onUpdateProfile({ selectedBadges: nextSelected });
  };

  return (
    <div className="space-y-6" data-testid="prestige-identity-panel">
      {/* Prestige Ascension Core Card */}
      <div
        className="rounded-3xl border border-cyan-500/30 p-6 space-y-5 relative overflow-hidden"
        style={{ backgroundImage: activeBanner.gradientCss }}
      >
        <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-cyan-300">
              <span className="font-bold uppercase tracking-wider">Sistem Prestige</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="tabular-nums">Rank {currentPrestige} / {MAX_PRESTIGE_LEVEL}</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="text-amber-300 font-bold tabular-nums">Pengali XP {xpMultiplier.toFixed(2)}x</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-display font-black text-white uppercase tracking-wide flex items-center gap-2.5">
              <span>{currentMeta.badgeIcon}</span>
              <span>{currentPrestige > 0 ? `Prestige ${currentPrestige}: ${currentMeta.name}` : 'Siap Menembus Prestige I'}</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              Capai Level {PRESTIGE_UNLOCK_LEVEL} untuk melakukan Ascension. Level dan XP reset ke Level 1 dengan bonus permanen +15% XP per tier, hadiah koin, banner eksklusif, serta lencana Prestige tanpa menghapus game, koin, atau Battle Pass Anda.
            </p>
          </div>

          <div className="shrink-0 flex flex-col items-stretch sm:items-end gap-2.5 min-w-[230px]">
            <div className="p-3.5 rounded-2xl bg-slate-950/75 border border-white/10 w-full">
              <div className="flex justify-between text-xs font-mono text-slate-300 mb-1.5 tabular-nums">
                <span>Level Saat Ini</span>
                <span className="font-bold text-cyan-300">Lv.{currentLevel} / Lv.{PRESTIGE_UNLOCK_LEVEL}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-indigo-400 transition-all duration-300"
                  style={{ width: `${levelProgressPct}%` }}
                />
              </div>
            </div>

            <button
              onClick={handlePrestigeAscension}
              disabled={!eligible || isAscending}
              data-testid="prestige-ascend-btn"
              className={`min-h-[44px] px-5 py-2.5 rounded-2xl font-mono font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition whitespace-nowrap ${
                eligible
                  ? 'bg-gradient-to-r from-cyan-400 to-amber-400 hover:brightness-110 text-slate-950 cursor-pointer shadow-lg'
                  : 'bg-slate-900/80 text-slate-400 border border-white/10 cursor-not-allowed'
              }`}
            >
              <Crown size={15} />
              <span>
                {currentPrestige >= MAX_PRESTIGE_LEVEL
                  ? 'Prestige Maksimal'
                  : eligible
                    ? `Naik Prestige ${currentPrestige + 1}`
                    : `Butuh Level ${PRESTIGE_UNLOCK_LEVEL}`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Profile Banners Gallery */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-display font-black text-text-primary uppercase flex items-center gap-2">
              <Sparkles size={16} className="text-cyan-400" />
              <span>Galeri Banner Profil</span>
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              Banner aktif ditampilkan langsung pada kartu identitas profil Anda.
            </p>
          </div>
          <span className="text-xs font-mono text-text-secondary tabular-nums">
            {unlockedBanners.length} / {PROFILE_BANNERS.length} Terbuka
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {PROFILE_BANNERS.map((banner) => {
            const isUnlocked = unlockedBanners.includes(banner.id);
            const isEquipped = equippedBannerId === banner.id;

            return (
              <div
                key={banner.id}
                className={`rounded-2xl border overflow-hidden flex flex-col justify-between transition ${
                  isEquipped
                    ? 'border-cyan-400 shadow-md shadow-cyan-500/15'
                    : isUnlocked
                      ? 'border-border-subtle hover:border-border-medium'
                      : 'border-border-subtle opacity-70'
                }`}
              >
                <div
                  className="h-24 p-4 flex flex-col justify-end relative"
                  style={{ backgroundImage: banner.gradientCss }}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-transparent" />
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span className="text-sm font-display font-black text-white truncate">
                      {banner.name}
                    </span>
                    <span className="text-[11px] font-mono uppercase text-cyan-300 font-bold">
                      {banner.rarity}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 bg-surface-card flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-text-primary truncate">{banner.subtitle}</div>
                    <div className="text-[11px] text-text-muted truncate">{banner.unlockHint}</div>
                  </div>
                  {isEquipped ? (
                    <span className="text-xs font-mono font-bold text-cyan-400 flex items-center gap-1 shrink-0 whitespace-nowrap">
                      <Check size={13} /> Terpasang
                    </span>
                  ) : isUnlocked ? (
                    <button
                      onClick={() => handleEquipBanner(banner.id)}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-bold cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      Pasang
                    </button>
                  ) : (
                    <span className="text-xs font-mono text-text-muted flex items-center gap-1 shrink-0">
                      <Lock size={12} /> Terkunci
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Rare Badges Showcase */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-display font-black text-text-primary uppercase flex items-center gap-2">
              <Award size={16} className="text-amber-400" />
              <span>Etalase Lencana Langka</span>
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              Pilih hingga 3 lencana terbuka untuk dipamerkan di header profil Anda.
            </p>
          </div>
          <span className="text-xs font-mono text-text-secondary tabular-nums">
            Terpasang: {equippedBadges.length} / 3
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {RARE_BADGES.map((badge) => {
            const isUnlocked = unlockedBadges.includes(badge.id);
            const isEquipped = equippedBadges.includes(badge.id);

            return (
              <div
                key={badge.id}
                className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition ${
                  isEquipped
                    ? 'bg-cyan-500/10 border-cyan-400/50'
                    : isUnlocked
                      ? 'bg-surface-card border-border-subtle'
                      : 'bg-surface-card/60 border-border-subtle opacity-70'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-surface-subtle border border-border-subtle flex items-center justify-center text-2xl shrink-0">
                    {badge.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-mono uppercase">
                      <span className="font-bold text-text-primary truncate">{badge.name}</span>
                      <span aria-hidden="true" className="text-text-muted">·</span>
                      <span className="text-amber-400 font-semibold">{badge.rarity}</span>
                    </div>
                    <p className="text-xs text-text-secondary mt-1 leading-relaxed">{badge.description}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle">
                  <span className="text-[11px] font-mono text-text-muted truncate">{badge.unlockHint}</span>
                  {isUnlocked ? (
                    <button
                      onClick={() => handleToggleEquipBadge(badge.id)}
                      className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-mono font-bold cursor-pointer shrink-0 whitespace-nowrap transition ${
                        isEquipped
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-surface-subtle hover:bg-surface-hover text-text-primary border border-border-subtle'
                      }`}
                    >
                      {isEquipped ? 'Dipamerkan' : 'Pamerkan'}
                    </button>
                  ) : (
                    <span className="text-xs font-mono text-text-muted flex items-center gap-1 shrink-0">
                      <Lock size={12} /> Terkunci
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
