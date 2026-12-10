import React, { useEffect } from 'react';
import { Play, RotateCcw, Trophy, Sparkles, Home, Gamepad2, Medal, Zap, Coins, Keyboard, Smartphone } from 'lucide-react';
import { DIFFICULTY_MODES_3D, ThreeStageController } from '../../utils/threeStage';

export type GameState = 'initialize' | 'ready' | 'countdown' | 'playing' | 'paused' | 'gameover' | 'levelcomplete' | 'restart' | string;

export interface GameOverlayProps {
  gameState: GameState;
  gameTitle?: string;
  title?: string;
  description?: string;
  themeColor?: string;
  countdown?: number;
  score?: number;
  highScore?: number;
  maxCombo?: number;
  onStart: () => void;
  onResume?: () => void;
  onRestart: () => void;
  onOpenLeaderboard?: () => void;
  onOpenGameDrawer?: () => void;
  onNavigateHome?: () => void;
  instructions?: string;
  controlsHint?: string;
  gameoverMessage?: string;
}

function computePerformanceRank(score: number, highScore: number, maxCombo: number): {
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  label: string;
  badgeClass: string;
} {
  const benchmark = Math.max(highScore, 200);
  const ratio = score / benchmark;

  if ((score >= 500 && maxCombo >= 8) || (score >= 300 && ratio >= 1.25) || score >= 1000) {
    return {
      grade: 'S',
      label: 'LEGENDARY',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/50'
    };
  }
  if (ratio >= 0.9 || score >= 300) {
    return {
      grade: 'A',
      label: 'EXPERT',
      badgeClass: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/50'
    };
  }
  if (ratio >= 0.55 || score >= 120) {
    return {
      grade: 'B',
      label: 'ADEPT',
      badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/50'
    };
  }
  if (score >= 30) {
    return {
      grade: 'C',
      label: 'ROOKIE',
      badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
    };
  }
  return {
    grade: 'D',
    label: 'WARMUP',
    badgeClass: 'bg-zinc-800/80 text-zinc-300 border-white/10'
  };
}

export const GameOverlay: React.FC<GameOverlayProps> = ({
  gameState,
  gameTitle,
  title,
  countdown,
  score = 0,
  highScore = 0,
  maxCombo = 0,
  onStart,
  onResume,
  onRestart,
  onOpenLeaderboard,
  onOpenGameDrawer,
  onNavigateHome,
  description,
  instructions = description || 'Gunakan kontrol untuk mengarahkan permainan.',
  controlsHint,
  gameoverMessage = 'Permainan Selesai'
}) => {
  // Support quick replay with Space or Enter key when on game over
  useEffect(() => {
    if (gameState !== 'gameover' && gameState !== 'ready') return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        if (gameState === 'gameover') {
          onRestart();
        } else if (gameState === 'ready') {
          onStart();
        }
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [gameState, onRestart, onStart]);

  if (gameState === 'playing') return null;

  const isNewRecord = score > 0 && score > highScore;
  const activeStage = ThreeStageController.getActiveStage();
  const activeDiffMode = activeStage ? activeStage.getDifficultyMode() : 'normal';
  const activeDiff = DIFFICULTY_MODES_3D[activeDiffMode] || DIFFICULTY_MODES_3D.normal;
  const coinsEarned = score > 0 ? Math.max(2, Math.floor((score / 10) * activeDiff.scoreMultiplier)) : 0;
  const xpEarned = score > 0 ? Math.floor(score * 1.5 * activeDiff.scoreMultiplier) : 0;
  const rank = computePerformanceRank(score, highScore, maxCombo);
  const resolvedTitle = gameTitle || title;

  return (
    <>
      {/* Ready / Start Overlay (Zero backdrop-blur over WebGL for rock-solid 60 FPS) */}
      {gameState === 'ready' && (
        <div className="absolute inset-0 bg-[#090b10]/70 flex flex-col items-center justify-center p-4 sm:p-6 landscape:py-2.5 landscape:px-4 text-center z-20 animate-in fade-in duration-150 overflow-y-auto no-scrollbar">
          <div className="max-h-[92dvh] w-full max-w-md flex flex-col items-center justify-center landscape:gap-1.5 my-auto bg-[#0d1017]/95 border border-white/[0.1] rounded-2xl p-5 sm:p-6 shadow-2xl">
            <div className="w-10 h-10 landscape:w-9 landscape:h-9 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white mb-2.5 landscape:mb-1 shrink-0">
              <Gamepad2 size={18} className="landscape:w-4 landscape:h-4" />
            </div>
            <h3 className="text-lg sm:text-xl landscape:text-base font-semibold text-white mb-1 tracking-tight">
              {resolvedTitle || 'Siap Bermain?'}
            </h3>
            <div className="flex items-center justify-center gap-2 text-xs text-zinc-400 mb-3.5 tabular-nums">
              <span>Mode <strong className="text-zinc-200 font-medium">{activeDiff.label}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Rekor <strong className="text-white font-medium">{highScore.toLocaleString()}</strong></span>
            </div>
            <p className="text-zinc-300 text-xs sm:text-sm landscape:text-[11px] mb-3 landscape:mb-1.5 leading-relaxed bg-white/[0.03] border border-white/[0.06] p-3.5 landscape:p-2.5 rounded-xl font-normal w-full">
              {instructions}
            </p>
            <div className="w-full grid grid-cols-2 gap-2 mb-4 landscape:mb-2 text-left text-[11px] text-zinc-400 bg-white/[0.025] border border-white/[0.06] rounded-xl p-2.5">
              <div className="flex items-start gap-1.5">
                <Keyboard size={13} className="text-zinc-300 shrink-0 mt-0.5" />
                <span className="leading-snug">{controlsHint || 'WASD / Panah · Spasi Aksi'}</span>
              </div>
              <div className="flex items-start gap-1.5">
                <Smartphone size={13} className="text-zinc-300 shrink-0 mt-0.5" />
                <span className="leading-snug">Geser / Ketuk · C Kamera · V Atmosfer</span>
              </div>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); onStart(); }}
              className="w-full bg-white hover:bg-zinc-200 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:outline-hidden text-zinc-950 min-h-[44px] landscape:min-h-[38px] px-8 py-2.5 landscape:py-1.5 rounded-xl font-semibold text-sm shadow-lg flex items-center justify-center gap-2 transition-all duration-150 ease-out cursor-pointer shrink-0 whitespace-nowrap"
              aria-label="Mulai permainan dengan tombol spasi atau enter"
              autoFocus
            >
              <Play size={15} fill="currentColor" /> Mulai Bermain
            </button>
          </div>
        </div>
      )}

      {/* Countdown Overlay */}
      {gameState === 'countdown' && (
        <div className="absolute inset-0 bg-[#090b10]/70 flex flex-col items-center justify-center z-20">
          <div
            key={countdown}
            className="text-7xl sm:text-8xl font-bold text-white tracking-tight animate-in zoom-in-75 duration-150 font-mono tabular-nums"
          >
            {countdown}
          </div>
        </div>
      )}

      {/* Paused Overlay */}
      {gameState === 'paused' && (
        <div className="absolute inset-0 bg-[#090b10]/80 flex flex-col items-center justify-center p-6 z-20 animate-in fade-in duration-150">
          <div className="w-full max-w-xs bg-[#0d1017]/95 border border-white/[0.1] rounded-2xl p-5 flex flex-col items-center shadow-2xl">
            <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white mb-3">
              <Zap size={18} />
            </div>
            <h3 className="text-lg font-semibold text-white mb-1 tracking-tight">
              Permainan Dijeda
            </h3>
            <p className="text-xs text-zinc-400 mb-5 text-center leading-relaxed">
              Tekan C untuk kamera, V untuk atmosfer, atau H untuk panel studio.
            </p>
            <div className="flex flex-col gap-2.5 w-full">
              <button
                onClick={(e) => { 
                  e.stopPropagation(); 
                  if (onResume) {
                    onResume();
                  } else {
                    onStart();
                  }
                }}
                className="bg-white hover:bg-zinc-200 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:outline-hidden text-zinc-950 min-h-[44px] px-6 py-2.5 rounded-xl font-semibold text-sm transition-all duration-150 ease-out cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                aria-label="Lanjutkan Sesi Permainan"
                autoFocus
              >
                <Play size={15} fill="currentColor" /> Lanjutkan Sesi
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onRestart(); }}
                className="bg-white/[0.05] hover:bg-white/[0.09] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-white/30 focus-visible:outline-hidden text-zinc-200 hover:text-white border border-white/[0.08] min-h-[44px] px-6 py-2 rounded-xl font-medium text-xs flex items-center justify-center gap-2 transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap"
                aria-label="Mulai ulang sesi permainan"
              >
                <RotateCcw size={14} /> Ulangi Sesi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Standardized Console-Style Game Over Result Card */}
      {gameState === 'gameover' && (
        <div className="absolute inset-0 bg-[#090b10]/85 flex flex-col items-center justify-center p-3 sm:p-6 landscape:py-2 landscape:px-4 text-center z-30 pointer-events-auto overflow-y-auto no-scrollbar animate-in fade-in duration-150">
          <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto no-scrollbar bg-[#0d1017]/98 border border-white/[0.1] rounded-2xl p-5 sm:p-6 landscape:py-3 landscape:px-4 shadow-2xl flex flex-col items-center gap-3.5 sm:gap-4 landscape:gap-2 my-auto">
            {/* Header Status */}
            <div className="space-y-1 w-full flex flex-col items-center">
              {isNewRecord ? (
                <div className="space-y-2.5 w-full flex flex-col items-center">
                  <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-semibold uppercase tracking-wider">
                    <Sparkles size={13} className="text-amber-400" /> Rekor Baru Tercapai
                  </div>
                  <div className="w-full bg-amber-500/[0.06] border border-amber-500/20 p-3.5 rounded-xl text-xs space-y-1">
                    <div className="text-zinc-400 font-medium font-sans">Melampaui Rekor Sebelumnya</div>
                    <div className="flex justify-center items-center gap-3 font-mono tabular-nums">
                      <span className="text-zinc-500 line-through text-xs">{highScore.toLocaleString()}</span>
                      <span className="text-zinc-400">→</span>
                      <span className="text-amber-300 font-semibold text-sm">{score.toLocaleString()}</span>
                    </div>
                    <div className="text-emerald-400 font-semibold text-[11px] font-mono tabular-nums mt-1">
                      +{(score - highScore).toLocaleString()} poin lebih tinggi
                    </div>
                  </div>
                </div>
              ) : (
                <h3 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
                  {gameoverMessage}
                </h3>
              )}
            </div>

            {/* Final Score Display & Performance Rank */}
            <div className="w-full bg-white/[0.03] border border-white/[0.07] p-4 rounded-xl space-y-1.5 relative">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs text-zinc-400 font-medium font-sans">
                  Skor Akhir · {activeDiff.label}
                </span>
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[10px] font-semibold tracking-wider uppercase ${rank.badgeClass}`}
                  aria-label={`Peringkat performa ${rank.grade}`}
                >
                  <span>RANK {rank.grade}</span>
                  <span className="opacity-80">· {rank.label}</span>
                </div>
              </div>
              <div className="text-4xl sm:text-5xl font-bold text-white tracking-tight font-mono tabular-nums">
                {score.toLocaleString()}
              </div>
              <div className="text-xs text-zinc-400 pt-1 flex items-center justify-center flex-wrap gap-3 font-sans tabular-nums">
                <span className="flex items-center gap-1.5">
                  <Trophy size={13} className="text-amber-400" />
                  <span>Rekor: <strong className="text-zinc-200">{Math.max(score, highScore).toLocaleString()}</strong></span>
                </span>
                {maxCombo > 1 && (
                  <span className="flex items-center gap-1 text-amber-300 font-semibold font-mono">
                    <Sparkles size={12} className="text-amber-400" />
                    Max Combo {maxCombo}x
                  </span>
                )}
              </div>
            </div>

            {/* Rewards & Metrics Row */}
            <div className="grid grid-cols-2 gap-2.5 w-full">
              <div className="bg-white/[0.03] border border-white/[0.07] p-2.5 rounded-xl text-left flex items-center gap-2.5">
                <Coins className="text-amber-400 w-4 h-4 shrink-0" />
                <div>
                  <div className="text-[10px] text-zinc-400 font-sans">Hadiah Koin</div>
                  <div className="text-xs font-semibold text-zinc-100 font-mono tabular-nums">+{coinsEarned} koin</div>
                </div>
              </div>

              <div className="bg-white/[0.03] border border-white/[0.07] p-2.5 rounded-xl text-left flex items-center gap-2.5">
                <Zap className="text-sky-400 w-4 h-4 shrink-0" />
                <div>
                  <div className="text-[10px] text-zinc-400 font-sans">Bonus XP</div>
                  <div className="text-xs font-semibold text-zinc-100 font-mono tabular-nums">+{xpEarned} XP</div>
                </div>
              </div>
            </div>

            {/* Primary Action Button: Play Again (1-click / Space) */}
            <button
              onClick={(e) => { e.stopPropagation(); onRestart(); }}
              className="w-full bg-white hover:bg-zinc-200 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:outline-hidden text-zinc-950 font-semibold min-h-[44px] py-2.5 px-6 rounded-xl transition-all duration-150 ease-out flex items-center justify-center gap-2 cursor-pointer select-none text-sm whitespace-nowrap"
              aria-label="Main lagi untuk meraih skor yang lebih tinggi"
              autoFocus
            >
              <RotateCcw size={15} /> Main Lagi
            </button>

            {/* Secondary CTAs */}
            <div className="flex items-center justify-center gap-2 w-full pt-2.5 border-t border-white/[0.06]">
              {onOpenLeaderboard && (
                <button
                  onClick={onOpenLeaderboard}
                  className="flex-1 py-2 px-1.5 bg-white/[0.03] hover:bg-white/[0.07] hover:scale-[1.03] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden border border-white/[0.05] text-zinc-300 hover:text-white text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 transition duration-150 ease-out cursor-pointer min-h-[44px]"
                  title="Papan Skor"
                  aria-label="Buka papan skor atau papan peringkat"
                >
                  <Medal size={13} className="text-amber-400" /> Skor
                </button>
              )}

              {onOpenGameDrawer && (
                <button
                  onClick={onOpenGameDrawer}
                  className="flex-1 py-2 px-1.5 bg-white/[0.03] hover:bg-white/[0.07] hover:scale-[1.03] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden border border-white/[0.05] text-zinc-300 hover:text-white text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 transition duration-150 ease-out cursor-pointer min-h-[44px]"
                  title="Game Lain"
                  aria-label="Buka katalog game lain"
                >
                  <Gamepad2 size={13} className="text-indigo-400" /> Katalog
                </button>
              )}

              {onNavigateHome && (
                <button
                  onClick={onNavigateHome}
                  className="py-2 px-2.5 bg-white/[0.03] hover:bg-white/[0.07] hover:scale-[1.03] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden border border-white/[0.05] text-zinc-400 hover:text-white text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 transition duration-150 ease-out cursor-pointer min-h-[44px]"
                  title="Ke Home"
                  aria-label="Kembali ke Lobi Utama"
                >
                  <Home size={13} /> Lobi
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
