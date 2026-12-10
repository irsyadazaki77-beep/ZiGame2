import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GameComponentProps } from '../../types';
import { useGameEngine } from '../../hooks/useGameEngine';
import { inputManager } from '../../services/inputService';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import { BrickBreakerEngine, ActivePowerUpStatus3D } from './brick-breaker/BrickBreakerEngine';
import { CameraPreset3D, QualityLevel3D } from '../../utils/threeStage';
import { ugcLevelService } from '../../services/ugcLevelService';
import { Flame, Sparkles, Zap, Shield, Grid2X2, Skull } from 'lucide-react';

export default function BrickBreakerGame({
  onGameOver,
  onScoreUpdate,
  highScore
}: GameComponentProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BrickBreakerEngine | null>(null);

  const {
    gameState,
    score,
    addScore,
    startWithCountdown,
    countdown,
    triggerGameOver,
    scoreRef,
    ctx
  } = useGameEngine({
    gameId: 'brick-breaker',
    onGameOver,
    onScoreUpdate
  });

  const [lives, setLives] = useState(3);
  const [stageNum, setStageNum] = useState(1);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');
  const [powerStatus, setPowerStatus] = useState<ActivePowerUpStatus3D>({
    wideTimer: 0,
    laserTimer: 0,
    fireballTimer: 0,
    shieldActive: false,
    extraBallCount: 0,
    bossHp: 0,
    bossMaxHp: 12,
    bossActive: false,
    ugcTitle: null
  });

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const handleStart = useCallback(() => {
    engineRef.current?.resetGame();
    startWithCountdown();
  }, [startWithCountdown]);

  const handleSelectPreset = useCallback((preset: CameraPreset3D) => {
    setCameraPreset(preset);
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleCycleQuality = useCallback(() => {
    setQuality((prev) => {
      const next: QualityLevel3D =
        prev === 'ultra' ? 'balanced' : prev === 'balanced' ? 'performance' : 'ultra';
      engineRef.current?.setQualityLevel(next);
      return next;
    });
  }, []);

  const handleToggleUgcArena = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (powerStatus.ugcTitle) {
      engine.clearUgcLevel();
    } else {
      const levels = ugcLevelService.getSavedLevels();
      const target = levels.find((l) => l.gameId === 'brick-breaker') || levels[0];
      if (target) {
        engine.loadUgcLevel(target.tiles, target.title);
      }
    }
  }, [powerStatus.ugcTitle]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      engineRef.current?.setKey(e.key, true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      engineRef.current?.setKey(e.key, false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'LEFT') engineRef.current?.setKey('arrowleft', true);
        if (action === 'RIGHT') engineRef.current?.setKey('arrowright', true);
      },
      onActionUp: (action) => {
        if (action === 'LEFT') engineRef.current?.setKey('arrowleft', false);
        if (action === 'RIGHT') engineRef.current?.setKey('arrowright', false);
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      unsub();
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new BrickBreakerEngine({
      isPlaying: () => gameStateRef.current === 'playing',
      onScoreUpdate: (newScore) => {
        onScoreUpdate?.(newScore);
      },
      onScoreAdd: (pts) => addScore(pts),
      onLivesUpdate: (nextLives) => setLives(nextLives),
      onLivesChange: (nextLives) => setLives(nextLives),
      onStageChange: (nextStage) => setStageNum(nextStage),
      onPowerUpStatusChange: (nextStatus) => setPowerStatus(nextStatus),
      onGameOver: (_won) => triggerGameOver(scoreRef.current),
      onTrajectoryPoint: (x, z, action) => {
        ctx.replay.recordPoint(x, z, action, scoreRef.current);
      }
    });

    engineRef.current = engine;
    const initialQuality = engine.mount(container);
    setQuality(initialQuality);

    // Auto-load UGC level if ?ugc=<id_or_code> is present in URL
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const ugcParam = params.get('ugc');
      if (ugcParam) {
        const saved = ugcLevelService.getSavedLevels().find((l) => l.id === ugcParam);
        const decoded = saved || ugcLevelService.decodeLevelCode(ugcParam);
        if (decoded) {
          engine.loadUgcLevel(decoded.tiles, decoded.title);
        }
      }
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [addScore, ctx.replay, onScoreUpdate, scoreRef, triggerGameOver]);

  const bossHpPercent =
    powerStatus.bossMaxHp > 0
      ? Math.max(0, Math.min(100, Math.round((powerStatus.bossHp / powerStatus.bossMaxHp) * 100)))
      : 0;

  return (
    <div className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-pink-500/20 touch-none">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-pink-400">
            <Sparkles className="w-3.5 h-3.5" /> STAGE {stageNum}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
          {powerStatus.ugcTitle && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400 font-semibold">UGC: {powerStatus.ugcTitle}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Active Power-Up Status Strip */}
          {(powerStatus.wideTimer > 0 ||
            powerStatus.laserTimer > 0 ||
            powerStatus.fireballTimer > 0 ||
            powerStatus.shieldActive ||
            powerStatus.extraBallCount > 0) && (
            <div className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-slate-950/90 px-3 py-1.5 text-[11px] font-mono tabular-nums text-cyan-300">
              {powerStatus.wideTimer > 0 && <span>WIDE {Math.ceil(powerStatus.wideTimer)}s</span>}
              {powerStatus.laserTimer > 0 && <span className="text-rose-400">LASER {Math.ceil(powerStatus.laserTimer)}s</span>}
              {powerStatus.fireballTimer > 0 && <span className="text-amber-400">FIRE {Math.ceil(powerStatus.fireballTimer)}s</span>}
              {powerStatus.shieldActive && (
                <span className="inline-flex items-center gap-1 text-purple-300">
                  <Shield className="w-3 h-3" /> SHIELD
                </span>
              )}
              {powerStatus.extraBallCount > 0 && <span>+{powerStatus.extraBallCount} BALL</span>}
            </div>
          )}

          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-rose-400 font-semibold tabular-nums">
            <Flame className="w-3.5 h-3.5" /> BOLA: {lives}
          </div>
        </div>
      </div>

      {/* Cyber Sentinel 3D Boss Health Bar */}
      {powerStatus.bossActive && powerStatus.bossHp > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-14 z-10 flex justify-center px-4">
          <div className="w-full max-w-md rounded-xl border border-rose-500/40 bg-slate-950/90 px-3.5 py-2 shadow-lg">
            <div className="flex items-center justify-between text-[11px] font-mono font-bold text-rose-300 mb-1 tabular-nums">
              <span className="flex items-center gap-1.5">
                <Skull className="w-3.5 h-3.5 text-rose-400" /> CYBER SENTINEL CORE 3D
              </span>
              <span>{powerStatus.bossHp} / {powerStatus.bossMaxHp} HP</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-rose-600 to-amber-500 transition-all duration-200"
                style={{ width: `${bossHpPercent}%` }}
              />
            </div>
          </div>
        </div>
      )}

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleUgcArena}
              className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              title="Muat peta kustom dari UGC Level Creator atau kembali ke formasi standar"
            >
              <Grid2X2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{powerStatus.ugcTitle ? 'Reset Arena Standar' : 'Muat Arena UGC'}</span>
            </button>
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-slate-400 px-1.5 whitespace-nowrap shrink-0">
              <Zap className="w-3 h-3 text-pink-400" /> Tangkap kapsul 3D untuk Multi-Ball, Laser &amp; Shield
            </span>
          </div>
        }
      />

      <GameOverlay
        gameState={gameState}
        score={score}
        highScore={highScore}
        countdown={countdown}
        onStart={handleStart}
        onRestart={handleStart}
        title="Brick Neon 3D"
        description="Hancurkan formasi balok kristal 3D, tangkap 5 jenis Power-Up kapsul, dan kalahkan Cyber Sentinel Boss!"
        themeColor="pink"
      />
    </div>
  );
}

