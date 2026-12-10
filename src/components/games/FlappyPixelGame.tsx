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
  MotionRibbonPool3D
} from '../../utils/threeStage';
import { createRoundedBoxGeometry } from '../../utils/proceduralModels3D';
import { getResolvedHangarVisuals } from '../../utils/hangarRuntime3D';
import { Zap, Sparkles } from 'lucide-react';

interface PipeGate3D {
  group: THREE.Group;
  botPipe: THREE.Mesh;
  topPipe: THREE.Mesh;
  x: number;
  gapY: number;
  passed: boolean;
  coinMesh: THREE.Mesh;
  coinCollected: boolean;
}

function buildCyberBird3D(): {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  shieldMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const hangar = getResolvedHangarVisuals();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: hangar.primaryNum,
    metalness: hangar.metalness,
    roughness: hangar.roughness,
    clearcoat: hangar.clearcoat,
    clearcoatRoughness: hangar.clearcoatRoughness,
    emissive: hangar.accentNum,
    emissiveIntensity: Math.min(0.22, hangar.emissiveIntensity * 0.4),
  });
  const beakMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    metalness: 0.4,
    roughness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: hangar.accentNum,
    emissive: hangar.accentNum,
    emissiveIntensity: 1.65,
    roughness: 0.18,
  });

  // Sculpted aerodynamic fuselage
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 16), bodyMat);
  body.scale.set(1.32, 0.92, 0.88);
  body.castShadow = true;
  group.add(body);

  // Crest visor stripe
  const crest = new THREE.Mesh(createRoundedBoxGeometry(0.46, 0.1, 0.22, 2, 0.03), accentMat);
  crest.position.set(0.08, 0.34, 0);
  group.add(crest);

  // Tapered metallic beak
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.42, 8), beakMat);
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(0.58, -0.02, 0);
  group.add(beak);

  // Glowing twin eyes
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), accentMat);
  eye.position.set(0.3, 0.13, 0.28);
  const eye2 = eye.clone();
  eye2.position.z = -0.28;
  group.add(eye, eye2);

  // Chamfered swept cyber-wings (zero raw BoxGeometry)
  const wingGeo = createRoundedBoxGeometry(0.44, 0.08, 0.62, 2, 0.03);
  const wingL = new THREE.Mesh(wingGeo, bodyMat);
  wingL.position.set(-0.04, 0.05, 0.46);
  const wingTipL = new THREE.Mesh(createRoundedBoxGeometry(0.36, 0.04, 0.12, 2, 0.015), accentMat);
  wingTipL.position.set(0, 0, 0.26);
  wingL.add(wingTipL);

  const wingR = new THREE.Mesh(wingGeo, bodyMat);
  wingR.position.set(-0.04, 0.05, -0.46);
  const wingTipR = new THREE.Mesh(createRoundedBoxGeometry(0.36, 0.04, 0.12, 2, 0.015), accentMat);
  wingTipR.position.set(0, 0, -0.26);
  wingR.add(wingTipR);
  group.add(wingL, wingR);

  // Rear ion tail thruster
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 10), accentMat);
  tail.rotation.z = Math.PI / 2;
  tail.position.set(-0.56, 0.02, 0);
  group.add(tail);

  // Optional Aegis phase shield bubble
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.75, 16, 12),
    new THREE.MeshBasicMaterial({
      color: hangar.skill.id === 'aegis' ? 0xa855f7 : hangar.accentNum,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    })
  );
  shieldMesh.visible = false;
  group.add(shieldMesh);

  return { group, wingL, wingR, shieldMesh };
}

export default function FlappyPixelGame({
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
    director,
    recordGraze
  } = useGameEngine({
    gameId: 'flappy-pixel',
    onGameOver,
    onScoreUpdate
  });

  const [gatesPassed, setGatesPassed] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const birdStateRef = useRef({
    y: 4.0,
    vy: 0,
    gates: 0,
    invulnTimer: 0,
    spawnTimer: 0.4
  });

  const pipePoolRef = useRef<ObjectPool<PipeGate3D> | null>(null);

  const flap = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    birdStateRef.current.vy = 8.4;
    stageRef.current?.setCameraBank(-0.045);
    audioController.playJump();
  }, []);

  const handleStart = useCallback(() => {
    pipePoolRef.current?.releaseAll();
    birdStateRef.current = {
      y: 4.0,
      vy: 4.5,
      gates: 0,
      invulnTimer: 0,
      spawnTimer: 0.4
    };
    setGatesPassed(0);
    stageRef.current?.resetStyleRank();
    startWithCountdown();
  }, [startWithCountdown]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        flap();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY' || action === 'UP') flap();
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsub();
    };
  }, [flap]);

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
        backgroundColor: 0x060a17,
        fogColor: 0x060a17,
        fogDensity: 0.018,
        initialPreset: 'chase',
        gridPrimaryColor: '#eab308',
        gridSecondaryColor: '#090f22',
        cameraPresets: {
          chase: { position: [-1.5, 4.2, 11.2], lookAt: [1.0, 4.0, 0], fov: 50 },
          isometric: { position: [-6.5, 6.2, 9.5], lookAt: [1.0, 4.0, 0], fov: 48 },
          diorama: { position: [0, 4.2, 13.5], lookAt: [0, 4.0, 0], fov: 45 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    const hangar = getResolvedHangarVisuals();
    const bird = buildCyberBird3D();
    bird.group.position.set(-2.5, 4.0, 0);
    stage.scene.add(bird.group);

    // Slipstream Flight Ribbon matching Hangar trail
    const flightRibbon = new MotionRibbonPool3D(stage.scene, {
      segments: stage.isSoftwareGl ? 8 : 16,
      radius: 0.12,
      decayRate: 4.8,
      color: hangar.trailNum,
    });
    let ribbonAcc = 0;

    const pipeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f766e,
      emissive: 0x059669,
      emissiveIntensity: 0.35,
      metalness: 0.72,
      roughness: 0.22,
      clearcoat: 0.85
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.5,
    });
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.95
    });

    const unitPipeGeo = new THREE.CylinderGeometry(0.55, 0.55, 1, 16);
    const collarGeo = new THREE.TorusGeometry(0.62, 0.085, 10, 20);
    collarGeo.rotateX(Math.PI / 2);
    const coinGeo = new THREE.OctahedronGeometry(0.35, 0);
    const GAP_HALF = 1.65;

    const pipePool = new ObjectPool<PipeGate3D>(
      () => {
        const g = new THREE.Group();
        const botPipe = new THREE.Mesh(unitPipeGeo, pipeMat);
        botPipe.castShadow = true;
        const botCollar = new THREE.Mesh(collarGeo, collarMat);
        botCollar.position.y = 0.5;
        botPipe.add(botCollar);

        const topPipe = new THREE.Mesh(unitPipeGeo, pipeMat);
        topPipe.castShadow = true;
        const topCollar = new THREE.Mesh(collarGeo, collarMat);
        topCollar.position.y = -0.5;
        topPipe.add(topCollar);

        const coinMesh = new THREE.Mesh(coinGeo, coinMat);
        g.add(botPipe, topPipe, coinMesh);
        g.visible = false;
        stage.scene.add(g);
        return {
          group: g,
          botPipe,
          topPipe,
          x: 10,
          gapY: 4,
          passed: false,
          coinMesh,
          coinCollected: false
        };
      },
      (p) => {
        p.group.visible = false;
      },
      10
    );
    pipePoolRef.current = pipePool;

    // Hangar Chassis-Bound Active Skill Handler (EMP / Chrono / Aegis)
    stage.setOverdriveHandler(() => {
      const b = birdStateRef.current;
      const skill = getResolvedHangarVisuals().skill;
      if (skill.id === 'aegis') {
        b.invulnTimer = Math.max(b.invulnTimer, skill.durationSec);
        stage.spawnFloatingText('AEGIS PHASE 5.5s!', -2.5, b.y + 1.0, 0, '#c084fc', { scale: 1.3 });
      } else if (skill.id === 'chrono') {
        b.invulnTimer = Math.max(b.invulnTimer, 2.0);
        addScore(120);
        stage.spawnFloatingText('CHRONO GLIDE +120!', -2.5, b.y + 1.0, 0, '#fbbf24', { scale: 1.3 });
      } else {
        const activePipes = pipePool.getActiveItems();
        let cleared = 0;
        for (let i = activePipes.length - 1; i >= 0; i--) {
          const p = activePipes[i];
          stage.debris.spawn(p.x, p.gapY, 0, 8, 0x22d3ee, 8.5);
          pipePool.release(i);
          cleared++;
        }
        const bonus = 100 + cleared * 35;
        addScore(bonus);
        stage.spawnFloatingText(`ION GATE BLAST +${bonus}!`, -2.5, b.y + 1.0, 0, '#22d3ee', { scale: 1.3 });
      }
    });

    stage.startLoop((dt, elapsed) => {
      const wingAngle = Math.sin(elapsed * 18) * 0.55;
      bird.wingL.rotation.x = wingAngle;
      bird.wingR.rotation.x = -wingAngle;

      if (gameStateRef.current !== 'playing') return;

      const b = birdStateRef.current;
      director.step(dt);
      const pace = director.getPaceMultiplier(1.0);
      b.vy -= 21.2 * dt;
      b.y += b.vy * dt;

      // Soft top ceiling cushion instead of sudden unfair instant death
      if (b.y > 8.15) {
        b.y = 8.15;
        b.vy = Math.min(0, b.vy * -0.2);
      }

      if (b.invulnTimer > 0) b.invulnTimer = Math.max(0, b.invulnTimer - dt);
      bird.group.position.set(-2.5, b.y, 0);
      bird.group.rotation.z = THREE.MathUtils.clamp(b.vy * 0.06, -0.65, 0.55);
      bird.shieldMesh.visible = b.invulnTimer > 0;
      bird.shieldMesh.rotation.y = elapsed * 3.5;

      ribbonAcc += dt;
      if (ribbonAcc >= 0.025) {
        ribbonAcc = 0;
        flightRibbon.pushPoint(-3.0, b.y, 0);
      }
      flightRibbon.update(dt);

      if (b.y < 0.3) {
        if (b.invulnTimer > 0) {
          b.y = 0.6;
          b.vy = 7.2;
        } else {
          stage.triggerFinisherSlowMo(-2.5, 0.5, 0, 0xef4444);
          audioController.playGameOver();
          triggerGameOver(scoreRef.current);
          return;
        }
      }

      // Spawn 3D Pipe Gates with smooth DDA pacing
      b.spawnTimer -= dt;
      if (b.spawnTimer <= 0) {
        b.spawnTimer = 1.56 * director.getSpawnIntervalScale(1.0);
        const gapY = 2.4 + Math.random() * 3.1;
        const botH = Math.max(0.5, gapY - GAP_HALF);
        const topYStart = gapY + GAP_HALF;
        const topH = Math.max(0.5, 9.0 - topYStart);

        const p = pipePool.acquire();
        p.x = 10;
        p.gapY = gapY;
        p.passed = false;
        p.coinCollected = false;

        p.botPipe.scale.set(1, botH, 1);
        p.botPipe.position.y = botH / 2;
        p.topPipe.scale.set(1, topH, 1);
        p.topPipe.position.y = topYStart + topH / 2;
        p.coinMesh.position.y = gapY;
        p.coinMesh.visible = true;
        p.group.position.set(10, 0, 0);
        p.group.visible = true;
      }

      const activePipes = pipePool.getActiveItems();
      const scrollSpeed = 5.4 * Math.min(1.24, Math.max(0.92, pace));
      for (let i = activePipes.length - 1; i >= 0; i--) {
        const p = activePipes[i];
        p.x -= scrollSpeed * dt;
        p.group.position.x = p.x;
        p.coinMesh.rotation.y += dt * 4;

        // Fair hitbox at bird x = -2.5 (forgiving 0.66 horizontal, generous coin pickup 1.15)
        if (Math.abs(p.x - -2.5) < 0.68) {
          if (!p.coinCollected && Math.abs(b.y - p.gapY) < 1.15) {
            p.coinCollected = true;
            p.coinMesh.visible = false;
            addScore(15);
            audioController.playScore();
            stage.triggerImpactJuice({
              x: -2.5,
              y: p.gapY,
              z: 0,
              colorHex: 0xfacc15,
              trauma: 0.14,
              shockwaveRadius: 2.8,
              debrisCount: 5,
            });
            stage.particles.burst(-2.5, p.gapY, 0, 14, 0xfacc15, 6);
            stage.spawnFloatingText('+15 COIN!', -2.5, p.gapY + 0.65, 0, '#facc15', { scale: 1.1 });
          }

          if (Math.abs(b.y - p.gapY) > GAP_HALF - 0.24 && b.invulnTimer <= 0) {
            stage.triggerFinisherSlowMo(-2.5, b.y, 0, 0xef4444);
            stage.spawnFloatingText('CRASH!', -2.5, b.y + 0.6, 0, '#ef4444', { scale: 1.3 });
            audioController.playGameOver();
            triggerGameOver(scoreRef.current);
            return;
          }
        }

        if (!p.passed && p.x < -2.5) {
          p.passed = true;
          b.gates += 1;
          setGatesPassed(b.gates);
          stage.registerStyleAction(42, 12, 'GATE CLEAR');
          // Reward razor-close pipe graze!
          if (Math.abs(b.y - p.gapY) > GAP_HALF - 0.58) {
            recordGraze(-2.5, b.y + 0.75, 0, 18);
          } else {
            addScore(10);
            stage.spawnFloatingText('+10', -2.5, b.y + 0.7, 0, '#38bdf8', { scale: 0.95 });
            audioController.playClick();
          }
        }

        if (p.x < -10) {
          pipePool.release(i);
        }
      }
    });

    return () => {
      pipePool.releaseAll();
      pipePoolRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, director, recordGraze, scoreRef, triggerGameOver]);

  return (
    <div
      className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-amber-500/20 touch-none"
      onPointerDown={flap}
    >
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-pointer" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-amber-400">
            <Sparkles className="w-3.5 h-3.5" /> GERBANG: {gatesPassed}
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
            <Zap className="w-3 h-3 text-amber-400" /> Space / Klik: Kepakkan Sayap 3D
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
        title="Flappy Pixel 3D"
        description="Kepakkan sayap burung mekanik 3D melewati gerbang turbin neon dan kumpulkan kristal emas!"
        themeColor="amber"
      />
    </div>
  );
}
