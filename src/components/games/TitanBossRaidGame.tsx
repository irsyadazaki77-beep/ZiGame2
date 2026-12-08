import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { audioController, useGameEngine } from '../../sdk';
import { inputManager } from '../../services/inputService';
import {
  ThreeStageController,
  createWetAsphaltMaps,
  MotionRibbonPool3D,
  triggerMeshHitFlash,
  type CameraPreset3D,
  type QualityLevel3D,
} from '../../utils/threeStage';
import { recordBossRaidDamage } from '../../services/bossRaidService';
import { screenShake } from '../../utils/screenShake';
import { haptics } from '../../utils/haptics';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import { Shield, Zap, Crosshair, Flame, Trophy, Sparkles } from 'lucide-react';

interface GameProps {
  onScoreUpdate: (score: number) => void;
  onGameOver: (score: number) => void;
  highScore: number;
}

interface PlayerBolt {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vz: number;
  damage: number;
}

interface BossProjectile {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  nearDodged: boolean;
}

const MAX_PLAYER_BOLTS = 44;
const MAX_BOSS_ORBS = 48;
const ARENA_HALF_X = 11.2;
const PLAYER_MIN_Z = 2.0;
const PLAYER_MAX_Z = 12.6;
const BOSS_Z = -9.6;

const _boltDummy = new THREE.Object3D();
const _orbDummy = new THREE.Object3D();
const _camTargetPos = new THREE.Vector3();
const _camDampedPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();

function buildPlayerInterceptor(isSoftwareGl: boolean): {
  group: THREE.Group;
  shieldBubble: THREE.Mesh;
  thrusterL: THREE.Mesh;
  thrusterR: THREE.Mesh;
} {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0x06b6d4,
    metalness: 0.85,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const darkCarbonMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.65,
    roughness: 0.4,
  });
  const neonCyanMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.3,
    roughness: 0.2,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1224,
    metalness: 0.1,
    roughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.78,
    transparent: true,
    opacity: isSoftwareGl ? 0.6 : 0.92,
  });

  // Main sleek fuselage
  const hullGeo = new RoundedBoxGeometry(0.95, 0.36, 2.35, 3, 0.1);
  const fuselage = new THREE.Mesh(hullGeo, hullMat);
  fuselage.position.set(0, 0.55, 0);
  fuselage.castShadow = !isSoftwareGl;
  group.add(fuselage);

  // Tapered nose cone
  const noseGeo = new THREE.ConeGeometry(0.42, 1.0, 6);
  noseGeo.rotateX(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, darkCarbonMat);
  nose.position.set(0, 0.55, -1.62);
  group.add(nose);

  // Glass cockpit canopy
  const canopy = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.28, 1.02, 2, 0.1), canopyMat);
  canopy.position.set(0, 0.8, -0.15);
  group.add(canopy);

  // Swept wing blades
  const wingGeo = new RoundedBoxGeometry(3.25, 0.09, 0.86, 2, 0.03);
  const wings = new THREE.Mesh(wingGeo, darkCarbonMat);
  wings.position.set(0, 0.49, 0.3);
  wings.castShadow = !isSoftwareGl;
  group.add(wings);

  // Wingtip Plasma Rails
  const railGeo = new RoundedBoxGeometry(0.16, 0.14, 1.45, 2, 0.03);
  const railL = new THREE.Mesh(railGeo, neonCyanMat);
  railL.position.set(-1.58, 0.52, -0.05);
  const railR = railL.clone();
  railR.position.x = 1.58;
  group.add(railL, railR);

  // Twin Thruster Flames
  const thrusterGeo = new THREE.ConeGeometry(0.18, 0.75, 10);
  thrusterGeo.rotateX(Math.PI / 2);
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.8,
    transparent: true,
    opacity: 0.9,
  });
  const thrusterL = new THREE.Mesh(thrusterGeo, thrusterMat);
  thrusterL.position.set(-0.3, 0.52, 1.46);
  const thrusterR = thrusterL.clone();
  thrusterR.position.x = 0.3;
  group.add(thrusterL, thrusterR);

  // Energy Shield Bubble (visible during Dash / Invulnerability)
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.75, 18, 14),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    })
  );
  shieldBubble.position.set(0, 0.56, 0);
  shieldBubble.visible = false;
  group.add(shieldBubble);

  return { group, shieldBubble, thrusterL, thrusterR };
}

function buildChronoTitanBoss(isSoftwareGl: boolean): {
  root: THREE.Group;
  coreMesh: THREE.Mesh;
  leftPylon: THREE.Group;
  rightPylon: THREE.Group;
  shieldRing: THREE.Group;
  shieldPlates: THREE.Mesh[];
} {
  const root = new THREE.Group();

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e1b4b,
    metalness: 0.85,
    roughness: 0.22,
    clearcoat: 0.9,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x312e81,
    metalness: 0.7,
    roughness: 0.3,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({
    color: 0xfb7185,
    emissive: 0xf43f5e,
    emissiveIntensity: 2.35,
    roughness: 0.15,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 3.1,
    roughness: 0.1,
  });

  // Towering Armored Torso
  const torso = new THREE.Mesh(new RoundedBoxGeometry(4.2, 3.6, 2.6, 3, 0.18), armorMat);
  torso.position.set(0, 2.75, 0);
  torso.castShadow = !isSoftwareGl;
  root.add(torso);

  // Crown & Optic Visor
  const head = new THREE.Mesh(new RoundedBoxGeometry(1.9, 1.15, 1.5, 2, 0.12), trimMat);
  head.position.set(0, 5.0, 0.15);
  root.add(head);

  const visor = new THREE.Mesh(new RoundedBoxGeometry(1.55, 0.24, 0.2, 2, 0.04), crimsonMat);
  visor.position.set(0, 5.05, 0.88);
  root.add(visor);

  // Exposed Quantum Reactor Core (Weak Point)
  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 1), coreMat);
  coreMesh.position.set(0, 2.85, 1.38);
  root.add(coreMesh);

  const coreCollar = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.12, 10, 24), crimsonMat);
  coreCollar.position.set(0, 2.85, 1.32);
  root.add(coreCollar);

  // Twin Floating Shoulder Pylons
  const buildPylon = (side: -1 | 1) => {
    const pylon = new THREE.Group();
    const pod = new THREE.Mesh(new RoundedBoxGeometry(1.45, 2.4, 1.75, 2, 0.14), armorMat);
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.8, 12), crimsonMat);
    emitter.rotation.x = Math.PI / 2;
    emitter.position.set(0, -0.45, 0.95);
    const fin = new THREE.Mesh(new RoundedBoxGeometry(0.25, 2.8, 1.1, 2, 0.05), crimsonMat);
    fin.position.set(side * 0.72, 0.35, -0.1);
    pylon.add(pod, emitter, fin);
    pylon.position.set(side * 3.35, 3.25, 0.2);
    return pylon;
  };
  const leftPylon = buildPylon(-1);
  const rightPylon = buildPylon(1);
  root.add(leftPylon, rightPylon);

  // Phase 2+ Orbital Aegis Shield Ring
  const shieldRing = new THREE.Group();
  shieldRing.position.set(0, 2.8, 0.6);
  const shieldPlates: THREE.Mesh[] = [];
  const plateGeo = new RoundedBoxGeometry(2.1, 2.6, 0.22, 2, 0.05);
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.5,
    transparent: true,
    opacity: 0.72,
    roughness: 0.15,
  });

  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(Math.cos(angle) * 3.6, 0, Math.sin(angle) * 2.5);
    plate.rotation.y = -angle + Math.PI / 2;
    shieldRing.add(plate);
    shieldPlates.push(plate);
  }
  shieldRing.visible = false;
  root.add(shieldRing);

  return { root, coreMesh, leftPylon, rightPylon, shieldRing, shieldPlates };
}

export function TitanBossRaidGame({ onScoreUpdate, onGameOver, highScore }: GameProps) {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<ThreeStageController | null>(null);

  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');
  const [bossHp, setBossHp] = useState(4000);
  const [bossMaxHp, setBossMaxHp] = useState(4000);
  const [bossPhase, setBossPhase] = useState<1 | 2 | 3>(1);
  const [titanLevel, setTitanLevel] = useState(1);
  const [playerShields, setPlayerShields] = useState(4);
  const [autoFire, setAutoFire] = useState(true);
  const [dashReadyPct, setDashReadyPct] = useState(100);
  const [raidDamageTotal, setRaidDamageTotal] = useState(0);
  const [bannerToast, setBannerToast] = useState<string | null>(null);

  const cameraPresetRef = useRef<CameraPreset3D>('chase');
  const autoFireRef = useRef(true);

  const {
    gameState,
    countdown,
    score,
    scoreRef,
    gameStateRef,
    updateScore,
    startWithCountdown,
    resumeGame,
    triggerGameOver,
  } = useGameEngine({
    gameId: 'boss-raid',
    onScoreUpdate,
    onGameOver,
  });

  const updateScoreRef = useRef(updateScore);
  const triggerGameOverRef = useRef(triggerGameOver);
  useEffect(() => {
    updateScoreRef.current = updateScore;
    triggerGameOverRef.current = triggerGameOver;
  }, [updateScore, triggerGameOver]);

  const inputStateRef = useRef({
    left: false,
    right: false,
    up: false,
    down: false,
    fire: false,
    dashPressed: false,
  });

  const simRef = useRef({
    px: 0,
    pz: 8.4,
    vx: 0,
    vz: 0,
    bank: 0,
    shields: 4,
    invulnTimer: 0,
    dashCooldown: 0,
    dashActiveTimer: 0,
    dashDirX: 0,
    dashDirZ: 0,
    fireCooldown: 0,
    titanLevel: 1,
    bossHp: 4000,
    bossMaxHp: 4000,
    bossPhase: 1 as 1 | 2 | 3,
    bossX: 0,
    bossAttackTimer: 1.4,
    bossPatternIdx: 0,
    laserState: 'idle' as 'idle' | 'telegraph' | 'firing',
    laserTimer: 0,
    laserSweepX: 0,
    laserStartX: -9,
    laserTargetX: 9,
    ionBeamTimer: 0,
    sessionDamage: 0,
    unsyncedDamage: 0,
    shieldRotation: 0,
  });

  useEffect(() => {
    autoFireRef.current = autoFire;
  }, [autoFire]);

  useEffect(() => {
    cameraPresetRef.current = cameraPreset;
    stageRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  const cycleQuality = useCallback(() => {
    const order: QualityLevel3D[] = ['ultra', 'balanced', 'performance'];
    const next = order[(order.indexOf(quality) + 1) % order.length];
    setQuality(next);
    stageRef.current?.setQualityLevel(next);
    audioController.playClick();
  }, [quality]);

  const flushRaidDamage = useCallback((countSession: boolean) => {
    const dmg = Math.floor(simRef.current.unsyncedDamage);
    if (dmg > 0 || countSession) {
      simRef.current.unsyncedDamage = 0;
      recordBossRaidDamage(dmg, { countAsSession: countSession });
    }
  }, []);

  // Keyboard & Unified Input Service Binding (Strict paired listeners)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') inputStateRef.current.left = true;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') inputStateRef.current.right = true;
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') inputStateRef.current.up = true;
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') inputStateRef.current.down = true;
      else if (e.code === 'Space' || e.key === 'z' || e.key === 'Z') {
        if (gameStateRef.current === 'playing') e.preventDefault();
        inputStateRef.current.fire = true;
      } else if (e.key === 'Shift' || e.key === 'k' || e.key === 'K') {
        inputStateRef.current.dashPressed = true;
      } else if (e.key === 'f' || e.key === 'F') {
        setAutoFire((prev) => !prev);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') inputStateRef.current.left = false;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') inputStateRef.current.right = false;
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') inputStateRef.current.up = false;
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') inputStateRef.current.down = false;
      else if (e.code === 'Space' || e.key === 'z' || e.key === 'Z') inputStateRef.current.fire = false;
    };

    const unsubInput = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'LEFT') inputStateRef.current.left = true;
        else if (action === 'RIGHT') inputStateRef.current.right = true;
        else if (action === 'UP') inputStateRef.current.up = true;
        else if (action === 'DOWN') inputStateRef.current.down = true;
        else if (action === 'PRIMARY' || action === 'ACTION_PRIMARY') inputStateRef.current.fire = true;
        else if (action === 'SECONDARY' || action === 'ACTION_SECONDARY') inputStateRef.current.dashPressed = true;
      },
      onActionUp: (action) => {
        if (action === 'LEFT') inputStateRef.current.left = false;
        else if (action === 'RIGHT') inputStateRef.current.right = false;
        else if (action === 'UP') inputStateRef.current.up = false;
        else if (action === 'DOWN') inputStateRef.current.down = false;
        else if (action === 'PRIMARY' || action === 'ACTION_PRIMARY') inputStateRef.current.fire = false;
      },
    });

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      unsubInput();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [gameStateRef]);

  // 3D Arena Setup & Simulation Loop
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let stage: ThreeStageController;
    try {
      stage = new ThreeStageController({
        container: mount,
        backgroundColor: 0x050811,
        fogColor: 0x050811,
        fogDensity: 0.012,
        fov: 62,
        near: 0.1,
        far: 240,
        manualCamera: true,
        enableGridFloor: true,
        gridSize: 48,
        gridPrimaryColor: '#22d3ee',
        gridSecondaryColor: '#1e1b4b',
        shadowBounds: 22,
        toneMappingExposure: 1.12,
        bloom: {
          enabled: true,
          strength: 0.48,
          radius: 0.36,
          threshold: 0.82,
        },
      });
    } catch {
      return;
    }

    const { scene, camera, renderer, isSoftwareGl } = stage;
    stageRef.current = stage;
    setQuality(stage.getQualityLevel());
    camera.position.set(0, 8.8, 19.2);
    camera.lookAt(0, 1.4, -2.5);

    stage.hemiLight.color.setHex(0x38bdf8);
    stage.hemiLight.groundColor.setHex(0x050811);
    stage.hemiLight.intensity = 0.9;

    stage.keyLight.color.setHex(0xf8fafc);
    stage.keyLight.intensity = 1.4;
    stage.keyLight.position.set(10, 22, 12);

    stage.rimLight.color.setHex(0xf43f5e);
    stage.rimLight.intensity = 1.15;
    stage.rimLight.position.set(-12, 11, -18);

    // Wet reflective obsidian arena platform
    const wetMaps = createWetAsphaltMaps(renderer, {
      baseColor: '#070b16',
      puddleIntensity: 0.72,
      repeatX: 4,
      repeatY: 4,
    });
    const arenaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.MeshStandardMaterial({
        color: 0x090f21,
        roughnessMap: wetMaps.roughnessMap,
        bumpMap: wetMaps.bumpMap,
        bumpScale: 0.03,
        roughness: 0.52,
        metalness: 0.65,
      })
    );
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.y = -0.02;
    arenaFloor.receiveShadow = !isSoftwareGl;
    scene.add(arenaFloor);

    // Neon Perimeter Arena Borders
    const borderMatCyan = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.8,
    });
    const borderL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 28), borderMatCyan);
    borderL.position.set(-ARENA_HALF_X - 0.8, 0.12, 2);
    const borderR = borderL.clone();
    borderR.position.x = ARENA_HALF_X + 0.8;
    scene.add(borderL, borderR);

    // Build Player & Chrono-Titan Omega Boss
    const { group: playerMesh, shieldBubble, thrusterL, thrusterR } = buildPlayerInterceptor(isSoftwareGl);
    playerMesh.position.set(0, 0, 8.4);
    scene.add(playerMesh);

    const bossRig = buildChronoTitanBoss(isSoftwareGl);
    bossRig.root.position.set(0, 0, BOSS_Z);
    scene.add(bossRig.root);

    // Wingtip Motion Ribbons
    const ribbonL = new MotionRibbonPool3D(scene, {
      segments: isSoftwareGl ? 6 : 14,
      radius: 0.09,
      decayRate: 5.5,
      color: 0x22d3ee,
    });
    const ribbonR = new MotionRibbonPool3D(scene, {
      segments: isSoftwareGl ? 6 : 14,
      radius: 0.09,
      decayRate: 5.5,
      color: 0x6366f1,
    });

    // Sweeping Boss Laser Telegraph + Active Beam
    const telegraphMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.45,
    });
    const laserTelegraphMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 28), telegraphMat);
    laserTelegraphMesh.rotation.x = -Math.PI / 2;
    laserTelegraphMesh.position.set(0, 0.06, 2.8);
    laserTelegraphMesh.visible = false;
    scene.add(laserTelegraphMesh);

    const bossBeamMat = new THREE.MeshStandardMaterial({
      color: 0xfef2f2,
      emissive: 0xf43f5e,
      emissiveIntensity: 3.2,
      transparent: true,
      opacity: 0.92,
    });
    const bossBeamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 28, 12), bossBeamMat);
    bossBeamMesh.rotation.x = Math.PI / 2;
    bossBeamMesh.position.set(0, 0.85, 2.8);
    bossBeamMesh.visible = false;
    scene.add(bossBeamMesh);

    // Player Overdrive Ion Beam
    const ionBeamMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x22d3ee,
      emissiveIntensity: 3.5,
      transparent: true,
      opacity: 0.9,
    });
    const ionBeamMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.65, 24, 16), ionBeamMat);
    ionBeamMesh.rotation.x = Math.PI / 2;
    ionBeamMesh.visible = false;
    scene.add(ionBeamMesh);

    // Instanced Player Plasma Bolts (Zero GC)
    const boltGeo = new THREE.BoxGeometry(0.16, 0.16, 1.05);
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0xecfeff,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.6,
    });
    const boltInst = new THREE.InstancedMesh(boltGeo, boltMat, MAX_PLAYER_BOLTS);
    boltInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    boltInst.frustumCulled = false;
    const playerBolts: PlayerBolt[] = Array.from({ length: MAX_PLAYER_BOLTS }, () => ({
      active: false,
      x: 0,
      y: -99,
      z: 0,
      vz: -36,
      damage: 45,
    }));
    let boltCursor = 0;
    _boltDummy.position.set(0, -99, 0);
    _boltDummy.scale.set(0, 0, 0);
    _boltDummy.updateMatrix();
    for (let i = 0; i < MAX_PLAYER_BOLTS; i++) boltInst.setMatrixAt(i, _boltDummy.matrix);
    scene.add(boltInst);

    // Instanced Boss Plasma Orbs (Zero GC)
    const orbGeo = new THREE.SphereGeometry(0.42, 10, 10);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xfecdd3,
      emissive: 0xf43f5e,
      emissiveIntensity: 2.5,
    });
    const orbInst = new THREE.InstancedMesh(orbGeo, orbMat, MAX_BOSS_ORBS);
    orbInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    orbInst.frustumCulled = false;
    const bossOrbs: BossProjectile[] = Array.from({ length: MAX_BOSS_ORBS }, () => ({
      active: false,
      x: 0,
      y: -99,
      z: 0,
      vx: 0,
      vz: 12,
      radius: 0.5,
      nearDodged: false,
    }));
    let orbCursor = 0;
    for (let i = 0; i < MAX_BOSS_ORBS; i++) orbInst.setMatrixAt(i, _boltDummy.matrix);
    scene.add(orbInst);

    const spawnPlayerBolt = (x: number, z: number, damage = 45) => {
      const slot = playerBolts[boltCursor];
      boltCursor = (boltCursor + 1) % MAX_PLAYER_BOLTS;
      slot.active = true;
      slot.x = x;
      slot.y = 0.56;
      slot.z = z;
      slot.vz = -38;
      slot.damage = damage;
    };

    const spawnBossOrb = (x: number, z: number, vx: number, vz: number, radius = 0.48) => {
      const slot = bossOrbs[orbCursor];
      orbCursor = (orbCursor + 1) % MAX_BOSS_ORBS;
      slot.active = true;
      slot.x = x;
      slot.y = 0.65;
      slot.z = z;
      slot.vx = vx;
      slot.vz = vz;
      slot.radius = radius;
      slot.nearDodged = false;
    };

    let toastTimer: ReturnType<typeof setTimeout> | undefined;
    const showToast = (msg: string, ms = 1800) => {
      setBannerToast(msg);
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setBannerToast(null), ms);
    };

    // Overdrive Orbital Ion Strike
    stage.setOverdriveHandler(() => {
      const s = simRef.current;
      s.ionBeamTimer = 1.15;
      s.shields = Math.min(5, s.shields + 1);
      s.invulnTimer = Math.max(s.invulnTimer, 2.0);
      setPlayerShields(s.shields);

      // Clear active boss projectiles into sparks
      bossOrbs.forEach((orb) => {
        if (orb.active) {
          stage.debris.spawn(orb.x, 0.7, orb.z, 4, 0xf43f5e, 6.5);
          orb.active = false;
        }
      });

      const burstDmg = 720 + s.titanLevel * 140;
      s.bossHp = Math.max(0, s.bossHp - burstDmg);
      s.sessionDamage += burstDmg;
      s.unsyncedDamage += burstDmg;
      scoreRef.current += burstDmg * 2;
      updateScoreRef.current(scoreRef.current);

      triggerMeshHitFlash(bossRig.root, 0.16, 0x22d3ee);
      stage.triggerImpactJuice({
        x: s.bossX,
        y: 2.6,
        z: BOSS_Z,
        colorHex: 0x22d3ee,
        hitStopSec: 0.055,
        trauma: 0.65,
        chromatic: 0.85,
        fovKick: 7,
        shockwaveRadius: 9.5,
        debrisCount: 16,
      });
      stage.spawnFloatingText(`ION STRIKE -${burstDmg}!`, s.bossX, 4.5, BOSS_Z, '#22d3ee', { scale: 1.4 });
      audioController.playSpatialSfx('explosion', 0, 1.18);
      showToast(`OVERDRIVE ION STRIKE! -${burstDmg} HP`);
    });

    let hudSyncAcc = 0;
    let ribbonAcc = 0;

    stage.startLoop((dt, elapsed) => {
      if (dt <= 0) return;
      const delta = Math.min(dt, 0.05);
      const s = simRef.current;
      const inputs = inputStateRef.current;

      // Ambient idle animations for Chrono-Titan Omega
      bossRig.coreMesh.rotation.y = elapsed * 2.2;
      bossRig.coreMesh.rotation.x = Math.sin(elapsed * 1.5) * 0.35;
      bossRig.leftPylon.position.y = 3.25 + Math.sin(elapsed * 2.6) * 0.28;
      bossRig.rightPylon.position.y = 3.25 + Math.cos(elapsed * 2.6) * 0.28;

      if (gameStateRef.current === 'playing') {
        const speedMult = stage.getDifficultyMode() === 'boss-rush' ? 1.32 : stage.getDifficultyMode() === 'hardcore' ? 1.18 : 1.0;

        // Dash trigger
        if (s.dashCooldown > 0) s.dashCooldown = Math.max(0, s.dashCooldown - delta);
        if (inputs.dashPressed) {
          inputs.dashPressed = false;
          if (s.dashCooldown <= 0) {
            const dx = (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
            const dz = (inputs.down ? 1 : 0) - (inputs.up ? 1 : 0);
            const len = Math.hypot(dx, dz) || 1;
            s.dashDirX = dx === 0 && dz === 0 ? (s.px >= 0 ? -1 : 1) : dx / len;
            s.dashDirZ = dx === 0 && dz === 0 ? 0 : dz / len;
            s.dashActiveTimer = 0.2;
            s.dashCooldown = 1.65;
            s.invulnTimer = Math.max(s.invulnTimer, 0.36);
            audioController.playSpatialSfx('powerup', s.px / ARENA_HALF_X, 1.25);
            stage.particles.burst(s.px, 0.55, s.pz, isSoftwareGl ? 6 : 16, 0x22d3ee, 6.5, 0.85, 5);

            // Reward close-call phase dodge
            const dodgedClose = bossOrbs.some(
              (orb) => orb.active && Math.hypot(orb.x - s.px, orb.z - s.pz) < 3.4
            );
            if (dodgedClose) {
              stage.registerStyleAction(120, 16, 'PHASE DODGE!');
              scoreRef.current += 180;
              updateScoreRef.current(scoreRef.current);
              stage.spawnFloatingText('PHASE DODGE +180', s.px, 1.6, s.pz, '#38bdf8', { scale: 1.15 });
            }
          }
        }

        // Player Movement
        if (s.dashActiveTimer > 0) {
          s.dashActiveTimer -= delta;
          s.vx = s.dashDirX * 29;
          s.vz = s.dashDirZ * 24;
        } else {
          const moveSpeed = 13.5;
          const tx = ((inputs.right ? 1 : 0) - (inputs.left ? 1 : 0)) * moveSpeed;
          const tz = ((inputs.down ? 1 : 0) - (inputs.up ? 1 : 0)) * moveSpeed;
          s.vx = THREE.MathUtils.damp(s.vx, tx, 14, delta);
          s.vz = THREE.MathUtils.damp(s.vz, tz, 14, delta);
        }

        s.px = THREE.MathUtils.clamp(s.px + s.vx * delta, -ARENA_HALF_X, ARENA_HALF_X);
        s.pz = THREE.MathUtils.clamp(s.pz + s.vz * delta, PLAYER_MIN_Z, PLAYER_MAX_Z);
        s.bank = THREE.MathUtils.damp(s.bank, -s.vx * 0.042, 12, delta);

        playerMesh.position.set(s.px, 0, s.pz);
        playerMesh.rotation.z = s.bank;
        thrusterL.scale.z = 0.8 + Math.sin(elapsed * 26) * 0.25 + (s.dashActiveTimer > 0 ? 0.8 : 0);
        thrusterR.scale.z = thrusterL.scale.z;

        if (s.invulnTimer > 0) {
          s.invulnTimer = Math.max(0, s.invulnTimer - delta);
          shieldBubble.visible = true;
          shieldBubble.rotation.y = elapsed * 4.5;
        } else {
          shieldBubble.visible = false;
        }

        // Player Plasma Firing
        s.fireCooldown -= delta;
        const shouldFire = inputs.fire || autoFireRef.current;
        if (shouldFire && s.fireCooldown <= 0) {
          s.fireCooldown = 0.14;
          spawnPlayerBolt(s.px - 0.55, s.pz - 1.1, 42);
          spawnPlayerBolt(s.px + 0.55, s.pz - 1.1, 42);
          audioController.playSpatialSfx('laser', s.px / ARENA_HALF_X, 1.08);
        }

        // Overdrive Ion Beam Visual
        if (s.ionBeamTimer > 0) {
          s.ionBeamTimer -= delta;
          ionBeamMesh.visible = true;
          ionBeamMesh.position.set(s.px, 1.35, (s.pz + BOSS_Z) * 0.5);
          ionBeamMesh.rotation.z = elapsed * 9;
        } else {
          ionBeamMesh.visible = false;
        }

        // Boss Movement & Phase Transitions
        const hpRatio = s.bossHp / Math.max(1, s.bossMaxHp);
        const targetPhase: 1 | 2 | 3 = hpRatio > 0.65 ? 1 : hpRatio > 0.3 ? 2 : 3;
        if (targetPhase !== s.bossPhase) {
          s.bossPhase = targetPhase;
          setBossPhase(targetPhase);
          stage.triggerImpactJuice({
            x: s.bossX,
            y: 2.5,
            z: BOSS_Z,
            colorHex: targetPhase === 3 ? 0xf43f5e : 0xf59e0b,
            trauma: 0.55,
            chromatic: 0.65,
            shockwaveRadius: 9,
            debrisCount: 14,
          });
          showToast(
            targetPhase === 2
              ? 'FASE 2: PERISAI AEGIS & LASER PENYAPU AKTIF!'
              : 'FASE 3: CHRONO-TITAN OVERCLOCK FURY!'
          );
          audioController.setBgmIntensity(targetPhase === 3 ? 'critical' : 'high');
        }

        const strafeFreq = (0.48 + s.bossPhase * 0.22) * speedMult;
        s.bossX = Math.sin(elapsed * strafeFreq) * (4.5 + s.bossPhase * 1.4);
        bossRig.root.position.x = s.bossX;

        if (s.bossPhase >= 2) {
          bossRig.shieldRing.visible = true;
          s.shieldRotation += delta * (s.bossPhase === 3 ? 2.1 : 1.35);
          bossRig.shieldRing.rotation.y = s.shieldRotation;
        } else {
          bossRig.shieldRing.visible = false;
        }

        // Boss Attack AI Patterns
        if (s.laserState === 'telegraph') {
          s.laserTimer -= delta;
          laserTelegraphMesh.visible = true;
          laserTelegraphMesh.position.x = s.laserStartX;
          telegraphMat.opacity = 0.25 + Math.abs(Math.sin(elapsed * 16)) * 0.45;
          if (s.laserTimer <= 0) {
            s.laserState = 'firing';
            s.laserTimer = 1.35;
            s.laserSweepX = s.laserStartX;
            laserTelegraphMesh.visible = false;
            audioController.playSpatialSfx('explosion', 0, 0.82);
          }
        } else if (s.laserState === 'firing') {
          s.laserTimer -= delta;
          const t = 1 - Math.max(0, s.laserTimer) / 1.35;
          s.laserSweepX = THREE.MathUtils.lerp(s.laserStartX, s.laserTargetX, t);
          bossBeamMesh.visible = true;
          bossBeamMesh.position.x = s.laserSweepX;

          if (s.invulnTimer <= 0 && Math.abs(s.px - s.laserSweepX) < 1.05) {
            s.shields -= 1;
            s.invulnTimer = 1.45;
            setPlayerShields(s.shields);
            audioController.playSpatialSfx('explosion', s.px / ARENA_HALF_X, 0.9);
            screenShake.trigger('heavy');
            haptics.trigger('heavy');
            stage.triggerImpactJuice({
              x: s.px,
              y: 0.7,
              z: s.pz,
              colorHex: 0xf43f5e,
              trauma: 0.72,
              chromatic: 0.9,
              shockwaveRadius: 5.5,
              debrisCount: 12,
            });
            if (s.shields <= 0) {
              bossBeamMesh.visible = false;
              flushRaidDamage(true);
              stage.triggerFinisherSlowMo(s.px, 0.8, s.pz, 0xf43f5e);
              audioController.playGameOver();
              triggerGameOverRef.current(scoreRef.current);
              return;
            }
          }

          if (s.laserTimer <= 0) {
            s.laserState = 'idle';
            bossBeamMesh.visible = false;
          }
        } else {
          bossBeamMesh.visible = false;
          laserTelegraphMesh.visible = false;
          s.bossAttackTimer -= delta * speedMult;
          if (s.bossAttackTimer <= 0) {
            s.bossPatternIdx = (s.bossPatternIdx + 1) % 4;
            if (s.bossPhase >= 2 && s.bossPatternIdx === 3) {
              // Sweeping Laser Telegraph
              s.laserState = 'telegraph';
              s.laserTimer = 1.1;
              const fromLeft = s.px < 0;
              s.laserStartX = fromLeft ? -8.5 : 8.5;
              s.laserTargetX = fromLeft ? 8.5 : -8.5;
              s.bossAttackTimer = 2.6;
            } else if (s.bossPatternIdx === 1) {
              // Aimed Twin Shoulder Pylon Salvo
              const speedZ = 14 + s.bossPhase * 2.5;
              for (const side of [-3.35, 3.35]) {
                const originX = s.bossX + side;
                const dx = s.px - originX;
                const dz = s.pz - (BOSS_Z + 1.5);
                const len = Math.hypot(dx, dz) || 1;
                spawnBossOrb(originX, BOSS_Z + 1.5, (dx / len) * speedZ, (dz / len) * speedZ);
              }
              s.bossAttackTimer = s.bossPhase === 3 ? 0.9 : 1.25;
            } else {
              // Radial Plasma Fan
              const count = s.bossPhase === 1 ? 5 : s.bossPhase === 2 ? 7 : 9;
              const spread = 1.25;
              for (let i = 0; i < count; i++) {
                const angle = ((i / (count - 1)) - 0.5) * spread;
                const spd = 12.5 + s.bossPhase * 1.8;
                spawnBossOrb(s.bossX, BOSS_Z + 1.5, Math.sin(angle) * spd, Math.cos(angle) * spd);
              }
              s.bossAttackTimer = s.bossPhase === 3 ? 1.05 : 1.45;
            }
          }
        }

        // Update Player Bolts & Boss Hit Detection
        for (let i = 0; i < MAX_PLAYER_BOLTS; i++) {
          const b = playerBolts[i];
          if (!b.active) {
            _boltDummy.position.set(0, -99, 0);
            _boltDummy.scale.set(0, 0, 0);
            _boltDummy.updateMatrix();
            boltInst.setMatrixAt(i, _boltDummy.matrix);
            continue;
          }

          b.z += b.vz * delta;
          if (b.z < BOSS_Z - 2) {
            b.active = false;
          } else if (Math.abs(b.z - (BOSS_Z + 1.2)) < 1.3 && Math.abs(b.x - s.bossX) < 3.9) {
            b.active = false;
            const hitCore = Math.abs(b.x - s.bossX) < 1.35;
            const shielded = s.bossPhase >= 2 && !hitCore && Math.sin(s.shieldRotation * 3) > 0.25;
            const dealt = shielded ? Math.round(b.damage * 0.45) : hitCore ? Math.round(b.damage * 1.75) : b.damage;

            s.bossHp = Math.max(0, s.bossHp - dealt);
            s.sessionDamage += dealt;
            s.unsyncedDamage += dealt;
            scoreRef.current += hitCore ? dealt * 2 : dealt;
            updateScoreRef.current(scoreRef.current);

            if (hitCore) {
              stage.registerStyleAction(35, 6, 'REACTOR CRIT');
              triggerMeshHitFlash(bossRig.coreMesh, 0.08, 0xfef08a);
              stage.particles.burst(b.x, 2.5, BOSS_Z + 1.4, isSoftwareGl ? 3 : 7, 0xfacc15, 5.5, 0.45, 4);
            } else {
              stage.registerStyleAction(15, 3);
              triggerMeshHitFlash(bossRig.root, 0.06, shielded ? 0x38bdf8 : 0xffffff);
            }

            // Titan Defeated -> Advance to Overclocked Titan Cycle!
            if (s.bossHp <= 0) {
              const killBonus = 1500 * s.titanLevel;
              scoreRef.current += killBonus;
              updateScoreRef.current(scoreRef.current);
              s.titanLevel += 1;
              s.bossMaxHp = 4000 + (s.titanLevel - 1) * 1400;
              s.bossHp = s.bossMaxHp;
              s.bossPhase = 1;
              s.shields = Math.min(5, s.shields + 1);
              setTitanLevel(s.titanLevel);
              setBossMaxHp(s.bossMaxHp);
              setBossHp(s.bossHp);
              setBossPhase(1);
              setPlayerShields(s.shields);
              flushRaidDamage(false);

              stage.registerStyleAction(420, 45, `TITAN MK.${s.titanLevel - 1} DOWN!`);
              stage.triggerFinisherSlowMo(s.bossX, 2.8, BOSS_Z, 0xfacc15);
              stage.debris.spawn(s.bossX, 2.8, BOSS_Z, 22, 0xf43f5e, 11);
              stage.spawnFloatingText(`TITAN HANCUR! +${killBonus}`, s.bossX, 4.8, BOSS_Z, '#facc15', {
                scale: 1.45,
              });
              audioController.playSpatialSfx('explosion', 0, 1.0);
              showToast(`CHRONO-TITAN MK.${s.titanLevel - 1} HANCUR! (+${killBonus} SKOR)`);
            }
          }

          if (b.active) {
            _boltDummy.position.set(b.x, b.y, b.z);
            _boltDummy.scale.set(1, 1, 1);
          } else {
            _boltDummy.position.set(0, -99, 0);
            _boltDummy.scale.set(0, 0, 0);
          }
          _boltDummy.updateMatrix();
          boltInst.setMatrixAt(i, _boltDummy.matrix);
        }
        boltInst.instanceMatrix.needsUpdate = true;

        // Update Boss Plasma Orbs & Player Collision
        for (let i = 0; i < MAX_BOSS_ORBS; i++) {
          const orb = bossOrbs[i];
          if (!orb.active) {
            _orbDummy.position.set(0, -99, 0);
            _orbDummy.scale.set(0, 0, 0);
            _orbDummy.updateMatrix();
            orbInst.setMatrixAt(i, _orbDummy.matrix);
            continue;
          }

          orb.x += orb.vx * delta;
          orb.z += orb.vz * delta;

          if (orb.z > PLAYER_MAX_Z + 5 || Math.abs(orb.x) > ARENA_HALF_X + 6) {
            orb.active = false;
          } else {
            const dist = Math.hypot(orb.x - s.px, orb.z - s.pz);
            if (!orb.nearDodged && dist < 2.2 && dist > 1.1) {
              orb.nearDodged = true;
              stage.registerStyleAction(55, 8, 'GRAZE');
            }
            if (s.invulnTimer <= 0 && dist < 0.92 + orb.radius * 0.5) {
              orb.active = false;
              s.shields -= 1;
              s.invulnTimer = 1.45;
              setPlayerShields(s.shields);
              audioController.playSpatialSfx('explosion', s.px / ARENA_HALF_X, 0.9);
              screenShake.trigger('heavy');
              haptics.trigger('heavy');
              stage.triggerImpactJuice({
                x: s.px,
                y: 0.7,
                z: s.pz,
                colorHex: 0xf43f5e,
                hitStopSec: 0.05,
                trauma: 0.72,
                chromatic: 0.9,
                shockwaveRadius: 5.0,
                debrisCount: 12,
              });
              if (s.shields <= 0) {
                flushRaidDamage(true);
                stage.triggerFinisherSlowMo(s.px, 0.8, s.pz, 0xf43f5e);
                audioController.playGameOver();
                triggerGameOverRef.current(scoreRef.current);
                return;
              }
            }
          }

          if (orb.active) {
            _orbDummy.position.set(orb.x, orb.y, orb.z);
            _orbDummy.scale.set(1, 1, 1);
          } else {
            _orbDummy.position.set(0, -99, 0);
            _orbDummy.scale.set(0, 0, 0);
          }
          _orbDummy.updateMatrix();
          orbInst.setMatrixAt(i, _orbDummy.matrix);
        }
        orbInst.instanceMatrix.needsUpdate = true;

        // Motion Ribbons
        ribbonAcc += delta;
        if (ribbonAcc >= 0.025) {
          ribbonAcc = 0;
          ribbonL.setColor(s.dashActiveTimer > 0 ? 0xfacc15 : 0x22d3ee);
          ribbonR.setColor(s.dashActiveTimer > 0 ? 0xfacc15 : 0x6366f1);
          ribbonL.pushPoint(s.px - 1.55, 0.52, s.pz + 0.65);
          ribbonR.pushPoint(s.px + 1.55, 0.52, s.pz + 0.65);
        }
        ribbonL.update(delta);
        ribbonR.update(delta);

        // Throttled React HUD Sync + Checkpoint Boss Damage Sync
        hudSyncAcc += delta;
        if (hudSyncAcc >= 0.1) {
          hudSyncAcc = 0;
          setBossHp(s.bossHp);
          setRaidDamageTotal(s.sessionDamage);
          setDashReadyPct(Math.round((1 - s.dashCooldown / 1.65) * 100));
          if (s.unsyncedDamage >= 1200) {
            flushRaidDamage(false);
          }
        }
      }

      // Dynamic Arena Camera Presets
      const camMode = cameraPresetRef.current;
      if (camMode === 'chase') {
        _camTargetPos.set(s.px * 0.45, 7.6, s.pz + 10.6);
        _camLookAt.set((s.px + s.bossX) * 0.35, 1.8, BOSS_Z * 0.45);
      } else if (camMode === 'isometric') {
        _camTargetPos.set(s.px * 0.3 + 9.5, 11.2, s.pz + 7.5);
        _camLookAt.set(0, 1.5, -1.0);
      } else {
        _camTargetPos.set(0, 21.5, 6.2);
        _camLookAt.set(0, 0.5, -1.0);
      }
      _camDampedPos.copy(camera.position).lerp(_camTargetPos, Math.min(1, 10 * delta));
      stage.cameraRig.applyTraumaToCamera(camera, _camDampedPos, delta, 0.45);
      camera.lookAt(_camLookAt);
    });

    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      flushRaidDamage(false);
      stageRef.current = null;
      wetMaps.dispose();
      stage.dispose();
    };
  }, [flushRaidDamage, scoreRef]);

  const handleStartGame = useCallback(() => {
    updateScore(0);
    simRef.current = {
      px: 0,
      pz: 8.4,
      vx: 0,
      vz: 0,
      bank: 0,
      shields: 4,
      invulnTimer: 1.0,
      dashCooldown: 0,
      dashActiveTimer: 0,
      dashDirX: 0,
      dashDirZ: 0,
      fireCooldown: 0,
      titanLevel: 1,
      bossHp: 4000,
      bossMaxHp: 4000,
      bossPhase: 1,
      bossX: 0,
      bossAttackTimer: 1.2,
      bossPatternIdx: 0,
      laserState: 'idle',
      laserTimer: 0,
      laserSweepX: 0,
      laserStartX: -8.5,
      laserTargetX: 8.5,
      ionBeamTimer: 0,
      sessionDamage: 0,
      unsyncedDamage: 0,
      shieldRotation: 0,
    };
    setTitanLevel(1);
    setBossMaxHp(4000);
    setBossHp(4000);
    setBossPhase(1);
    setPlayerShields(4);
    setDashReadyPct(100);
    setRaidDamageTotal(0);
    setBannerToast(null);
    stageRef.current?.resetStyleRank();
    startWithCountdown(() => {
      audioController.playClick();
    });
  }, [updateScore, startWithCountdown]);

  const bossHpPct = Math.max(0, Math.min(100, Math.round((bossHp / Math.max(1, bossMaxHp)) * 100)));

  return (
    <div className="relative w-full h-full min-h-[300px] sm:min-h-[420px] lg:min-h-[520px] flex flex-col items-center justify-center bg-[#050811] overflow-hidden select-none font-sans touch-none">
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full cursor-crosshair" />

      {/* TOP HUD: SCORE, WORLD BOSS HP BAR & BEST */}
      <div className="absolute top-2.5 inset-x-3 z-10 flex flex-col gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="bg-slate-950/92 px-3 py-1.5 rounded-xl border border-cyan-500/35 flex items-center gap-2 shadow-lg tabular-nums">
            <span className="text-[11px] uppercase tracking-wider font-bold text-cyan-400">SKOR</span>
            <span className="font-mono font-black text-base sm:text-xl text-white">
              {score.toLocaleString()}
            </span>
          </div>

          {/* Chrono-Titan Boss Bar */}
          <div className="flex-1 min-w-[210px] max-w-md bg-slate-950/92 px-3 py-1.5 rounded-xl border border-rose-500/35 shadow-lg">
            <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-bold mb-1 tabular-nums">
              <span className="text-rose-300 flex items-center gap-1 truncate">
                <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                CHRONO-TITAN MK.{titanLevel} · FASE {bossPhase}
              </span>
              <span className="font-mono text-white shrink-0">
                {bossHp.toLocaleString()} / {bossMaxHp.toLocaleString()}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-cyan-400 transition-all duration-100"
                style={{ width: `${bossHpPct}%` }}
              />
            </div>
          </div>

          <div className="bg-slate-950/92 px-3 py-1.5 rounded-xl border border-white/10 flex items-center gap-2 text-slate-300 tabular-nums">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[11px] font-mono font-semibold">
              BEST: {highScore.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* PHASE / OVERDRIVE BANNER TOAST */}
      {bannerToast && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-rose-500 px-4 py-1.5 text-xs sm:text-sm font-black uppercase tracking-wider text-white shadow-xl flex items-center gap-1.5 whitespace-nowrap">
            <Sparkles className="w-4 h-4 shrink-0" />
            {bannerToast}
          </div>
        </div>
      )}

      {/* MOBILE / TOUCH ARENA CONTROLS */}
      {gameState === 'playing' && (
        <div className="md:hidden absolute bottom-20 left-3 right-3 z-10 flex items-end justify-between gap-2 pointer-events-auto touch-none">
          <div className="grid grid-cols-3 gap-1.5">
            <div />
            <button
              type="button"
              onPointerDown={(e) => { e.preventDefault(); inputStateRef.current.up = true; }}
              onPointerUp={() => { inputStateRef.current.up = false; }}
              onPointerCancel={() => { inputStateRef.current.up = false; }}
              onPointerLeave={() => { inputStateRef.current.up = false; }}
              className="w-11 h-11 rounded-xl bg-slate-950/92 border border-cyan-500/40 text-white font-bold text-sm active:bg-cyan-600 touch-none"
              aria-label="Maju"
            >
              ▲
            </button>
            <div />
            <button
              type="button"
              onPointerDown={(e) => { e.preventDefault(); inputStateRef.current.left = true; }}
              onPointerUp={() => { inputStateRef.current.left = false; }}
              onPointerCancel={() => { inputStateRef.current.left = false; }}
              onPointerLeave={() => { inputStateRef.current.left = false; }}
              className="w-11 h-11 rounded-xl bg-slate-950/92 border border-cyan-500/40 text-white font-bold text-sm active:bg-cyan-600 touch-none"
              aria-label="Kiri"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={(e) => { e.preventDefault(); inputStateRef.current.down = true; }}
              onPointerUp={() => { inputStateRef.current.down = false; }}
              onPointerCancel={() => { inputStateRef.current.down = false; }}
              onPointerLeave={() => { inputStateRef.current.down = false; }}
              className="w-11 h-11 rounded-xl bg-slate-950/92 border border-cyan-500/40 text-white font-bold text-sm active:bg-cyan-600 touch-none"
              aria-label="Mundur"
            >
              ▼
            </button>
            <button
              type="button"
              onPointerDown={(e) => { e.preventDefault(); inputStateRef.current.right = true; }}
              onPointerUp={() => { inputStateRef.current.right = false; }}
              onPointerCancel={() => { inputStateRef.current.right = false; }}
              onPointerLeave={() => { inputStateRef.current.right = false; }}
              className="w-11 h-11 rounded-xl bg-slate-950/92 border border-cyan-500/40 text-white font-bold text-sm active:bg-cyan-600 touch-none"
              aria-label="Kanan"
            >
              ▶
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                inputStateRef.current.dashPressed = true;
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-indigo-600/95 border border-indigo-400/50 text-white font-black text-xs uppercase active:bg-indigo-500 touch-none"
            >
              Dash ({dashReadyPct}%)
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                inputStateRef.current.fire = true;
              }}
              onPointerUp={() => {
                inputStateRef.current.fire = false;
              }}
              onPointerCancel={() => {
                inputStateRef.current.fire = false;
              }}
              className="min-h-[44px] px-4 rounded-xl bg-cyan-500 text-slate-950 font-black text-xs uppercase active:bg-cyan-400 touch-none"
            >
              Tembak
            </button>
          </div>
        </div>
      )}

      {/* UNIFIED 3D DOCK & COMBAT TELEMETRY */}
      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={setCameraPreset}
        quality={quality}
        onCycleQuality={cycleQuality}
        presetLabels={{ chase: 'Arena Chase', isometric: 'Wing Angle', diorama: 'Orbital Top' }}
        extraControls={
          <div className="flex items-center gap-2.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-white tabular-nums border border-white/10">
            <div className="flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              <div className="flex items-center gap-0.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className={`w-2 h-1.5 rounded-sm ${
                      i < playerShields ? 'bg-emerald-400' : 'bg-slate-800'
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="h-3.5 w-px bg-white/10" />
            <div className="flex items-center gap-1 text-[11px] font-mono text-amber-300">
              <Zap className="w-3 h-3" />
              <span>DMG {raidDamageTotal.toLocaleString()}</span>
            </div>
            <div className="h-3.5 w-px bg-white/10" />
            <button
              type="button"
              onClick={() => setAutoFire((v) => !v)}
              className={`flex items-center gap-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                autoFire ? 'text-cyan-300' : 'text-slate-400'
              }`}
              title="Aktifkan/Matikan Tembakan Otomatis (Shortcut: F)"
            >
              <Crosshair className="w-3 h-3" />
              <span>{autoFire ? 'Auto-Fire ON' : 'Manual'}</span>
            </button>
          </div>
        }
      />

      <GameOverlay
        gameState={gameState}
        score={score}
        highScore={highScore}
        countdown={countdown}
        onStart={handleStartGame}
        onRestart={handleStartGame}
        onResume={resumeGame}
        gameTitle="TITAN BOSS RAID 3D"
        instructions="Gerak: WASD / Panah · Tembak: Spasi (Auto-Fire [F]) · Phase Dash: Shift · Overdrive Ion Strike: Q"
      />
    </div>
  );
}

export default TitanBossRaidGame;
