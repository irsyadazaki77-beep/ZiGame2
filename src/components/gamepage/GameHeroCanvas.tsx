import React, { Suspense, useRef, useState, useEffect } from 'react';
import { RefreshCw, Sparkles, Minimize2, RotateCcw, AlertTriangle, Maximize2 } from 'lucide-react';
import { GameStats, InputAction } from '../../types';
import { GameErrorBoundary } from '../gameplay/GameErrorBoundary';
import { saveStateService } from '../../services/saveStateService';
import { inputManager } from '../../services/inputService';
import { ThreeStageController } from '../../utils/threeStage';
import { haptics } from '../../utils/haptics';

import { GameViewportEffects } from './GameViewportEffects';

interface MemoizedGameFrameProps {
  GameComponent: React.ComponentType<any>;
  gameKey: number;
  onGameOver: (score: number) => void;
  onScoreUpdate: (score: number) => void;
  highScore: number;
  gameTitle: string;
  onReset: () => void;
}

const MemoizedGameFrame = React.memo<MemoizedGameFrameProps>(({
  GameComponent,
  gameKey,
  onGameOver,
  onScoreUpdate,
  highScore,
  gameTitle,
  onReset,
}) => {
  return (
    <GameErrorBoundary gameTitle={gameTitle} onReset={onReset}>
      <Suspense
        fallback={
          <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#090b10]">
            <RefreshCw size={26} className="animate-spin text-indigo-400 mb-3" />
            <span className="font-medium text-xs text-zinc-300">
              Merender {gameTitle}...
            </span>
          </div>
        }
      >
        <GameComponent
          key={gameKey}
          onGameOver={onGameOver}
          onScoreUpdate={onScoreUpdate}
          highScore={highScore}
        />
      </Suspense>
    </GameErrorBoundary>
  );
}, (prev, next) => {
  return (
    prev.GameComponent === next.GameComponent &&
    prev.gameKey === next.gameKey &&
    prev.highScore === next.highScore &&
    prev.gameTitle === next.gameTitle &&
    prev.onGameOver === next.onGameOver &&
    prev.onScoreUpdate === next.onScoreUpdate
  );
});

interface GameHeroCanvasProps {
  activeGame: GameStats;
  GameComponent: React.ComponentType<any> | null;
  gameKey: number;
  aspectRatio: string;
  isStartingSession: boolean;
  sessionError: string | null;
  isRankedMode: boolean;
  isCrtFilter: boolean;
  isFocusMode: boolean;
  setIsFocusMode: (val: boolean) => void;
  hasExistingSave: boolean;
  setHasExistingSave: (val: boolean) => void;
  controlsHint?: string;
  onRestart: () => void;
  onGameOver: (score: number) => void;
  onScoreUpdate: (score: number) => void;
}

const parseAspectRatio = (ratio: string): number => {
  const parts = ratio.split('/').map((s) => parseFloat(s.trim()));
  if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
    return parts[0] / parts[1];
  }
  const num = parseFloat(ratio);
  return num > 0 ? num : 16 / 9;
};

export const GameHeroCanvas: React.FC<GameHeroCanvasProps> = ({
  activeGame,
  GameComponent,
  gameKey,
  aspectRatio,
  isStartingSession,
  sessionError,
  isRankedMode,
  isCrtFilter,
  isFocusMode,
  setIsFocusMode,
  hasExistingSave,
  setHasExistingSave,
  controlsHint,
  onRestart,
  onGameOver,
  onScoreUpdate
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [isWebGlLost, setIsWebGlLost] = useState(false);
  const gestureRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    swiped: boolean;
    activeAction: InputAction | null;
    pulseTimer: number | null;
  }>({
    startX: 0,
    startY: 0,
    startTime: 0,
    swiped: false,
    activeAction: null,
    pulseTimer: null,
  });

  // Games that already use direct 3D raycasting/board pointer interaction
  const isDirectPointerBoardGame =
    activeGame.id === 'world-box' ||
    activeGame.id === 'wizard-chess' ||
    activeGame.id === 'cyber-mines' ||
    activeGame.id === 'memory-grid' ||
    activeGame.id === 'hex-dominion';

  const pulseGestureAction = (action: InputAction, holdMs = 95) => {
    if (gestureRef.current.pulseTimer !== null) {
      window.clearTimeout(gestureRef.current.pulseTimer);
    }
    if (gestureRef.current.activeAction) {
      inputManager.dispatchAction(gestureRef.current.activeAction, false, 'touch');
    }
    gestureRef.current.activeAction = action;
    inputManager.dispatchAction(action, true, 'touch');
    haptics.trigger('selection');
    gestureRef.current.pulseTimer = window.setTimeout(() => {
      inputManager.dispatchAction(action, false, 'touch');
      if (gestureRef.current.activeAction === action) {
        gestureRef.current.activeAction = null;
      }
      gestureRef.current.pulseTimer = null;
    }, holdMs);
  };

  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isDirectPointerBoardGame) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, a, input, select, [role="button"]')) return;

    // Two-finger tap on 3D canvas triggers Active Skill / Overdrive [Q] on Android & iOS
    if (e.touches.length === 2) {
      const stage = ThreeStageController.getActiveStage();
      if (stage && stage.activateOverdrive()) {
        haptics.trigger('heavy');
      }
      gestureRef.current.swiped = true;
      return;
    }

    const touch = e.touches[0];
    if (!touch) return;
    gestureRef.current.startX = touch.clientX;
    gestureRef.current.startY = touch.clientY;
    gestureRef.current.startTime = Date.now();
    gestureRef.current.swiped = false;
  };

  const handleStageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isDirectPointerBoardGame || gestureRef.current.swiped) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - gestureRef.current.startX;
    const dy = touch.clientY - gestureRef.current.startY;
    const dist = Math.hypot(dx, dy);
    if (dist < 24) return;

    gestureRef.current.swiped = true;
    gestureRef.current.startX = touch.clientX;
    gestureRef.current.startY = touch.clientY;

    if (Math.abs(dx) >= Math.abs(dy)) {
      pulseGestureAction(dx > 0 ? 'RIGHT' : 'LEFT', 110);
    } else {
      pulseGestureAction(dy > 0 ? 'DOWN' : 'UP', 110);
    }
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isDirectPointerBoardGame) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, a, input, select, [role="button"]')) return;

    const elapsed = Date.now() - gestureRef.current.startTime;
    if (!gestureRef.current.swiped && elapsed > 0 && elapsed < 260) {
      pulseGestureAction('PRIMARY', 85);
    }
  };

  useEffect(() => {
    setIsWebGlLost(false);
    return () => {
      if (gestureRef.current.pulseTimer !== null) {
        window.clearTimeout(gestureRef.current.pulseTimer);
      }
    };
  }, [gameKey, activeGame.id]);

  useEffect(() => {
    const onLost = () => setIsWebGlLost(true);
    const onRestored = () => setIsWebGlLost(false);
    window.addEventListener('zigame:webglcontextlost', onLost);
    window.addEventListener('zigame:webglcontextrestored', onRestored);
    return () => {
      window.removeEventListener('zigame:webglcontextlost', onLost);
      window.removeEventListener('zigame:webglcontextrestored', onRestored);
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = (w: number, h: number) => {
      if (w > 0 && h > 0) {
        setStageSize((prev) => (prev.w === Math.floor(w) && prev.h === Math.floor(h) ? prev : { w: Math.floor(w), h: Math.floor(h) }));
      }
    };

    const syncFromDom = () => {
      if (!stageRef.current) return;
      updateSize(stageRef.current.clientWidth, stageRef.current.clientHeight);
    };

    syncFromDom();

    let orientationTimer: number | null = null;
    const handleOrientationOrViewport = () => {
      syncFromDom();
      if (orientationTimer !== null) window.clearTimeout(orientationTimer);
      orientationTimer = window.setTimeout(syncFromDom, 140);
    };

    window.addEventListener('orientationchange', handleOrientationOrViewport);
    window.visualViewport?.addEventListener('resize', handleOrientationOrViewport);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          updateSize(entry.contentRect.width, entry.contentRect.height);
        }
      });
      ro.observe(el);
    }

    return () => {
      if (orientationTimer !== null) window.clearTimeout(orientationTimer);
      window.removeEventListener('orientationchange', handleOrientationOrViewport);
      window.visualViewport?.removeEventListener('resize', handleOrientationOrViewport);
      if (ro) ro.disconnect();
    };
  }, []);

  const baseRatio = parseAspectRatio(aspectRatio);
  let targetRatio = baseRatio;
  if (stageSize.w > 0 && stageSize.h > 0 && stageSize.h > stageSize.w * 0.95 && baseRatio > 1.1) {
    // On mobile portrait screens, allow 3D arenas to expand vertically to fill the stage cleanly
    targetRatio = Math.max(0.74, Math.min(baseRatio, stageSize.w / (stageSize.h * 0.96)));
  } else if (stageSize.w > 0 && stageSize.h > 0 && stageSize.h <= 500 && stageSize.w > stageSize.h * 1.35) {
    // On mobile landscape screens, widen the 3D arena to fill the widescreen stage
    targetRatio = Math.max(baseRatio, Math.min(2.35, (stageSize.w * 0.96) / stageSize.h));
  }

  let fittedStyle: React.CSSProperties = {
    boxShadow: '0 4px 24px rgba(0,0,0,0.6)',
  };

  if (stageSize.w > 0 && stageSize.h > 0) {
    let fw = stageSize.w;
    let fh = fw / targetRatio;
    if (fh > stageSize.h) {
      fh = stageSize.h;
      fw = fh * targetRatio;
    }
    fittedStyle = {
      boxShadow: '0 4px 24px rgba(0,0,0,0.6)',
      width: `${Math.floor(fw)}px`,
      height: `${Math.floor(fh)}px`,
    };
  }

  const maxWidthClass = isFocusMode ? 'max-w-7xl' : 'max-w-5xl xl:max-w-6xl';

  return (
    <>
      {/* Floating Focus Mode Banner */}
      {isFocusMode && (
        <div className={`w-full ${maxWidthClass} flex items-center justify-between px-3 py-1.5 bg-zinc-950/80 border border-white/[0.08] rounded-xl mb-1.5 sm:mb-2 text-xs font-mono`}>
          <div className="flex items-center gap-2 text-indigo-400 font-bold">
            <Maximize2 size={12} className="shrink-0" />
            <span>FOCUS THEATER MODE AKTIF</span>
          </div>
          <button
            onClick={() => setIsFocusMode(false)}
            className="px-2.5 py-1 bg-white/[0.08] hover:bg-white/[0.15] text-zinc-300 rounded text-[10px] flex items-center gap-1 cursor-pointer transition"
          >
            <Minimize2 size={12} /> Keluar (F)
          </button>
        </div>
      )}

      {/* Save-State Restore Prompt Banner */}
      {hasExistingSave && (
        <div className={`w-full ${maxWidthClass} mb-1.5 sm:mb-2 p-2.5 bg-indigo-950/40 border border-indigo-500/30 rounded-2xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 text-xs font-sans`}>
          <div className="flex items-center gap-2 text-indigo-200">
            <RotateCcw size={14} className="text-indigo-400 shrink-0" />
            <span>Ditemukan progres permainan yang tersimpan dari sesi sebelumnya.</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                saveStateService.clearState(activeGame.id);
                setHasExistingSave(false);
                onRestart();
              }}
              className="px-2.5 py-1.5 text-[11px] font-mono text-zinc-400 hover:text-white transition cursor-pointer"
            >
              Mulai Baru
            </button>
            <button
              onClick={() => setHasExistingSave(false)}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-mono font-bold transition cursor-pointer"
            >
              Lanjutkan
            </button>
          </div>
        </div>
      )}

      {/* Clean Focused Canvas Stage with GameViewportEffects */}
      <div className={`flex-1 w-full ${maxWidthClass} flex items-center justify-center relative min-h-0 min-w-0 overflow-hidden p-1 sm:p-2.5 landscape:p-1 touch-none`}>
        <div ref={stageRef} className="w-full h-full min-h-0 min-w-0 flex items-center justify-center touch-none">
          <GameViewportEffects isCrtFilter={isCrtFilter}>
            <div 
              onTouchStart={handleStageTouchStart}
              onTouchMove={handleStageTouchMove}
              onTouchEnd={handleStageTouchEnd}
              className={`relative flex items-center justify-center bg-[#090b10] border border-white/[0.08] rounded-xl sm:rounded-2xl md:rounded-3xl shadow-2xl overflow-hidden transition-[border-radius] duration-300 touch-none [&>*]:min-h-0! ${
                stageSize.w === 0 ? 'w-full h-full max-w-full max-h-full' : ''
              }`}
              style={fittedStyle}
            >
            {isStartingSession ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#090b10]">
                <RefreshCw size={26} className="animate-spin text-indigo-400 mb-3" />
                <span className="font-medium text-xs text-zinc-300">
                  {isRankedMode ? 'Memvalidasi Tiket Ranked...' : `Memuat ${activeGame.title}...`}
                </span>
              </div>
            ) : sessionError ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#090b10]">
                <div className="text-rose-500 mb-3 text-2xl">⚠️</div>
                <span className="font-medium text-sm text-zinc-300 mb-4">{sessionError}</span>
                <button onClick={onRestart} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 transition rounded-xl text-xs font-bold text-white cursor-pointer">Coba Lagi</button>
              </div>
            ) : GameComponent ? (
              <MemoizedGameFrame
                GameComponent={GameComponent}
                gameKey={gameKey}
                onGameOver={onGameOver}
                onScoreUpdate={onScoreUpdate}
                highScore={activeGame.highScore}
                gameTitle={activeGame.title}
                onReset={onRestart}
              />
            ) : (
              <div className="text-center p-8">
                <Sparkles size={32} className="text-amber-400 mx-auto mb-2" />
                <h3 className="font-semibold text-sm text-white">Modul Game Sedang Dikembangkan</h3>
              </div>
            )}

            {isWebGlLost && (
              <div
                className="absolute inset-0 z-30 bg-zinc-950/95 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-3"
                role="alert"
                data-testid="webgl-context-lost-overlay"
              >
                <AlertTriangle size={28} className="text-amber-400" />
                <h3 className="font-display font-bold text-sm text-white uppercase tracking-wide">
                  Konteks Grafis 3D Terputus Sementara
                </h3>
                <p className="text-xs text-zinc-400 max-w-xs">
                  GPU perangkat sempat menghentikan konteks WebGL. Muat ulang arena untuk melanjutkan permainan.
                </p>
                <button
                  onClick={() => {
                    setIsWebGlLost(false);
                    onRestart();
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-bold transition cursor-pointer whitespace-nowrap"
                >
                  Muat Ulang Arena 3D
                </button>
              </div>
            )}
            </div>
          </GameViewportEffects>
        </div>
      </div>

      {/* 1-Line Controls Hint Strip */}
      {controlsHint && (
        <div className={`w-full ${maxWidthClass} px-3 py-1 max-lg:landscape:hidden text-center text-[11px] text-zinc-400 truncate select-none`}>
          <span className="text-indigo-400 font-semibold">Kontrol:</span> {controlsHint}
        </div>
      )}
    </>
  );
};

