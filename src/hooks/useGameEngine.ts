import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type * as THREE from 'three';
import { GameLifecycleState, PerformanceSettings } from '../types';
import { createGameRuntimeContext } from '../sdk/runtimeContext';
import { GameRuntimeContext } from '../types/gameSdk';
import {
  ThreeStageController,
  triggerMeshHitFlash,
  FloatingTextOptions3D,
  DIFFICULTY_MODES_3D
} from '../utils/threeStage';
import {
  InputBuffer3D,
  CoyoteTimer3D,
  AdaptiveDifficultyDirector3D
} from '../utils/gameLogic3D';
import { gamepadController } from '../sdk/gamepadController';
import { audioController } from '../sdk/audioController';
import { gameFx } from '../utils/gameFx';
import { haptics } from '../utils/haptics';
import {
  activeSkillBus,
  getResolvedHangarVisuals,
  type ActiveSkillTriggerEvent,
} from '../utils/hangarRuntime3D';

export interface ScoreFxOptions {
  x?: number;
  y?: number;
  z?: number;
  text?: string;
  color?: string | number;
  scale?: number;
  styleAction?: string;
  skipDifficultyMultiplier?: boolean;
}

export type GameEngineState = GameLifecycleState;

export interface UseGameEngineOptions {
  gameId?: string;
  onScoreUpdate?: (score: number) => void;
  onGameOver?: (finalScore: number) => void;
  onPause?: () => void;
  onResume?: () => void;
  onRestart?: () => void;
  maxDpr?: number;
}

export function useGameEngine({
  gameId = 'arcade-game',
  onScoreUpdate,
  onGameOver,
  onPause,
  onResume,
  onRestart,
  maxDpr
}: UseGameEngineOptions = {}) {
  // Stable refs for event callbacks
  const onScoreUpdateRef = useRef(onScoreUpdate);
  const onGameOverRef = useRef(onGameOver);
  const onPauseRef = useRef(onPause);
  const onResumeRef = useRef(onResume);
  const onRestartRef = useRef(onRestart);

  useEffect(() => {
    onScoreUpdateRef.current = onScoreUpdate;
    onGameOverRef.current = onGameOver;
    onPauseRef.current = onPause;
    onResumeRef.current = onResume;
    onRestartRef.current = onRestart;
  });

  // Create authoritative runtime context
  const ctx = useMemo<GameRuntimeContext>(() => {
    return createGameRuntimeContext({
      gameId,
      onScoreUpdate: (s) => onScoreUpdateRef.current?.(s),
      onGameOver: (s) => onGameOverRef.current?.(s),
      onPause: () => onPauseRef.current?.(),
      onResume: () => onResumeRef.current?.(),
      onRestart: () => onRestartRef.current?.()
    });
  }, [gameId]);

  // Shared zero-GC gameplay logic kernel instances (available to all 41 games)
  const inputBufferRef = useRef<InputBuffer3D>(new InputBuffer3D(3));
  const coyoteTimerRef = useRef<CoyoteTimer3D>(new CoyoteTimer3D());
  const directorRef = useRef<AdaptiveDifficultyDirector3D>(new AdaptiveDifficultyDirector3D());

  // React State Mirrors
  const [gameState, setGameStateInternal] = useState<GameEngineState>(() => ctx.lifecycle.getState() as GameEngineState);
  const [countdown, setCountdown] = useState<number>(3);
  const [score, setScoreInternal] = useState<number>(() => ctx.score.get());
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [perfSettings, setPerfSettings] = useState<PerformanceSettings>(() => ctx.performance.getSettings());

  const gameStateRef = useRef<GameEngineState>(gameState);
  const scoreRef = useRef<number>(score);
  const comboRef = useRef<number>(0);
  const maxComboRef = useRef<number>(0);
  const comboTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const comboMultiplier = useMemo(() => {
    if (combo >= 20) return 5;
    if (combo >= 10) return 3;
    if (combo >= 5) return 2;
    if (combo >= 3) return 1.5;
    return 1;
  }, [combo]);

  const clearComboTimer = useCallback(() => {
    if (comboTimerRef.current !== null) {
      clearTimeout(comboTimerRef.current);
      comboTimerRef.current = null;
    }
  }, []);

  const breakCombo = useCallback(() => {
    clearComboTimer();
    comboRef.current = 0;
    setCombo(0);
  }, [clearComboTimer]);

  // Sync state subscriptions
  useEffect(() => {
    const unsubLifecycle = ctx.lifecycle.subscribe((state) => {
      const mapped = state as GameEngineState;
      gameStateRef.current = mapped;
      setGameStateInternal(mapped);
    });

    if (ctx.lifecycle.getState() === 'destroyed') {
      ctx.lifecycle.setState('ready');
    } else {
      const current = ctx.lifecycle.getState() as GameEngineState;
      gameStateRef.current = current;
      setGameStateInternal(current);
    }

    const unsubScore = ctx.score.subscribe((s) => {
      scoreRef.current = s;
      setScoreInternal(s);
    });

    const unsubPerf = ctx.performance.subscribe((p) => {
      setPerfSettings(p);
    });

    return () => {
      clearComboTimer();
      unsubLifecycle();
      unsubScore();
      unsubPerf();
      ctx.lifecycle.destroy();
    };
  }, [ctx, clearComboTimer]);

  // Loop control
  const stopLoop = useCallback(() => {
    ctx.loop.stop();
  }, [ctx]);

  const startLoop = useCallback((callback: (timestamp: number, deltaTime: number) => void) => {
    ctx.loop.start(callback);
  }, [ctx]);

  // Input Buffer, Coyote Time & Adaptive Director Helpers
  const bufferAction = useCallback((action: string, windowMs = 140) => {
    inputBufferRef.current.buffer(action, windowMs);
  }, []);

  const consumeBuffered = useCallback((action: string): boolean => {
    return inputBufferRef.current.consume(action);
  }, []);

  const refreshCoyote = useCallback((name: string, durationSec = 0.125) => {
    coyoteTimerRef.current.refresh(name, durationSec);
  }, []);

  const consumeCoyote = useCallback((name: string): boolean => {
    return coyoteTimerRef.current.consume(name);
  }, []);

  const isCoyoteActive = useCallback((name: string): boolean => {
    return coyoteTimerRef.current.isActive(name);
  }, []);

  const getAdaptivePace = useCallback((): number => {
    const stage = ThreeStageController.getActiveStage();
    const diffSpeed = stage ? DIFFICULTY_MODES_3D[stage.getDifficultyMode()]?.speedMultiplier ?? 1.0 : 1.0;
    return directorRef.current.getPaceMultiplier(diffSpeed);
  }, []);

  const recordMistake = useCallback((severity = 1.0) => {
    directorRef.current.recordMistake(severity);
    breakCombo();
  }, [breakCombo]);

  // Direct 3D Stage Juice Helpers
  const spawnFloatingText = useCallback(
    (
      text: string,
      x = 0,
      y = 1.25,
      z = 0,
      color: number | string = '#38bdf8',
      options?: FloatingTextOptions3D
    ) => {
      const stage = ThreeStageController.getActiveStage();
      if (!stage) return;
      stage.spawnFloatingText(text, x, y, z, color, options);
    },
    []
  );

  const triggerHitFlash = useCallback(
    (object3d: THREE.Object3D | null | undefined, durationSec = 0.09, flashColorHex = 0xffffff) => {
      triggerMeshHitFlash(object3d, durationSec, flashColorHex);
    },
    []
  );

  // Score handlers with automatic 3D Stage Juiciness (Style Rank D->SSS, Hit-Stop, Debris, Shockwave & Milestone)
  const trigger3DScoreJuice = useCallback((prevScore: number, nextScore: number, fx?: ScoreFxOptions) => {
    const delta = nextScore - prevScore;
    if (delta <= 0) return;

    directorRef.current.recordSuccess(Math.min(2.5, Math.max(0.4, delta / 25)));

    const stage = ThreeStageController.getActiveStage();
    if (!stage) return;

    // Feed unified Style Rank (D -> SSS) & Overdrive charge for ALL 41 games automatically
    const styleGain = Math.min(180, Math.max(12, Math.round(delta * 1.45)));
    const overdriveGain = Math.min(18, Math.max(2, Math.round(delta * 0.2)));
    stage.registerStyleAction(styleGain, overdriveGain, fx?.styleAction);

    stage.kickFov(Math.min(3.6, 0.7 + delta * 0.032));

    if (fx) {
      stage.spawnFloatingText(
        fx.text ?? `+${delta}`,
        fx.x ?? 0,
        fx.y ?? 1.25,
        fx.z ?? 0,
        fx.color ?? '#38bdf8',
        { scale: fx.scale ?? 1.0 }
      );
    }

    const crossedHundred = Math.floor(nextScore / 100) > Math.floor(prevScore / 100);
    if (delta >= 25 || crossedHundred) {
      const heavyImpact = crossedHundred || delta >= 60;
      stage.triggerImpactJuice({
        x: fx?.x ?? 0,
        y: fx?.y ?? 0.3,
        z: fx?.z ?? 0,
        hitStopSec: heavyImpact ? 0.036 : 0,
        trauma: crossedHundred ? 0.24 : 0.14,
        chromatic: heavyImpact ? 0.42 : 0.18,
        shockwaveRadius: crossedHundred ? 7.2 : 5.0,
        debrisCount: heavyImpact ? 8 : 4,
      });
      gamepadController.triggerHapticPulse(heavyImpact ? 'heavy' : 'light');
      haptics.trigger(crossedHundred ? 'success' : 'light');
      if (crossedHundred) {
        gameFx.triggerImpact('milestone');
        const milestoneVal = Math.floor(nextScore / 100) * 100;
        stage.spawnFloatingText(`${milestoneVal} PTS!`, fx?.x ?? 0, (fx?.y ?? 1.3) + 0.55, fx?.z ?? 0, '#facc15', {
          scale: 1.25
        });
      } else if (delta >= 50) {
        gameFx.triggerImpact('combo');
      }
    }
  }, []);

  const applyStageBonusMultiplier = useCallback((points: number, skip?: boolean): number => {
    if (points <= 0 || skip) return points;
    const stage = ThreeStageController.getActiveStage();
    if (!stage) return points;
    const mult = stage.getEffectiveScoreMultiplier();
    if (mult <= 1.01) return points;
    return Math.max(points, Math.round(points * mult));
  }, []);

  const updateScore = useCallback((newScore: number, fx?: ScoreFxOptions) => {
    const prev = scoreRef.current;
    ctx.score.set(newScore);
    trigger3DScoreJuice(prev, newScore, fx);
  }, [ctx, trigger3DScoreJuice]);

  const addScore = useCallback((points: number, fx?: ScoreFxOptions) => {
    const prev = scoreRef.current;
    const boosted = applyStageBonusMultiplier(points, fx?.skipDifficultyMultiplier);
    ctx.score.add(boosted);
    trigger3DScoreJuice(prev, prev + boosted, fx);
  }, [ctx, applyStageBonusMultiplier, trigger3DScoreJuice]);

  const recordGraze = useCallback(
    (
      a: number = 0,
      b: number | string = 1.2,
      c: number = 0,
      d: number = 15,
      e?: number
    ) => {
      directorRef.current.recordGraze();
      const isLabelSignature = typeof b === 'string';
      const bonusPoints = isLabelSignature ? a : d;
      const x = isLabelSignature ? c : a;
      const y = isLabelSignature ? d : (typeof b === 'number' ? b : 1.2);
      const z = isLabelSignature ? (e ?? 0) : c;
      const customLabel = isLabelSignature ? b : undefined;

      const prev = scoreRef.current;
      const boosted = applyStageBonusMultiplier(bonusPoints);
      ctx.score.add(boosted);
      const stage = ThreeStageController.getActiveStage();
      if (stage) {
        stage.registerStyleAction(48, 8, customLabel ?? 'NEAR MISS GRAZE!');
        stage.kickFov(2.2);
        stage.triggerChromaticPulse(0.28);
        stage.spawnFloatingText(customLabel ?? `GRAZE +${boosted}`, x, y, z, '#38bdf8', { scale: 1.1 });
        stage.particles.burst(x, Math.max(0.3, y * 0.5), z, 8, 0x38bdf8, 5.2, 0.75, 4);
      }
      audioController.playSpatialSfx('combo', Math.max(-1, Math.min(1, x / 8)), 1.35);
      haptics.trigger('light');
      return prev + boosted;
    },
    [ctx, applyStageBonusMultiplier]
  );

  const incrementCombo = useCallback((basePoints = 0, fx?: ScoreFxOptions) => {
    const nextCombo = comboRef.current + 1;
    comboRef.current = nextCombo;
    setCombo(nextCombo);

    if (nextCombo > maxComboRef.current) {
      maxComboRef.current = nextCombo;
      setMaxCombo(nextCombo);
    }

    const mult = nextCombo >= 20 ? 5 : nextCombo >= 10 ? 3 : nextCombo >= 5 ? 2 : nextCombo >= 3 ? 1.5 : 1;
    const baseFinal = basePoints > 0 ? Math.max(1, Math.floor(basePoints * mult)) : 0;
    const finalPoints = baseFinal > 0 ? applyStageBonusMultiplier(baseFinal, fx?.skipDifficultyMultiplier) : 0;
    const prev = scoreRef.current;
    if (finalPoints > 0) {
      ctx.score.add(finalPoints);
    }

    audioController.playCombo(nextCombo);
    haptics.trigger(nextCombo >= 5 ? 'medium' : 'light');

    const label =
      fx?.text ??
      (nextCombo >= 3 ? `+${finalPoints} x${mult} COMBO!` : nextCombo === 2 ? `+${finalPoints} COMBO!` : `+${finalPoints}`);
    const color = fx?.color ?? (nextCombo >= 10 ? '#f472b6' : nextCombo >= 3 ? '#facc15' : '#38bdf8');
    const scale = fx?.scale ?? (nextCombo >= 5 ? 1.25 : nextCombo >= 2 ? 1.1 : 0.95);

    trigger3DScoreJuice(prev, prev + finalPoints, {
      ...fx,
      text: label,
      color,
      scale,
      styleAction: fx?.styleAction ?? (nextCombo >= 5 ? `COMBO FEVER x${nextCombo}!` : `COMBO x${nextCombo}`),
    });

    if (nextCombo >= 8) {
      audioController.syncIntensityFromGameplay(nextCombo, nextCombo >= 15);
    }
    if (nextCombo >= 3) {
      gameFx.triggerImpact('combo');
    }

    const comboExtendMs = Math.round(getResolvedHangarVisuals().modifiers.scoreMultiplierBonus * 5000);
    clearComboTimer();
    comboTimerRef.current = setTimeout(() => {
      comboRef.current = 0;
      setCombo(0);
      comboTimerRef.current = null;
    }, 3100 + comboExtendMs);

    return { combo: nextCombo, multiplier: mult, pointsAdded: finalPoints };
  }, [ctx, applyStageBonusMultiplier, trigger3DScoreJuice, clearComboTimer]);

  const setScore = useCallback((newScore: number, fx?: ScoreFxOptions) => {
    const prev = scoreRef.current;
    ctx.score.set(newScore);
    trigger3DScoreJuice(prev, newScore, fx);
  }, [ctx, trigger3DScoreJuice]);

  // Lifecycle transitions
  const pauseGame = useCallback(() => {
    ctx.lifecycle.pauseGame();
  }, [ctx]);

  const resumeGame = useCallback(() => {
    ctx.lifecycle.resumeGame();
  }, [ctx]);

  const togglePause = useCallback(() => {
    ctx.lifecycle.togglePause();
  }, [ctx]);

  const triggerGameOver = useCallback((finalScore?: number) => {
    clearComboTimer();
    inputBufferRef.current.clear();
    coyoteTimerRef.current.clear();
    const stage = ThreeStageController.getActiveStage();
    if (stage) {
      stage.triggerFinisherSlowMo(0, 0.5, 0, 0xf43f5e);
    }
    gameFx.triggerImpact('damage');
    gamepadController.triggerHapticPulse('heavy');
    haptics.trigger('error');
    ctx.lifecycle.triggerGameOver(finalScore);
  }, [ctx, clearComboTimer]);

  // Auto-pause when tab is inactive / hidden
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        const state = (gameStateRef.current as string)?.toLowerCase();
        if (state === 'playing') {
          pauseGame();
        }
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    }
  }, [pauseGame]);

  const triggerRestart = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    clearComboTimer();
    inputBufferRef.current.clear();
    coyoteTimerRef.current.clear();
    directorRef.current.reset();
    ThreeStageController.getActiveStage()?.resetStyleRank();
    comboRef.current = 0;
    maxComboRef.current = 0;
    setCombo(0);
    setMaxCombo(0);
    setScore(0);
    scoreRef.current = 0;
    ctx.lifecycle.triggerRestart();
  }, [ctx, setScore, clearComboTimer]);

  const setGameState = useCallback((state: GameEngineState) => {
    ctx.lifecycle.setState(state as any);
  }, [ctx]);

  const startWithCountdown = useCallback((onCountdownEnd?: () => void) => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    clearComboTimer();
    inputBufferRef.current.clear();
    coyoteTimerRef.current.clear();
    directorRef.current.reset();
    ThreeStageController.getActiveStage()?.resetStyleRank();
    comboRef.current = 0;
    maxComboRef.current = 0;
    setCombo(0);
    setMaxCombo(0);
    setScore(0);
    scoreRef.current = 0;
    setCountdown(3);
    ctx.lifecycle.startWithCountdown(onCountdownEnd, (count) => {
      setCountdown(count);
    });
  }, [ctx, setScore, clearComboTimer]);

  // Viewport / canvas helper with DPR capping & deterministic transformation
  const setupCanvasContext = useCallback((canvas: HTMLCanvasElement | null, width?: number, height?: number) => {
    if (!canvas) return null;
    const w = width ?? (canvas.clientWidth || 800);
    const h = height ?? (canvas.clientHeight || 600);
    return ctx.viewport.setupCanvas(canvas, w, h, maxDpr);
  }, [ctx, maxDpr]);

  const subscribeActiveSkill = useCallback((handler: (event: ActiveSkillTriggerEvent) => void) => {
    return activeSkillBus.subscribe(handler);
  }, []);

  const triggerActiveSkill = useCallback((): boolean => {
    const stage = ThreeStageController.getActiveStage();
    if (!stage) return false;
    return stage.activateOverdrive();
  }, []);

  const hangarVisuals = useMemo(() => getResolvedHangarVisuals(), [gameId]);

  return {
    gameState,
    setGameState,
    gameStateRef,
    countdown,
    score,
    setScore,
    updateScore,
    addScore,
    combo,
    maxCombo,
    comboMultiplier,
    comboRef,
    maxComboRef,
    incrementCombo,
    breakCombo,
    inputBuffer: inputBufferRef.current,
    coyoteTimer: coyoteTimerRef.current,
    director: directorRef.current,
    bufferAction,
    consumeBuffered,
    refreshCoyote,
    consumeCoyote,
    isCoyoteActive,
    getAdaptivePace,
    recordGraze,
    recordMistake,
    spawnFloatingText,
    triggerHitFlash,
    subscribeActiveSkill,
    triggerActiveSkill,
    hangarVisuals,
    pauseGame,
    resumeGame,
    togglePause,
    triggerGameOver,
    triggerRestart,
    startWithCountdown,
    startsWithCountdown: startWithCountdown,
    startLoop,
    stopLoop,
    scoreRef,
    gameLoopRef: animFrameRef,
    setupCanvasContext,
    perfSettings,
    ctx
  };
}

