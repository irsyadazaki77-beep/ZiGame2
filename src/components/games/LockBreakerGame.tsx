import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController } from '../../sdk';
import { useGameEngine } from '../../hooks/useGameEngine';
import { inputManager } from '../../services/inputService';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D,
  MotionRibbonPool3D,
  createRoundedBoxGeometry
} from '../../utils/threeStage';
import { Lock, Unlock, Zap } from 'lucide-react';

export default function LockBreakerGame({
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
    gameId: 'lock-breaker',
    onGameOver,
    onScoreUpdate
  });

  const [vaultLevel, setVaultLevel] = useState(1);
  const [pinsLeft, setPinsLeft] = useState(3);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const lockRef = useRef({
    needleAngle: 0,
    targetAngle: Math.PI * 0.65,
    dir: 1,
    speed: 2.3,
    pinsRemaining: 3,
    vault: 1
  });
  const needleTrailRef = useRef<MotionRibbonPool3D | null>(null);

  const crackActivePin = useCallback((isOverdrive = false, isPinpoint = false) => {
    const st = lockRef.current;
    const stage = stageRef.current;
    st.dir *= -1;
    st.pinsRemaining -= 1;

    const styleSnap = stage?.registerStyleAction(
      isOverdrive ? 180 : isPinpoint ? 155 : 105,
      isOverdrive ? 0 : isPinpoint ? 26 : 18,
      isOverdrive ? 'QUANTUM CRACK' : isPinpoint ? 'PERFECT TUMBLER!' : 'PIN CRACKED'
    );
    const mult = styleSnap?.multiplier ?? 1;
    const basePts = isOverdrive ? 80 : isPinpoint ? 45 * st.vault : 30 * st.vault;
    const earned = Math.round(basePts * mult);
    addScore(earned);

    const tx = Math.cos(st.targetAngle) * 3.1;
    const tz = Math.sin(st.targetAngle) * 3.1;
    audioController.playSpatialSfx(isOverdrive || isPinpoint ? 'powerup' : 'score', tx / 4, 1 + st.vault * 0.04);
    stage?.particles.burst(tx, 0.7, tz, isOverdrive || isPinpoint ? 34 : 24, isOverdrive ? 0x22d3ee : 0xf59e0b, 7.5);
    stage?.triggerImpactJuice({
      x: tx,
      y: 0.7,
      z: tz,
      colorHex: isOverdrive ? 0x22d3ee : isPinpoint ? 0xfde047 : 0xf59e0b,
      debrisCount: isOverdrive ? 18 : isPinpoint ? 14 : 10,
      trauma: isOverdrive ? 0.42 : isPinpoint ? 0.34 : 0.25,
      hitStopSec: isOverdrive ? 0.05 : isPinpoint ? 0.038 : 0.024,
      fovKick: isOverdrive ? 4.5 : isPinpoint ? 3.0 : 1.8,
      shockwaveRadius: isOverdrive ? 4.2 : isPinpoint ? 3.4 : 2.5
    });
    stage?.spawnFloatingText(
      isOverdrive ? `QUANTUM CRACK +${earned}` : isPinpoint ? `PERFECT! +${earned}` : `CLICK +${earned}`,
      tx,
      1.45,
      tz,
      isOverdrive ? '#22d3ee' : isPinpoint ? '#fde047' : '#facc15',
      { scale: isOverdrive || isPinpoint ? 1.3 : 1.1 }
    );

    if (st.pinsRemaining <= 0) {
      st.vault += 1;
      st.pinsRemaining = 2 + st.vault;
      st.speed = Math.min(5.2, 2.3 + st.vault * 0.25);
      setVaultLevel(st.vault);
      const vaultSnap = stage?.registerStyleAction(240, 32, 'VAULT BREACHED');
      const vaultBonus = Math.round(100 * (vaultSnap?.multiplier ?? 1));
      addScore(vaultBonus);
      stage?.particles.burst(0, 0.8, 0, 44, 0x22d3ee, 9.5);
      stage?.triggerImpactJuice({
        x: 0,
        y: 0.6,
        z: 0,
        colorHex: 0x22d3ee,
        debrisCount: 20,
        trauma: 0.48,
        fovKick: 6,
        shockwaveRadius: 5.2
      });
      stage?.triggerFinisherSlowMo(0.4, 0.32);
      stage?.spawnFloatingText(`VAULT ${st.vault - 1} OPEN! +${vaultBonus}`, 0, 1.85, 0, '#22d3ee', { scale: 1.35 });
      audioController.playLevelUp();
      audioController.playSpatialSfx('powerup', 0, 1.2);
    }
    setPinsLeft(st.pinsRemaining);
    st.targetAngle = (st.needleAngle + Math.PI * (0.45 + Math.random() * 1.1)) % (Math.PI * 2);
  }, [addScore]);

  const crackActivePinRef = useRef(crackActivePin);
  useEffect(() => {
    crackActivePinRef.current = crackActivePin;
  }, [crackActivePin]);

  const attemptStrike = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const stage = stageRef.current;
    if (stage?.isPhotoModeActive()) return;
    const st = lockRef.current;

    let diff = Math.abs(st.needleAngle - st.targetAngle) % (Math.PI * 2);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;

    if (diff < 0.38) {
      crackActivePin(false, diff < 0.14);
    } else {
      stage?.particles.burst(0, 0.8, 0, 38, 0xef4444, 9.5);
      stage?.triggerImpactJuice({
        x: 0,
        y: 0.8,
        z: 0,
        colorHex: 0xef4444,
        debrisCount: 16,
        trauma: 0.78,
        hitStopSec: 0.06,
        shockwaveRadius: 4.6
      });
      stage?.triggerFinisherSlowMo(0.42, 0.25);
      audioController.playSpatialSfx('explosion', 0, 0.9);
      audioController.playGameOver();
      triggerGameOver(scoreRef.current);
    }
  }, [crackActivePin, scoreRef, triggerGameOver]);

  const handleStart = useCallback(() => {
    lockRef.current = {
      needleAngle: 0,
      targetAngle: Math.PI * 0.65,
      dir: 1,
      speed: 2.3,
      pinsRemaining: 3,
      vault: 1
    };
    setVaultLevel(1);
    setPinsLeft(3);
    stageRef.current?.resetStyleRank();
    needleTrailRef.current?.reset();
    startWithCountdown();
  }, [startWithCountdown]);

  useEffect(() => {
    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY') {
          attemptStrike();
        }
      }
    });

    return () => {
      unsub();
    };
  }, [attemptStrike]);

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
        backgroundColor: 0x0c0905,
        fogColor: 0x0c0905,
        fogDensity: 0.015,
        initialPreset: 'chase',
        gridPrimaryColor: '#f59e0b',
        gridSecondaryColor: '#171108',
        cameraPresets: {
          chase: { position: [0, 8.8, 8.5], lookAt: [0, 0.3, 0], fov: 48 },
          isometric: { position: [7.5, 10.5, 7.5], lookAt: [0, 0.3, 0], fov: 45 },
          diorama: { position: [0, 13.5, 1.2], lookAt: [0, 0, 0], fov: 46 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    const vaultGroup = new THREE.Group();
    const steelMat = new THREE.MeshPhysicalMaterial({
      color: 0x334155,
      metalness: 0.88,
      roughness: 0.22,
      clearcoat: 0.85
    });
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      metalness: 0.85,
      roughness: 0.18,
      clearcoat: 0.9
    });

    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.38, 16, 48), steelMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.4;
    outerRing.castShadow = true;

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.14, 12, 36), goldMat);
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.44;

    const centerHub = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.65, 24), goldMat);
    centerHub.position.y = 0.325;
    centerHub.castShadow = true;

    // 12 Mechanical Tumbler Gear Spokes around the Vault
    const spokeGeo = createRoundedBoxGeometry(0.24, 0.28, 0.88, 0.06, 2);
    for (let s = 0; s < 12; s++) {
      const ang = (s / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, steelMat);
      spoke.position.set(Math.cos(ang) * 2.1, 0.35, Math.sin(ang) * 2.1);
      spoke.rotation.y = -ang + Math.PI / 2;
      vaultGroup.add(spoke);
    }

    vaultGroup.add(outerRing, innerRing, centerHub);
    stage.scene.add(vaultGroup);

    const targetOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshPhysicalMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.05,
        metalness: 0.5,
        roughness: 0.12,
        clearcoat: 1.0
      })
    );
    const targetHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.055, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    targetHalo.rotation.x = Math.PI / 2;
    targetOrb.add(targetHalo);
    stage.scene.add(targetOrb);

    const needleMesh = new THREE.Mesh(
      createRoundedBoxGeometry(0.28, 0.25, 1.15, 0.08, 2),
      new THREE.MeshPhysicalMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.1,
        metalness: 0.65,
        roughness: 0.14,
        clearcoat: 1.0
      })
    );
    stage.scene.add(needleMesh);

    const needleTrail = new MotionRibbonPool3D(stage.scene, {
      segments: 22,
      radius: 0.11,
      decayRate: 4.0,
      color: 0x22d3ee
    });
    needleTrailRef.current = needleTrail;

    stage.setOverdriveHandler(() => {
      if (gameStateRef.current !== 'playing') return;
      crackActivePinRef.current(true);
    });

    stage.startLoop((dt, elapsed) => {
      if (dt <= 0) return;
      innerRing.rotation.z = elapsed * 0.85;
      needleTrail.update(dt);
      if (gameStateRef.current !== 'playing') return;

      const st = lockRef.current;
      st.needleAngle = (st.needleAngle + st.dir * st.speed * dt + Math.PI * 2) % (Math.PI * 2);

      const nx = Math.cos(st.needleAngle) * 3.1;
      const nz = Math.sin(st.needleAngle) * 3.1;
      needleMesh.position.set(nx, 0.65, nz);
      needleMesh.rotation.y = -st.needleAngle;
      needleTrail.pushPoint(nx, 0.65, nz);

      const tx = Math.cos(st.targetAngle) * 3.1;
      const tz = Math.sin(st.targetAngle) * 3.1;
      targetOrb.position.set(tx, 0.68 + Math.sin(elapsed * 6) * 0.08, tz);
      targetOrb.rotation.y = elapsed * 4;
    });

    return () => {
      needleTrailRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-amber-500/20 touch-none select-none">
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full cursor-pointer touch-none"
        onPointerDown={attemptStrike}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-2 sm:gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-amber-400">
            <Lock className="w-3.5 h-3.5" /> BRANKAS #{vaultLevel}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-cyan-400 tabular-nums">
          <Unlock className="w-3.5 h-3.5" /> PIN TERSISA: {pinsLeft}
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-amber-400" /> Klik / Tekan Space Tepat Saat Jarum Biru Menyentuh Kristal Emas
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
        title="Neon Lock Breaker 3D"
        description="Buka silinder kombinasi brankas titanium 3D dengan mengetuk tepat saat indikator sejajar dengan pin!"
        themeColor="amber"
      />
    </div>
  );
}
