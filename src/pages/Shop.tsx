import React, { useState, useEffect, useRef } from 'react';
import { PlayerProfile as ProfileType, ShopItem } from '../types';
import { useConfirm } from '../utils/ConfirmContext';
import { useToast } from '../utils/ToastContext';
import { audio } from '../utils/audio';
import { Check, Sparkles } from 'lucide-react';

import { ShopBanner } from '../components/shop/ShopBanner';
import { GachaMachineWidget } from '../components/shop/GachaMachineWidget';
import { CoinGambleWidget } from '../components/shop/CoinGambleWidget';
import { storageService } from '../services/storageService';
import { economyService } from '../services/economyService';
import { ThreeStageController } from '../utils/threeStage';
import { DEFAULT_VFX_IDS, DEFAULT_VFX_COLOR } from '../config/shopCatalog';

interface ShopProps {
  profile: ProfileType;
  onUpdateProfile: (updates: Partial<ProfileType> | ((prev: ProfileType) => ProfileType)) => void;
}

const PREMIUM_AVATARS: ShopItem[] = [
  { id: 'av_phoenix', name: '🔥 Phoenix Core', type: 'avatar', value: '🔥', cost: 300, description: 'Avatar berapi legendaris dengan partikel energi termal menyala berkilauan.' },
  { id: 'av_spacetime', name: '🌌 Space Time', type: 'avatar', value: '🌌', cost: 250, description: 'Pengendali realitas siber dengan partikel komet bintang futuristik berkilau.' },
  { id: 'av_invader', name: '👾 Cyber Invader', type: 'avatar', value: '👾', cost: 100, description: 'Sebuah piksel alien penyerang legendaris dari masa lalu.' },
  { id: 'av_king', name: '👑 Retro King', type: 'avatar', value: '👑', cost: 150, description: 'Tunjukkan kedaulatan Anda atas semua permainan lobi arkade.' },
  { id: 'av_astro', name: '🪐 Astro Explorer', type: 'avatar', value: '🪐', cost: 120, description: 'Penjelajah nebula kosmis dengan baju pelindung holografis.' },
  { id: 'av_dino', name: '🦖 Pixel Dino', type: 'avatar', value: '🦖', cost: 90, description: 'Dino pelari legendaris pelindung koneksi offline.' },
  { id: 'av_unicorn', name: '🦄 Neon Unicorn', type: 'avatar', value: '🦄', cost: 110, description: 'Keajaiban mistis berkilau dengan radiasi warna fuchsia.' },
  { id: 'av_fox', name: '🦊 Cyber Fox', type: 'avatar', value: '🦊', cost: 130, description: 'Rubah mekanis cerdas dengan implan siber canggih.' },
  { id: 'av_ufo', name: '🛸 UFO Alien', type: 'avatar', value: '🛸', cost: 160, description: 'Kapal piring terbang luar angkasa penculik koin-koin arkade.' },
  { id: 'av_wizard', name: '🧙‍♂️ Retro Wizard', type: 'avatar', value: '🧙‍♂️', cost: 200, description: 'Penyihir legendaris pemanipulasi bit dan gerbang logika.' },
];

const PREMIUM_THEMES: ShopItem[] = [
  { id: 'th_crimson', name: '🔴 Neon Crimson', type: 'theme', value: '#dc2626', cost: 150, description: 'Tema merah neon crimson membara yang memancarkan aura estetika retro dinamis.', themePreviewBg: 'from-red-600 via-red-800 to-zinc-950' },
  { id: 'th_ruby', name: '💎 Neon Ruby', type: 'theme', value: '#e11d48', cost: 150, description: 'Tema merah ruby siber futuristik terinspirasi dari permata laser cyberpunk.', themePreviewBg: 'from-rose-500 via-rose-700 to-zinc-950' },
  { id: 'th_amber', name: '🔥 Flare Amber', type: 'theme', value: '#ea580c', cost: 150, description: 'Tema merah oranye flare berenergi tinggi yang memanaskan lobi arkade.', themePreviewBg: 'from-orange-600 via-red-800 to-zinc-950' },
  { id: 'th_rose', name: '🌹 Neon Rose', type: 'theme', value: '#f43f5e', cost: 150, description: 'Tema mawar neon elektrik yang membawa energi warna merah lembut bergaya.', themePreviewBg: 'from-rose-400 via-pink-700 to-zinc-950' },
];

interface Vfx3DCosmeticItem {
  id: string;
  name: string;
  hexNum: number;
  hexCss: string;
  cost: number;
  description: string;
}

const VFX_3D_ITEMS: Vfx3DCosmeticItem[] = [
  { id: 'vfx_cyan_pulse', name: '💠 Cyber Cyan Pulse', hexNum: 0x22d3ee, hexCss: '#22d3ee', cost: 0, description: 'Gelombang kejut 3D cyan standar studio dengan kilau plasma murni.' },
  { id: 'vfx_solar_nova', name: '☀️ Solar Nova Gold', hexNum: 0xfacc15, hexCss: '#facc15', cost: 140, description: 'Cincin kejut emas matahari saat menghancurkan target dan boss 3D.' },
  { id: 'vfx_emerald_bio', name: '🧪 Emerald Matrix Bio', hexNum: 0x10b981, hexCss: '#10b981', cost: 160, description: 'Gelombang matriks zamrud bio-siber di seluruh 41 arena 3D.' },
  { id: 'vfx_crimson_overdrive', name: '⚡ Crimson Overdrive', hexNum: 0xf43f5e, hexCss: '#f43f5e', cost: 180, description: 'Ledakan cincin plasma merah tua berintensitas tinggi untuk mode Hardcore.' },
  { id: 'vfx_violet_void', name: '🌌 Violet Void Weaver', hexNum: 0xa855f7, hexCss: '#a855f7', cost: 200, description: 'Efek distorsi partikel ungu kosmik dari dimensi Void Walkers.' },
  { id: 'vfx_magenta_flux', name: '🌸 Hyper Magenta Flux', hexNum: 0xec4899, hexCss: '#ec4899', cost: 220, description: 'Kilatan gelombang kejut synthwave magenta berenergi maksimum.' },
];

export default function Shop({ profile, onUpdateProfile }: ShopProps) {
  const [unlockedAvatars, setUnlockedAvatars] = useState<string[]>(() => {
    const local = storageService.getUnlockedAvatars();
    return Array.from(new Set([...local, ...(profile.unlockedAvatars || [])]));
  });
  const [unlockedThemes, setUnlockedThemes] = useState<string[]>(() => {
    const local = storageService.getUnlockedThemes();
    return Array.from(new Set([...local, ...(profile.unlockedThemes || [])]));
  });
  const [unlockedVfxIds, setUnlockedVfxIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('zigame_unlocked_vfx3d');
      const localList: string[] = raw ? JSON.parse(raw) : DEFAULT_VFX_IDS;
      return Array.from(new Set([...DEFAULT_VFX_IDS, ...localList, ...(profile.unlockedVfx || [])]));
    } catch {
      return Array.from(new Set([...DEFAULT_VFX_IDS, ...(profile.unlockedVfx || [])]));
    }
  });
  const [equippedVfxHex, setEquippedVfxHex] = useState<number>(() => {
    if (typeof profile.equippedVfxColor === 'number') return profile.equippedVfxColor;
    try {
      const raw = localStorage.getItem('zigame_equipped_vfx_color');
      return raw ? Number(raw) : DEFAULT_VFX_COLOR;
    } catch {
      return DEFAULT_VFX_COLOR;
    }
  });

  const [tab, setTab] = useState<'all' | 'avatars' | 'themes' | 'vfx3d'>('all');
  const [gachaState, setGachaState] = useState<'idle' | 'spinning' | 'revealed'>('idle');
  const [gachaReward, setGachaReward] = useState<ShopItem | null>(null);
  const [gachaPreviewItem, setGachaPreviewItem] = useState<ShopItem | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const [srAnnouncement, setSrAnnouncement] = useState('');
  const spinIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const gambleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRewardRef = useRef<ShopItem | null>(null);
  const pendingCoinsRef = useRef<number | null>(null);

  const { showToast } = useToast();
  const { confirm } = useConfirm();

  // Keep local mirrors synced with cloud-hydrated profile updates
  useEffect(() => {
    if (Array.isArray(profile.unlockedAvatars) && profile.unlockedAvatars.length > 0) {
      setUnlockedAvatars((prev) => Array.from(new Set([...prev, ...profile.unlockedAvatars!])));
    }
  }, [profile.unlockedAvatars]);

  useEffect(() => {
    if (Array.isArray(profile.unlockedThemes) && profile.unlockedThemes.length > 0) {
      setUnlockedThemes((prev) => Array.from(new Set([...prev, ...profile.unlockedThemes!])));
    }
  }, [profile.unlockedThemes]);

  useEffect(() => {
    if (Array.isArray(profile.unlockedVfx) && profile.unlockedVfx.length > 0) {
      setUnlockedVfxIds((prev) => Array.from(new Set([...DEFAULT_VFX_IDS, ...prev, ...profile.unlockedVfx!])));
    }
  }, [profile.unlockedVfx]);

  useEffect(() => {
    if (typeof profile.equippedVfxColor === 'number') {
      setEquippedVfxHex(profile.equippedVfxColor);
    }
  }, [profile.equippedVfxColor]);

  useEffect(() => {
    storageService.saveUnlockedAvatars(unlockedAvatars);
  }, [unlockedAvatars]);

  useEffect(() => {
    storageService.saveUnlockedThemes(unlockedThemes);
  }, [unlockedThemes]);

  useEffect(() => {
    try {
      localStorage.setItem('zigame_unlocked_vfx3d', JSON.stringify(unlockedVfxIds));
    } catch {}
  }, [unlockedVfxIds]);

  // Clean up timers on unmount to prevent memory leaks or post-unmount state updates
  useEffect(() => {
    return () => {
      if (spinIntervalRef.current) clearInterval(spinIntervalRef.current);
      if (gambleTimeoutRef.current) clearTimeout(gambleTimeoutRef.current);
    };
  }, []);

  const handleBuyItem = async (item: ShopItem) => {
    if (profile.coins < item.cost) {
      audio.playHit();
      showToast('Koin Kurang', 'Koin Anda tidak mencukupi untuk membeli item ini!', 'error');
      setSrAnnouncement('Gagal membeli: koin Anda tidak mencukupi.');
      return;
    }

    const isConfirmed = await confirm({
      title: 'Konfirmasi Pembelian',
      message: `Apakah Anda yakin ingin membeli "${item.name}" seharga ${item.cost}🪙?`,
      confirmText: 'Beli Sekarang',
      cancelText: 'Batal',
    });

    if (!isConfirmed) return;

    audio.playCoin();

    // Server-authoritative purchase
    const result = await economyService.buyItem(item.id);
    if (!result.success) {
      audio.playHit();
      showToast('Pembelian Gagal', result.message || 'Gagal memproses transaksi di server', 'error');
      setSrAnnouncement(`Pembelian gagal: ${result.message || 'terjadi kesalahan'}`);
      return;
    }

    if (item.type === 'avatar') {
      const newAvatars = unlockedAvatars.includes(item.value) ? unlockedAvatars : [...unlockedAvatars, item.value];
      setUnlockedAvatars(newAvatars);
      onUpdateProfile((prev) => ({
        ...prev,
        coins: result.remainingCoins ?? Math.max(0, prev.coins - item.cost),
        unlockedAvatars: Array.from(new Set([...(prev.unlockedAvatars || []), ...newAvatars])),
        avatar: item.value,
      }));
    } else {
      const newThemes = unlockedThemes.includes(item.value) ? unlockedThemes : [...unlockedThemes, item.value];
      setUnlockedThemes(newThemes);
      onUpdateProfile((prev) => ({
        ...prev,
        coins: result.remainingCoins ?? Math.max(0, prev.coins - item.cost),
        unlockedThemes: Array.from(new Set([...(prev.unlockedThemes || []), ...newThemes])),
        colorTheme: item.value,
      }));
    }

    showToast('Pembelian Berhasil', `${item.name} berhasil dibeli dan dipasang ke profil Anda!`, 'success');
    setSrAnnouncement(`Pembelian berhasil. ${item.name} telah dipasang.`);
  };

  const handleEquipVfx = (vfx: Vfx3DCosmeticItem) => {
    audio.playCoin();
    setEquippedVfxHex(vfx.hexNum);
    try {
      localStorage.setItem('zigame_equipped_vfx_color', String(vfx.hexNum));
    } catch {}
    ThreeStageController.getActiveStage()?.setEquippedVfxColor(vfx.hexNum);
    onUpdateProfile((prev) => ({
      ...prev,
      equippedVfxColor: vfx.hexNum,
      unlockedVfx: Array.from(new Set([...DEFAULT_VFX_IDS, ...(prev.unlockedVfx || []), ...unlockedVfxIds])),
    }));
    showToast('VFX 3D Dipasang!', `${vfx.name} kini aktif di seluruh arena 3D.`, 'success', '✨');
  };

  const handleBuyVfx = async (vfx: Vfx3DCosmeticItem) => {
    if (profile.coins < vfx.cost) {
      audio.playHit();
      showToast('Koin Kurang', 'Koin Anda belum cukup untuk membeli efek VFX 3D ini.', 'error');
      setSrAnnouncement('Gagal membeli VFX 3D: koin tidak mencukupi.');
      return;
    }

    const isConfirmed = await confirm({
      title: 'Konfirmasi Pembelian VFX 3D',
      message: `Beli efek partikel "${vfx.name}" seharga ${vfx.cost}🪙? Item akan tersimpan di profil akun Anda.`,
      confirmText: 'Beli & Pasang',
      cancelText: 'Batal',
    });

    if (!isConfirmed) return;

    audio.playCoin();
    const result = await economyService.buyItem(vfx.id);
    if (!result.success) {
      audio.playHit();
      showToast('Pembelian Gagal', result.message || 'Gagal memproses transaksi VFX di server.', 'error');
      setSrAnnouncement(`Pembelian VFX gagal: ${result.message || 'terjadi kesalahan'}`);
      return;
    }

    const nextUnlocked = Array.from(new Set([...unlockedVfxIds, vfx.id]));
    setUnlockedVfxIds(nextUnlocked);
    setEquippedVfxHex(vfx.hexNum);
    try {
      localStorage.setItem('zigame_unlocked_vfx3d', JSON.stringify(nextUnlocked));
      localStorage.setItem('zigame_equipped_vfx_color', String(vfx.hexNum));
    } catch {}
    ThreeStageController.getActiveStage()?.setEquippedVfxColor(vfx.hexNum);

    onUpdateProfile((prev) => ({
      ...prev,
      coins: result.remainingCoins ?? Math.max(0, prev.coins - vfx.cost),
      unlockedVfx: Array.from(new Set([...DEFAULT_VFX_IDS, ...(prev.unlockedVfx || []), ...nextUnlocked])),
      equippedVfxColor: vfx.hexNum,
    }));

    showToast('VFX 3D Dibeli & Dipasang!', `${vfx.name} telah aktif dan tersimpan di seluruh 41 arena 3D!`, 'success', '⚡');
    setSrAnnouncement(`VFX ${vfx.name} berhasil dibeli dan dipasang.`);
  };

  const handleFinishGacha = (finalReward: ShopItem, remainingCoins: number) => {
    if (spinIntervalRef.current) {
      clearInterval(spinIntervalRef.current);
      spinIntervalRef.current = null;
    }
    setGachaReward(finalReward);
    setGachaState('revealed');
    audio.playScore();
    setSrAnnouncement(`Gacha selesai! Selamat, Anda mendapatkan ${finalReward.name}.`);

    // Unlock reward cleanly via functional profile update
    if (finalReward.type === 'avatar') {
      setUnlockedAvatars((prev) => (prev.includes(finalReward.value) ? prev : [...prev, finalReward.value]));
      onUpdateProfile((prev) => ({
        ...prev,
        coins: remainingCoins,
        unlockedAvatars: Array.from(new Set([...(prev.unlockedAvatars || []), finalReward.value])),
      }));
    } else if (finalReward.type === 'theme') {
      setUnlockedThemes((prev) => (prev.includes(finalReward.value) ? prev : [...prev, finalReward.value]));
      onUpdateProfile((prev) => ({
        ...prev,
        coins: remainingCoins,
        unlockedThemes: Array.from(new Set([...(prev.unlockedThemes || []), finalReward.value])),
      }));
    }
  };

  const handleSkipGacha = () => {
    if (gachaState === 'spinning' && pendingRewardRef.current) {
      handleFinishGacha(pendingRewardRef.current, pendingCoinsRef.current ?? profile.coins);
    }
  };

  const handleSpinGacha = async () => {
    if (profile.coins < 50 || gachaState !== 'idle') return;

    audio.playCoin();
    setGachaState('spinning');
    setSrAnnouncement('Memutar mesin gacha...');
    const allPool = [...PREMIUM_AVATARS, ...PREMIUM_THEMES];

    const result = await economyService.gacha(profile.name); // Server authoritative

    if (!result.success) {
      setGachaState('idle');
      audio.playHit();
      showToast('Gacha Gagal', result.message || 'Gagal memproses transaksi gacha.', 'error');
      setSrAnnouncement(`Gacha gagal: ${result.message}`);
      return;
    }

    const remainingCoins = result.remainingCoins ?? Math.max(0, profile.coins - 50);
    pendingCoinsRef.current = remainingCoins;

    onUpdateProfile((prev) => ({
      ...prev,
      coins: remainingCoins,
    }));

    const finalReward = allPool.find((item) => item.id === result.rewardId) || (result.item as ShopItem | undefined);
    pendingRewardRef.current = finalReward || null;

    let rolls = 0;
    spinIntervalRef.current = setInterval(() => {
      const rand = allPool[Math.floor(Math.random() * allPool.length)];
      setGachaPreviewItem(rand);
      audio.playClick();
      rolls++;

      if (rolls >= 15) {
        if (spinIntervalRef.current) {
          clearInterval(spinIntervalRef.current);
          spinIntervalRef.current = null;
        }
        if (!finalReward) {
          setGachaState('idle');
          return;
        }
        handleFinishGacha(finalReward, remainingCoins);
      }
    }, 120);
  };

  const handleCloseGachaReward = () => {
    if (gachaReward) {
      if (gachaReward.type === 'avatar') {
        onUpdateProfile((prev) => ({ ...prev, avatar: gachaReward.value }));
      } else {
        onUpdateProfile((prev) => ({ ...prev, colorTheme: gachaReward.value }));
      }
    }
    setGachaState('idle');
    setGachaReward(null);
  };

  const handleGamble = async (bet: number, choice: 'heads' | 'tails') => {
    const res = await economyService.gamble(bet, choice, profile.name);

    if (gambleTimeoutRef.current) clearTimeout(gambleTimeoutRef.current);

    if (res.success && typeof res.changeCoins === 'number') {
      onUpdateProfile((prev) => ({
        ...prev,
        coins: res.remainingCoins ?? Math.max(0, prev.coins + res.changeCoins!),
      }));
      const msg = res.won
        ? `BERHASIL! Koin melayang di sisi ${res.outcomeSide?.toUpperCase()}! Anda menang +${bet}🪙!`
        : `SAYANG! Koin mendarat di sisi ${res.outcomeSide?.toUpperCase()}. Anda kehilangan ${bet}🪙.`;

      gambleTimeoutRef.current = setTimeout(() => {
        showToast(res.won ? 'Menang Pertaruhan!' : 'Kalah Pertaruhan', msg, res.won ? 'success' : 'error');
      }, 1200);
    } else {
      gambleTimeoutRef.current = setTimeout(() => {
        showToast('Gagal', res.message || 'Gagal terhubung ke server', 'error');
      }, 1200);
    }

    return res;
  };

  const visibleItems = tab === 'avatars' ? PREMIUM_AVATARS : tab === 'themes' ? PREMIUM_THEMES : [...PREMIUM_AVATARS, ...PREMIUM_THEMES];
  const displayCount = tab === 'vfx3d' ? VFX_3D_ITEMS.length : visibleItems.length;

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 sm:space-y-8 select-none font-sans" id="shop-page-root">
      {/* Banner */}
      <ShopBanner
        profile={profile}
        tab={tab}
        setTab={setTab}
        onOpenGuide={() => setIsGuideOpen(true)}
      />

      {/* Screen Reader Live Region for Announcements */}
      <div className="sr-only" aria-live="polite">{srAnnouncement}</div>

      {/* Gacha & Gamble Widgets Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GachaMachineWidget
          coins={profile.coins}
          unlockedAvatars={unlockedAvatars}
          unlockedThemes={unlockedThemes}
          onSpinGacha={handleSpinGacha}
          onSkipGacha={handleSkipGacha}
          gachaState={gachaState}
          gachaReward={gachaReward}
          gachaPreviewItem={gachaPreviewItem}
          onCloseReward={handleCloseGachaReward}
        />

        <CoinGambleWidget
          coins={profile.coins}
          onGamble={handleGamble}
        />
      </div>

      {/* Items Showcase Catalog */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-base font-semibold text-text-primary">
            {tab === 'vfx3d' ? `Efek VFX Arena 3D (${displayCount})` : `Katalog Kosmetik (${displayCount})`}
          </h2>
        </div>

        {tab === 'vfx3d' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="vfx3d-catalog">
            {VFX_3D_ITEMS.map((vfx) => {
              const isUnlocked = unlockedVfxIds.includes(vfx.id);
              const isEquipped = equippedVfxHex === vfx.hexNum;
              return (
                <div
                  key={vfx.id}
                  className="bg-surface-card hover:border-white/15 border border-border-subtle rounded-2xl p-5 flex flex-col justify-between transition-colors"
                >
                  <div>
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-surface-subtle border border-border-subtle flex items-center justify-center mb-3.5">
                      <div
                        className="w-7 h-7 rounded-full border border-white/30"
                        style={{
                          backgroundColor: vfx.hexCss,
                          boxShadow: `0 0 12px ${vfx.hexCss}80`,
                        }}
                      />
                    </div>
                    <div className="text-center space-y-1">
                      <h3 className="font-semibold text-sm text-text-primary">
                        {vfx.name}
                      </h3>
                      <p className="text-xs text-text-muted leading-relaxed">
                        {vfx.description}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5">
                    {isEquipped ? (
                      <div className="w-full py-2 bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-medium text-xs rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap">
                        <Check size={14} /> Aktif
                      </div>
                    ) : isUnlocked ? (
                      <button
                        onClick={() => handleEquipVfx(vfx)}
                        className="w-full py-2 bg-surface-subtle hover:bg-surface-elevated text-text-primary font-medium text-xs rounded-xl border border-border-subtle transition cursor-pointer whitespace-nowrap"
                      >
                        Pasang VFX
                      </button>
                    ) : (
                      <button
                        onClick={() => handleBuyVfx(vfx)}
                        className="w-full py-2 bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap tabular-nums"
                      >
                        Beli ({vfx.cost})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visibleItems.map((item) => {
              const isUnlocked = item.type === 'avatar'
                ? unlockedAvatars.includes(item.value)
                : unlockedThemes.includes(item.value);

              const isEquipped = item.type === 'avatar'
                ? profile.avatar === item.value
                : profile.colorTheme === item.value;

              return (
                <div
                  key={item.id}
                  className="bg-surface-card hover:border-white/15 border border-border-subtle rounded-2xl p-5 flex flex-col justify-between transition-colors relative group"
                >
                  <div>
                    {/* Item Preview Icon / Palette */}
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-surface-subtle border border-border-subtle flex items-center justify-center text-2xl mb-3.5">
                      {item.type === 'avatar' ? (
                        item.value
                      ) : (
                        <div className="w-7 h-7 rounded-full border border-white/20" style={{ backgroundColor: item.value }} />
                      )}
                    </div>

                    <div className="text-center space-y-1">
                      <h3 className="font-semibold text-sm text-text-primary">
                        {item.name}
                      </h3>
                      <p className="text-xs text-text-muted leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  {/* Bottom Action Button */}
                  <div className="mt-5">
                    {isEquipped ? (
                      <div className="w-full py-2 bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-medium text-xs rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap">
                        <Check size={14} /> Dipasang
                      </div>
                    ) : isUnlocked ? (
                      <button
                        onClick={() => {
                          audio.playCoin();
                          if (item.type === 'avatar') {
                            onUpdateProfile((prev) => ({ ...prev, avatar: item.value }));
                          } else {
                            onUpdateProfile((prev) => ({ ...prev, colorTheme: item.value }));
                          }
                          showToast('Profil Diperbarui', `${item.name} berhasil dipasang!`, 'success');
                        }}
                        className="w-full py-2 bg-surface-subtle hover:bg-surface-elevated text-text-primary font-medium text-xs rounded-xl border border-border-subtle transition cursor-pointer whitespace-nowrap"
                      >
                        Pasang
                      </button>
                    ) : (
                      <button
                        onClick={() => handleBuyItem(item)}
                        className="w-full py-2 bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap tabular-nums"
                      >
                        Beli ({item.cost})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Guide Modal Popup */}
      {isGuideOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-surface-card border border-border-subtle p-6 rounded-2xl max-w-md w-full text-text-secondary font-sans space-y-4 shadow-2xl">
            <h3 className="text-base font-bold font-display text-text-primary uppercase tracking-wide">PANDUAN TOKO &amp; KOIN</h3>
            <div className="text-xs leading-relaxed text-text-secondary space-y-2">
              <p>• Koin emas didapatkan setiap kali Anda bermain, menyelesaikan Misi Harian, atau mengklaim Tier Battle Pass Season 3.</p>
              <p>• Semua avatar, tema lobi, dan efek VFX 3D yang dibeli tervalidasi server dan tersimpan permanen di profil cloud akun Anda.</p>
              <p>• Gunakan Mesin Gacha (50 koin) untuk kesempatan mendapatkan kosmetik premium acak.</p>
            </div>
            <button
              onClick={() => setIsGuideOpen(false)}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-mono font-bold text-xs rounded-xl transition cursor-pointer"
            >
              MENGERTI
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
