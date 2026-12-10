import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController } from '../../sdk/audioController';
import { ObjectPool } from '../../sdk/objectPool';
import { useGameEngine } from '../../hooks/useGameEngine';
import { inputManager } from '../../services/inputService';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D,
  buildStarfighter3D
} from '../../utils/threeStage';
import { sweptCircleHit2D, checkNearMissGraze } from '../../utils/gameLogic3D';
import { Waves, Zap } from 'lucide-react';

interface SineGate3D {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  isHazard: boolean;
  passed: boolean;
  grazed: boolean;
}

export default function SineRiderGame({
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
    director
  } = useGameEngine({
    gameId: 'sine-rider',
    onGameOver,
    onScoreUpdate
  });

  const [freqLabel, setFreqLabel] = useState('1.0 Hz');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const riderRef = useRef({
    phase: 0,
    freq: 2.6,
    amp: 2.3,
    y: 3.0,
    boosting: false,
    speed: 9.5,
    spawnTimer: 0.4,
    phaseShieldTimer: 0
  });

  const ringPoolRef = useRef<ObjectPool<SineGate3D> | null>(null);
  const hazardPoolRef = useRef<ObjectPool<SineGate3D> | null>(null);

  const handleStart = useCallback(() => {
    ringPoolRef.current?.releaseAll();
    hazardPoolRef.current?.releaseAll();
    riderRef.current = {
      phase: 0,
      freq: 2.6,
      amp: 2.3,
      y: 3.0,
      boosting: false,
      speed: 9.5,
      spawnTimer: 0.4,
      phaseShieldTimer: 0
    };
    setFreqLabel('1.0 Hz');
    stageRef.current?.resetStyleRank();
    startWithCountdown();
  }, [startWithCountdown]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        riderRef.current.boosting = true;
        setFreqLabel('2.2 Hz');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        riderRef.current.boosting = false;
        setFreqLabel('1.0 Hz');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY' || action === 'UP') {
          riderRef.current.boosting = true;
          setFreqLabel('2.2 Hz');
        }
      },
      onActionUp: (action) => {
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY' || action === 'UP') {
          riderRef.current.boosting = false;
          setFreqLabel('1.0 Hz');
        }
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      unsub();
    };
  }, []);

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
        backgroundColor: 0x040b14,
        fogColor: 0x040b14,
        fogDensity: 0.018,
        initialPreset: 'chase',
        gridPrimaryColor: '#06b6d4',
        gridSecondaryColor: '#071322',
        cameraPresets: {
          chase: { position: [-1.5, 3.8, 11.2], lookAt: [1.5, 3.0, 0], fov: 50 },
          isometric: { position: [-6.5, 6.2, 9.8], lookAt: [1.5, 3.0, 0], fov: 46 },
          diorama: { position: [0, 3.5, 13.5], lookAt: [0, 3.0, 0], fov: 45 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    const glider = buildStarfighter3D(0x06b6d4, 0x22d3ee, stage.isSoftwareGl);
    glider.group.rotation.y = Math.PI / 2; // Face +X
    glider.group.position.set(-3.2, 3.0, 0);
    stage.scene.add(glider.group);

    // 3D Sine Wave Trail Ribbon Spheres + Future Trajectory Forecast Dots
    const trailCount = 28;
    const trailGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const trailMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const trailInstanced = new THREE.InstancedMesh(trailGeo, trailMat, trailCount);
    trailInstanced.frustumCulled = false;
    stage.scene.add(trailInstanced);
    const trailHistory: number[] = Array(trailCount).fill(3.0);
    const dummyMat = new THREE.Matrix4();

    const forecastCount = 18;
    const forecastInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.085, 8, 8),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.48
      }),
      forecastCount
    );
    forecastInst.frustumCulled = false;
    stage.scene.add(forecastInst);

    const ringGeo = new THREE.TorusGeometry(0.78, 0.09, 12, 26);
    ringGeo.rotateY(Math.PI / 2);
    const ringMat = new THREE.MeshPhysicalMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.9,
      metalness: 0.45,
      roughness: 0.14,
      clearcoat: 1.0
    });

    const hazardGeo = new THREE.OctahedronGeometry(0.62, 0);
    const hazardMat = new THREE.MeshPhysicalMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.9,
      metalness: 0.55,
      roughness: 0.18,
      clearcoat: 0.9
    });

    const createGatePool = (isHazard: boolean, prewarm: number) =>
      new ObjectPool<SineGate3D>(
        () => {
          const mesh = new THREE.Mesh(isHazard ? hazardGeo : ringGeo, isHazard ? hazardMat : ringMat);
          mesh.visible = false;
          stage.scene.add(mesh);
          return { mesh, x: 11, y: 3.2, isHazard, passed: false, grazed: false };
        },
        (g) => {
          g.mesh.visible = false;
          g.passed = false;
          g.grazed = false;
        },
        prewarm
      );

    const ringPool = createGatePool(false, 10);
    const hazardPool = createGatePool(true, 10);
    ringPoolRef.current = ringPool;
    hazardPoolRef.current = hazardPool;

    stage.setOverdriveHandler(() => {
      if (gameStateRef.current !== 'playing') return;
      riderRef.current.phaseShieldTimer = 4.5;
      let cleared = 0;
      const activeHazards = hazardPool.getActiveItems();
      for (let i = activeHazards.length - 1; i >= 0; i--) {
        const h = activeHazards[i];
        stage.particles.burst(h.x, h.y, 0, 18, 0x22d3ee, 8.5);
        stage.debris.spawn(h.x, h.y, 0, 8, 0xef4444, 7.5);
        hazardPool.release(i);
        cleared++;
      }
      const bonus = 140 + cleared * 35;
      addScore(bonus);
      stage.spawnFloatingText(`HARMONIC PHASE +${bonus}!`, -2.5, riderRef.current.y + 1.0, 0, '#22d3ee', { scale: 1.35 });
    });

    stage.startLoop((dt) => {
      if (gameStateRef.current !== 'playing') return;

      const r = riderRef.current;
      director.step(dt);
      if (r.phaseShieldTimer > 0) r.phaseShieldTimer = Math.max(0, r.phaseShieldTimer - dt);

      const targetFreq = r.boosting ? 5.6 : 2.6;
      r.freq = THREE.MathUtils.damp(r.freq, targetFreq, 12, dt);
      r.phase += r.freq * dt;
      const prevY = r.y;
      r.y = 3.2 + Math.sin(r.phase) * r.amp;
      const dy = (r.y - prevY) / Math.max(0.001, dt);

      glider.group.position.set(-3.2, r.y, 0);
      glider.group.rotation.x = THREE.MathUtils.clamp(-dy * 0.06, -0.6, 0.6);
      stage.setCameraBank(THREE.MathUtils.clamp(dy * 0.014, -0.1, 0.1));
      stage.setCameraSpeedBoost(r.boosting ? 0.45 : 0.1);

      // Update 3D wave trail
      trailHistory.pop();
      trailHistory.unshift(r.y);
      for (let i = 0; i < trailCount; i++) {
        const s = 1 - i / trailCount;
        dummyMat.makeScale(s, s, s);
        dummyMat.setPosition(-3.2 - i * 0.28, trailHistory[i], 0);
        trailInstanced.setMatrixAt(i, dummyMat);
      }
      trailInstanced.instanceMatrix.needsUpdate = true;

      // Update 3D Predictive Sine Curve Ahead of Glider
      for (let f = 0; f < forecastCount; f++) {
        const futureDt = (f + 1) * 0.085;
        const futureX = -3.2 + futureDt * r.speed;
        const futureY = 3.2 + Math.sin(r.phase + r.freq * futureDt) * r.amp;
        const fs = Math.max(0.35, 1 - f / forecastCount);
        dummyMat.makeScale(fs, fs, fs);
        dummyMat.setPosition(futureX, futureY, 0);
        forecastInst.setMatrixAt(f, dummyMat);
      }
      forecastInst.instanceMatrix.needsUpdate = true;

      r.spawnTimer -= dt;
      if (r.spawnTimer <= 0) {
        r.spawnTimer = Math.max(0.56, 0.82 * director.getSpawnIntervalScale());
        const isHazard = Math.random() < 0.40;
        const g = (isHazard ? hazardPool : ringPool).acquire();
        const gy = 3.2 + (Math.random() - 0.5) * 4.2;
        g.x = 11;
        g.y = gy;
        g.passed = false;
        g.grazed = false;
        g.mesh.position.set(11, gy, 0);
        g.mesh.visible = true;
      }

      const activeSpeed = r.speed * (0.94 + (director.getPaceMultiplier() - 0.94) * 0.45);
      for (const pool of [ringPool, hazardPool]) {
        const activeList = pool.getActiveItems();
        for (let i = activeList.length - 1; i >= 0; i--) {
          const g = activeList[i];
          const prevX = g.x;
          g.x -= activeSpeed * dt;
          g.mesh.position.x = g.x;
          if (g.isHazard) g.mesh.rotation.y += dt * 4;

          if (!g.passed) {
            if (g.isHazard) {
              const hit = sweptCircleHit2D(prevX, g.y, g.x, g.y, -3.2, r.y, 0.68);
              if (hit) {
                if (r.phaseShieldTimer > 0) {
                  g.passed = true;
                  pool.release(i);
                  addScore(40);
                  stage.particles.burst(-3.2, r.y, 0, 18, 0x22d3ee, 8);
                  stage.spawnFloatingText('PHASED +40', -3.2, r.y + 0.7, 0, '#22d3ee', { scale: 1.05 });
                  continue;
                }
                stage.particles.burst(-3.2, r.y, 0, 34, 0xef4444, 9.5);
                stage.triggerImpactJuice({
                  x: -3.2,
                  y: r.y,
                  z: 0,
                  colorHex: 0xef4444,
                  hitStopSec: 0.055,
                  trauma: 0.75,
                  chromatic: 0.85,
                  shockwaveRadius: 4.5,
                  debrisCount: 16
                });
                stage.spawnFloatingText('CRASH!', -3.2, r.y + 0.7, 0, '#ef4444', { scale: 1.3 });
                audioController.playGameOver();
                triggerGameOver(scoreRef.current);
                return;
              } else if (!g.grazed && checkNearMissGraze(-3.2, r.y, g.x, g.y, 0.68, 0.72).grazed) {
                g.grazed = true;
                director.recordGraze();
                const snap = stage.registerStyleAction(60, 12, 'WAVE GRAZE');
                const pts = Math.round(20 * snap.multiplier);
                addScore(pts);
                stage.spawnFloatingText(`GRAZE +${pts}`, -3.2, r.y + 0.85, 0, '#facc15', { scale: 0.95 });
                audioController.playSpatialSfx('combo', -0.4, 1.25);
              }
            } else {
              // Generous ring capture magnet
              if (sweptCircleHit2D(prevX, g.y, g.x, g.y, -3.2, r.y, 1.08)) {
                g.passed = true;
                pool.release(i);
                const snap = stage.registerStyleAction(85, 16, 'WAVE SYNC');
                const pts = Math.round(25 * snap.multiplier);
                addScore(pts);
                audioController.playSpatialSfx('score', -0.4, 1.08);
                stage.particles.burst(-3.2, r.y, 0, 18, 0x22d3ee, 7);
                stage.triggerShockwave(-3.2, r.y, 0, 0x22d3ee, 2.4, 0.34);
                stage.spawnFloatingText(`+${pts} WAVE!`, -3.2, r.y + 0.7, 0, '#22d3ee', { scale: 1.1 });
                continue;
              }
            }
          }

          if (g.x < -10) {
            pool.release(i);
          }
        }
      }
    });

    return () => {
      ringPool.releaseAll();
      hazardPool.releaseAll();
      ringPoolRef.current = null;
      hazardPoolRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, director, scoreRef, triggerGameOver]);

  return (
    <div
      className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-cyan-500/20 touch-none"
      onPointerDown={() => {
        riderRef.current.boosting = true;
        setFreqLabel('2.2 Hz');
      }}
      onPointerUp={() => {
        riderRef.current.boosting = false;
        setFreqLabel('1.0 Hz');
      }}
      onPointerCancel={() => {
        riderRef.current.boosting = false;
        setFreqLabel('1.0 Hz');
      }}
    >
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-pointer" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-cyan-400">
            <Waves className="w-3.5 h-3.5" /> FREKUENSI: {freqLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-cyan-400" /> Tahan Space / Klik untuk Mempercepat Gelombang Sinus 3D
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
        title="Sine Rider 3D"
        description="Kendalikan frekuensi gelombang sinus pesawat 3D untuk menembus cincin neon dan menghindari ranjau merah!"
        themeColor="cyan"
      />
    </div>
  );
}
