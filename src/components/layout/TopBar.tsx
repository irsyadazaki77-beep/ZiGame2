import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gamepad2, PanelLeft, Sun, Moon, Volume2, VolumeX, Coins } from 'lucide-react';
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
  onToggleSidebar,
}) => {
  const navigate = useNavigate();
  const { profile, theme, toggleTheme } = useGameContext();
  const { isFirebaseUser } = useAuth();
  const [isMuted, setIsMuted] = useState<boolean>(() => audioController.isMuted());

  useEffect(() => {
    return audioController.subscribe(() => {
      setIsMuted(audioController.isMuted());
    });
  }, []);

  return (
    <header className="sticky top-0 z-40 bg-bg-base/85 backdrop-blur-xl border-b border-border-subtle pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:px-6 lg:px-8 min-h-[3.5rem] pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-2 md:py-2.5 flex items-center justify-between gap-3 flex-none">
      <div className="flex items-center gap-3 min-w-0">
        {/* Mobile Brand */}
        <button
          type="button"
          onClick={() => navigate('/')}
          className="md:hidden flex items-center gap-2 cursor-pointer select-none min-w-0"
        >
          <div className="w-7 h-7 rounded-lg bg-white text-zinc-950 flex items-center justify-center shrink-0">
            <Gamepad2 className="w-3.5 h-3.5" />
          </div>
          <span className="font-semibold tracking-[0.14em] text-sm text-text-primary truncate">
            ZIGAME
          </span>
        </button>

        {/* Desktop Sidebar Toggle */}
        <div className="hidden md:flex items-center gap-3">
          {onToggleSidebar && (
            <button
              onClick={onToggleSidebar}
              className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-white/[0.05] transition cursor-pointer"
              title="Toggle Sidebar ([)"
              aria-label="Toggle Sidebar ([)"
              aria-expanded={!isSidebarCollapsed}
            >
              <PanelLeft size={17} />
            </button>
          )}
        </div>
      </div>

      {/* Quiet Right Utility Bar */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <PWAInstallButton variant="topbar" />

        {!isFirebaseUser && (
          <button
            onClick={() => navigate('/profile')}
            className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-white/[0.06] transition cursor-pointer"
          >
            Masuk
          </button>
        )}

        <button
          onClick={() => {
            const muted = audioController.toggleMute();
            setIsMuted(muted);
            if (!muted) audioController.playClick();
          }}
          className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
            isMuted
              ? 'text-rose-400 bg-rose-500/10'
              : 'text-text-secondary hover:text-text-primary hover:bg-white/[0.06]'
          }`}
          title={isMuted ? 'Aktifkan Suara' : 'Bisukan Suara'}
          aria-label={isMuted ? 'Aktifkan Suara' : 'Bisukan Suara'}
          aria-pressed={isMuted}
        >
          {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>

        <button
          onClick={() => {
            audioController.playClick();
            toggleTheme();
          }}
          className="w-8 h-8 rounded-full flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-white/[0.06] transition cursor-pointer"
          title={theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
          aria-label="Ganti Tema Visual"
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>

        <button
          onClick={() => navigate('/shop')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.09] transition cursor-pointer text-xs tabular-nums"
          title="Koin & Toko"
          aria-label="Koin Toko"
        >
          <Coins size={13} className="text-amber-400" />
          <span className="font-medium text-text-primary">{formatNumber(profile.coins)}</span>
        </button>

        <button
          onClick={() => navigate('/profile')}
          className="flex items-center gap-2 pl-1 pr-1 sm:pr-2.5 py-1 rounded-full hover:bg-white/[0.06] transition cursor-pointer text-text-primary"
          aria-label="Profil Pengguna"
        >
          <div className="flex items-center justify-center w-7 h-7 rounded-full bg-surface-elevated border border-white/10 text-xs shrink-0">
            {profile.avatar}
          </div>
          <span className="hidden sm:inline text-xs font-medium text-text-primary truncate max-w-[110px]">
            {profile.name}
          </span>
        </button>
      </div>
    </header>
  );
});
