import React from 'react';
import { ShoppingBag, Coins, HelpCircle } from 'lucide-react';
import { PlayerProfile } from '../../types';
import { audio } from '../../utils/audio';

interface ShopBannerProps {
  profile: PlayerProfile;
  tab: 'all' | 'avatars' | 'themes' | 'vfx3d';
  setTab: (t: 'all' | 'avatars' | 'themes' | 'vfx3d') => void;
  onOpenGuide: () => void;
}

export const ShopBanner: React.FC<ShopBannerProps> = ({
  profile,
  tab,
  setTab,
  onOpenGuide,
}) => {
  return (
    <div className="space-y-5 border-b border-white/[0.07] pb-6 select-none" id="shop-hero-banner">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-text-primary">
            Toko Kosmetik
          </h1>
          <p className="text-sm text-text-muted max-w-xl">
            Tukarkan koin Anda dengan avatar, tema lobi, dan efek partikel VFX untuk seluruh arena 3D.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          <div className="flex items-center gap-2 bg-surface-card border border-border-subtle px-4 py-2 rounded-xl text-sm tabular-nums">
            <Coins size={15} className="text-amber-400" />
            <span className="font-semibold text-text-primary">
              {profile.coins.toLocaleString()}
            </span>
          </div>
          <button
            onClick={onOpenGuide}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-surface-card hover:bg-surface-elevated text-text-secondary hover:text-text-primary text-xs font-medium rounded-xl border border-border-subtle transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <HelpCircle size={14} />
            Panduan
          </button>
        </div>
      </div>

      {/* Tabs Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: 'all' as const, label: 'Semua' },
          { id: 'avatars' as const, label: 'Avatar' },
          { id: 'themes' as const, label: 'Tema Lobi' },
          { id: 'vfx3d' as const, label: 'VFX Arena 3D', testId: 'shop-tab-vfx3d' },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => { audio.playCoin(); setTab(item.id); }}
            data-testid={item.testId}
            className={`px-4 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-white text-zinc-950 font-semibold'
                : 'bg-surface-card border border-border-subtle text-text-secondary hover:text-text-primary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};
