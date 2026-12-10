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
import {
  FAIR_HITBOX_SCALES,
  sweptCircleHit2D,
  computePredictiveIntercept
} from '../../utils/gameLogic3D';
import { buildContactShadowPlane3D } from '../../utils/proceduralModels3D';
import { attachSkillModulesToGroup, getResolvedHangarVisuals } from '../../utils/hangarRuntime3D';
import { getWorldBossState, recordBossRaidDamage, type WorldBossState } from '../../services/bossRaidService';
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
  prevX: number;
  prevZ: number;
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
  const hangar = getResolvedHangarVisuals();

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: hangar.primaryNum,
    metalness: hangar.metalness,
    roughness: hangar.roughness,
    clearcoat: hangar.clearcoat,
    clearcoatRoughness: hangar.clearcoatRoughness,
    emissive: hangar.accentNum,
    emissiveIntensity: Math.min(0.24, hangar.emissiveIntensity * 0.4),
  });
  const darkCarbonMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.65,
    roughness: 0.4,
  });
  const neonAccentMat = new THREE.MeshStandardMaterial({
    color: hangar.accentNum,
    emissive: hangar.accentNum,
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
  const railL = new THREE.Mesh(railGeo, neonAccentMat);
  railL.position.set(-1.58, 0.52, -0.05);
  const railR = railL.clone();
  railR.position.x = 1.58;
  group.add(railL, railR);

  // Twin Thruster Flames
  const thrusterGeo = new THREE.ConeGeometry(0.18, 0.75, 10);
  thrusterGeo.rotateX(Math.PI / 2);
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: hangar.trailNum,
    emissive: hangar.trailNum,
    emissiveIntensity: 2.8,
    transparent: true,
    opacity: 0.9,
  });
  const thrusterL = new THREE.Mesh(thrusterGeo, thrusterMat);
  thrusterL.position.set(-0.3, 0.52, 1.46);
  const thrusterR = thrusterL.clone();
  thrusterR.position.x = 0.3;
  group.add(thrusterL, thrusterR);

  // Energy Shield Bubble (visible during Dash / Aegis / Invulnerability)
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.75, 18, 14),
    new THREE.MeshBasicMaterial({
      color: hangar.skill.id === 'aegis' ? 0xa855f7 : hangar.accentNum,
      wireframe: true,
      transparent: true,
      opacity: 0.44,
    })
  );
  shieldBubble.position.set(0, 0.56, 0);
  shieldBubble.visible = false;
  group.add(shieldBubble);
  group.add(buildContactShadowPlane3D(2.8, 3.2, 0.52));
  attachSkillModulesToGroup(group);

  return { group, shieldBubble, thrusterL, thrusterR };
}

function buildChronoTitanBoss(isSoftwareGl: boolean, bossMeta: WorldBossState): {
  root: THREE.Group;
  coreMesh: THREE.Mesh;
  leftPylon: THREE.Group;
  rightPylon: THREE.Group;
  shieldRing: THREE.Group;
  shieldPlates: THREE.Mesh[];
} {
  const root = new THREE.Group();

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: bossMeta.armorColor,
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
    color: bossMeta.accentNum,
    emissive: bossMeta.accentNum,
    emissiveIntensity: 2.35,
    roughness: 0.15,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: bossMeta.coreColor,
    emissive: bossMeta.coreColor,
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
  root.add(buildContactShadowPlane3D(7.8, 5.2, 0.58));

  return { root, coreMesh, leftPylon, rightPylon, shieldRing, shieldPlates };
}

export function TitanBossRaidGame({ onScoreUpdate, onGameOver, highScore }: GameProps) {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<ThreeStageController | null>(null);

  const [weeklyBoss] = useState<WorldBossState>(() => getWorldBossState());
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');
  const [bossHp, setBossHp] = useState(4000);
  const [bossMaxHp, setBossMaxHp] = useState(4000);
  const [bossPhase, setBossPhase] = useState<1 | 2 | 3>(1);
  const [staggerPct, setStaggerPct] = useState(0);
  const [staggerBroken, setStaggerBroken] = useState(false);
  const [titanLevel, setTitanLevel] = useState(1);
  const [playerShields, setPlayerShields] = useState(() =>
    Math.min(6, 4 + getResolvedHangarVisuals().modifiers.bonusShields)
  );
  const [autoFire, setAutoFire] = useState(true);
  const [dashReadyPct, setDashReadyPct] = useState(100);
  const [overdriveReady, setOverdriveReady] = useState(false);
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
    inputBuffer,
    director,
    recordMistake,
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
    chronoBoostTimer: 0,
    staggerGauge: 0,
    staggerBrokenTimer: 0,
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
      } else if (e.key === 'q' || e.key === 'Q') {
        stageRef.current?.activateOverdrive();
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

    // Sculpted Perimeter Arena Rails & Corner Pylons
    const hangar = getResolvedHangarVisuals();
    const borderMatCyan = new THREE.MeshStandardMaterial({
      color: hangar.accentNum,
      emissive: hangar.accentNum,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.65,
    });
    const borderRailGeo = new RoundedBoxGeometry(0.24, 0.28, 28, 2, 0.06);
    const borderL = new THREE.Mesh(borderRailGeo, borderMatCyan);
    borderL.position.set(-ARENA_HALF_X - 0.8, 0.14, 2);
    const borderR = borderL.clone();
    borderR.position.x = ARENA_HALF_X + 0.8;
    scene.add(borderL, borderR);

    const pylonMat = new THREE.MeshPhysicalMaterial({
      color: 0x111827,
      metalness: 0.8,
      roughness: 0.28,
      clearcoat: 0.7,
    });
    const pylonGeo = new RoundedBoxGeometry(0.85, 2.4, 0.85, 2, 0.12);
    for (const sx of [-ARENA_HALF_X - 1.1, ARENA_HALF_X + 1.1]) {
      for (const sz of [-10.5, 2.0, 14.2]) {
        const pylon = new THREE.Mesh(pylonGeo, pylonMat);
        pylon.position.set(sx, 1.2, sz);
        scene.add(pylon);
      }
    }

    // Build Player & Active Weekly World Boss Rig
    const activeBossMeta = getWorldBossState();
    const { group: playerMesh, shieldBubble, thrusterL, thrusterR } = buildPlayerInterceptor(isSoftwareGl);
    playerMesh.position.set(0, 0, 8.4);
    scene.add(playerMesh);

    const bossRig = buildChronoTitanBoss(isSoftwareGl, activeBossMeta);
    bossRig.root.position.set(0, 0, BOSS_Z);
    scene.add(bossRig.root);

    // Wingtip Motion Ribbons tinted with Hangar 3D trail loadout
    const ribbonL = new MotionRibbonPool3D(scene, {
      segments: isSoftwareGl ? 6 : 14,
      radius: 0.09,
      decayRate: 5.5,
      color: hangar.trailNum,
    });
    const ribbonR = new MotionRibbonPool3D(scene, {
      segments: isSoftwareGl ? 6 : 14,
      radius: 0.09,
      decayRate: 5.5,
      color: hangar.trailSecondaryNum,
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
      emissive: hangar.skill.accentNum,
      emissiveIntensity: 3.5,
      transparent: true,
      opacity: 0.9,
    });
    const ionBeamMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.65, 24, 16), ionBeamMat);
    ionBeamMesh.rotation.x = Math.PI / 2;
    ionBeamMesh.visible = false;
    scene.add(ionBeamMesh);

    // Instanced Player Plasma Bolts (Zero GC)
    const boltGeo = new THREE.CapsuleGeometry(0.09, 0.82, 4, 8);
    boltGeo.rotateX(Math.PI / 2);
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0xecfeff,
      emissive: hangar.accentNum,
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
      prevX: 0,
      prevZ: 0,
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
      slot.prevX = x;
      slot.prevZ = z;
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

    // Hangar Chassis-Bound Active Skill Handler (EMP / Chrono / Aegis) + Stagger Bonus
    stage.setOverdriveHandler(() => {
      const s = simRef.current;
      const resolved = getResolvedHangarVisuals();
      const skill = resolved.skill;
      const mods = resolved.modifiers;
      const isWeakMatch = skill.id === activeBossMeta.weakSkillId;
      const weakDmgMult = isWeakMatch ? 1.35 : 1.0;

      // Clear active boss projectiles into sparks
      bossOrbs.forEach((orb) => {
        if (orb.active) {
          stage.debris.spawn(orb.x, 0.7, orb.z, 4, skill.accentNum, 6.5);
          orb.active = false;
        }
      });

      const staggerBoost = (isWeakMatch ? 48 : 30) * mods.staggerDamageMult;
      if (s.staggerBrokenTimer <= 0) {
        s.staggerGauge = Math.min(100, s.staggerGauge + staggerBoost);
      }

      if (skill.id === 'aegis') {
        const maxCap = Math.min(6, 5 + mods.bonusShields);
        s.shields = Math.min(maxCap, s.shields + 2);
        s.invulnTimer = Math.max(s.invulnTimer, skill.durationSec + mods.invulnBonusSec);
        s.ionBeamTimer = 0.75;
        setPlayerShields(s.shields);
        const burstDmg = Math.round((520 + s.titanLevel * 110) * mods.bossDamageMult * weakDmgMult);
        s.bossHp = Math.max(0, s.bossHp - burstDmg);
        s.sessionDamage += burstDmg;
        s.unsyncedDamage += burstDmg;
        scoreRef.current += burstDmg * 2;
        updateScoreRef.current(scoreRef.current);
        triggerMeshHitFlash(bossRig.root, 0.14, 0xa855f7);
        stage.spawnFloatingText(`AEGIS COUNTER -${burstDmg}`, s.bossX, 4.5, BOSS_Z, '#c084fc', { scale: 1.38 });
        showToast(
          isWeakMatch
            ? `AEGIS COUNTER KELEMAHAN! (+2 SHIELD · -${burstDmg} HP)`
            : `AEGIS SHIELD AKTIF (+2 SHIELD · ${skill.durationSec}s KEBAL)`
        );
      } else if (skill.id === 'chrono') {
        s.chronoBoostTimer = skill.durationSec;
        s.invulnTimer = Math.max(s.invulnTimer, 2.2 + mods.invulnBonusSec);
        s.ionBeamTimer = 0.85;
        const burstDmg = Math.round((460 + s.titanLevel * 100) * mods.bossDamageMult * weakDmgMult);
        s.bossHp = Math.max(0, s.bossHp - burstDmg);
        s.sessionDamage += burstDmg;
        s.unsyncedDamage += burstDmg;
        scoreRef.current += burstDmg * 2;
        updateScoreRef.current(scoreRef.current);
        triggerMeshHitFlash(bossRig.root, 0.14, 0xf59e0b);
        stage.spawnFloatingText(`CHRONO 2x OVERDRIVE!`, s.px, 2.2, s.pz, '#fbbf24', { scale: 1.38 });
        showToast(
          isWeakMatch
            ? `CHRONO WEAKNESS BREAK! SLOW-MO + 2X DAMAGE`
            : `CHRONO OVERDRIVE! SLOW-MO + 2X DAMAGE`
        );
      } else {
        s.ionBeamTimer = 1.25;
        const maxCap = Math.min(6, 5 + mods.bonusShields);
        s.shields = Math.min(maxCap, s.shields + 1);
        s.invulnTimer = Math.max(s.invulnTimer, 2.2 + mods.invulnBonusSec);
        setPlayerShields(s.shields);
        const burstDmg = Math.round((780 + s.titanLevel * 150) * mods.bossDamageMult * weakDmgMult);
        s.bossHp = Math.max(0, s.bossHp - burstDmg);
        s.sessionDamage += burstDmg;
        s.unsyncedDamage += burstDmg;
        scoreRef.current += burstDmg * 2;
        updateScoreRef.current(scoreRef.current);
        triggerMeshHitFlash(bossRig.root, 0.16, 0x22d3ee);
        stage.spawnFloatingText(`ION EMP STRIKE -${burstDmg}!`, s.bossX, 4.5, BOSS_Z, '#22d3ee', { scale: 1.4 });
        showToast(
          isWeakMatch ? `ION EMP KELEMAHAN BOSS! -${burstDmg} HP` : `ION EMP STRIKE! -${burstDmg} HP`
        );
      }

      if (s.staggerGauge >= 100 && s.staggerBrokenTimer <= 0) {
        s.staggerGauge = 0;
        s.staggerBrokenTimer = 4.2;
        showToast('STAGGER BREAK! PERISAI HANCUR · DAMAGE 2.2X!');
        stage.spawnFloatingText('STAGGER BREAK 2.2x!', s.bossX, 5.2, BOSS_Z, '#fbbf24', { scale: 1.5 });
      }

      stage.triggerImpactJuice({
        x: s.bossX,
        y: 2.6,
        z: BOSS_Z,
        colorHex: skill.accentNum,
        hitStopSec: 0.055,
        trauma: 0.65,
        chromatic: 0.85,
        fovKick: 7,
        shockwaveRadius: 9.5 * mods.shockwaveScaleMult,
        debrisCount: 16,
      });
      haptics.trigger('success');
      audioController.playSpatialSfx('explosion', 0, 1.15);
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
        inputBuffer.tick(delta);
        director.tick(delta);
        const mods = getResolvedHangarVisuals().modifiers;
        const speedMult = stage.getDifficultyMode() === 'boss-rush' ? 1.32 : stage.getDifficultyMode() === 'hardcore' ? 1.18 : 1.0;
        const effectiveDashCd = 1.65 * mods.dashCooldownMult;

        if (s.staggerBrokenTimer > 0) {
          s.staggerBrokenTimer = Math.max(0, s.staggerBrokenTimer - delta);
        }

        // Buffered Dash trigger (160ms input buffer so pressing dash right before CD finishes fires immediately!)
        if (s.dashCooldown > 0) s.dashCooldown = Math.max(0, s.dashCooldown - delta);
        if (inputs.dashPressed) {
          inputs.dashPressed = false;
          inputBuffer.buffer('dash', 0.16);
        }
        if (s.dashCooldown <= 0 && inputBuffer.consume('dash')) {
          const dx = (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
          const dz = (inputs.down ? 1 : 0) - (inputs.up ? 1 : 0);
          const len = Math.hypot(dx, dz) || 1;
          s.dashDirX = dx === 0 && dz === 0 ? (s.px >= 0 ? -1 : 1) : dx / len;
          s.dashDirZ = dx === 0 && dz === 0 ? 0 : dz / len;
          s.dashActiveTimer = 0.2;
          s.dashCooldown = effectiveDashCd;
          s.invulnTimer = Math.max(s.invulnTimer, 0.38 + mods.invulnBonusSec);
          audioController.playSpatialSfx('powerup', s.px / ARENA_HALF_X, 1.25);
          haptics.trigger('light');
          stage.particles.burst(s.px, 0.55, s.pz, isSoftwareGl ? 6 : 16, 0x22d3ee, 6.5, 0.85, 5);

          // Reward close-call phase dodge
          const dodgedClose = bossOrbs.some(
            (orb) => orb.active && Math.hypot(orb.x - s.px, orb.z - s.pz) < 3.4 * mods.grazeRadiusMult
          );
          if (dodgedClose) {
            director.recordSuccess(1.4);
            stage.registerStyleAction(120, 16 + mods.grazeOverdriveBonus, 'PHASE DODGE!');
            scoreRef.current += 180;
            updateScoreRef.current(scoreRef.current);
            stage.spawnFloatingText('PHASE DODGE +180', s.px, 1.6, s.pz, '#38bdf8', { scale: 1.15 });
          }
        }

        // Player Movement (scaled by Skill Tree Vector Thrusters)
        if (s.dashActiveTimer > 0) {
          s.dashActiveTimer -= delta;
          s.vx = s.dashDirX * 29 * mods.moveSpeedMult;
          s.vz = s.dashDirZ * 24 * mods.moveSpeedMult;
        } else {
          const moveSpeed = 13.5 * mods.moveSpeedMult;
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

        // Player Plasma Firing (Chrono Overdrive + Hangar Skill Tree Fire Rate & Boss Damage)
        if (s.chronoBoostTimer > 0) s.chronoBoostTimer = Math.max(0, s.chronoBoostTimer - delta);
        s.fireCooldown -= delta;
        const shouldFire = inputs.fire || autoFireRef.current;
        if (shouldFire && s.fireCooldown <= 0) {
          const chronoActive = s.chronoBoostTimer > 0;
          s.fireCooldown = (chronoActive ? 0.095 : 0.14) / mods.fireRateMult;
          const boltDmg = Math.round((chronoActive ? 74 : 42) * mods.bossDamageMult);
          spawnPlayerBolt(s.px - 0.55, s.pz - 1.1, boltDmg);
          spawnPlayerBolt(s.px + 0.55, s.pz - 1.1, boltDmg);
          if (chronoActive) {
            spawnPlayerBolt(s.px, s.pz - 1.4, Math.round(54 * mods.bossDamageMult));
          }
          audioController.playSpatialSfx('laser', s.px / ARENA_HALF_X, chronoActive ? 1.24 : 1.08);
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

        if (s.bossPhase >= 2 && s.staggerBrokenTimer <= 0) {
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
              // Aimed Twin Shoulder Pylon Salvo with predictive lead intercept scaled by phase & Titan MK level
              const speedZ = 14 + s.bossPhase * 2.5;
              const aiSkill = director.getAiSkillLevel(s.bossPhase + s.titanLevel - 1);
              for (const side of [-3.35, 3.35]) {
                const originX = s.bossX + side;
                const lead = computePredictiveIntercept(
                  originX,
                  BOSS_Z + 1.5,
                  s.px,
                  s.pz,
                  s.vx,
                  s.vz,
                  speedZ,
                  aiSkill
                );
                spawnBossOrb(originX, BOSS_Z + 1.5, lead.vx, lead.vz);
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
            const shielded =
              s.staggerBrokenTimer <= 0 &&
              s.bossPhase >= 2 &&
              !hitCore &&
              Math.sin(s.shieldRotation * 3) > 0.25;
            let dealt = shielded ? Math.round(b.damage * 0.45) : hitCore ? Math.round(b.damage * 1.75) : b.damage;
            if (s.staggerBrokenTimer > 0) {
              dealt = Math.round(dealt * 2.2);
            }

            s.bossHp = Math.max(0, s.bossHp - dealt);
            s.sessionDamage += dealt;
            s.unsyncedDamage += dealt;
            scoreRef.current += hitCore ? dealt * 2 : dealt;
            updateScoreRef.current(scoreRef.current);

            // Stagger / Armor Break Gauge accumulation
            if (s.staggerBrokenTimer <= 0) {
              const staggerGain = (hitCore ? 5.2 : 1.6) * mods.staggerDamageMult;
              s.staggerGauge = Math.min(100, s.staggerGauge + staggerGain);
              if (s.staggerGauge >= 100) {
                s.staggerGauge = 0;
                s.staggerBrokenTimer = 4.2;
                scoreRef.current += 500;
                updateScoreRef.current(scoreRef.current);
                haptics.trigger('success');
                stage.triggerImpactJuice({
                  x: s.bossX,
                  y: 2.8,
                  z: BOSS_Z,
                  colorHex: 0xfacc15,
                  hitStopSec: 0.055,
                  trauma: 0.58,
                  chromatic: 0.72,
                  shockwaveRadius: 9,
                  debrisCount: 16,
                });
                stage.spawnFloatingText('STAGGER BREAK 2.2x!', s.bossX, 5.2, BOSS_Z, '#facc15', { scale: 1.45 });
                showToast('STAGGER BREAK! PERISAI HANCUR · DAMAGE 2.2X!');
              }
            }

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

          orb.prevX = orb.x;
          orb.prevZ = orb.z;
          orb.x += orb.vx * delta;
          orb.z += orb.vz * delta;

          if (orb.z > PLAYER_MAX_Z + 5 || Math.abs(orb.x) > ARENA_HALF_X + 6) {
            orb.active = false;
          } else {
            const dist = Math.hypot(orb.x - s.px, orb.z - s.pz);
            const fairHitR = (0.9 + orb.radius * 0.5) * FAIR_HITBOX_SCALES.playerHurtbox;
            if (!orb.nearDodged && dist < fairHitR + 1.15 * mods.grazeRadiusMult && dist > fairHitR) {
              orb.nearDodged = true;
              director.recordSuccess(0.7);
              stage.registerStyleAction(55, 8 + mods.grazeOverdriveBonus, 'GRAZE');
            }
            if (s.invulnTimer <= 0 && sweptCircleHit2D(orb.prevX, orb.prevZ, orb.x, orb.z, s.px, s.pz, fairHitR)) {
              orb.active = false;
              recordMistake();
              s.shields -= 1;
              s.invulnTimer = 1.5 + mods.invulnBonusSec;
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
          ribbonL.setColor(s.dashActiveTimer > 0 ? 0xfacc15 : hangar.trailNum);
          ribbonR.setColor(s.dashActiveTimer > 0 ? 0xfacc15 : hangar.trailSecondaryNum);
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
          setDashReadyPct(Math.round((1 - s.dashCooldown / Math.max(0.4, effectiveDashCd)) * 100));
          setStaggerPct(Math.round(s.staggerGauge));
          setStaggerBroken(s.staggerBrokenTimer > 0);
          setOverdriveReady(stage.getStyleSnapshot().overdriveReady);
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
      if (camMode === 'chase') {
        camera.rotateZ(s.bank * 0.22);
      }
    });

    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      flushRaidDamage(false);
      stageRef.current = null;
      wetMaps.dispose();
      stage.dispose();
    };
  }, [director, flushRaidDamage, inputBuffer, recordMistake, scoreRef]);

  const handleStartGame = useCallback(() => {
    const startShields = Math.min(6, 4 + getResolvedHangarVisuals().modifiers.bonusShields);
    updateScore(0);
    simRef.current = {
      px: 0,
      pz: 8.4,
      vx: 0,
      vz: 0,
      bank: 0,
      shields: startShields,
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
      chronoBoostTimer: 0,
      staggerGauge: 0,
      staggerBrokenTimer: 0,
      sessionDamage: 0,
      unsyncedDamage: 0,
      shieldRotation: 0,
    };
    setTitanLevel(1);
    setBossMaxHp(4000);
    setBossHp(4000);
    setBossPhase(1);
    setStaggerPct(0);
    setStaggerBroken(false);
    setPlayerShields(startShields);
    setDashReadyPct(100);
    setOverdriveReady(false);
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

      {/* TOP HUD: SCORE, WORLD BOSS HP & STAGGER BAR & BEST */}
      <div className="absolute top-2.5 inset-x-3 z-10 flex flex-col gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="bg-slate-950/92 px-3 py-1.5 rounded-xl border border-cyan-500/35 flex items-center gap-2 shadow-lg tabular-nums">
            <span className="text-[11px] uppercase tracking-wider font-bold text-cyan-400">SKOR</span>
            <span className="font-mono font-black text-base sm:text-xl text-white">
              {score.toLocaleString()}
            </span>
          </div>

          {/* Rotating Weekly World Boss & Stagger Gauge Bar */}
          <div className="flex-1 min-w-[220px] max-w-md bg-slate-950/92 px-3 py-1.5 rounded-xl border border-rose-500/35 shadow-lg space-y-1">
            <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-bold tabular-nums">
              <span className="text-rose-300 flex items-center gap-1 truncate">
                <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: weeklyBoss.accentHex }} />
                {weeklyBoss.bossName.toUpperCase()} MK.{titanLevel} · F{bossPhase}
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
            <div className="flex items-center justify-between gap-2 text-[9px] font-mono tabular-nums">
              <span className={staggerBroken ? 'text-amber-300 font-black' : 'text-slate-400'}>
                {staggerBroken ? 'STAGGER BREAK (2.2x DMG!)' : `STAGGER ${staggerPct}% · ${weeklyBoss.modifierName}`}
              </span>
              <div className="w-24 h-1 rounded-full bg-slate-800 overflow-hidden shrink-0">
                <div
                  className={`h-full transition-all duration-100 ${staggerBroken ? 'bg-amber-300' : 'bg-amber-500'}`}
                  style={{ width: `${staggerBroken ? 100 : staggerPct}%` }}
                />
              </div>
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
            {overdriveReady && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  stageRef.current?.activateOverdrive();
                }}
                className="min-h-[44px] px-3 rounded-xl bg-amber-400 text-slate-950 font-black text-xs uppercase active:bg-amber-300 touch-none"
              >
                Skill [Q]
              </button>
            )}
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
