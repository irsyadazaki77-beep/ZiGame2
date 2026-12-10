import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController, ObjectPool } from '../../sdk';
import { useGameEngine } from '../../hooks/useGameEngine';
import { inputManager } from '../../services/inputService';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D,
  createHoloLabelSprite3D,
  dampValue,
  createRoundedBoxGeometry
} from '../../utils/threeStage';
import { Coins, Sparkles, Zap } from 'lucide-react';

interface PlinkoBall3D {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
}

const MULTIPLIERS = [2, 5, 10, 5, 2];

export default function PlinkoNeoGame({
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
    scoreRef
  } = useGameEngine({
    gameId: 'plinko-neo',
    onGameOver,
    onScoreUpdate
  });

  const [ballsLeft, setBallsLeft] = useState(12);
  const [lastMulti, setLastMulti] = useState<number | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const plinkoRef = useRef({
    ballsRemaining: 12,
    dropperX: 0
  });

  const activeBallsRef = useRef<PlinkoBall3D[]>([]);
  const spawnBallFnRef = useRef<(xOffset?: number) => void>(() => {});
  const releaseBallsRef = useRef<() => void>(() => {});

  const dropBall = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    if (plinkoRef.current.ballsRemaining <= 0) return;
    plinkoRef.current.ballsRemaining -= 1;
    setBallsLeft(plinkoRef.current.ballsRemaining);
    spawnBallFnRef.current();
    audioController.playClick();
  }, []);

  const handleStart = useCallback(() => {
    releaseBallsRef.current();
    activeBallsRef.current = [];
    plinkoRef.current = {
      ballsRemaining: 12,
      dropperX: 0
    };
    setBallsLeft(12);
    setLastMulti(null);
    stageRef.current?.resetStyleRank();
    startWithCountdown();
  }, [startWithCountdown]);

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
    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY' || action === 'DOWN') {
          dropBall();
        }
      }
    });
    return () => unsub();
  }, [dropBall]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let stage: ThreeStageController;
    try {
      stage = new ThreeStageController({
        container,
        backgroundColor: 0x0b0814,
        fogColor: 0x0b0814,
        fogDensity: 0.015,
        initialPreset: 'chase',
        gridPrimaryColor: '#f59e0b',
        gridSecondaryColor: '#140e22',
        cameraPresets: {
          chase: { position: [0, 9.8, 10.5], lookAt: [0, 0.2, 0.5], fov: 48 },
          isometric: { position: [8.5, 11.5, 8.5], lookAt: [0, 0.2, 0], fov: 45 },
          diorama: { position: [0, 15.2, 1.5], lookAt: [0, 0, 0], fov: 46 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Side Bumper Rails & Backboard Deck
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 0.75
    });
    const wallL = new THREE.Mesh(
      createRoundedBoxGeometry(0.24, 0.55, 11.8, 0.08, 2),
      railMat
    );
    wallL.position.set(-4.55, 0.275, -0.3);
    const wallR = wallL.clone();
    wallR.position.x = 4.55;
    stage.scene.add(wallL, wallR);

    const pegGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.58, 14);
    const pegMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.2,
      metalness: 0.88,
      roughness: 0.18,
      clearcoat: 0.9
    });
    const pegs: { x: number; z: number; mesh: THREE.Mesh; scale: number }[] = [];

    for (let row = 0; row < 6; row++) {
      const cols = row % 2 === 0 ? 5 : 6;
      const z = -4.2 + row * 1.45;
      for (let c = 0; c < cols; c++) {
        const x = (c - (cols - 1) / 2) * 1.45;
        const peg = new THREE.Mesh(pegGeo, pegMat);
        peg.position.set(x, 0.29, z);
        peg.castShadow = true;
        stage.scene.add(peg);
        pegs.push({ x, z, mesh: peg, scale: 1 });
      }
    }

    const pocketColors = [0x38bdf8, 0xa855f7, 0xf59e0b, 0xa855f7, 0x38bdf8];
    const pocketHexStr = ['#38bdf8', '#a855f7', '#f59e0b', '#a855f7', '#38bdf8'];
    for (let i = 0; i < 5; i++) {
      const px = (i - 2) * 1.65;
      const pocket = new THREE.Mesh(
        createRoundedBoxGeometry(1.42, 0.38, 0.9, 0.1, 2),
        new THREE.MeshStandardMaterial({
          color: pocketColors[i],
          emissive: pocketColors[i],
          emissiveIntensity: 0.65
        })
      );
      pocket.position.set(px, 0.19, 5.2);
      stage.scene.add(pocket);

      const badge = createHoloLabelSprite3D(`${MULTIPLIERS[i]}X`, {
        borderColor: pocketHexStr[i],
        textColor: MULTIPLIERS[i] >= 10 ? '#facc15' : '#f8fafc',
        scaleX: 1.35,
        scaleY: 0.48
      });
      badge.position.set(px, 0.85, 5.2);
      stage.scene.add(badge);
    }

    const ballGeo = new THREE.SphereGeometry(0.32, 16, 16);
    const ballMat = new THREE.MeshPhysicalMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.65,
      metalness: 0.75,
      roughness: 0.15,
      clearcoat: 1.0
    });

    const ballPool = new ObjectPool<PlinkoBall3D>(
      () => {
        const mesh = new THREE.Mesh(ballGeo, ballMat);
        mesh.castShadow = true;
        mesh.visible = false;
        stage.scene.add(mesh);
        return { mesh, x: 0, z: -5.8, vx: 0, vz: 0 };
      },
      (b) => {
        b.mesh.visible = false;
        b.mesh.position.set(0, -99, 0);
        b.vx = 0;
        b.vz = 0;
      },
      16
    );

    releaseBallsRef.current = () => {
      ballPool.releaseAll();
    };

    spawnBallFnRef.current = () => {
      const b = ballPool.acquire();
      const startX = (Math.random() - 0.5) * 2.2;
      b.x = startX;
      b.z = -5.8;
      b.vx = (Math.random() - 0.5) * 1.8;
      b.vz = 1.5;
      b.mesh.position.set(startX, 0.32, -5.8);
      b.mesh.visible = true;
      activeBallsRef.current.push(b);
    };

    // Register AA Overdrive Ultimate: Golden Multiball Frenzy (3 free bonus golden spheres)
    stage.setOverdriveHandler(() => {
      for (let m = 0; m < 3; m++) {
        spawnBallFnRef.current();
      }
      stage.debris.spawn(0, 0.8, -4.5, 16, 0xfacc15, 7.5);
      stage.spawnFloatingText('GOLDEN MULTIBALL x3!', 0, 2.0, -3.5, '#fde047', { scale: 1.35 });
    });

    stage.startLoop((dt) => {
      if (dt <= 0) return;
      for (const p of pegs) {
        if (p.scale > 1.005) {
          p.scale = dampValue(p.scale, 1.0, 14, dt);
          p.mesh.scale.set(p.scale, 1, p.scale);
        }
      }

      if (gameStateRef.current !== 'playing') return;

      for (let i = activeBallsRef.current.length - 1; i >= 0; i--) {
        const b = activeBallsRef.current[i];
        b.vz += 9.8 * dt;
        b.x += b.vx * dt;
        b.z += b.vz * dt;

        if (b.x < -4.2) {
          b.x = -4.2;
          b.vx = Math.abs(b.vx) * 0.75;
        } else if (b.x > 4.2) {
          b.x = 4.2;
          b.vx = -Math.abs(b.vx) * 0.75;
        }

        for (const p of pegs) {
          const dx = b.x - p.x;
          const dz = b.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.52 && dist > 0.001) {
            const nx = dx / dist;
            const nz = dz / dist;
            b.x = p.x + nx * 0.53;
            b.z = p.z + nz * 0.53;
            const jitter = (Math.random() - 0.5) * 2.5;
            b.vx = nx * 4.2 + jitter;
            b.vz = Math.max(1.2, Math.abs(b.vz) * 0.55);
            p.scale = 1.48;
            p.mesh.scale.set(1.48, 1.15, 1.48);
            stage.registerStyleAction(16, 3, 'PEG CASCADE');
            stage.particles.burst(p.x, 0.45, p.z, 7, 0xfacc15, 4.5);
            audioController.playSpatialSfx('bounce', p.x / 4.5, 1.0 + Math.random() * 0.28);
          }
        }

        b.mesh.position.set(b.x, 0.32, b.z);

        if (b.z >= 5.0) {
          ballPool.releaseItem(b);
          activeBallsRef.current.splice(i, 1);

          const slotIdx = Math.max(0, Math.min(4, Math.round(b.x / 1.65 + 2)));
          const mult = MULTIPLIERS[slotIdx];
          setLastMulti(mult);
          const styleSnap = stage.registerStyleAction(
            mult >= 10 ? 240 : mult >= 5 ? 115 : 55,
            mult >= 10 ? 32 : mult >= 5 ? 16 : 9,
            mult >= 10 ? '10X JACKPOT!' : `${mult}X POCKET`
          );
          const pts = Math.round(25 * mult * styleSnap.multiplier);
          addScore(pts);
          stage.particles.burst(b.x, 0.5, 5.2, 26, pocketColors[slotIdx], 7.8);
          if (mult >= 10) {
            stage.triggerFinisherSlowMo(b.x, 0.55, 5.2, 0xf59e0b);
            audioController.playSpatialSfx('powerup', b.x / 4.5, 1.25);
          } else {
            stage.triggerImpactJuice({
              x: b.x,
              y: 0.4,
              z: 5.2,
              colorHex: pocketColors[slotIdx],
              trauma: 0.22,
              chromatic: 0.35,
              shockwaveRadius: 2.6,
              debrisCount: 10,
            });
            audioController.playSpatialSfx('score', b.x / 4.5, 1.05);
          }
          stage.spawnFloatingText(
            `x${mult} +${pts}`,
            b.x,
            1.25,
            5.2,
            pocketColors[slotIdx],
            { scale: mult >= 10 ? 1.35 : 1.05 }
          );

          if (plinkoRef.current.ballsRemaining === 0 && activeBallsRef.current.length === 0) {
            audioController.playGameOver();
            triggerGameOver(scoreRef.current);
            return;
          }
        }
      }
    });

    return () => {
      releaseBallsRef.current();
      releaseBallsRef.current = () => {};
      activeBallsRef.current = [];
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, scoreRef, triggerGameOver]);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-amber-500/20 touch-none select-none">
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full cursor-pointer touch-none"
        onPointerDown={dropBall}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-2 sm:gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-amber-400">
            <Coins className="w-3.5 h-3.5" /> BOLA TERSISA: {ballsLeft}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
        </div>

        {lastMulti !== null && (
          <div className="flex items-center gap-1 rounded-xl border border-amber-500/30 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-amber-400 tabular-nums">
            <Sparkles className="w-3.5 h-3.5" /> JACKPOT {lastMulti}X!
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
            <Zap className="w-3 h-3 text-amber-400" /> Ketuk Layar / Tekan Space untuk Menjatuhkan Bola Emas 3D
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
        title="Plinko Neo 3D"
        description="Jatuhkan bola emas 3D melewati matriks pasak logam menuju kantong pengali skor 10x!"
        themeColor="amber"
      />
    </div>
  );
}
