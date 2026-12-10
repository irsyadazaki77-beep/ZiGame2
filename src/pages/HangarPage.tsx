import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Coins,
  Cpu,
  Eye,
  Lock,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Volume2,
  Wrench,
  Zap,
} from 'lucide-react';
import { HangarSkillBranchId, HangarSkillNodeId, PlayerLoadout3D, PlayerProfile } from '../types';
import {
  getActiveLoadout3D,
  HANGAR_CHASSIS_CATALOG,
  HANGAR_COLOR_PRESETS,
  HANGAR_FINISH_CATALOG,
  HANGAR_TRAIL_CATALOG,
  isHangarItemUnlocked,
  persistHangarLoadout,
  unlockHangarItem,
} from '../services/hangarLoadoutService';
import {
  canUpgradeSkillNode,
  computeHangarSkillModifiers,
  computeTotalInvestedCoins,
  getSkillTreeLevels,
  HANGAR_SKILL_BRANCHES,
  HANGAR_SKILL_NODES,
  resetHangarSkillTree,
  upgradeHangarSkillNode,
} from '../services/hangarSkillTreeService';
import { disposeObject3D, disposeThreeScene } from '../utils/threeCleanup';
import { createRoundedBoxGeometry } from '../utils/proceduralModels3D';
import {
  attachSkillModulesToGroup,
  getResolvedHangarVisuals,
  resolveSkillForChassis,
} from '../utils/hangarRuntime3D';
import { audioController } from '../sdk/audioController';
import { performanceService } from '../services/performanceService';
import { useToast } from '../utils/ToastContext';
import { haptics } from '../utils/haptics';
import { DynamicAudioMixer } from '../components/audio/DynamicAudioMixer';

interface HangarPageProps {
  profile: PlayerProfile;
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

function createFastStudioEnvTexture(): THREE.DataTexture {
  const width = 32;
  const height = 16;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const idx = (y * width + x) * 4;
      const horizon = Math.exp(-Math.pow((v - 0.5) * 4.5, 2));
      const keySpot = Math.exp(-Math.pow((u - 0.26) * 5, 2) - Math.pow((v - 0.22) * 5, 2));
      const rimSpot = Math.exp(-Math.pow((u - 0.78) * 5, 2) - Math.pow((v - 0.35) * 5, 2));
      data[idx] = Math.min(255, Math.round(28 + horizon * 45 + keySpot * 185 + rimSpot * 65));
      data[idx + 1] = Math.min(255, Math.round(34 + horizon * 58 + keySpot * 170 + rimSpot * 145));
      data[idx + 2] = Math.min(255, Math.round(48 + horizon * 75 + keySpot * 140 + rimSpot * 210));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCompositeVehicleModel(loadout: PlayerLoadout3D, profile?: PlayerProfile | null): THREE.Group {
  const group = new THREE.Group();
  const finish =
    HANGAR_FINISH_CATALOG.find((f) => f.id === loadout.materialFinish) || HANGAR_FINISH_CATALOG[0];
  const trail =
    HANGAR_TRAIL_CATALOG.find((t) => t.id === loadout.trailEffectId) || HANGAR_TRAIL_CATALOG[0];

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(loadout.primaryHex),
    metalness: finish.metalness,
    roughness: finish.roughness,
    clearcoat: finish.clearcoat,
    clearcoatRoughness: finish.clearcoatRoughness,
    emissive: new THREE.Color(loadout.primaryHex),
    emissiveIntensity: finish.emissiveIntensity * 0.25,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#0f172a'),
    metalness: 0.82,
    roughness: 0.28,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(loadout.accentHex),
    emissive: new THREE.Color(loadout.accentHex),
    emissiveIntensity: 0.78,
    metalness: 0.35,
    roughness: 0.24,
  });

  const thrusterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(trail.hex),
    emissive: new THREE.Color(trail.hex),
    emissiveIntensity: 1.25,
    roughness: 0.18,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0c1526'),
    metalness: 0.12,
    roughness: 0.06,
    clearcoat: 1.0,
    reflectivity: 1.0,
  });

  if (loadout.chassisId === 'interceptor') {
    // Sculpted Delta-Wing Starfighter
    const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.62, 3.6, 12), primaryMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.scale.set(1.0, 1.0, 0.5);
    fuselage.position.set(0, 0.42, 0.15);
    fuselage.castShadow = true;
    group.add(fuselage);

    const midHull = new THREE.Mesh(createRoundedBoxGeometry(1.18, 0.42, 1.9, 3, 0.12), primaryMat);
    midHull.position.set(0, 0.4, -0.35);
    midHull.castShadow = true;
    group.add(midHull);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 16), glassMat);
    canopy.scale.set(0.84, 0.54, 1.78);
    canopy.position.set(0, 0.67, 0.2);
    group.add(canopy);

    const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 10, 28), accentMat);
    canopyFrame.rotation.x = Math.PI / 2;
    canopyFrame.scale.set(0.86, 1.7, 1);
    canopyFrame.position.set(0, 0.62, 0.2);
    group.add(canopyFrame);

    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(createRoundedBoxGeometry(1.55, 0.1, 1.15, 2, 0.035), primaryMat);
      wing.position.set(side * 1.15, 0.34, -0.55);
      wing.rotation.y = side * -0.32;
      wing.rotation.z = side * -0.08;
      wing.castShadow = true;
      group.add(wing);

      const wingEdge = new THREE.Mesh(createRoundedBoxGeometry(1.48, 0.045, 0.08, 2, 0.015), accentMat);
      wingEdge.position.set(side * 1.18, 0.36, -0.02);
      wingEdge.rotation.y = side * -0.32;
      group.add(wingEdge);

      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 1.32, 20), trimMat);
      nacelle.rotation.x = Math.PI / 2;
      nacelle.position.set(side * 0.55, 0.36, -1.05);
      nacelle.castShadow = true;
      group.add(nacelle);

      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.22, 18), thrusterMat);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(side * 0.55, 0.36, -1.72);
      group.add(nozzle);
    });

    const dorsalFin = new THREE.Mesh(createRoundedBoxGeometry(0.08, 0.68, 0.95, 2, 0.025), trimMat);
    dorsalFin.position.set(0, 0.82, -1.05);
    dorsalFin.rotation.x = -0.32;
    group.add(dorsalFin);
  } else if (loadout.chassisId === 'hypercar') {
    // Aerodynamic Sculpted Studio Hypercar
    const lowerBody = new THREE.Mesh(createRoundedBoxGeometry(1.88, 0.42, 3.65, 3, 0.14), primaryMat);
    lowerBody.position.set(0, 0.44, 0);
    lowerBody.castShadow = true;
    group.add(lowerBody);

    const noseHood = new THREE.Mesh(createRoundedBoxGeometry(1.66, 0.26, 1.38, 3, 0.09), primaryMat);
    noseHood.position.set(0, 0.61, 1.05);
    noseHood.rotation.x = 0.16;
    noseHood.castShadow = true;
    group.add(noseHood);

    // Teardrop Curved Glass Canopy
    const cabin = new THREE.Mesh(new THREE.SphereGeometry(0.76, 24, 16), glassMat);
    cabin.scale.set(0.92, 0.52, 1.36);
    cabin.position.set(0, 0.78, -0.15);
    group.add(cabin);

    const roofLine = new THREE.Mesh(createRoundedBoxGeometry(1.18, 0.07, 1.08, 2, 0.03), primaryMat);
    roofLine.position.set(0, 1.12, -0.22);
    group.add(roofLine);

    const frontBar = new THREE.Mesh(createRoundedBoxGeometry(1.64, 0.06, 0.08, 2, 0.02), accentMat);
    frontBar.position.set(0, 0.52, 1.82);
    group.add(frontBar);

    const rearBar = new THREE.Mesh(createRoundedBoxGeometry(1.7, 0.07, 0.08, 2, 0.02), thrusterMat);
    rearBar.position.set(0, 0.56, -1.82);
    group.add(rearBar);

    const wingBlade = new THREE.Mesh(createRoundedBoxGeometry(1.94, 0.07, 0.4, 2, 0.025), trimMat);
    wingBlade.position.set(0, 1.06, -1.58);
    wingBlade.rotation.x = 0.12;
    wingBlade.castShadow = true;
    group.add(wingBlade);

    [-0.58, 0.58].forEach((xPos) => {
      const strut = new THREE.Mesh(createRoundedBoxGeometry(0.07, 0.42, 0.24, 2, 0.02), trimMat);
      strut.position.set(xPos, 0.82, -1.54);
      group.add(strut);
    });

    [
      [-0.96, 0.34, 1.18],
      [0.96, 0.34, 1.18],
      [-0.96, 0.36, -1.14],
      [0.96, 0.36, -1.14],
    ].forEach(([wx, wy, wz]) => {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.28, 26), trimMat);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(wx, wy, wz);
      tire.castShadow = true;
      group.add(tire);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.032, 10, 24), accentMat);
      rim.rotation.y = Math.PI / 2;
      rim.position.set(wx + (wx > 0 ? 0.14 : -0.14), wy, wz);
      group.add(rim);
    });
  } else {
    // Sculpted Vanguard Titan Mech
    const pelvis = new THREE.Mesh(createRoundedBoxGeometry(0.92, 0.34, 0.62, 3, 0.08), trimMat);
    pelvis.position.set(0, 1.05, 0);
    group.add(pelvis);

    const chest = new THREE.Mesh(createRoundedBoxGeometry(1.26, 0.88, 0.82, 3, 0.12), primaryMat);
    chest.position.set(0, 1.66, 0);
    chest.castShadow = true;
    group.add(chest);

    const coreReactor = new THREE.Mesh(new THREE.OctahedronGeometry(0.21, 2), thrusterMat);
    coreReactor.position.set(0, 1.68, 0.44);
    group.add(coreReactor);

    const head = new THREE.Mesh(createRoundedBoxGeometry(0.56, 0.46, 0.56, 3, 0.1), primaryMat);
    head.position.set(0, 2.34, 0.04);
    head.castShadow = true;
    group.add(head);

    const visor = new THREE.Mesh(createRoundedBoxGeometry(0.46, 0.12, 0.1, 2, 0.03), accentMat);
    visor.position.set(0, 2.36, 0.31);
    group.add(visor);

    const pack = new THREE.Mesh(createRoundedBoxGeometry(0.86, 0.72, 0.42, 3, 0.08), trimMat);
    pack.position.set(0, 1.72, -0.56);
    group.add(pack);

    [-1, 1].forEach((side) => {
      const pauldron = new THREE.Mesh(createRoundedBoxGeometry(0.52, 0.46, 0.68, 3, 0.1), primaryMat);
      pauldron.position.set(side * 0.9, 1.94, 0);
      pauldron.rotation.z = side * -0.18;
      pauldron.castShadow = true;
      group.add(pauldron);

      const arm = new THREE.Mesh(createRoundedBoxGeometry(0.32, 0.82, 0.34, 3, 0.07), trimMat);
      arm.position.set(side * 0.94, 1.32, 0.08);
      arm.castShadow = true;
      group.add(arm);

      const leg = new THREE.Mesh(createRoundedBoxGeometry(0.38, 0.98, 0.44, 3, 0.08), primaryMat);
      leg.position.set(side * 0.34, 0.52, 0);
      leg.castShadow = true;
      group.add(leg);

      const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.32, 18), thrusterMat);
      jet.position.set(side * 0.24, 1.32, -0.68);
      jet.rotation.x = 0.25;
      group.add(jet);
    });

    const blade = new THREE.Mesh(createRoundedBoxGeometry(0.07, 0.14, 1.35, 2, 0.025), accentMat);
    blade.position.set(0.96, 1.02, 0.78);
    group.add(blade);
  }

  attachSkillModulesToGroup(group, profile, loadout.chassisId);
  return group;
}

export default function HangarPage({ profile, onUpdateProfile }: HangarPageProps) {
  const { showToast } = useToast();
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [draft, setDraft] = useState<PlayerLoadout3D>(() => getActiveLoadout3D(profile));
  const [dockOpen, setDockOpen] = useState(true);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [dockTab, setDockTab] = useState<'chassis' | 'skills' | 'finish' | 'color' | 'trail' | 'audio'>('chassis');
  const [skillBranch, setSkillBranch] = useState<HangarSkillBranchId>('offense');
  const [autoSpin, setAutoSpin] = useState(true);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const modelHolderRef = useRef<THREE.Group | null>(null);
  const pedestalRingMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const trailMatRef = useRef<THREE.PointsMaterial | null>(null);
  const skillShockRingRef = useRef<THREE.Mesh | null>(null);
  const skillShockScaleRef = useRef(1);
  const skillPreviewTimerRef = useRef(0);
  const autoSpinRef = useRef(autoSpin);
  autoSpinRef.current = autoSpin;

  // Keyboard shortcut 'H' for Cinema Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() === 'h') {
        setCinemaMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Mount Three.js PBR Showroom
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090b10');
    scene.fog = new THREE.FogExp2('#090b10', 0.042);
    sceneRef.current = scene;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    camera.position.set(3.8, 2.35, 4.4);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(performanceService.getAdaptiveDPR());
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Detect software WebGL so headless E2E stays crisp and fast
    let isSoftwareGl = false;
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {}

    let pmrem: THREE.PMREMGenerator | null = null;
    if (isSoftwareGl) {
      scene.environment = createFastStudioEnvTexture();
    } else {
      pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 0.9, 0);
    controls.minDistance = 2.6;
    controls.maxDistance = 9.5;
    controls.maxPolarAngle = Math.PI * 0.49;

    // 3-Point Showroom Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#c7d2fe', '#0f172a', 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 2.4);
    keyLight.position.set(4.5, 6.5, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 1.45);
    rimLight.position.set(-5.0, 3.2, -4.5);
    scene.add(rimLight);

    // Ground Floor & Chamfered Showroom Turntable Pedestal
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 48),
      new THREE.MeshStandardMaterial({ color: '#0c1018', metalness: 0.35, roughness: 0.72 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(18, 24, '#1e293b', '#111827');
    grid.position.y = 0.002;
    scene.add(grid);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.15, 2.38, 0.16, 48),
      new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.75, roughness: 0.28 })
    );
    pedestal.position.y = 0.08;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const pedestalRingMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 0.75,
      roughness: 0.24,
    });
    pedestalRingMatRef.current = pedestalRingMat;
    const pedestalRing = new THREE.Mesh(new THREE.TorusGeometry(2.16, 0.024, 12, 64), pedestalRingMat);
    pedestalRing.rotation.x = Math.PI / 2;
    pedestalRing.position.y = 0.165;
    scene.add(pedestalRing);

    // Expanding 3D Active Skill Shockwave Preview Ring
    const skillShockMat = new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const skillShockRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 14, 64), skillShockMat);
    skillShockRing.rotation.x = Math.PI / 2;
    skillShockRing.position.y = 0.45;
    skillShockRing.visible = false;
    scene.add(skillShockRing);
    skillShockRingRef.current = skillShockRing;

    const modelHolder = new THREE.Group();
    modelHolder.position.y = 0.18;
    scene.add(modelHolder);
    modelHolderRef.current = modelHolder;

    // Live Plasma Trail Particle Stream
    const particleCount = 72;
    const positions = new Float32Array(particleCount * 3);
    const velocities = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 1.1;
      positions[i * 3 + 1] = 0.35 + Math.random() * 0.75;
      positions[i * 3 + 2] = -1.3 - Math.random() * 3.4;
      velocities[i] = 1.6 + Math.random() * 1.8;
    }
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const trailMat = new THREE.PointsMaterial({
      color: '#22d3ee',
      size: 0.09,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    trailMatRef.current = trailMat;
    const trailPoints = new THREE.Points(trailGeo, trailMat);
    modelHolder.add(trailPoints);

    // Mount initial vehicle with Skill Tree modules
    const initialModel = buildCompositeVehicleModel(draft, profile);
    initialModel.name = 'activeVehicle';
    modelHolder.add(initialModel);

    let lastW = width;
    let lastH = height;
    const onResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(onResize);
      resizeObs.observe(container);
    }

    let rafId = 0;
    let lastTime = performance.now();
    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (typeof document !== 'undefined' && document.hidden) {
        lastTime = now;
        return;
      }
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;

      const isSkillSurging = skillPreviewTimerRef.current > 0;
      if (isSkillSurging) {
        skillPreviewTimerRef.current = Math.max(0, skillPreviewTimerRef.current - dt);
        const progress = 1 - skillPreviewTimerRef.current / 1.25;
        skillShockRing.visible = true;
        const scale = (1 + progress * 3.1) * skillShockScaleRef.current;
        skillShockRing.scale.set(scale, scale, 1);
        skillShockMat.opacity = Math.max(0, (1 - progress) * 0.92);
        modelHolder.position.y = 0.18 + Math.sin(progress * Math.PI) * 0.14;
      } else {
        skillShockRing.visible = false;
        modelHolder.position.y = 0.18;
      }

      const activeVehicle = modelHolder.getObjectByName('activeVehicle');
      const gyro = activeVehicle?.getObjectByName('chronoGyroRing');
      if (gyro) {
        gyro.rotation.z += dt * (isSkillSurging ? 7.5 : 2.1);
        gyro.rotation.y += dt * (isSkillSurging ? 2.4 : 0.65);
      }

      if (autoSpinRef.current) {
        modelHolder.rotation.y += dt * (isSkillSurging ? 1.15 : 0.36);
      }

      // Animate Plasma Trail Particles streaming behind vehicle
      const trailSpeedMult = isSkillSurging ? 2.6 : 1.0;
      const posAttr = trailGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        let z = posAttr.getZ(i) - velocities[i] * trailSpeedMult * dt;
        if (z < -4.8) {
          z = -1.25 - Math.random() * 0.35;
          posAttr.setX(i, (Math.random() - 0.5) * 1.0);
          posAttr.setY(i, 0.35 + Math.random() * 0.7);
        }
        posAttr.setZ(i, z);
      }
      posAttr.needsUpdate = true;

      controls.update();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      if (resizeObs) resizeObs.disconnect();
      controls.dispose();
      if (pmrem) pmrem.dispose();
      disposeThreeScene(scene, renderer);
      sceneRef.current = null;
      modelHolderRef.current = null;
      skillShockRingRef.current = null;
    };
  }, []);

  const skillLevels = useMemo(() => getSkillTreeLevels(profile), [profile]);
  const skillModifiers = useMemo(() => computeHangarSkillModifiers(skillLevels), [skillLevels]);
  const investedSkillCoins = useMemo(() => computeTotalInvestedCoins(skillLevels), [skillLevels]);
  const skillTreeKey = useMemo(() => JSON.stringify(skillLevels), [skillLevels]);

  useEffect(() => {
    skillShockScaleRef.current = skillModifiers.shockwaveScaleMult;
  }, [skillModifiers.shockwaveScaleMult]);

  // Hot-swap 3D Vehicle Model, Skill Tree hardware modules & Material / Trail colors
  useEffect(() => {
    const holder = modelHolderRef.current;
    if (!holder) return;

    const oldModel = holder.getObjectByName('activeVehicle');
    if (oldModel) {
      holder.remove(oldModel);
      disposeObject3D(oldModel);
    }

    const nextModel = buildCompositeVehicleModel(draft, profile);
    nextModel.name = 'activeVehicle';
    holder.add(nextModel);

    const trailMeta =
      HANGAR_TRAIL_CATALOG.find((t) => t.id === draft.trailEffectId) || HANGAR_TRAIL_CATALOG[0];
    if (pedestalRingMatRef.current) {
      pedestalRingMatRef.current.color.set(trailMeta.hex);
      pedestalRingMatRef.current.emissive.set(trailMeta.hex);
    }
    if (trailMatRef.current) {
      trailMatRef.current.color.set(trailMeta.hex);
    }
  }, [draft, skillTreeKey, profile]);

  const currentChassis = useMemo(
    () => HANGAR_CHASSIS_CATALOG.find((c) => c.id === draft.chassisId) || HANGAR_CHASSIS_CATALOG[0],
    [draft.chassisId]
  );
  const currentFinish = useMemo(
    () => HANGAR_FINISH_CATALOG.find((f) => f.id === draft.materialFinish) || HANGAR_FINISH_CATALOG[0],
    [draft.materialFinish]
  );
  const currentTrail = useMemo(
    () => HANGAR_TRAIL_CATALOG.find((t) => t.id === draft.trailEffectId) || HANGAR_TRAIL_CATALOG[0],
    [draft.trailEffectId]
  );
  const currentSkill = useMemo(() => {
    const visuals = getResolvedHangarVisuals(profile);
    if (draft.chassisId === visuals.loadout.chassisId) {
      return visuals.skill;
    }
    const base = resolveSkillForChassis(draft.chassisId);
    return {
      ...base,
      durationSec: Number((base.durationSec + skillModifiers.overdriveDurationBonusSec).toFixed(2)),
      scoreMultiplier: Number((base.scoreMultiplier + skillModifiers.scoreMultiplierBonus).toFixed(2)),
    };
  }, [draft.chassisId, profile, skillModifiers]);

  const handleUpgradeSkill = (nodeId: HangarSkillNodeId) => {
    const res = upgradeHangarSkillNode(nodeId, profile, onUpdateProfile);
    if (res.success) {
      audioController.playPowerup();
      audioController.playSpatial3DSfx('score', 0, 0, 1.3);
      haptics.trigger('success');
      showToast('Skill Tree Diupgrade', res.message, 'success');
    } else {
      audioController.playClick();
      haptics.trigger('warning');
      showToast('Upgrade Belum Siap', res.message, 'info');
    }
  };

  const handleResetSkillTree = () => {
    const res = resetHangarSkillTree(profile, onUpdateProfile);
    if (res.refundedCoins > 0) {
      audioController.playClick();
      haptics.trigger('medium');
      showToast(
        'Skill Tree Direset',
        `${res.refundedCoins.toLocaleString()} koin dikembalikan ke saldo Anda.`,
        'success'
      );
    }
  };

  const lockedItemsInDraft = useMemo(() => {
    const locked: Array<{ unlockKey: string; name: string; priceCoins: number }> = [];
    if (!isHangarItemUnlocked(currentChassis.unlockKey, profile)) {
      locked.push(currentChassis);
    }
    if (!isHangarItemUnlocked(currentFinish.unlockKey, profile)) {
      locked.push(currentFinish);
    }
    if (!isHangarItemUnlocked(currentTrail.unlockKey, profile)) {
      locked.push(currentTrail);
    }
    return locked;
  }, [currentChassis, currentFinish, currentTrail, profile]);

  const totalUnlockCost = lockedItemsInDraft.reduce((sum, item) => sum + item.priceCoins, 0);

  const handleSaveOrUnlock = () => {
    if (lockedItemsInDraft.length > 0) {
      if ((profile.coins || 0) < totalUnlockCost) {
        showToast(
          'Koin Belum Cukup',
          `Butuh ${totalUnlockCost.toLocaleString()} koin untuk membuka seluruh pilihan di preview.`,
          'error'
        );
        return;
      }
      for (const item of lockedItemsInDraft) {
        unlockHangarItem(item.unlockKey, item.priceCoins, profile, onUpdateProfile);
      }
      audioController.playPowerup();
    } else {
      audioController.playClick();
    }

    persistHangarLoadout(draft, onUpdateProfile);
    showToast(
      'Loadout 3D Terpasang!',
      `${currentChassis.name} · ${currentFinish.name} · ${currentTrail.name} aktif di seluruh arena 3D.`,
      'success'
    );
  };

  return (
    <div
      className="relative w-full h-[calc(100dvh-7.5rem)] md:h-[calc(100dvh-4rem)] min-h-[440px] sm:min-h-[540px] bg-[#090b10] overflow-hidden select-none touch-none"
      data-testid="hangar-3d-page"
    >
      {/* Full-bleed Three.js PBR Showroom Canvas */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" data-testid="hangar-webgl-stage" />

      {/* Minimal Top Floating Bar (Solid surface, no backdrop-blur over WebGL) */}
      {!cinemaMode && (
        <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto bg-[#0d1017]/95 border border-white/[0.08] rounded-xl px-4 py-2.5">
            <h1 className="text-base sm:text-lg font-semibold tracking-tight text-white leading-tight">
              Hangar 3D
            </h1>
            <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
              {currentChassis.name} · {currentFinish.name} ·{' '}
              <span style={{ color: currentSkill.accentHex }} className="font-medium">
                {currentSkill.shortLabel}
              </span>
            </p>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <div className="bg-[#0d1017]/95 border border-white/[0.08] rounded-xl px-3.5 py-2 flex items-center gap-2 text-xs tabular-nums">
              <Coins size={14} className="text-amber-400" />
              <span className="font-semibold text-white">{(profile.coins || 0).toLocaleString()}</span>
            </div>
            <button
              onClick={() => {
                if (skillShockRingRef.current) {
                  const mat = skillShockRingRef.current.material as THREE.MeshBasicMaterial;
                  mat.color.set(currentSkill.accentHex);
                }
                skillShockScaleRef.current = skillModifiers.shockwaveScaleMult;
                skillPreviewTimerRef.current = 1.25;
                audioController.playPowerup();
                audioController.playSpatial3DSfx('score', 0, 0, 1.25);
                haptics.trigger('success');
              }}
              data-testid="hangar-test-skill-btn"
              className="px-3 py-2 rounded-xl bg-[#0d1017]/95 border border-white/[0.12] text-xs font-semibold text-white hover:border-white/25 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              title={`Uji Efek Skill Aktif: ${currentSkill.name}`}
            >
              <Zap size={13} style={{ color: currentSkill.accentHex }} />
              Uji Skill
            </button>
            <button
              onClick={() => setAutoSpin((s) => !s)}
              className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                autoSpin
                  ? 'bg-white/[0.1] border-white/20 text-white'
                  : 'bg-[#0d1017]/95 border-white/[0.08] text-zinc-400 hover:text-white'
              }`}
              title="Putar Meja Showroom"
            >
              <RotateCcw size={13} />
              {autoSpin ? 'Putar' : 'Diam'}
            </button>
            <button
              onClick={() => setCinemaMode(true)}
              className="px-3 py-2 rounded-xl bg-[#0d1017]/95 border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              title="Tekan H untuk Mode Sinema"
            >
              <Eye size={13} />
              Sinema
            </button>
          </div>
        </div>
      )}

      {/* Cinema Mode Exit Pill */}
      {cinemaMode && (
        <button
          onClick={() => setCinemaMode(false)}
          className="absolute top-4 right-4 z-20 px-3.5 py-2 rounded-xl bg-[#0d1017]/95 border border-white/[0.12] text-xs font-medium text-zinc-200 hover:text-white cursor-pointer"
        >
          Tampilkan Panel (H)
        </button>
      )}

      {/* Collapsible Bottom Control Dock */}
      {!cinemaMode && (
        <div className="absolute bottom-4 left-4 right-4 z-10 max-w-5xl mx-auto">
          <div className="rounded-2xl bg-[#0d1017]/95 border border-white/[0.08] shadow-2xl overflow-hidden">
            {/* Dock Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.07]">
              <div className="flex items-center gap-1 overflow-x-auto">
                {[
                  { id: 'chassis' as const, label: 'Chassis', icon: Wrench },
                  { id: 'skills' as const, label: `Skill Tree (${skillModifiers.totalTiers})`, icon: Cpu },
                  { id: 'finish' as const, label: 'Material', icon: Sparkles },
                  { id: 'color' as const, label: 'Warna', icon: Palette },
                  { id: 'trail' as const, label: 'Trail', icon: Sparkles },
                  { id: 'audio' as const, label: 'Audio', icon: Volume2 },
                ].map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => {
                        setDockTab(tab.id);
                        setDockOpen(true);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                        dockTab === tab.id && dockOpen
                          ? 'bg-white text-zinc-950 font-semibold'
                          : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <Icon size={13} />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveOrUnlock}
                  data-testid="hangar-equip-btn"
                  className="px-4 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save size={13} />
                  {totalUnlockCost > 0
                    ? `Buka & Pasang (${totalUnlockCost.toLocaleString()})`
                    : 'Pasang Loadout'}
                </button>
                <button
                  onClick={() => setDockOpen((o) => !o)}
                  className="p-1.5 rounded-lg bg-white/[0.05] border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer"
                  title={dockOpen ? 'Ciutkan Dock' : 'Buka Dock'}
                >
                  {dockOpen ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                </button>
              </div>
            </div>

            {/* Dock Content */}
            {dockOpen && (
              <div className="p-4 max-h-[240px] overflow-y-auto">
                {dockTab === 'chassis' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {HANGAR_CHASSIS_CATALOG.map((item) => {
                      const unlocked = isHangarItemUnlocked(item.unlockKey, profile);
                      const selected = draft.chassisId === item.id;
                      const skill = resolveSkillForChassis(item.id);
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            audioController.playClick();
                            setDraft((d) => ({ ...d, chassisId: item.id }));
                          }}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            selected
                              ? 'bg-white/[0.09] border-white/25 text-white'
                              : 'bg-white/[0.02] border-white/[0.06] text-zinc-300 hover:border-white/15'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{item.name}</span>
                            {unlocked ? (
                              <span className="text-[11px] text-emerald-400">Terbuka</span>
                            ) : (
                              <span className="text-[11px] text-amber-400 inline-flex items-center gap-1 tabular-nums">
                                <Lock size={10} /> {item.priceCoins}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-1">{item.tagline}</p>
                          <div className="mt-1.5 text-[11px] text-zinc-400 tabular-nums">
                            <span style={{ color: skill.accentHex }} className="font-medium">
                              {skill.shortLabel}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{skill.durationSec}s</span>
                            <span aria-hidden="true"> · </span>
                            <span>{skill.scoreMultiplier}x Skor</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {dockTab === 'skills' && (
                  <div className="space-y-3" data-testid="hangar-skill-tree-panel">
                    {/* Top Telemetry Strip & Branch Selector */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {HANGAR_SKILL_BRANCHES.map((branch) => {
                          const active = skillBranch === branch.id;
                          return (
                            <button
                              key={branch.id}
                              onClick={() => {
                                audioController.playClick();
                                setSkillBranch(branch.id);
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-white/[0.1] border-white/25 text-white'
                                  : 'bg-white/[0.02] border-white/[0.06] text-zinc-400 hover:text-white'
                              }`}
                            >
                              <span
                                className="inline-block w-2 h-2 rounded-full mr-1.5"
                                style={{ backgroundColor: branch.accentHex }}
                              />
                              {branch.name}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-zinc-400 tabular-nums">
                        <span>Fire {Math.round(skillModifiers.fireRateMult * 100)}%</span>
                        <span>Charge {Math.round(skillModifiers.overdriveChargeMult * 100)}%</span>
                        <span>Skor +{Math.round(skillModifiers.scoreMultiplierBonus * 100)}%</span>
                        <span>Dash {Math.round(skillModifiers.dashCooldownMult * 100)}%</span>
                        {skillModifiers.bonusShields > 0 && (
                          <span className="text-violet-300 font-semibold">+{skillModifiers.bonusShields} Shield</span>
                        )}
                        {investedSkillCoins > 0 && (
                          <button
                            onClick={handleResetSkillTree}
                            data-testid="hangar-reset-skills-btn"
                            className="px-2.5 py-1 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:text-white hover:bg-rose-500/25 font-medium cursor-pointer transition-colors"
                          >
                            Reset ({investedSkillCoins.toLocaleString()} Koin)
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 3 Upgradeable Nodes in Selected Branch */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {HANGAR_SKILL_NODES.filter((n) => n.branch === skillBranch).map((node) => {
                        const tier = skillLevels[node.id] || 0;
                        const status = canUpgradeSkillNode(node.id, skillLevels, profile.coins || 0);
                        const branchMeta = HANGAR_SKILL_BRANCHES.find((b) => b.id === node.branch);
                        const accent = branchMeta?.accentHex || '#22d3ee';
                        return (
                          <div
                            key={node.id}
                            data-testid={`skill-node-${node.id}`}
                            className={`p-3 rounded-xl border transition-colors ${
                              tier > 0
                                ? 'bg-white/[0.06] border-white/20'
                                : 'bg-white/[0.02] border-white/[0.06]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white">{node.name}</span>
                              <span className="text-[11px] font-mono tabular-nums" style={{ color: accent }}>
                                Lv.{tier}/{node.maxTier}
                              </span>
                            </div>
                            <p className="text-[10px] text-zinc-400 mt-0.5">
                              Modul 3D: <span className="text-zinc-200 font-medium">{node.module3DName}</span>
                            </p>
                            <p className="text-[11px] text-zinc-400 mt-1.5 leading-snug">{node.description}</p>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-[10px] font-medium text-emerald-300 tabular-nums">
                                {node.statSummaryPerTier}
                              </span>
                              <button
                                onClick={() => handleUpgradeSkill(node.id)}
                                disabled={!status.canUpgrade}
                                data-testid={`upgrade-skill-${node.id}`}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums transition-colors ${
                                  status.maxed
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 cursor-default'
                                    : status.canUpgrade
                                      ? 'bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer'
                                      : 'bg-white/[0.05] text-zinc-500 border border-white/[0.08] cursor-not-allowed'
                                }`}
                              >
                                {status.maxed
                                  ? 'Maksimal'
                                  : !status.prerequisiteMet
                                    ? 'Terkunci'
                                    : `Upgrade · ${status.cost}`}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {dockTab === 'finish' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                    {HANGAR_FINISH_CATALOG.map((item) => {
                      const unlocked = isHangarItemUnlocked(item.unlockKey, profile);
                      const selected = draft.materialFinish === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            audioController.playClick();
                            setDraft((d) => ({ ...d, materialFinish: item.id }));
                          }}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            selected
                              ? 'bg-white/[0.09] border-white/25 text-white'
                              : 'bg-white/[0.02] border-white/[0.06] text-zinc-300 hover:border-white/15'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold truncate">{item.name}</span>
                            {!unlocked && (
                              <span className="text-[11px] text-amber-400 shrink-0 tabular-nums">
                                {item.priceCoins}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                            Metal {Math.round(item.metalness * 100)}% · Halus {Math.round((1 - item.roughness) * 100)}%
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {dockTab === 'color' && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {HANGAR_COLOR_PRESETS.map((preset) => {
                      const selected =
                        draft.primaryHex.toLowerCase() === preset.primary.toLowerCase() &&
                        draft.accentHex.toLowerCase() === preset.accent.toLowerCase();
                      return (
                        <button
                          key={preset.name}
                          onClick={() => {
                            audioController.playClick();
                            setDraft((d) => ({
                              ...d,
                              primaryHex: preset.primary,
                              accentHex: preset.accent,
                            }));
                          }}
                          className={`px-3 py-2 rounded-xl border flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                            selected
                              ? 'bg-white/[0.09] border-white/25 text-white'
                              : 'bg-white/[0.02] border-white/[0.06] text-zinc-300 hover:border-white/15'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full border border-white/15"
                            style={{ backgroundColor: preset.primary }}
                          />
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: preset.accent }}
                          />
                          <span>{preset.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {dockTab === 'trail' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                    {HANGAR_TRAIL_CATALOG.map((item) => {
                      const unlocked = isHangarItemUnlocked(item.unlockKey, profile);
                      const selected = draft.trailEffectId === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            audioController.playClick();
                            setDraft((d) => ({ ...d, trailEffectId: item.id }));
                          }}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            selected
                              ? 'bg-white/[0.09] border-white/25 text-white'
                              : 'bg-white/[0.02] border-white/[0.06] text-zinc-300 hover:border-white/15'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold truncate">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: item.hex }}
                              />
                              {item.name}
                            </span>
                            {!unlocked && (
                              <span className="text-[11px] text-amber-400 shrink-0 tabular-nums">
                                {item.priceCoins}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2">{item.tagline}</p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {dockTab === 'audio' && <DynamicAudioMixer compact />}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
