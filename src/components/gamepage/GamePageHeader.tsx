import React from 'react';
import { ArrowLeft, RefreshCw, SlidersHorizontal, Users } from 'lucide-react';
import { GameStats } from '../../types';
import { audio } from '../../utils/audio';

export interface BackgroundAmbient {
  id: string;
  name: string;
  class: string;
  color: string;
}

interface GamePageHeaderProps {
  activeGame: GameStats;
  onRestart: () => void;
  onNavigateHome: () => void;
  onOpenSettings: () => void;
  isSidebarOpen: boolean;
  setIsSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export const GamePageHeader: React.FC<GamePageHeaderProps> = React.memo(({
  activeGame,
  onRestart,
  onNavigateHome,
  onOpenSettings,
  isSidebarOpen,
  setIsSidebarOpen,
}) => {
  return (
    <div
      className="relative flex-none min-h-[3.25rem] landscape:min-h-[2.5rem] h-auto w-full z-40 flex items-center justify-between pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:px-5 pt-[max(0.35rem,env(safe-area-inset-top,0px))] pb-1.5 sm:py-2 landscape:py-1 bg-[#090b10] border-b border-white/[0.06] select-none"
      id="arcade-top-navbar"
    >
      {/* Left: Back & Clean Game Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={() => {
            audio.playCoin();
            onNavigateHome();
          }}
          className="w-8 h-8 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer shrink-0"
          aria-label="Kembali ke Beranda"
          title="Kembali ke Beranda"
          id="back-to-lobby-btn"
        >
          <ArrowLeft size={16} />
        </button>

        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="font-semibold text-sm text-zinc-100 leading-tight truncate max-w-[160px] sm:max-w-none">
            {activeGame.title}
          </h1>
          <span className="hidden sm:inline text-xs text-zinc-500 truncate">
            {activeGame.genre || 'Arcade'}
          </span>
        </div>
      </div>

      {/* Right: Quiet Minimal Controls */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={onRestart}
          className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
          title="Ulangi Game"
          aria-label="Ulangi Game"
          id="quick-restart-btn"
        >
          <RefreshCw size={15} />
        </button>

        <button
          onClick={() => {
            audio.playCoin();
            setIsSidebarOpen((prev) => !prev);
          }}
          className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
            isSidebarOpen
              ? 'bg-white text-zinc-950'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
          }`}
          title="Komunitas & Skor"
          aria-label="Toggle Komunitas"
          id="header-sidebar-toggle-btn"
        >
          <Users size={15} />
        </button>

        <button
          onClick={() => {
            audio.playCoin();
            onOpenSettings();
          }}
          className="h-8 px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.13] text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
          title="Pengaturan & Opsi Game"
          aria-label="Pengaturan"
          id="header-settings-btn"
        >
          <SlidersHorizontal size={13} />
          <span className="hidden sm:inline">Opsi</span>
        </button>
      </div>
    </div>
  );
});
