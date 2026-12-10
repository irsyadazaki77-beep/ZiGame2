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
  QualityLevel3D
} from '../../utils/threeStage';
import { createRoundedBoxGeometry } from '../../utils/proceduralModels3D';
import { Layers, Zap, RotateCw, ArrowDownToLine } from 'lucide-react';

const COLS = 10;
const ROWS = 16;

const TETROMINOES = [
  { shape: [[1, 1, 1, 1]], color: 0x06b6d4 }, // I
  {
    shape: [
      [1, 1],
      [1, 1]
    ],
    color: 0xfacc15
  }, // O
  {
    shape: [
      [0, 1, 0],
      [1, 1, 1]
    ],
    color: 0xa855f7
  }, // T
  {
    shape: [
      [1, 0, 0],
      [1, 1, 1]
    ],
    color: 0x3b82f6
  }, // J
  {
    shape: [
      [0, 0, 1],
      [1, 1, 1]
    ],
    color: 0xf97316
  }, // L
  {
    shape: [
      [0, 1, 1],
      [1, 1, 0]
    ],
    color: 0x22c55e
  }, // S
  {
    shape: [
      [1, 1, 0],
      [0, 1, 1]
    ],
    color: 0xef4444
  } // Z
];

export default function CyberTetrisGame({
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
    gameId: 'cyber-tetris',
    onGameOver,
    onScoreUpdate
  });

  const [linesCleared, setLinesCleared] = useState(0);
  const [level, setLevel] = useState(1);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const tetrisRef = useRef({
    board: Array.from({ length: ROWS }, () => Array(COLS).fill(0)) as number[][],
    bag: [] as number[],
    piece: TETROMINOES[0].shape,
    color: TETROMINOES[0].color,
    px: 3,
    py: 0,
    dropTimer: 0,
    lockTimer: 0,
    lockResets: 0,
    lines: 0,
    level: 1
  });

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const collides = useCallback((board: number[][], shape: number[][], nx: number, ny: number) => {
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const bx = nx + c;
        const by = ny + r;
        if (bx < 0 || bx >= COLS || by >= ROWS) return true;
        if (by >= 0 && board[by][bx] !== 0) return true;
      }
    }
    return false;
  }, []);

  const drawFrom7Bag = useCallback(() => {
    const t = tetrisRef.current;
    if (t.bag.length === 0) {
      const nextBag = [0, 1, 2, 3, 4, 5, 6];
      for (let i = nextBag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [nextBag[i], nextBag[j]] = [nextBag[j], nextBag[i]];
      }
      t.bag = nextBag;
    }
    return TETROMINOES[t.bag.pop() ?? 0];
  }, []);

  const spawnNextPiece = useCallback(() => {
    const t = tetrisRef.current;
    const pick = drawFrom7Bag();
    t.piece = pick.shape.map((row) => [...row]);
    t.color = pick.color;
    t.px = Math.floor((COLS - t.piece[0].length) / 2);
    t.py = 0;
    t.lockTimer = 0;
    t.lockResets = 0;
    if (collides(t.board, t.piece, t.px, t.py)) {
      stageRef.current?.triggerTrauma(0.75);
      audioController.playExplosion();
      audioController.playGameOver();
      triggerGameOver(scoreRef.current);
    }
  }, [collides, drawFrom7Bag, scoreRef, triggerGameOver]);

  const lockPiece = useCallback(() => {
    const t = tetrisRef.current;
    const stage = stageRef.current;
    for (let r = 0; r < t.piece.length; r++) {
      for (let c = 0; c < t.piece[r].length; c++) {
        if (t.piece[r][c]) {
          const by = t.py + r;
          const bx = t.px + c;
          if (by >= 0 && by < ROWS && bx >= 0 && bx < COLS) {
            t.board[by][bx] = t.color;
          }
        }
      }
    }

    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (t.board[r].every((cell) => cell !== 0)) {
        t.board.splice(r, 1);
        t.board.unshift(Array(COLS).fill(0));
        cleared += 1;
        r += 1;
      }
    }

    const piecePan = Math.max(-0.9, Math.min(0.9, (t.px - COLS * 0.5) / (COLS * 0.5)));

    if (cleared > 0) {
      t.lines += cleared;
      t.level = 1 + Math.floor(t.lines / 5);
      setLinesCleared(t.lines);
      setLevel(t.level);
      const pts = [0, 100, 250, 500, 800][Math.min(4, cleared)] * t.level;
      const clearLabel = ['', 'SINGLE!', 'DOUBLE!', 'TRIPLE!', 'TETRIS!'][Math.min(4, cleared)];
      addScore(pts);
      stage?.particles.burst(0, 4, 0, 28 * cleared, 0x22d3ee, 8.5);
      stage?.triggerImpactJuice({
        x: 0,
        y: 3.5,
        z: 0,
        colorHex: cleared >= 4 ? 0xfacc15 : 0x22d3ee,
        hitStopSec: cleared >= 3 ? 0.055 : 0.035,
        trauma: 0.28 + cleared * 0.12,
        chromatic: cleared >= 4 ? 0.88 : 0.45 + cleared * 0.1,
        fovKick: cleared >= 2 ? 2 + cleared : 0,
        shockwaveRadius: 4.5 + cleared
      });
      stage?.spawnFloatingText(
        `${clearLabel} +${pts}`,
        0,
        5.0,
        0,
        cleared >= 4 ? '#facc15' : '#22d3ee',
        { scale: cleared >= 4 ? 1.4 : 1.15 }
      );
      audioController.playSpatialSfx('combo', piecePan, 1 + cleared * 0.14);
      audioController.syncIntensityFromGameplay(cleared * 2 + t.level, t.level >= 4);
    } else {
      addScore(10);
      audioController.playSpatialSfx('hit', piecePan, 1.25);
    }

    spawnNextPiece();
  }, [addScore, spawnNextPiece]);

  const movePiece = useCallback(
    (dx: number, dy: number, instantLockOnBottom = false) => {
      if (gameStateRef.current !== 'playing') return false;
      const t = tetrisRef.current;
      if (!collides(t.board, t.piece, t.px + dx, t.py + dy)) {
        t.px += dx;
        t.py += dy;
        if (dx !== 0 && t.lockResets < 6) {
          t.lockTimer = 0;
          t.lockResets += 1;
        }
        return true;
      } else if (dy > 0 && instantLockOnBottom) {
        lockPiece();
      }
      return false;
    },
    [collides, lockPiece]
  );

  const rotatePiece = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const t = tetrisRef.current;
    const rotated = t.piece[0].map((_, idx) => t.piece.map((row) => row[idx]).reverse());
    // Modern SRS Wall-Kick offsets so rotations near walls & stacks feel effortless
    const kicks = [0, -1, 1, -2, 2];
    for (const kickX of kicks) {
      if (!collides(t.board, rotated, t.px + kickX, t.py)) {
        t.piece = rotated;
        t.px += kickX;
        if (t.lockResets < 6) {
          t.lockTimer = 0;
          t.lockResets += 1;
        }
        audioController.playClick();
        return;
      }
    }
  }, [collides]);

  const hardDrop = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const t = tetrisRef.current;
    let droppedRows = 0;
    while (!collides(t.board, t.piece, t.px, t.py + 1)) {
      t.py += 1;
      droppedRows += 1;
    }
    if (droppedRows > 0) addScore(droppedRows * 2);
    stageRef.current?.triggerTrauma(0.24);
    stageRef.current?.triggerHitStop(0.022);
    stageRef.current?.triggerChromaticPulse(0.28);
    lockPiece();
  }, [addScore, collides, lockPiece]);

  const handleStart = useCallback(() => {
    tetrisRef.current = {
      board: Array.from({ length: ROWS }, () => Array(COLS).fill(0)),
      bag: [],
      piece: TETROMINOES[0].shape,
      color: TETROMINOES[0].color,
      px: 3,
      py: 0,
      dropTimer: 0,
      lockTimer: 0,
      lockResets: 0,
      lines: 0,
      level: 1
    };
    const pick = drawFrom7Bag();
    tetrisRef.current.piece = pick.shape.map((row) => [...row]);
    tetrisRef.current.color = pick.color;
    tetrisRef.current.px = Math.floor((COLS - tetrisRef.current.piece[0].length) / 2);
    setLinesCleared(0);
    setLevel(1);
    stageRef.current?.resetStyleRank();
    startWithCountdown();
  }, [drawFrom7Bag, startWithCountdown]);

  useEffect(() => {
    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'LEFT') movePiece(-1, 0);
        else if (action === 'RIGHT') movePiece(1, 0);
        else if (action === 'DOWN') movePiece(0, 1);
        else if (action === 'UP') rotatePiece();
        else if (action === 'PRIMARY' || action === 'ACTION_PRIMARY') hardDrop();
      }
    });

    return () => {
      unsub();
    };
  }, [hardDrop, movePiece, rotatePiece]);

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
        backgroundColor: 0x0a0d16,
        fogColor: 0x0a0d16,
        fogDensity: 0.012,
        initialPreset: 'chase',
        gridPrimaryColor: '#38bdf8',
        gridSecondaryColor: '#0f1420',
        cameraPresets: {
          chase: { position: [0, 5.2, 13.8], lookAt: [0, 4.8, 0], fov: 50 },
          isometric: { position: [7.5, 7.8, 12.5], lookAt: [0, 4.8, 0], fov: 46 },
          diorama: { position: [0, 5.8, 15.2], lookAt: [0, 4.8, 0], fov: 45 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    const cellStep = 0.62;
    const towerW = COLS * cellStep;
    const towerH = ROWS * cellStep;

    // Sculpted Architectural Satin-Titanium Matrix Frame & Recessed Accent Rails
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e2536,
      metalness: 0.78,
      roughness: 0.34
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.32,
      metalness: 0.4,
      roughness: 0.3
    });

    const pillarGeo = createRoundedBoxGeometry(0.24, towerH + 0.5, 0.82, 3, 0.055);
    const pillarL = new THREE.Mesh(pillarGeo, frameMat);
    pillarL.position.set(-towerW / 2 - 0.18, towerH / 2 + 0.04, 0);
    const pillarR = new THREE.Mesh(pillarGeo, frameMat);
    pillarR.position.set(towerW / 2 + 0.18, towerH / 2 + 0.04, 0);

    const railGeo = createRoundedBoxGeometry(0.035, towerH + 0.1, 0.045, 1, 0.01);
    const railL = new THREE.Mesh(railGeo, trimMat);
    railL.position.set(-towerW / 2 - 0.04, towerH / 2 + 0.04, 0.38);
    const railR = new THREE.Mesh(railGeo, trimMat);
    railR.position.set(towerW / 2 + 0.04, towerH / 2 + 0.04, 0.38);

    const basePedestal = new THREE.Mesh(
      createRoundedBoxGeometry(towerW + 0.72, 0.28, 1.08, 3, 0.065),
      frameMat
    );
    basePedestal.position.set(0, 0.06, 0);

    const backplate = new THREE.Mesh(
      new THREE.PlaneGeometry(towerW, towerH),
      new THREE.MeshStandardMaterial({
        color: 0x0d121d,
        metalness: 0.55,
        roughness: 0.48,
        transparent: true,
        opacity: 0.82
      })
    );
    backplate.position.set(0, towerH / 2 + 0.04, -0.34);

    const dangerLine = new THREE.Mesh(
      createRoundedBoxGeometry(towerW, 0.035, 0.68, 1, 0.015),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.45
      })
    );
    dangerLine.position.set(0, towerH - cellStep * 1.5, 0);

    stage.scene.add(pillarL, pillarR, railL, railR, basePedestal, backplate, dangerLine);

    // Instanced Smooth Chamfered 3D Crystal Cubes for Board + Active Piece
    const totalCells = COLS * ROWS;
    const cubeGeo = createRoundedBoxGeometry(0.55, 0.55, 0.55, 3, 0.1);
    const cubeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.28,
      roughness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16
    });
    const instanced = new THREE.InstancedMesh(cubeGeo, cubeMat, totalCells);
    instanced.frustumCulled = false;
    stage.scene.add(instanced);

    // 3D Ghost Landing Projection (up to 16 cells)
    const ghostGeo = createRoundedBoxGeometry(0.54, 0.54, 0.54, 2, 0.08);
    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.22,
      roughness: 0.4,
      metalness: 0.2
    });
    const ghostInstanced = new THREE.InstancedMesh(ghostGeo, ghostMat, 16);
    ghostInstanced.frustumCulled = false;
    stage.scene.add(ghostInstanced);

    const dummyMat = new THREE.Matrix4();
    const dummyCol = new THREE.Color();

    // Overdrive Ultimate: Matrix Bottom-2-Row Plasma Purge
    stage.setOverdriveHandler(() => {
      const t = tetrisRef.current;
      t.board.splice(ROWS - 2, 2);
      t.board.unshift(Array(COLS).fill(0), Array(COLS).fill(0));
      addScore(350);
      stage.debris.spawn(0, 1.0, 0, 20, 0x22d3ee, 9.5);
      stage.spawnFloatingText('MATRIX PURGE +350!', 0, 5.2, 0, '#facc15', { scale: 1.35 });
    });

    stage.startLoop((dt) => {
      const t = tetrisRef.current;

      if (gameStateRef.current === 'playing') {
        const dropInterval = Math.max(0.14, 0.68 - (t.level - 1) * 0.055);
        const onFloor = collides(t.board, t.piece, t.px, t.py + 1);
        if (onFloor) {
          // Lock-delay Coyote Grace (380ms) for slick last-moment slides & wall-kick rotations
          t.lockTimer += dt;
          if (t.lockTimer >= 0.38) {
            t.lockTimer = 0;
            lockPiece();
          }
        } else {
          t.lockTimer = 0;
          t.dropTimer += dt;
          if (t.dropTimer >= dropInterval) {
            t.dropTimer = 0;
            movePiece(0, 1, false);
          }
        }
      }

      // Compute Ghost Piece Landing Row
      let ghostY = t.py;
      while (!collides(t.board, t.piece, t.px, ghostY + 1)) {
        ghostY += 1;
      }

      let gIdx = 0;
      for (let pr = 0; pr < t.piece.length; pr++) {
        for (let pc = 0; pc < t.piece[pr].length; pc++) {
          if (t.piece[pr][pc] && ghostY > t.py && gIdx < 16) {
            const gc = t.px + pc;
            const gr = ghostY + pr;
            const wx = (gc - (COLS - 1) / 2) * cellStep;
            const wy = (ROWS - 1 - gr) * cellStep + 0.32;
            dummyMat.makeScale(0.96, 0.96, 0.96);
            dummyMat.setPosition(wx, wy, 0);
            ghostInstanced.setMatrixAt(gIdx++, dummyMat);
          }
        }
      }
      while (gIdx < 16) {
        dummyMat.makeScale(0, 0, 0);
        dummyMat.setPosition(0, -999, 0);
        ghostInstanced.setMatrixAt(gIdx++, dummyMat);
      }
      ghostInstanced.instanceMatrix.needsUpdate = true;

      // Render Board + Active Piece into InstancedMesh
      let idx = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          let cellColor = t.board[r][c];
          const pr = r - t.py;
          const pc = c - t.px;
          if (
            pr >= 0 &&
            pr < t.piece.length &&
            pc >= 0 &&
            pc < t.piece[pr].length &&
            t.piece[pr][pc]
          ) {
            cellColor = t.color;
          }

          if (cellColor !== 0) {
            const wx = (c - (COLS - 1) / 2) * cellStep;
            const wy = (ROWS - 1 - r) * cellStep + 0.32;
            dummyMat.makeScale(1, 1, 1);
            dummyMat.setPosition(wx, wy, 0);
            instanced.setMatrixAt(idx, dummyMat);
            dummyCol.setHex(cellColor);
            instanced.setColorAt(idx, dummyCol);
          } else {
            dummyMat.makeScale(0, 0, 0);
            dummyMat.setPosition(0, -999, 0);
            instanced.setMatrixAt(idx, dummyMat);
          }
          idx++;
        }
      }
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    });

    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, collides, lockPiece, movePiece]);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] bg-[#0a0d16] overflow-hidden rounded-2xl border border-white/[0.08] touch-none select-none">
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full touch-none"
        onPointerDown={(e) => {
          swipeStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          if (!swipeStartRef.current) return;
          const dx = e.clientX - swipeStartRef.current.x;
          const dy = e.clientY - swipeStartRef.current.y;
          swipeStartRef.current = null;
          if (Math.abs(dx) < 16 && Math.abs(dy) < 16) {
            rotatePiece();
          } else if (Math.abs(dx) > Math.abs(dy)) {
            if (dx < -22) movePiece(-1, 0);
            else if (dx > 22) movePiece(1, 0);
          } else if (dy > 48) {
            hardDrop();
          } else if (dy > 20) {
            movePiece(0, 1);
          }
        }}
        onPointerCancel={() => {
          swipeStartRef.current = null;
        }}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-2 sm:gap-3 rounded-xl border border-white/[0.08] bg-[#0b0e14]/90 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs text-zinc-300 tabular-nums">
          <span className="flex items-center gap-1.5 font-medium text-white">
            <Layers className="w-3.5 h-3.5 text-sky-400" /> Lv {level} · {linesCleared} baris
          </span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span>Skor <strong className="text-white">{score}</strong></span>
        </div>
      </div>

      {gameState === 'playing' && (
        <div className="pointer-events-auto absolute inset-x-3 bottom-24 z-10 flex items-center justify-between gap-1.5 sm:hidden pb-[env(safe-area-inset-bottom)]">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              movePiece(-1, 0);
            }}
            className="min-h-[44px] flex-1 rounded-xl border border-cyan-500/35 bg-slate-950/90 text-xs font-bold text-white active:bg-cyan-500 active:text-slate-950"
            aria-label="Geser Kiri"
          >
            ◀
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              rotatePiece();
            }}
            className="min-h-[44px] flex-1 rounded-xl border border-cyan-500/35 bg-slate-950/90 text-xs font-bold text-cyan-300 flex items-center justify-center active:bg-cyan-500 active:text-slate-950"
            aria-label="Putar Balok"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              movePiece(0, 1);
            }}
            className="min-h-[44px] flex-1 rounded-xl border border-cyan-500/35 bg-slate-950/90 text-xs font-bold text-white active:bg-cyan-500 active:text-slate-950"
            aria-label="Turun"
          >
            ▼
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              movePiece(1, 0);
            }}
            className="min-h-[44px] flex-1 rounded-xl border border-cyan-500/35 bg-slate-950/90 text-xs font-bold text-white active:bg-cyan-500 active:text-slate-950"
            aria-label="Geser Kanan"
          >
            ▶
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              hardDrop();
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold flex items-center gap-1 active:bg-cyan-400 whitespace-nowrap"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" /> Drop
          </button>
        </div>
      )}

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-cyan-400" /> A/D: Geser · W/Up: Putar · Space: Hard Drop 3D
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
        title="Cyber Tetris Pulse 3D"
        description="Susun balok kristal Tetrimino 3D di menara matriks kaca dan ledakkan baris penuh!"
        themeColor="cyan"
      />
    </div>
  );
}
