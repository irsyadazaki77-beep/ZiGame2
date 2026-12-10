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
  buildCyberActionHero3D,
  MotionRibbonPool3D
} from '../../utils/threeStage';
import { createRoundedBoxGeometry } from '../../utils/proceduralModels3D';
import { Zap, ShieldAlert, Flame } from 'lucide-react';

interface LaserHazard3D {
  isRow: boolean; // true = along X (row z), false = along Z (col x)
  index: number; // -1, 0, 1
  phase: 'warn' | 'fire';
  timer: number;
  mesh: THREE.Mesh;
}

const TILE_STEP = 2.4;

export default function LaserGridGame({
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
    gameId: 'laser-grid',
    onGameOver,
    onScoreUpdate
  });

  const [lives, setLives] = useState(3);
  const [wave, setWave] = useState(1);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('isometric');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const gridStateRef = useRef({
    gx: 0, // -1, 0, 1
    gz: 0, // -1, 0, 1
    x: 0,
    z: 0,
    lives: 3,
    wave: 1,
    survived: 0,
    spawnTimer: 0.8,
    orbX: 1,
    orbZ: -1,
    invuln: 0
  });

  const laserPoolRef = useRef<ObjectPool<LaserHazard3D> | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const heroTrailRef = useRef<MotionRibbonPool3D | null>(null);

  const moveGrid = useCallback((dx: number, dz: number) => {
    if (gameStateRef.current !== 'playing') return;
    if (stageRef.current?.isPhotoModeActive()) return;
    const st = gridStateRef.current;
    st.gx = Math.max(-1, Math.min(1, st.gx + dx));
    st.gz = Math.max(-1, Math.min(1, st.gz + dz));
    audioController.playSpatialSfx('click', st.gx * 0.5, 1.05);
  }, []);

  const handleStart = useCallback(() => {
    laserPoolRef.current?.releaseAll();
    gridStateRef.current = {
      gx: 0,
      gz: 0,
      x: 0,
      z: 0,
      lives: 3,
      wave: 1,
      survived: 0,
      spawnTimer: 0.7,
      orbX: 1,
      orbZ: -1,
      invuln: 0
    };
    setLives(3);
    setWave(1);
    stageRef.current?.resetStyleRank();
    heroTrailRef.current?.reset();
    startWithCountdown();
  }, [startWithCountdown]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') moveGrid(-1, 0);
      else if (k === 'arrowright' || k === 'd') moveGrid(1, 0);
      else if (k === 'arrowup' || k === 'w') moveGrid(0, -1);
      else if (k === 'arrowdown' || k === 's') moveGrid(0, 1);
    };
    window.addEventListener('keydown', onKeyDown);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'LEFT') moveGrid(-1, 0);
        if (action === 'RIGHT') moveGrid(1, 0);
        if (action === 'UP') moveGrid(0, -1);
        if (action === 'DOWN') moveGrid(0, 1);
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsub();
    };
  }, [moveGrid]);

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
        backgroundColor: 0x0b0509,
        fogColor: 0x0b0509,
        fogDensity: 0.016,
        initialPreset: 'isometric',
        gridPrimaryColor: '#ef4444',
        gridSecondaryColor: '#16080e',
        cameraPresets: {
          isometric: { position: [8.2, 11.2, 8.2], lookAt: [0, 0.4, 0], fov: 45 },
          chase: { position: [0, 7.5, 10.8], lookAt: [0, 0.4, 0], fov: 50 },
          diorama: { position: [0, 14.5, 1.5], lookAt: [0, 0, 0], fov: 46 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Build 3x3 Elevated Glass-Steel Platform Pads + Perimeter Laser Emitters
    const padGeo = createRoundedBoxGeometry(2.1, 0.35, 2.1, 3, 0.08);
    const trimGeo = new THREE.EdgesGeometry(padGeo);
    const trimMat = new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.45 });
    for (let rx = -1; rx <= 1; rx++) {
      for (let rz = -1; rz <= 1; rz++) {
        const padMat = new THREE.MeshPhysicalMaterial({
          color: 0x1e293b,
          metalness: 0.75,
          roughness: 0.25,
          clearcoat: 0.85
        });
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.position.set(rx * TILE_STEP, 0.175, rz * TILE_STEP);
        pad.receiveShadow = true;
        pad.add(new THREE.LineSegments(trimGeo, trimMat));
        stage.scene.add(pad);
      }
    }

    const emitterGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.85, 8);
    const emitterMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xef4444,
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.2
    });
    for (let idx = -1; idx <= 1; idx++) {
      const emRow = new THREE.Mesh(emitterGeo, emitterMat);
      emRow.position.set(-4.85, 0.65, idx * TILE_STEP);
      const emCol = new THREE.Mesh(emitterGeo, emitterMat);
      emCol.position.set(idx * TILE_STEP, 0.65, -4.85);
      stage.scene.add(emRow, emCol);
    }

    const hero = buildCyberActionHero3D(0x38bdf8, 0xef4444);
    hero.group.position.set(0, 0.35, 0);
    stage.scene.add(hero.group);

    const heroTrail = new MotionRibbonPool3D(stage.scene, {
      segments: 18,
      radius: 0.13,
      decayRate: 3.8,
      color: 0x38bdf8
    });
    heroTrailRef.current = heroTrail;

    const orbMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xeab308,
        emissiveIntensity: 0.9
      })
    );
    orbMesh.position.set(TILE_STEP, 0.9, -TILE_STEP);
    stage.scene.add(orbMesh);

    const beamGeo = new THREE.CylinderGeometry(0.08, 0.08, 9.5, 10);
    const laserPool = new ObjectPool<LaserHazard3D>(
      () => {
        const beamMat = new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.65,
          transparent: true,
          opacity: 0.55
        });
        const mesh = new THREE.Mesh(beamGeo, beamMat);
        mesh.visible = false;
        stage.scene.add(mesh);
        return { isRow: true, index: 0, phase: 'warn', timer: 0.7, mesh };
      },
      (l) => {
        l.mesh.visible = false;
      },
      10
    );
    laserPoolRef.current = laserPool;

    stage.setOverdriveHandler(() => {
      if (gameStateRef.current !== 'playing') return;
      const st = gridStateRef.current;
      st.invuln = Math.max(st.invuln, 4.5);
      const activeLasers = laserPool.getActiveItems();
      const cleared = activeLasers.length;
      for (let i = cleared - 1; i >= 0; i--) {
        const l = activeLasers[i];
        stage.debris.spawn(l.mesh.position.x, 0.9, l.mesh.position.z, 6, 0x38bdf8, 7.5);
        laserPool.release(i);
      }
      const bonus = 120 + cleared * 25;
      addScore(bonus);
      stage.particles.burst(st.x, 0.9, st.z, 38, 0x38bdf8, 9.0);
      stage.triggerImpactJuice({
        x: st.x,
        y: 0.9,
        z: st.z,
        colorHex: 0x38bdf8,
        debrisCount: 16,
        trauma: 0.45,
        hitStopSec: 0.055,
        fovKick: 5.5,
        shockwaveRadius: 6.5
      });
      stage.spawnFloatingText(`PHASE SHIELD SURGE! +${bonus}`, st.x, 1.9, st.z, '#38bdf8', { scale: 1.35 });
      audioController.playSpatialSfx('powerup', st.x / 5, 1.2);
    });

    stage.startLoop((dt, elapsed) => {
      if (dt <= 0) return;
      orbMesh.rotation.y = elapsed * 3.5;
      heroTrail.update(dt);
      if (gameStateRef.current !== 'playing') return;

      const st = gridStateRef.current;
      if (st.invuln > 0) st.invuln -= dt;

      const prevX = st.x;
      const prevZ = st.z;
      st.x = THREE.MathUtils.damp(st.x, st.gx * TILE_STEP, 14, dt);
      st.z = THREE.MathUtils.damp(st.z, st.gz * TILE_STEP, 14, dt);
      hero.group.position.set(st.x, 0.35, st.z);
      if (Math.hypot(st.x - prevX, st.z - prevZ) > 0.02) {
        heroTrail.setColor(st.invuln > 0 ? 0x22d3ee : 0x38bdf8);
        heroTrail.pushPoint(st.x, 0.9, st.z);
      }
      orbMesh.position.set(st.orbX * TILE_STEP, 0.9 + Math.sin(elapsed * 5) * 0.1, st.orbZ * TILE_STEP);

      // Collect data orb on grid
      if (st.gx === st.orbX && st.gz === st.orbZ) {
        const styleSnap = stage.registerStyleAction(110, 18, 'DATA CRYSTAL');
        const earned = Math.round(35 * styleSnap.multiplier);
        addScore(earned);
        audioController.playSpatialSfx('score', st.x / 4, 1.1);
        stage.particles.burst(st.x, 0.9, st.z, 22, 0xfacc15, 6.5);
        stage.triggerImpactJuice({
          x: st.x,
          y: 0.9,
          z: st.z,
          colorHex: 0xfacc15,
          debrisCount: 10,
          trauma: 0.22,
          hitStopSec: 0.025,
          shockwaveRadius: 2.5
        });
        stage.spawnFloatingText(`+${earned} DATA!`, st.x, 1.5, st.z, '#facc15', { scale: 1.15 });
        let nx = st.orbX;
        let nz = st.orbZ;
        while (nx === st.gx && nz === st.gz) {
          nx = Math.floor(Math.random() * 3) - 1;
          nz = Math.floor(Math.random() * 3) - 1;
        }
        st.orbX = nx;
        st.orbZ = nz;
      }

      // Spawn Laser Warnings
      st.spawnTimer -= dt;
      if (st.spawnTimer <= 0) {
        st.spawnTimer = Math.max(0.45, 1.15 - st.wave * 0.06);
        const isRow = Math.random() > 0.5;
        const idx = Math.floor(Math.random() * 3) - 1;
        const l = laserPool.acquire();
        l.isRow = isRow;
        l.index = idx;
        l.phase = 'warn';
        l.timer = Math.max(0.45, 0.85 - st.wave * 0.04);

        const mat = l.mesh.material as THREE.MeshStandardMaterial;
        mat.color.setHex(0xf59e0b);
        mat.emissive.setHex(0xf59e0b);
        mat.emissiveIntensity = 0.65;
        mat.opacity = 0.55;

        l.mesh.rotation.set(isRow ? 0 : Math.PI / 2, 0, isRow ? Math.PI / 2 : 0);
        l.mesh.scale.set(1, 1, 1);
        l.mesh.position.set(isRow ? 0 : idx * TILE_STEP, 0.95, isRow ? idx * TILE_STEP : 0);
        l.mesh.visible = true;
      }

      // Update Lasers
      const activeLasers = laserPool.getActiveItems();
      for (let i = activeLasers.length - 1; i >= 0; i--) {
        const l = activeLasers[i];
        l.timer -= dt;
        if (l.phase === 'warn' && l.timer <= 0) {
          l.phase = 'fire';
          l.timer = 0.32;
          const mat = l.mesh.material as THREE.MeshStandardMaterial;
          mat.color.setHex(0xef4444);
          mat.emissive.setHex(0xef4444);
          mat.emissiveIntensity = 1.2;
          mat.opacity = 1.0;
          l.mesh.scale.set(2.2, 1, 2.2);
          audioController.playSpatialSfx('laser', l.isRow ? 0 : l.index * 0.65, 1.0);

          // Check hit on player tile
          const hit = l.isRow ? st.gz === l.index : st.gx === l.index;
          if (hit && st.invuln <= 0) {
            st.lives -= 1;
            setLives(st.lives);
            st.invuln = 1.2;
            stage.particles.burst(st.x, 0.9, st.z, 34, 0xef4444, 9.0);
            stage.triggerImpactJuice({
              x: st.x,
              y: 0.9,
              z: st.z,
              colorHex: 0xef4444,
              debrisCount: 14,
              trauma: 0.72,
              hitStopSec: 0.05,
              shockwaveRadius: 3.8
            });
            if (st.lives <= 0) {
              stage.triggerFinisherSlowMo(0.45, 0.25);
              audioController.playSpatialSfx('explosion', st.x / 4, 0.85);
              audioController.playGameOver();
              triggerGameOver(scoreRef.current);
              return;
            }
            audioController.playSpatialSfx('hit', st.x / 4, 0.95);
          }
        } else if (l.phase === 'fire' && l.timer <= 0) {
          laserPool.release(i);
          st.survived += 1;
          const styleSnap = stage.registerStyleAction(45, 8, 'LASER DODGE');
          addScore(Math.round(10 * styleSnap.multiplier));
          if (st.survived % 8 === 0) {
            st.wave += 1;
            setWave(st.wave);
            stage.registerStyleAction(210, 28, `WAVE ${st.wave}`);
            stage.triggerFinisherSlowMo(0.32, 0.42);
            stage.kickFov(4.5);
            stage.spawnFloatingText(`WAVE ${st.wave}!`, 0, 2.0, 0, '#fb7185', { scale: 1.3 });
            audioController.playSpatialSfx('powerup', 0, 1.15);
          }
        }
      }
    });

    return () => {
      laserPool.releaseAll();
      laserPoolRef.current = null;
      heroTrailRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, scoreRef, triggerGameOver]);

  return (
    <div
      className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-rose-500/20 touch-none"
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
        if (Math.hypot(dx, dy) < 18) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          moveGrid(dx > 0 ? 1 : -1, 0);
        } else {
          moveGrid(0, dy > 0 ? 1 : -1);
        }
      }}
    >
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-rose-400">
            <ShieldAlert className="w-3.5 h-3.5" /> WAVE {wave}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-rose-400 font-semibold tabular-nums">
          <Flame className="w-3.5 h-3.5" /> NYAWA: {lives}
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-rose-400" /> WASD / Panah: Lompat Antar Petak 3x3 & Hindari Sinar Laser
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
        title="Laser Grid 3D"
        description="Melompat di atas platform 3x3 3D, kumpulkan kristal emas, dan hindari tembakan meriam laser merah!"
        themeColor="rose"
      />
    </div>
  );
}
