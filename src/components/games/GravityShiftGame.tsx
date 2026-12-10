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
  buildCyberActionHero3D
} from '../../utils/threeStage';
import { buildPowerUpOrb3D, createRoundedBoxGeometry } from '../../utils/proceduralModels3D';
import { Orbit, Zap } from 'lucide-react';

interface GravityHazard3D {
  mesh: THREE.Group;
  x: number;
  onCeiling: boolean;
  type: 'spike' | 'orb';
  grazed?: boolean;
}

const CEILING_Y = 4.4;

export default function GravityShiftGame({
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
    gameId: 'gravity-shift',
    onGameOver,
    onScoreUpdate
  });

  const [polarity, setPolarity] = useState<'FLOOR' | 'CEILING'>('FLOOR');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const stateRef = useRef({
    y: 0,
    targetY: 0,
    inverted: false,
    speed: 13.5,
    spawnTimer: 0,
    distAcc: 0
  });

  const hazardPoolsRef = useRef<Record<GravityHazard3D['type'], ObjectPool<GravityHazard3D>> | null>(null);

  const flipGravity = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const s = stateRef.current;
    s.inverted = !s.inverted;
    s.targetY = s.inverted ? CEILING_Y : 0;
    setPolarity(s.inverted ? 'CEILING' : 'FLOOR');
    audioController.playJump();
    stageRef.current?.kickFov(3.5);
    stageRef.current?.setCameraBank(s.inverted ? 0.085 : -0.085);
  }, []);

  const handleStart = useCallback(() => {
    if (hazardPoolsRef.current) {
      hazardPoolsRef.current.spike.releaseAll();
      hazardPoolsRef.current.orb.releaseAll();
    }
    stateRef.current = {
      y: 0,
      targetY: 0,
      inverted: false,
      speed: 13.5,
      spawnTimer: 0.5,
      distAcc: 0
    };
    setPolarity('FLOOR');
    startWithCountdown();
  }, [startWithCountdown]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key.toLowerCase() === 'w') {
        flipGravity();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY' || action === 'UP' || action === 'DOWN') {
          flipGravity();
        }
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsub();
    };
  }, [flipGravity]);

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
        backgroundColor: 0x050a14,
        fogColor: 0x050a14,
        fogDensity: 0.018,
        initialPreset: 'chase',
        gridPrimaryColor: '#06b6d4',
        gridSecondaryColor: '#081121',
        cameraPresets: {
          chase: { position: [0, 2.3, 11.5], lookAt: [1.5, 2.2, 0], fov: 52 },
          isometric: { position: [-6.5, 6.5, 11.5], lookAt: [1.5, 2.2, 0], fov: 48 },
          diorama: { position: [0, 2.2, 15.5], lookAt: [0, 2.2, 0], fov: 44 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Build Upper Ceiling Deck (PBR Clearcoat Metallic)
    const ceilingMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      metalness: 0.78,
      roughness: 0.28,
      clearcoat: 0.8
    });
    const ceilingMesh = new THREE.Mesh(createRoundedBoxGeometry(40, 0.3, 6, 2, 0.08), ceilingMat);
    ceilingMesh.position.set(0, CEILING_Y + 0.15, 0);
    stage.scene.add(ceilingMesh);

    const railMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.85
    });
    const topRail = new THREE.Mesh(createRoundedBoxGeometry(40, 0.08, 0.15, 2, 0.03), railMat);
    topRail.position.set(0, CEILING_Y, 2.2);
    const botRail = topRail.clone();
    botRail.position.set(0, 0.04, 2.2);
    stage.scene.add(topRail, botRail);

    // Build 8-part Cyber Runner Robot
    const hero = buildCyberActionHero3D(0x06b6d4, 0xf43f5e);
    hero.group.rotation.y = Math.PI / 2; // Face +X
    hero.group.position.set(-4.5, 0, 0);
    stage.scene.add(hero.group);

    const spikeMat = new THREE.MeshPhysicalMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.65,
      clearcoat: 0.85
    });
    const spikeGeo1 = new THREE.ConeGeometry(0.42, 1.25, 6);
    const spikeGeo2 = new THREE.ConeGeometry(0.32, 0.95, 6);

    const createHazardPool = (type: GravityHazard3D['type'], prewarm: number) =>
      new ObjectPool<GravityHazard3D>(
        () => {
          const g = new THREE.Group();
          if (type === 'spike') {
            const cone1 = new THREE.Mesh(spikeGeo1, spikeMat);
            cone1.position.y = 0.62;
            const cone2 = new THREE.Mesh(spikeGeo2, spikeMat);
            cone2.position.set(0.45, 0.48, 0);
            g.add(cone1, cone2);
          } else {
            const orb = buildPowerUpOrb3D('overdrive', stage.isSoftwareGl);
            orb.group.position.y = -0.5;
            g.add(orb.group);
          }
          g.visible = false;
          stage.scene.add(g);
          return { mesh: g, x: 16, onCeiling: false, type, grazed: false };
        },
        (h) => {
          h.mesh.visible = false;
          h.grazed = false;
        },
        prewarm
      );

    const hazardPools: Record<GravityHazard3D['type'], ObjectPool<GravityHazard3D>> = {
      spike: createHazardPool('spike', 12),
      orb: createHazardPool('orb', 6)
    };
    hazardPoolsRef.current = hazardPools;
    const hazardTypes: GravityHazard3D['type'][] = ['spike', 'orb'];

    stage.setOverdriveHandler(() => {
      const spikes = hazardPools.spike.getActiveItems();
      let cleared = 0;
      for (let i = spikes.length - 1; i >= 0; i--) {
        const sp = spikes[i];
        stage.debris.spawn(sp.x, sp.onCeiling ? CEILING_Y - 0.6 : 0.6, 0, 8, 0xf43f5e, 8.5);
        hazardPools.spike.release(i);
        cleared++;
      }
      const bonus = 100 + cleared * 25;
      addScore(bonus);
      stage.spawnFloatingText(`GRAVITY PULSE +${bonus}!`, -4.5, 2.2, 0, '#fde047', { scale: 1.3 });
    });

    stage.startLoop((dt, elapsed) => {
      if (gameStateRef.current !== 'playing') return;

      const s = stateRef.current;
      director.step(dt);
      const pace = director.getPaceMultiplier(1.0);
      s.speed = Math.min(26, s.speed + dt * 0.35);
      const effSpeed = s.speed * Math.min(1.2, Math.max(0.9, pace));
      stage.setCameraSpeedBoost(Math.max(0, (effSpeed - 13.5) / 14));

      s.distAcc += effSpeed * dt;
      if (s.distAcc >= 2.5) {
        const pts = Math.floor(s.distAcc / 2.5);
        s.distAcc -= pts * 2.5;
        addScore(pts);
      }

      s.y = THREE.MathUtils.damp(s.y, s.targetY, 15, dt);
      hero.group.position.set(-4.5, s.y, 0);
      const targetRotZ = s.inverted ? Math.PI : 0;
      hero.group.rotation.z = THREE.MathUtils.damp(hero.group.rotation.z, targetRotZ, 15, dt);

      const swing = Math.sin(elapsed * effSpeed * 1.2) * 0.55;
      hero.legL.rotation.x = swing;
      hero.legR.rotation.x = -swing;

      // Spawn hazards with smooth DDA pacing
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        const baseGap = Math.max(0.38, 1.05 - (effSpeed - 13.5) * 0.034);
        s.spawnTimer = baseGap * director.getSpawnIntervalScale(1.0);
        const onCeiling = Math.random() > 0.5;
        const type: GravityHazard3D['type'] = Math.random() < 0.74 ? 'spike' : 'orb';
        const h = hazardPools[type].acquire();
        h.x = 16;
        h.onCeiling = onCeiling;
        h.grazed = false;
        if (type === 'spike') {
          h.mesh.rotation.z = onCeiling ? Math.PI : 0;
          h.mesh.position.set(16, onCeiling ? CEILING_Y : 0, 0);
        } else {
          h.mesh.position.set(16, onCeiling ? CEILING_Y - 0.85 : 0.85, 0);
        }
        h.mesh.visible = true;
      }

      // Update hazards with fair hitboxes & tight flip graze bonus
      for (const hType of hazardTypes) {
        const pool = hazardPools[hType];
        const activeList = pool.getActiveItems();
        for (let i = activeList.length - 1; i >= 0; i--) {
          const h = activeList[i];
          h.x -= effSpeed * dt;
          h.mesh.position.x = h.x;
          if (h.type === 'orb') {
            h.mesh.rotation.y += dt * 4;
          }

          const hitRange = h.type === 'orb' ? 0.96 : 0.6;
          if (Math.abs(h.x - -4.5) < hitRange) {
            const sameSide = h.onCeiling ? s.y > CEILING_Y * 0.62 : s.y < CEILING_Y * 0.38;
            if (sameSide) {
              if (h.type === 'orb') {
                pool.release(i);
                addScore(30);
                audioController.playScore();
                stage.triggerImpactJuice({
                  x: -4.5,
                  y: s.y + (s.inverted ? -0.7 : 0.7),
                  z: 0,
                  colorHex: 0x22d3ee,
                  trauma: 0.16,
                  shockwaveRadius: 3.4,
                  debrisCount: 6,
                });
                stage.particles.burst(-4.5, s.y + (s.inverted ? -0.8 : 0.8), 0, 18, 0x22d3ee, 7);
                stage.spawnFloatingText('+30 ORB!', -4.5, s.y + (s.inverted ? -1.1 : 1.1), 0, '#22d3ee', { scale: 1.1 });
                continue;
              } else {
                pool.release(i);
                stage.triggerFinisherSlowMo(-4.5, s.y + (s.inverted ? -0.6 : 0.6), 0, 0xf43f5e);
                stage.spawnFloatingText('IMPACT!', -4.5, s.y + 0.8, 0, '#f43f5e', { scale: 1.3 });
                audioController.playGameOver();
                triggerGameOver(scoreRef.current);
                return;
              }
            } else if (h.type === 'spike' && !h.grazed && s.y > CEILING_Y * 0.2 && s.y < CEILING_Y * 0.8) {
              // Mid-air clutch gravity flip graze!
              h.grazed = true;
              recordGraze(-4.5, s.y, 0, 20);
            }
          }

          if (h.x < -14) {
            pool.release(i);
          }
        }
      }
    });

    return () => {
      hazardPools.spike.releaseAll();
      hazardPools.orb.releaseAll();
      hazardPoolsRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, director, recordGraze, scoreRef, triggerGameOver]);

  return (
    <div
      className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-cyan-500/20 touch-none"
      onPointerDown={flipGravity}
    >
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-cyan-400">
            <Orbit className="w-3.5 h-3.5" /> GRAVITASI: {polarity}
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
            <Zap className="w-3 h-3 text-cyan-400" /> Space / Klik: Balik Gravitasi 3D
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
        title="Gravity Shift 3D"
        description="Balikkan gravitasi antara lantai dan langit-langit koridor luar angkasa 3D untuk menghindari duri plasma!"
        themeColor="cyan"
      />
    </div>
  );
}
