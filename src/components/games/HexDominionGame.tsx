import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController } from '../../sdk/audioController';
import { useGameEngine } from '../../hooks/useGameEngine';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D
} from '../../utils/threeStage';
import { Hexagon, Swords } from 'lucide-react';

type HexOwner = 'neutral' | 'player' | 'ai';

interface HexTile3D {
  id: number;
  q: number;
  r: number;
  owner: HexOwner;
  power: number;
  x: number;
  z: number;
  baseMesh: THREE.Mesh;
  unitMesh: THREE.Mesh;
}

const OWNER_COLORS: Record<HexOwner, number> = {
  neutral: 0x334155,
  player: 0x6366f1,
  ai: 0xef4444
};

export default function HexDominionGame({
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
    recordMistake
  } = useGameEngine({
    gameId: 'hex-dominion',
    onGameOver,
    onScoreUpdate
  });

  const [turnCount, setTurnCount] = useState(1);
  const [playerHexes, setPlayerHexes] = useState(3);
  const [aiHexes, setAiHexes] = useState(3);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('isometric');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const tilesRef = useRef<HexTile3D[]>([]);
  const resetBoardRef = useRef<() => void>(() => {});

  const syncTileVisuals = useCallback((tile: HexTile3D) => {
    const mat = tile.baseMesh.material as THREE.MeshPhysicalMaterial;
    mat.color.setHex(OWNER_COLORS[tile.owner]);
    mat.emissive.setHex(tile.owner === 'neutral' ? 0x0f172a : OWNER_COLORS[tile.owner]);
    mat.emissiveIntensity = tile.owner === 'neutral' ? 0.15 : 0.58;

    const heightScale = tile.owner === 'neutral' ? 1 : 1 + Math.min(1.6, (tile.power - 1) * 0.28);
    tile.baseMesh.scale.y = heightScale;
    tile.baseMesh.position.y = 0.28 * heightScale;

    tile.unitMesh.visible = tile.owner !== 'neutral';
    const uMat = tile.unitMesh.material as THREE.MeshPhysicalMaterial;
    uMat.color.setHex(tile.owner === 'player' ? 0x38bdf8 : 0xfb7185);
    uMat.emissive.setHex(tile.owner === 'player' ? 0x0284c7 : 0xe11d48);
    const scale = 0.65 + Math.min(1.2, tile.power * 0.18);
    tile.unitMesh.scale.set(scale, scale, scale);
  }, []);

  const executeTileCommand = useCallback(
    (targetTile: HexTile3D) => {
      if (gameStateRef.current !== 'playing') return;
      const stage = stageRef.current;
      const tiles = tilesRef.current;

      const pan = Math.max(-0.9, Math.min(0.9, targetTile.x / 5.5));
      const wasEnemy = targetTile.owner === 'ai';

      // Player action: Reinforce owned tile or capture adjacent neutral/enemy tile
      if (targetTile.owner === 'player') {
        targetTile.power += 2;
        const snap = stage?.registerStyleAction(65, 12, 'HEX FORTIFIED');
        const earned = Math.round(20 * (snap?.multiplier ?? 1));
        addScore(earned);
        stage?.spawnFloatingText(`FORTIFY +${earned}`, targetTile.x, 1.45, targetTile.z, '#38bdf8', { scale: 1.0 });
        stage?.triggerShockwave(targetTile.x, 0.08, targetTile.z, 0x38bdf8, 2.4, 0.36);
        stage?.triggerChromaticPulse(0.24);
        audioController.playSpatialSfx('powerup', pan, 1.08);
      } else {
        targetTile.owner = 'player';
        targetTile.power = Math.max(2, targetTile.power);
        const snap = stage?.registerStyleAction(wasEnemy ? 135 : 90, wasEnemy ? 22 : 14, wasEnemy ? 'HEX CONQUERED' : 'SECTOR CLAIMED');
        const earned = Math.round((wasEnemy ? 65 : 45) * (snap?.multiplier ?? 1));
        addScore(earned);
        stage?.spawnFloatingText(
          wasEnemy ? `CONQUERED +${earned}!` : `CAPTURED +${earned}!`,
          targetTile.x,
          1.55,
          targetTile.z,
          wasEnemy ? '#facc15' : '#818cf8',
          { scale: wasEnemy ? 1.25 : 1.15 }
        );
        if (wasEnemy) {
          stage?.triggerImpactJuice({
            x: targetTile.x,
            y: 0.65,
            z: targetTile.z,
            colorHex: 0x6366f1,
            hitStopSec: 0.045,
            trauma: 0.42,
            chromatic: 0.62,
            fovKick: 3,
            shockwaveRadius: 3.6,
            debrisCount: 12
          });
          audioController.playSpatialSfx('capture', pan, 1.05);
        } else {
          stage?.triggerShockwave(targetTile.x, 0.08, targetTile.z, 0x38bdf8, 2.4, 0.36);
          audioController.playSpatialSfx('combo', pan, 1.0);
        }
      }
      syncTileVisuals(targetTile);
      stage?.particles.burst(targetTile.x, 0.85, targetTile.z, 22, 0x6366f1, 6.8);

      // Tactical AI Counter-Move scaled by adaptive director skill
      const aiCandidates = tiles.filter((t) => t.owner !== 'ai');
      if (aiCandidates.length > 0) {
        const aiOwned = tiles.filter((t) => t.owner === 'ai');
        const isAdjacentToAi = (cand: HexTile3D) =>
          aiOwned.some((a) => {
            const dq = Math.abs(a.q - cand.q);
            const dr = Math.abs(a.r - cand.r);
            const ds = Math.abs((-a.q - a.r) - (-cand.q - cand.r));
            return Math.max(dq, dr, ds) === 1;
          });

        let aiPick: HexTile3D;
        if (Math.random() < 0.35 + director.getAiSkillLevel(2) * 0.55) {
          // Smart frontier choice: prefer adjacent neutral or weakly fortified player hex
          const frontier = aiCandidates.filter(isAdjacentToAi);
          const pool = frontier.length > 0 ? frontier : aiCandidates;
          pool.sort((a, b) => {
            const scoreA = (a.owner === 'player' ? (a.power <= 2 ? 3 : 1) : 2) - a.power * 0.25;
            const scoreB = (b.owner === 'player' ? (b.power <= 2 ? 3 : 1) : 2) - b.power * 0.25;
            return scoreB - scoreA;
          });
          aiPick = pool[0];
        } else {
          aiPick = aiCandidates[Math.floor(Math.random() * aiCandidates.length)];
        }

        if (aiPick.owner === 'player' && aiPick.power > 2) {
          aiPick.power -= 1;
        } else {
          if (aiPick.owner === 'player') recordMistake(0.45);
          aiPick.owner = 'ai';
          aiPick.power = 2;
        }
        syncTileVisuals(aiPick);
        stage?.particles.burst(aiPick.x, 0.85, aiPick.z, 14, 0xef4444, 5.5);
        stage?.triggerShockwave(aiPick.x, 0.08, aiPick.z, 0xef4444, 2.2, 0.32);
        audioController.playSpatialSfx('hit', Math.max(-0.9, Math.min(0.9, aiPick.x / 5.5)), 0.78);
      }

      const pCount = tiles.filter((t) => t.owner === 'player').length;
      const aCount = tiles.filter((t) => t.owner === 'ai').length;
      setPlayerHexes(pCount);
      setAiHexes(aCount);
      setTurnCount((c) => c + 1);
      audioController.syncIntensityFromGameplay(pCount, aCount >= pCount && aCount >= 6);

      if (pCount === 0 || aCount === 0 || tiles.every((t) => t.owner !== 'neutral')) {
        if (pCount >= aCount) {
          addScore(200);
          audioController.playLevelUp();
          stage?.triggerImpactJuice({
            x: 0,
            y: 0.8,
            z: 0,
            colorHex: 0xfacc15,
            hitStopSec: 0.06,
            trauma: 0.52,
            chromatic: 0.8,
            fovKick: 5,
            shockwaveRadius: 7.5,
            debrisCount: 18
          });
          resetBoardRef.current();
        } else {
          audioController.playGameOver();
          triggerGameOver(scoreRef.current);
        }
      }
    },
    [addScore, director, recordMistake, scoreRef, syncTileVisuals, triggerGameOver]
  );

  const handleStart = useCallback(() => {
    setTurnCount(1);
    stageRef.current?.resetStyleRank();
    resetBoardRef.current();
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
    const container = mountRef.current;
    if (!container) return;

    let stage: ThreeStageController;
    try {
      stage = new ThreeStageController({
        container,
        backgroundColor: 0x060916,
        fogColor: 0x060916,
        fogDensity: 0.015,
        initialPreset: 'isometric',
        gridPrimaryColor: '#6366f1',
        gridSecondaryColor: '#080d1e',
        cameraPresets: {
          isometric: { position: [9.5, 13.5, 9.5], lookAt: [0, 0.3, 0], fov: 45 },
          chase: { position: [0, 9.5, 12.5], lookAt: [0, 0.3, 0], fov: 50 },
          diorama: { position: [0, 17.5, 1.8], lookAt: [0, 0, 0], fov: 46 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Build 19-Tile 3D Hexagonal Archipelago (Radius 2 axial hex grid) with Studio PBR clearcoat
    const hexRadius = 1.25;
    const hexGeo = new THREE.CylinderGeometry(hexRadius * 0.92, hexRadius * 0.98, 0.55, 6);
    const unitGeo = new THREE.OctahedronGeometry(0.42, 0);
    const createdTiles: HexTile3D[] = [];
    let idCounter = 0;

    for (let q = -2; q <= 2; q++) {
      const r1 = Math.max(-2, -q - 2);
      const r2 = Math.min(2, -q + 2);
      for (let r = r1; r <= r2; r++) {
        const x = hexRadius * 1.75 * (q + r / 2);
        const z = hexRadius * 1.52 * r;
        const baseMat = new THREE.MeshPhysicalMaterial({
          color: OWNER_COLORS.neutral,
          roughness: 0.24,
          metalness: 0.72,
          clearcoat: 0.85,
          clearcoatRoughness: 0.14
        });
        const baseMesh = new THREE.Mesh(hexGeo, baseMat);
        baseMesh.position.set(x, 0.28, z);
        baseMesh.castShadow = true;
        baseMesh.receiveShadow = true;
        stage.scene.add(baseMesh);

        const unitMat = new THREE.MeshPhysicalMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.65,
          roughness: 0.14,
          metalness: 0.35,
          clearcoat: 1.0
        });
        const unitMesh = new THREE.Mesh(unitGeo, unitMat);
        unitMesh.position.set(x, 0.95, z);
        stage.scene.add(unitMesh);

        const tile: HexTile3D = {
          id: idCounter++,
          q,
          r,
          owner: 'neutral',
          power: 1,
          x,
          z,
          baseMesh,
          unitMesh
        };
        baseMesh.userData.tile = tile;
        unitMesh.userData.tile = tile;
        createdTiles.push(tile);
      }
    }
    tilesRef.current = createdTiles;

    stage.setOverdriveHandler(() => {
      if (gameStateRef.current !== 'playing') return;
      const targets = createdTiles.filter((t) => t.owner !== 'player').slice(0, 2);
      targets.forEach((t) => {
        t.owner = 'player';
        t.power = Math.max(3, t.power + 1);
        syncTileVisuals(t);
        stage.particles.burst(t.x, 0.95, t.z, 26, 0x38bdf8, 8.5);
        stage.triggerShockwave(t.x, 0.1, t.z, 0x38bdf8, 3.6, 0.4);
      });
      const pCount = createdTiles.filter((t) => t.owner === 'player').length;
      const aCount = createdTiles.filter((t) => t.owner === 'ai').length;
      setPlayerHexes(pCount);
      setAiHexes(aCount);
      addScore(180);
      stage.spawnFloatingText('ORBITAL HEX SURGE +180!', 0, 2.0, 0, '#38bdf8', { scale: 1.35 });
    });

    resetBoardRef.current = () => {
      createdTiles.forEach((t, idx) => {
        if (idx < 3) {
          t.owner = 'player';
          t.power = 2;
        } else if (idx >= createdTiles.length - 3) {
          t.owner = 'ai';
          t.power = 2;
        } else {
          t.owner = 'neutral';
          t.power = 1;
        }
        syncTileVisuals(t);
      });
      setPlayerHexes(3);
      setAiHexes(3);
    };
    resetBoardRef.current();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      if (gameStateRef.current !== 'playing') return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      raycaster.setFromCamera(pointer, stage.camera);
      const meshes = createdTiles.map((t) => t.baseMesh);
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hitTile = hits[0].object.userData.tile as HexTile3D | undefined;
        if (hitTile) {
          executeTileCommand(hitTile);
        }
      }
    };

    container.addEventListener('pointerdown', onPointerDown);

    stage.startLoop((dt, elapsed) => {
      for (const t of createdTiles) {
        if (t.unitMesh.visible) {
          t.unitMesh.rotation.y = elapsed * 2.2 + t.id;
          t.unitMesh.position.y = 0.95 + Math.sin(elapsed * 3.5 + t.id) * 0.1;
        }
      }
    });

    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      stage.dispose();
      stageRef.current = null;
    };
  }, [executeTileCommand, syncTileVisuals]);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-indigo-500/20 select-none">
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-pointer touch-none" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-indigo-400">
            <Hexagon className="w-3.5 h-3.5" /> GILIRAN {turnCount}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="text-indigo-400 font-semibold">ANDA: {playerHexes} HEX</span>
          <span aria-hidden="true">·</span>
          <span className="text-rose-400 font-semibold">AI: {aiHexes} HEX</span>
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Swords className="w-3 h-3 text-indigo-400" /> Klik Petak Heksagonal 3D untuk Menguasai Wilayah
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
        title="Hex Dominion 3D"
        description="Kuasai kepulauan heksagonal 3D! Klik petak heksagon untuk mengerahkan unit siber dan mengalahkan komandan AI."
        themeColor="indigo"
      />
    </div>
  );
}
