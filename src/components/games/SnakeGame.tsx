import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController } from '../../sdk/audioController';
import { useGameEngine } from '../../hooks/useGameEngine';
import { inputManager } from '../../services/inputService';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D,
  triggerMeshHitFlash,
  MotionRibbonPool3D
} from '../../utils/threeStage';
import {
  buildContactShadowPlane3D,
  buildPowerUpOrb3D,
  animatePowerUpOrb3D,
  createRoundedBoxGeometry,
  buildStudioArenaFrame3D
} from '../../utils/proceduralModels3D';
import { gameFx } from '../../utils/gameFx';
import { Zap, Sparkles } from 'lucide-react';

const GRID_HALF = 7; // -7 to +7 (15x15 3D arena)

interface GridCoord {
  x: number;
  z: number;
}

export default function SnakeGame({
  onGameOver,
  onScoreUpdate,
  highScore
}: GameComponentProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<ThreeStageController | null>(null);

  const {
    gameState,
    score,
    addScore,
    startWithCountdown,
    countdown,
    triggerGameOver,
    scoreRef,
    inputBuffer
  } = useGameEngine({
    gameId: 'snake',
    onGameOver,
    onScoreUpdate
  });

  const [snakeLen, setSnakeLen] = useState(3);
  const [turboActive, setTurboActive] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('isometric');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const snakeStateRef = useRef({
    segments: [
      { x: 0, z: 0 },
      { x: 0, z: 1 },
      { x: 0, z: 2 }
    ] as GridCoord[],
    dir: { x: 0, z: -1 },
    nextDir: { x: 0, z: -1 },
    apple: { x: 3, z: -3 },
    goldenOrb: null as GridCoord | null,
    stepTimer: 0,
    stepInterval: 0.145,
    turboTimer: 0
  });

  const resetSnakeRef = useRef<() => void>(() => {});
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleStart = useCallback(() => {
    resetSnakeRef.current();
    setSnakeLen(3);
    setTurboActive(false);
    stageRef.current?.resetStyleRank();
    startWithCountdown();
  }, [startWithCountdown]);

  const setDirection = useCallback((dx: number, dz: number) => {
    const dirName = dx === 1 ? 'RIGHT' : dx === -1 ? 'LEFT' : dz === 1 ? 'DOWN' : 'UP';
    const cur = snakeStateRef.current.dir;
    const curName = cur.x === 1 ? 'RIGHT' : cur.x === -1 ? 'LEFT' : cur.z === 1 ? 'DOWN' : 'UP';
    inputBuffer.enqueueDirection(dirName, curName, 2);
  }, [inputBuffer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowup' || k === 'w') setDirection(0, -1);
      else if (k === 'arrowdown' || k === 's') setDirection(0, 1);
      else if (k === 'arrowleft' || k === 'a') setDirection(-1, 0);
      else if (k === 'arrowright' || k === 'd') setDirection(1, 0);
    };
    window.addEventListener('keydown', onKeyDown);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'UP') setDirection(0, -1);
        if (action === 'DOWN') setDirection(0, 1);
        if (action === 'LEFT') setDirection(-1, 0);
        if (action === 'RIGHT') setDirection(1, 0);
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsub();
    };
  }, [setDirection]);

  const handleSelectPreset = useCallback((preset: CameraPreset3D) => {
    setCameraPreset(preset);
    stageRef.current?.setCameraPreset(preset);
  }, []);

  const handleCycleQuality = useCallback(() => {
    setQuality((prev) => {
      const next: QualityLevel3D =
        prev === 'ultra' ? 'balanced' : prev === 'balanced' ? 'performance' : 'ultra';
      stageRef.current?.setQualityLevel(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let stage: ThreeStageController;
    try {
      stage = new ThreeStageController({
        container,
        backgroundColor: 0x0b0f18,
        fogColor: 0x0b0f18,
        fogDensity: 0.013,
        initialPreset: 'isometric',
        gridPrimaryColor: '#34d399',
        gridSecondaryColor: '#111622',
        cameraPresets: {
          isometric: { position: [10.8, 14.2, 10.8], lookAt: [0, 0.25, 0], fov: 44 },
          chase: { position: [0, 9.8, 13.8], lookAt: [0, 0.25, -1], fov: 48 },
          diorama: { position: [0, 19.2, 1.5], lookAt: [0, 0, 0], fov: 44 }
        }
      });
    } catch (err) {
      console.error('[SnakeGame] ThreeStageController init failed:', err);
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Architectural Dark Studio Perimeter Frame (beveled curbs + corner bollards + subtle guide)
    const span = (GRID_HALF + 0.65) * 2;
    const arenaFrame = buildStudioArenaFrame3D(span, span, 0x34d399, 0.52, 0.42);
    stage.scene.add(arenaFrame);

    // Sculpted Multi-Part 3D Snake Head (Chamfered Clearcoat Carapace + Visor Ridge + Luminous Eyes)
    const headGroup = new THREE.Group();
    const headMat = new THREE.MeshPhysicalMaterial({
      color: 0x10b981,
      metalness: 0.32,
      roughness: 0.22,
      clearcoat: 0.92,
      clearcoatRoughness: 0.1
    });
    const crestMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.72,
      roughness: 0.48
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.8
    });
    const headBox = new THREE.Mesh(createRoundedBoxGeometry(0.86, 0.64, 0.94, 3, 0.22), headMat);
    headBox.position.y = 0.34;
    headBox.castShadow = true;
    const crest = new THREE.Mesh(createRoundedBoxGeometry(0.42, 0.12, 0.62, 2, 0.04), crestMat);
    crest.position.set(0, 0.66, 0.06);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), eyeMat);
    eyeL.position.set(-0.24, 0.48, -0.38);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.24;
    headGroup.add(buildContactShadowPlane3D(1.05, 1.05, 0.45), headBox, crest, eyeL, eyeR);
    stage.scene.add(headGroup);

    // Smooth Rounded Instanced Body Segments
    const maxSegments = 225;
    const segGeo = createRoundedBoxGeometry(0.76, 0.56, 0.76, 3, 0.22);
    const segMat = new THREE.MeshPhysicalMaterial({
      color: 0x34d399,
      metalness: 0.28,
      roughness: 0.34,
      clearcoat: 0.55
    });
    const bodyInstanced = new THREE.InstancedMesh(segGeo, segMat, maxSegments);
    bodyInstanced.frustumCulled = false;
    stage.scene.add(bodyInstanced);

    // AA Cyber Snake Energy Ribbon Trail
    const snakeRibbon = new MotionRibbonPool3D(stage.scene, {
      segments: stage.isSoftwareGl ? 10 : 18,
      radius: 0.22,
      decayRate: 3.4,
      color: 0x22c55e,
    });

    // 3D Composite PBR Energy Apple Orb
    const appleGroup = buildPowerUpOrb3D('overdrive', 0.92).group;
    stage.scene.add(appleGroup);

    const dummyMat = new THREE.Matrix4();

    const pickFreeCoord = (segments: GridCoord[]): GridCoord => {
      for (let tries = 0; tries < 80; tries++) {
        const cx = Math.floor(Math.random() * (GRID_HALF * 2 + 1)) - GRID_HALF;
        const cz = Math.floor(Math.random() * (GRID_HALF * 2 + 1)) - GRID_HALF;
        if (!segments.some((s) => s.x === cx && s.z === cz)) {
          return { x: cx, z: cz };
        }
      }
      return { x: 0, z: -4 };
    };

    const syncMeshes = () => {
      const st = snakeStateRef.current;
      const head = st.segments[0];
      headGroup.position.set(head.x, 0, head.z);
      headGroup.rotation.y = Math.atan2(-st.dir.x, -st.dir.z);

      for (let i = 0; i < maxSegments; i++) {
        if (i > 0 && i < st.segments.length) {
          const seg = st.segments[i];
          const s = Math.max(0.55, 1 - i * 0.012);
          dummyMat.makeScale(s, s, s);
          dummyMat.setPosition(seg.x, 0.28 * s, seg.z);
          bodyInstanced.setMatrixAt(i, dummyMat);
        } else {
          dummyMat.makeScale(0, 0, 0);
          dummyMat.setPosition(0, -999, 0);
          bodyInstanced.setMatrixAt(i, dummyMat);
        }
      }
      bodyInstanced.instanceMatrix.needsUpdate = true;

      appleGroup.position.set(st.apple.x, 0, st.apple.z);
    };

    resetSnakeRef.current = () => {
      snakeStateRef.current = {
        segments: [
          { x: 0, z: 0 },
          { x: 0, z: 1 },
          { x: 0, z: 2 }
        ],
        dir: { x: 0, z: -1 },
        nextDir: { x: 0, z: -1 },
        apple: { x: 3, z: -3 },
        goldenOrb: null,
        stepTimer: 0,
        stepInterval: 0.145,
        turboTimer: 0
      };
      syncMeshes();
    };
    resetSnakeRef.current();

    // Register AA Overdrive Ultimate: Hyper Turbo + Tail Trim Breathing Room
    stage.setOverdriveHandler(() => {
      const st = snakeStateRef.current;
      st.turboTimer = 7.0;
      setTurboActive(true);
      if (st.segments.length > 5) {
        st.segments.splice(-2, 2);
        setSnakeLen(st.segments.length);
      }
      addScore(160);
      const hd = st.segments[0];
      stage.debris.spawn(hd.x, 0.5, hd.z, 16, 0xfacc15, 8.5);
      stage.spawnFloatingText('HYPER TURBO +160!', hd.x, 1.9, hd.z, '#fde047', { scale: 1.35 });
      syncMeshes();
    });

    stage.startLoop((dt, elapsed) => {
      if (dt <= 0) return;
      animatePowerUpOrb3D(appleGroup, elapsed, 0.52);
      snakeRibbon.update(dt);

      if (gameStateRef.current !== 'playing') return;

      const st = snakeStateRef.current;
      if (st.turboTimer > 0) {
        st.turboTimer -= dt;
        if (st.turboTimer <= 0) setTurboActive(false);
      }

      const interval = st.turboTimer > 0 ? st.stepInterval * 0.72 : st.stepInterval;
      st.stepTimer += dt;
      if (st.stepTimer < interval) return;
      st.stepTimer -= interval;

      // Consume next safe FIFO direction from input queue (zero rapid double-tap suicide!)
      const queued = inputBuffer.dequeueDirection();
      if (queued === 'UP') st.dir = { x: 0, z: -1 };
      else if (queued === 'DOWN') st.dir = { x: 0, z: 1 };
      else if (queued === 'LEFT') st.dir = { x: -1, z: 0 };
      else if (queued === 'RIGHT') st.dir = { x: 1, z: 0 };

      const newHead: GridCoord = {
        x: st.segments[0].x + st.dir.x,
        z: st.segments[0].z + st.dir.z
      };

      // Fair collision check: tail tip moves away this tick unless eating apple!
      const willEat = newHead.x === st.apple.x && newHead.z === st.apple.z;
      const bodyToCheck = willEat ? st.segments : st.segments.slice(0, -1);
      const hitWall = Math.abs(newHead.x) > GRID_HALF || Math.abs(newHead.z) > GRID_HALF;
      const hitSelf = bodyToCheck.some((s) => s.x === newHead.x && s.z === newHead.z);
      if (hitWall || hitSelf) {
        stage.triggerFinisherSlowMo(st.segments[0].x, 0.55, st.segments[0].z, 0xef4444);
        stage.spawnFloatingText('CRASH!', st.segments[0].x, 1.35, st.segments[0].z, '#ef4444', { scale: 1.35 });
        gameFx.triggerImpact('damage');
        audioController.playSpatialSfx('explosion', st.segments[0].x / GRID_HALF, 0.85);
        audioController.playGameOver();
        triggerGameOver(scoreRef.current);
        return;
      }

      st.segments.unshift(newHead);
      snakeRibbon.setColor(st.turboTimer > 0 ? 0xfacc15 : 0x22c55e);
      snakeRibbon.pushPoint(newHead.x, 0.35, newHead.z);

      if (newHead.x === st.apple.x && newHead.z === st.apple.z) {
        const isTurbo = st.turboTimer > 0;
        const styleSnap = stage.registerStyleAction(
          isTurbo ? 115 : 75,
          isTurbo ? 18 : 13,
          isTurbo ? 'TURBO FEAST!' : 'ENERGY APPLE'
        );
        const earned = Math.round((isTurbo ? 30 : 15) * styleSnap.multiplier);
        addScore(earned);
        setSnakeLen(st.segments.length);
        st.stepInterval = Math.max(0.085, st.stepInterval * 0.985);
        triggerMeshHitFlash(headGroup, 0.1, isTurbo ? 0xfacc15 : 0x22c55e);
        stage.particles.burst(newHead.x, 0.6, newHead.z, 22, isTurbo ? 0xfacc15 : 0x22c55e, 7);
        stage.triggerImpactJuice({
          x: newHead.x,
          y: 0.45,
          z: newHead.z,
          colorHex: isTurbo ? 0xfacc15 : 0x22c55e,
          hitStopSec: isTurbo ? 0.032 : 0,
          trauma: 0.22,
          chromatic: isTurbo ? 0.45 : 0.22,
          shockwaveRadius: 3.4,
          debrisCount: 10,
        });
        stage.spawnFloatingText(
          isTurbo ? `TURBO +${earned}!` : `+${earned}`,
          newHead.x,
          1.25,
          newHead.z,
          isTurbo ? '#facc15' : '#22c55e',
          { scale: isTurbo ? 1.15 : 0.95 }
        );
        audioController.playSpatialSfx(isTurbo ? 'combo' : 'score', newHead.x / GRID_HALF, isTurbo ? 1.2 : 1.05);
        if (st.segments.length % 5 === 0) {
          st.turboTimer = 5.0;
          setTurboActive(true);
          stage.kickFov(4);
          stage.spawnFloatingText('TURBO MODE!', newHead.x, 1.9, newHead.z, '#38bdf8', { scale: 1.3 });
          gameFx.triggerImpact('powerup');
          audioController.playSpatialSfx('powerup', newHead.x / GRID_HALF, 1.2);
        }
        st.apple = pickFreeCoord(st.segments);
      } else {
        st.segments.pop();
      }

      stage.setFollowTarget(newHead.x, 0, newHead.z, 0.25);
      syncMeshes();
    });

    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, inputBuffer, scoreRef, triggerGameOver]);

  return (
    <div
      className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-emerald-500/20 touch-none"
      onPointerDown={(e) => {
        swipeStartRef.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        if (!swipeStartRef.current || gameStateRef.current !== 'playing') {
          swipeStartRef.current = null;
          return;
        }
        const dx = e.clientX - swipeStartRef.current.x;
        const dy = e.clientY - swipeStartRef.current.y;
        swipeStartRef.current = null;
        if (Math.hypot(dx, dy) < 20) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          setDirection(dx > 0 ? 1 : -1, 0);
        } else {
          setDirection(0, dy > 0 ? 1 : -1);
        }
      }}
    >
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="font-semibold text-emerald-400">PANJANG: {snakeLen}</span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
        </div>

        {turboActive && (
          <div className="flex items-center gap-1 rounded-xl border border-amber-500/30 bg-slate-950/85 px-3 py-2 text-xs font-semibold text-amber-400">
            <Sparkles className="w-3.5 h-3.5" /> TURBO 2X SKOR
          </div>
        )}
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-emerald-400" /> WASD / Panah: Kemudikan Ular Siber 3D
          </span>
        }
      />

      <GameOverlay
        gameState={gameState}
        score={score}
        highScore={highScore}
        countdown={countdown}
        onStart={handleStart}
        onRestart={handleStart}
        title="Pixel Snake 3D"
        description="Arahkan ular mekanik 3D di atas papan sirkuit neon, santap apel energi 3D, dan aktifkan mode Turbo!"
        themeColor="emerald"
      />
    </div>
  );
}
