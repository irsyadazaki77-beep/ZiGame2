import React from 'react';
import { Trophy, Shield, RefreshCw, Swords, Maximize, Minimize } from 'lucide-react';
import { GameStats, CompetitiveRating } from '../../types';
import { audioController } from '../../sdk/audioController';
import { RANKED_GAME_ALLOWLIST } from '../../config/competitiveConfig';
import { GamepadIndicator } from './GamepadIndicator';

interface GameHUDBarProps {
  activeGame: GameStats;
  isRankedMode: boolean;
  setIsRankedMode: (val: boolean) => void;
  competitiveInfo: CompetitiveRating | undefined;
  onRestart: () => void;
  onOpenChallengeModal?: () => void;
  onOpenMultiplayerModal?: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export const GameHUDBar: React.FC<GameHUDBarProps> = ({
  activeGame,
  isRankedMode,
  setIsRankedMode,
  competitiveInfo,
  onRestart,
  onOpenChallengeModal,
  onOpenMultiplayerModal,
  isFullscreen,
  onToggleFullscreen,
}) => {
  const isRankedEligible = RANKED_GAME_ALLOWLIST.includes(activeGame.id as any);

  return (
    <div className="relative flex-none w-full max-w-5xl xl:max-w-6xl mt-1 sm:mt-1.5 max-lg:landscape:hidden px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-2xl bg-[#11151f]/90 border border-white/[0.06] flex flex-row items-center justify-between gap-2 font-sans">
      {/* Left: Quiet High Score & Mode */}
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="flex items-center gap-1.5 text-xs text-zinc-300 select-none shrink-0 tabular-nums"
          title={`Skor Tertinggi: ${activeGame.highScore.toLocaleString()}`}
        >
          <Trophy size={13} className="text-zinc-400 shrink-0" />
          <span className="text-zinc-500 hidden xs:inline">Rekor</span>
          <span className="font-semibold text-white">{activeGame.highScore.toLocaleString()}</span>
        </div>

        {isRankedEligible && (
          <button
            onClick={() => {
              audioController.playCoin();
              setIsRankedMode(!isRankedMode);
              onRestart();
            }}
            aria-label="Toggle Mode Ranked Competitive"
            aria-pressed={isRankedMode}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer select-none shrink-0 ${
              isRankedMode
                ? 'bg-white text-zinc-950 font-semibold'
                : 'bg-white/[0.05] text-zinc-400 hover:text-white hover:bg-white/[0.1]'
            }`}
          >
            <Shield size={12} />
            <span>{isRankedMode ? 'Ranked' : 'Santai'}</span>
          </button>
        )}

        {competitiveInfo && isRankedMode && (
          <span className="hidden sm:inline text-xs text-zinc-400 tabular-nums">
            {competitiveInfo.rating} pts
          </span>
        )}
      </div>

      {/* Right: Consolidated Quiet Utility Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <GamepadIndicator compact={true} />

        {onOpenMultiplayerModal && (
          <button
            onClick={onOpenMultiplayerModal}
            className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
            title="Duel 1v1 Live"
            aria-label="Duel 1v1 Live"
            data-testid="open-multiplayer-btn"
          >
            <Swords size={13} />
            <span className="hidden sm:inline">Duel 1v1</span>
          </button>
        )}

        {onOpenChallengeModal && (
          <button
            onClick={onOpenChallengeModal}
            className="hidden sm:flex h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white text-xs font-medium items-center gap-1.5 transition cursor-pointer"
            title="Tantang Teman"
            aria-label="Tantang Teman"
          >
            <span>Tantang</span>
          </button>
        )}

        {onToggleFullscreen && (
          <button
            onClick={() => {
              audioController.playClick();
              onToggleFullscreen();
            }}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer"
            title={isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}
            aria-label="Toggle Layar Penuh"
          >
            {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
          </button>
        )}

        <button
          onClick={onRestart}
          className="h-8 px-3.5 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer active:scale-95"
          title="Ulangi Permainan"
          aria-label="Ulangi Permainan"
        >
          <RefreshCw size={12} />
          <span>Ulangi</span>
        </button>
      </div>
    </div>
  );
};
