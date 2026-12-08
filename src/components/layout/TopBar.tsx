import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gamepad2, PanelLeft, Sun, Moon, CloudOff, Cloud, Volume2, VolumeX } from 'lucide-react';
import { useGameContext } from '../../contexts/GameContext';
import { useAuth } from '../../contexts/AuthContext';
import { formatNumber } from '../../utils/format';
import { audioController } from '../../sdk/audioController';

import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface TopBarProps {
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export const TopBar: React.FC<TopBarProps> = React.memo(({ 
  isSidebarCollapsed, 
  onToggleSidebar 
}) => {
  const navigate = useNavigate();
  const { profile, theme, toggleTheme } = useGameContext();
  const { isFirebaseUser } = useAuth();
  const [isMuted, setIsMuted] = useState<boolean>(() => audioController.isMuted());
  const [systemTime, setSystemTime] = useState<string>(() => {
    return new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  });

  useEffect(() => {
    return audioController.subscribe(() => {
      setIsMuted(audioController.isMuted());
    });
  }, []);

  useEffect(() => {
    const updateTime = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const next = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      setSystemTime((prev) => (prev === next ? prev : next));
    };

    updateTime();
    const clockInterval = setInterval(updateTime, 30000);
    return () => clearInterval(clockInterval);
  }, []);

  return (
    <header className="sticky top-0 z-40 bg-surface-base/90 backdrop-blur-xl border-b border-border-subtle pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:px-5 lg:px-6 min-h-[3.5rem] pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-2 md:py-2.5 flex items-center justify-between gap-2 flex-none transition-colors duration-150">
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
        {/* Mobile Brand Logo */}
        <div 
          onClick={() => navigate('/')}
          className="md:hidden flex items-center gap-1.5 sm:gap-2 cursor-pointer select-none min-w-0"
        >
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center shadow-md shadow-cyan-500/20 shrink-0">
            <Gamepad2 className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-display font-black tracking-wider text-xs sm:text-sm text-text-primary truncate">ZIGAME</span>
        </div>

        {/* Desktop / Tablet Sidebar Toggle Icon */}
        <div className="hidden md:flex items-center gap-2">
          {onToggleSidebar && (
            <button
              onClick={onToggleSidebar}
              className="p-1.5 rounded-lg bg-surface-subtle hover:bg-surface-card-hover text-text-secondary hover:text-text-primary transition cursor-pointer flex items-center gap-1.5"
              title="Toggle Sidebar ([)"
              aria-label="Toggle Sidebar ([)"
              aria-expanded={!isSidebarCollapsed}
            >
              <PanelLeft size={16} />
              <kbd className="hidden sm:inline-block text-[9px] font-mono px-1 py-0.2 rounded bg-surface-base text-text-muted border border-border-subtle">[</kbd>
            </button>
          )}

          {isFirebaseUser ? (
            <div className="flex items-center gap-2 text-xs text-text-secondary font-medium">
              <Cloud size={13} className="text-emerald-400 shrink-0" />
              <span className="text-emerald-400 font-semibold">Cloud Sync Aktif</span>
              <span className="text-text-muted">•</span>
              <span className="text-text-secondary font-mono text-[11px] tabular-nums">{systemTime}</span>
            </div>
          ) : (
            <button
              onClick={() => navigate('/profile')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/25 text-amber-400 text-[11px] font-mono transition cursor-pointer whitespace-nowrap"
              title="Mode Tamu Offline — Ranked leaderboard dan sinkronisasi dompet cloud memerlukan login"
            >
              <CloudOff size={12} className="shrink-0" />
              <span className="font-bold">Mode Tamu Offline</span>
              <span className="hidden lg:inline text-amber-300/80">· Masuk untuk Ranked &amp; Cloud Wallet</span>
            </button>
          )}
        </div>
      </div>

      {/* Top Right Quick Stats / Profile Header */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {/* PWA In-App Install Action */}
        <PWAInstallButton variant="topbar" />

        {/* Global Audio Mute Button */}
        <button
          onClick={() => {
            const muted = audioController.toggleMute();
            setIsMuted(muted);
            if (!muted) audioController.playClick();
          }}
          className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center transition-all duration-150 cursor-pointer focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden ${
            isMuted
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
              : 'bg-surface-subtle border-border-subtle text-text-secondary hover:text-text-primary hover:bg-surface-card-hover'
          }`}
          title={isMuted ? 'Aktifkan Suara Arcade' : 'Bisukan Suara Arcade'}
          aria-label={isMuted ? 'Aktifkan Suara' : 'Bisukan Suara'}
          aria-pressed={isMuted}
        >
          {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>

        {/* Toggle Theme Button */}
        <button
          onClick={() => { audioController.playClick(); toggleTheme(); }}
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-surface-subtle border border-border-subtle flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-card-hover transition-all duration-150 cursor-pointer focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden"
          title={theme === 'light' ? 'Beralih ke Tema Gelap' : 'Beralih ke Tema Terang'}
          aria-label="Ganti Tema Visual"
        >
          {theme === 'light' ? <Moon size={14} className="text-zinc-600 dark:text-zinc-300" /> : <Sun size={14} className="text-amber-400" />}
        </button>

        {/* Shop Coin Button */}
        <button
          onClick={() => navigate('/shop')}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 bg-surface-subtle hover:bg-surface-card-hover border border-border-subtle rounded-full transition-colors cursor-pointer text-xs active:scale-95 whitespace-nowrap"
          title="Buka Toko Kosmetik"
          aria-label="Koin Toko"
        >
          <span className="text-xs">🪙</span>
          <span className="text-[11px] sm:text-xs font-mono font-bold text-amber-500 tabular-nums">
            {formatNumber(profile.coins)}
          </span>
        </button>

        {/* User Profile Pill */}
        <button
          onClick={() => navigate('/profile')}
          className="flex items-center gap-2 bg-surface-subtle hover:bg-surface-card-hover border border-border-subtle rounded-full p-1 sm:pr-3 transition-colors cursor-pointer group active:scale-95 text-text-primary whitespace-nowrap"
          aria-label="Profil Pengguna"
        >
          <div 
            className="flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-surface-base text-xs sm:text-sm shadow-inner shrink-0"
            style={{ border: `1.5px solid ${profile.colorTheme || '#6366f1'}` }}
          >
            {profile.avatar}
          </div>
          <div className="flex-col text-left hidden sm:flex">
            <span className="text-xs font-bold text-text-primary group-hover:text-cyan-400 transition truncate max-w-[90px] lg:max-w-[120px] leading-tight">
              {profile.name}
            </span>
            <span className="text-[10px] font-mono text-text-secondary leading-tight tabular-nums">
              {(profile.prestigeLevel || 0) > 0 ? `P${profile.prestigeLevel} · ` : ''}LVL {profile.level || 1}
            </span>
          </div>
        </button>
      </div>
    </header>
  );
});
