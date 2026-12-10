import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getResolvedHangarVisuals } from './hangarRuntime3D';

/**
 * ZIGAME — Studio PBR Composite Procedural 3D Model Factory
 *
 * Every procedural actor, vehicle, drone, arcade paddle, arena frame, and power-up orb:
 * - Uses chamfered/rounded geometry (RoundedBoxGeometry, Capsule, Lathe, Torus) — never harsh raw cubes
 * - Enforces calibrated PBR roughness contrast (>= 0.25) and clearcoat catchlights
 * - Grounds every actor at bottom-center with soft radial contact shadows (zero floating)
 * - Uses 100% procedural geometry & canvas textures (zero external 404 assets)
 */

let cachedContactShadowCanvas: HTMLCanvasElement | null = null;

function getContactShadowCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedContactShadowCanvas) return cachedContactShadowCanvas;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, 'rgba(2, 6, 18, 0.72)');
    grad.addColorStop(0.55, 'rgba(2, 6, 18, 0.34)');
    grad.addColorStop(1, 'rgba(2, 6, 18, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  cachedContactShadowCanvas = canvas;
  return canvas;
}

/**
 * Smooth beveled box helper for studio-grade sculpted silhouettes.
 */
export function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  segmentsOrRadius = 3,
  radiusOrSegments?: number
): THREE.BufferGeometry {
  const minDim = Math.min(width, height, depth);
  let segments = 3;
  let radius: number | undefined;
  if (segmentsOrRadius < 1) {
    radius = segmentsOrRadius;
    segments =
      typeof radiusOrSegments === 'number' && radiusOrSegments >= 1
        ? Math.round(radiusOrSegments)
        : 2;
  } else {
    segments = Math.max(1, Math.round(segmentsOrRadius));
    radius = radiusOrSegments;
  }
  const safeRadius = Math.min(radius ?? minDim * 0.22, minDim * 0.45);
  return new RoundedBoxGeometry(width, height, depth, segments, safeRadius);
}

/**
 * Architectural Dark Studio Arena Perimeter Frame (smooth beveled slate curbs,
 * chamfered corner bollards, and subtle recessed accent guide strip).
 */
export function buildStudioArenaFrame3D(
  width: number,
  depth: number,
  accentColor = 0x38bdf8,
  wallHeight = 0.56,
  wallThickness = 0.44
): THREE.Group {
  const group = new THREE.Group();

  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x1a202c,
    roughness: 0.58,
    metalness: 0.32,
  });

  const capMat = new THREE.MeshStandardMaterial({
    color: 0x2d3748,
    roughness: 0.35,
    metalness: 0.65,
  });

  const stripMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.2,
  });

  const hw = width / 2;
  const hd = depth / 2;

  const topBottomGeo = createRoundedBoxGeometry(width + wallThickness * 1.4, wallHeight, wallThickness, 2, 0.09);
  const leftRightGeo = createRoundedBoxGeometry(wallThickness, wallHeight, depth + wallThickness * 1.4, 2, 0.09);

  const wallN = new THREE.Mesh(topBottomGeo, curbMat);
  wallN.position.set(0, wallHeight * 0.5, -(hd + wallThickness * 0.5));
  wallN.castShadow = true;
  wallN.receiveShadow = true;

  const wallS = new THREE.Mesh(topBottomGeo, curbMat);
  wallS.position.set(0, wallHeight * 0.5, hd + wallThickness * 0.5);
  wallS.castShadow = true;
  wallS.receiveShadow = true;

  const wallW = new THREE.Mesh(leftRightGeo, curbMat);
  wallW.position.set(-(hw + wallThickness * 0.5), wallHeight * 0.5, 0);
  wallW.castShadow = true;
  wallW.receiveShadow = true;

  const wallE = new THREE.Mesh(leftRightGeo, curbMat);
  wallE.position.set(hw + wallThickness * 0.5, wallHeight * 0.5, 0);
  wallE.castShadow = true;
  wallE.receiveShadow = true;

  group.add(wallN, wallS, wallW, wallE);

  // Subtle recessed inner energy guide line
  const stripNSGeo = createRoundedBoxGeometry(width + 0.06, 0.06, 0.06, 2, 0.02);
  const stripEWGeo = createRoundedBoxGeometry(0.06, 0.06, depth + 0.06, 2, 0.02);

  const sN = new THREE.Mesh(stripNSGeo, stripMat);
  sN.position.set(0, wallHeight * 0.62, -hd - 0.03);
  const sS = new THREE.Mesh(stripNSGeo, stripMat);
  sS.position.set(0, wallHeight * 0.62, hd + 0.03);
  const sW = new THREE.Mesh(stripEWGeo, stripMat);
  sW.position.set(-hw - 0.03, wallHeight * 0.62, 0);
  const sE = new THREE.Mesh(stripEWGeo, stripMat);
  sE.position.set(hw + 0.03, wallHeight * 0.62, 0);
  group.add(sN, sS, sW, sE);

  // Chamfered corner architectural bollards
  const cornerGeo = new THREE.CylinderGeometry(wallThickness * 0.55, wallThickness * 0.68, wallHeight + 0.16, 12);
  const corners: Array<[number, number]> = [
    [-hw - wallThickness * 0.5, -hd - wallThickness * 0.5],
    [hw + wallThickness * 0.5, -hd - wallThickness * 0.5],
    [-hw - wallThickness * 0.5, hd + wallThickness * 0.5],
    [hw + wallThickness * 0.5, hd + wallThickness * 0.5],
  ];
  for (const [cx, cz] of corners) {
    const bollard = new THREE.Mesh(cornerGeo, capMat);
    bollard.position.set(cx, (wallHeight + 0.16) * 0.5, cz);
    bollard.castShadow = true;
    bollard.receiveShadow = true;
    group.add(bollard);
  }

  return group;
}

/**
 * Soft radial contact shadow plane that grounds any 3D vehicle, character, or pickup
 * on the arena floor with polygonOffset anti-Z-fighting.
 */
export function buildContactShadowPlane3D(
  radiusX = 0.9,
  opacityOrRadiusZ = 0.48,
  opacityIfEllipse?: number
): THREE.Mesh {
  const isElliptical = typeof opacityIfEllipse === 'number';
  const rx = Math.max(0.1, radiusX);
  const rz = isElliptical ? Math.max(0.1, opacityOrRadiusZ) : rx;
  const opacity = isElliptical ? opacityIfEllipse : opacityOrRadiusZ;

  const canvas = getContactShadowCanvas();
  const map = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
  }

  const mat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    map,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const geo = new THREE.PlaneGeometry(rx * 2, rz * 2);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  return mesh;
}

export type PowerUpVisualKind3D =
  | 'shield'
  | 'magnet'
  | 'overdrive'
  | 'boost'
  | 'multishot'
  | 'heal'
  | 'emp';

const POWERUP_PALETTE: Record<PowerUpVisualKind3D, { core: number; ring: number }> = {
  shield: { core: 0x38bdf8, ring: 0x7dd3fc },
  magnet: { core: 0xc084fc, ring: 0xe879f9 },
  overdrive: { core: 0xfbbf24, ring: 0xfde68a },
  boost: { core: 0xfbbf24, ring: 0xf59e0b },
  multishot: { core: 0xfb7185, ring: 0xf43f5e },
  heal: { core: 0x34d399, ring: 0x6ee7b7 },
  emp: { core: 0x818cf8, ring: 0x38bdf8 },
};

export interface CompositePowerUpOrb3D {
  group: THREE.Group;
  core: THREE.Mesh;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  halo: THREE.Mesh;
}

/**
 * 5-part crystalline PBR power-up orb with smooth dual gyroscopic rings
 * and soft floor halo.
 */
export function buildPowerUpOrb3D(
  kind: PowerUpVisualKind3D = 'shield',
  isSoftwareGlOrScale: boolean | number = false
): CompositePowerUpOrb3D {
  const isSoftwareGl = typeof isSoftwareGlOrScale === 'boolean' ? isSoftwareGlOrScale : false;
  const scale = typeof isSoftwareGlOrScale === 'number' ? Math.max(0.2, isSoftwareGlOrScale) : 1.0;
  const palette = POWERUP_PALETTE[kind] || POWERUP_PALETTE.shield;
  const group = new THREE.Group();

  const coreMat = new THREE.MeshPhysicalMaterial({
    color: palette.core,
    emissive: palette.core,
    emissiveIntensity: 0.55,
    metalness: 0.2,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transmission: isSoftwareGl ? 0 : 0.3,
    ior: 1.45,
  });

  const ringMat = new THREE.MeshStandardMaterial({
    color: palette.ring,
    emissive: palette.ring,
    emissiveIntensity: 0.42,
    metalness: 0.85,
    roughness: 0.22,
  });

  const capMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.82,
    roughness: 0.45,
  });

  // 1. Smooth Faceted Crystalline Core
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), coreMat);
  core.position.y = 0.56;
  core.castShadow = true;
  group.add(core);

  // 2 & 3. Dual Gyroscopic Energy Rings
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.032, 12, 32), ringMat);
  ringA.position.y = 0.56;
  ringA.rotation.x = Math.PI / 3;
  group.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.024, 12, 32), capMat);
  ringB.position.y = 0.56;
  ringB.rotation.y = Math.PI / 3;
  group.add(ringB);

  // 4. Floating Ground Halo
  const haloMat = new THREE.MeshBasicMaterial({
    color: palette.ring,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.44, 28), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  group.add(halo);

  // 5. Soft Contact Shadow
  group.add(buildContactShadowPlane3D(0.55, 0.36));

  if (scale !== 1.0) {
    group.scale.setScalar(scale);
  }

  return { group, core, ringA, ringB, halo };
}

export function animatePowerUpOrb3D(
  orbOrGroup: CompositePowerUpOrb3D | THREE.Group,
  elapsed: number,
  dt = 0.016
): void {
  if (orbOrGroup instanceof THREE.Group) {
    const core = orbOrGroup.children[0];
    const ringA = orbOrGroup.children[1];
    const ringB = orbOrGroup.children[2];
    const halo = orbOrGroup.children[3];
    const bob = Math.sin(elapsed * 4.2) * 0.09;
    if (core) {
      core.position.y = 0.56 + bob;
      core.rotation.y = elapsed * 2.4;
      core.rotation.x = elapsed * 1.2;
    }
    if (ringA) {
      ringA.position.y = 0.56 + bob;
      ringA.rotation.z = elapsed * 2.1;
      ringA.rotation.x = Math.PI / 3 + elapsed * 0.9;
    }
    if (ringB) {
      ringB.position.y = 0.56 + bob;
      ringB.rotation.y = -elapsed * 1.9;
    }
    if (halo) {
      const haloScale = 0.94 + Math.sin(elapsed * 4.5) * 0.1;
      halo.scale.set(haloScale, haloScale, 1);
    }
    return;
  }
  const bob = Math.sin(elapsed * 4.2) * 0.09;
  orbOrGroup.core.position.y = 0.56 + bob;
  orbOrGroup.core.rotation.y += dt * 2.4;
  orbOrGroup.core.rotation.x += dt * 1.2;
  orbOrGroup.ringA.position.y = 0.56 + bob;
  orbOrGroup.ringA.rotation.z += dt * 2.1;
  orbOrGroup.ringA.rotation.x += dt * 0.9;
  orbOrGroup.ringB.position.y = 0.56 + bob;
  orbOrGroup.ringB.rotation.y -= dt * 1.9;
  const haloScale = 0.94 + Math.sin(elapsed * 4.5) * 0.1;
  orbOrGroup.halo.scale.set(haloScale, haloScale, 1);
}

export interface CompositeHoverPaddle3D {
  group: THREE.Group;
  bumper: THREE.Mesh;
  thrusterL: THREE.Mesh;
  thrusterR: THREE.Mesh;
}

/**
 * 7-part sculpted PBR arcade hover paddle / striker (BrickBreaker, NeonPong)
 * using smooth chamfered RoundedBoxGeometry, satin titanium hull, matte armor spine,
 * luminous curved front bumper rail, rounded end-caps, and hover thrusters.
 */
export function buildHoverPaddle3D(
  width = 2.4,
  primaryColor = 0x38bdf8,
  accentColor = 0xf43f5e
): CompositeHoverPaddle3D {
  const group = new THREE.Group();
  const hangar = getResolvedHangarVisuals();
  const useHangar = primaryColor === 0x38bdf8 && accentColor === 0xf43f5e;
  const resolvedPrimary = useHangar ? hangar.primaryNum : primaryColor;
  const resolvedAccent = useHangar ? hangar.accentNum : accentColor;

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: useHangar ? resolvedPrimary : 0xe2e8f0,
    metalness: useHangar ? hangar.pbr.metalness : 0.68,
    roughness: useHangar ? hangar.pbr.roughness : 0.22,
    clearcoat: useHangar ? hangar.pbr.clearcoat : 0.9,
    clearcoatRoughness: useHangar ? hangar.pbr.clearcoatRoughness : 0.1,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x161c28,
    metalness: 0.78,
    roughness: 0.52,
  });

  const bumperMat = new THREE.MeshStandardMaterial({
    color: resolvedPrimary,
    emissive: resolvedPrimary,
    emissiveIntensity: 0.68,
    metalness: 0.25,
    roughness: 0.16,
  });

  const thrusterMat = new THREE.MeshStandardMaterial({
    color: resolvedAccent,
    emissive: resolvedAccent,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  // 1. Sculpted Rounded Chassis Deck
  const body = new THREE.Mesh(
    createRoundedBoxGeometry(width * 0.84, 0.28, 0.44, 3, 0.1),
    hullMat
  );
  body.position.y = 0.24;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2. Sculpted Matte Armor Spine
  const spine = new THREE.Mesh(
    createRoundedBoxGeometry(width * 0.6, 0.13, 0.24, 3, 0.05),
    frameMat
  );
  spine.position.set(0, 0.41, 0.04);
  spine.castShadow = true;
  group.add(spine);

  // 3. Smooth Front Energy Bumper Rail
  const bumper = new THREE.Mesh(
    createRoundedBoxGeometry(width * 0.92, 0.15, 0.13, 3, 0.05),
    bumperMat
  );
  bumper.position.set(0, 0.24, -0.22);
  group.add(bumper);

  // 4 & 5. Rounded Metallic End-Cap Bumpers (smooth capsules)
  const capGeo = new THREE.CylinderGeometry(0.21, 0.23, 0.3, 18);
  const capL = new THREE.Mesh(capGeo, frameMat);
  capL.position.set(-width * 0.44, 0.24, 0);
  capL.castShadow = true;
  const capR = capL.clone();
  capR.position.x = width * 0.44;
  group.add(capL, capR);

  // 6 & 7. Twin Hover Thruster Nozzles
  const nozzleGeo = new THREE.CylinderGeometry(0.05, 0.1, 0.24, 14);
  nozzleGeo.rotateX(Math.PI / 2);
  const thrusterL = new THREE.Mesh(nozzleGeo, thrusterMat);
  thrusterL.position.set(-width * 0.28, 0.22, 0.3);
  const thrusterR = thrusterL.clone();
  thrusterR.position.x = width * 0.28;
  group.add(thrusterL, thrusterR);

  // Contact Shadow
  group.add(buildContactShadowPlane3D(width * 0.48, 0.44));

  return { group, bumper, thrusterL, thrusterR };
}

export interface CompositeCyberDrone3D {
  group: THREE.Group;
  core: THREE.Mesh;
  rotorL: THREE.Mesh;
  rotorR: THREE.Mesh;
}

/**
 * 7-part sculpted composite PBR enemy drone with rounded carapace, optical lens,
 * tapered wing arms, shrouded rotor rings, and grounded contact shadow.
 */
export function buildCyberDrone3D(
  variantOrColor: 'scout' | 'striker' | 'heavy' | 'sniper' | 'elite' | number = 'scout',
  accentGlowHex?: number,
  scaleOverride?: number
): CompositeCyberDrone3D {
  const palette =
    typeof variantOrColor === 'number'
      ? {
          armor: variantOrColor,
          glow: accentGlowHex ?? variantOrColor,
          scale: scaleOverride ?? 1.0,
        }
      : {
          scout: { armor: 0x38bdf8, glow: 0x7dd3fc, scale: 0.92 },
          striker: { armor: 0xf43f5e, glow: 0xfda4af, scale: 1.0 },
          heavy: { armor: 0xa855f7, glow: 0xd8b4fe, scale: 1.28 },
          sniper: { armor: 0xf59e0b, glow: 0xfde68a, scale: 0.96 },
          elite: { armor: 0x10b981, glow: 0x6ee7b7, scale: 1.18 },
        }[variantOrColor];

  const group = new THREE.Group();

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: palette.armor,
    metalness: 0.62,
    roughness: 0.24,
    clearcoat: 0.85,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x161c28,
    metalness: 0.78,
    roughness: 0.54,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: palette.glow,
    emissive: palette.glow,
    emissiveIntensity: 0.78,
    roughness: 0.14,
  });

  // 1. Sculpted Smooth Carapace Dome
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), armorMat);
  shell.position.y = 0.65;
  shell.scale.set(1.18, 0.64, 1.08);
  shell.castShadow = true;
  group.add(shell);

  // 2. Optical Targeting Core Lens + Collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 10, 20), chassisMat);
  collar.position.set(0, 0.64, 0.34);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), glowMat);
  core.position.set(0, 0.64, 0.35);
  group.add(collar, core);

  // 3. Rounded Stabilizer Wing Bar
  const bar = new THREE.Mesh(createRoundedBoxGeometry(1.42, 0.08, 0.16, 2, 0.035), chassisMat);
  bar.position.y = 0.71;
  bar.castShadow = true;
  group.add(bar);

  // 4 & 5. Twin Shrouded Hover Rotor Rings
  const rotorGeo = new THREE.TorusGeometry(0.24, 0.04, 12, 24);
  rotorGeo.rotateX(Math.PI / 2);
  const rotorL = new THREE.Mesh(rotorGeo, glowMat);
  rotorL.position.set(-0.74, 0.73, 0);
  const rotorR = rotorL.clone();
  rotorR.position.x = 0.74;
  group.add(rotorL, rotorR);

  // 6. Smooth Lower Sensor Pod + Contact Shadow
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.26, 12), chassisMat);
  fin.rotation.x = Math.PI;
  fin.position.y = 0.34;
  group.add(fin);
  group.add(buildContactShadowPlane3D(0.65, 0.38));

  group.scale.setScalar(palette.scale);
  return { group, core, rotorL, rotorR };
}

export interface CompositeCyberVehicle3D {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  flameL: THREE.Mesh;
  flameR: THREE.Mesh;
  shieldMesh: THREE.Mesh;
}

/**
 * 14-part Studio PBR Sculpted Supercar / Drift Vehicle using smooth beveled RoundedBoxGeometry,
 * curved aerodynamic teardrop glass canopy, recessed side air-intakes, dual spoiler pylons,
 * alloy-hub sport wheels, calibrated LED tail/headlight bars, and soft contact shadow.
 */
export function buildCyberVehicle3D(
  style: 'racer' | 'drift' | 'interceptor' | 'heavy' = 'racer',
  primaryColor = 0x38bdf8,
  accentColor = 0xf43f5e,
  isSoftwareGl = false
): CompositeCyberVehicle3D {
  const group = new THREE.Group();
  const hangar = getResolvedHangarVisuals();
  const useHangar = primaryColor === 0x38bdf8;
  const resolvedPrimary = useHangar ? hangar.primaryNum : primaryColor;
  const resolvedAccent = useHangar && accentColor === 0xf43f5e ? hangar.accentNum : accentColor;
  const scaleZ = style === 'heavy' ? 1.2 : style === 'drift' ? 1.06 : 1.14;
  const scaleX = style === 'heavy' ? 1.2 : 1.04;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: resolvedPrimary,
    metalness: useHangar ? hangar.pbr.metalness : 0.68,
    roughness: useHangar ? hangar.pbr.roughness : 0.2,
    clearcoat: useHangar ? hangar.pbr.clearcoat : 1.0,
    clearcoatRoughness: useHangar ? hangar.pbr.clearcoatRoughness : 0.08,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x121722,
    metalness: 0.75,
    roughness: 0.56,
  });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.22,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x060a14,
    metalness: 0.15,
    roughness: 0.07,
    clearcoat: 1.0,
    transmission: isSoftwareGl ? 0 : 0.32,
    transparent: true,
    opacity: isSoftwareGl ? 0.85 : 0.94,
  });

  const glowMat = new THREE.MeshStandardMaterial({
    color: resolvedAccent,
    emissive: resolvedAccent,
    emissiveIntensity: 0.92,
    roughness: 0.14,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.88,
    roughness: 0.1,
  });

  // 1. Sculpted Chamfered Main Body Shell
  const chassis = new THREE.Mesh(
    createRoundedBoxGeometry(1.38 * scaleX, 0.34, 2.48 * scaleZ, 4, 0.12),
    paintMat
  );
  chassis.position.set(0, 0.4, 0.02 * scaleZ);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  // 2. Lower Carbon Splitter Deck
  const splitter = new THREE.Mesh(
    createRoundedBoxGeometry(1.44 * scaleX, 0.11, 2.75 * scaleZ, 2, 0.04),
    trimMat
  );
  splitter.position.set(0, 0.2, -0.05 * scaleZ);
  splitter.castShadow = true;
  splitter.receiveShadow = true;
  group.add(splitter);

  // 3. Sculpted Aerodynamic Sloping Hood / Nose
  const nose = new THREE.Mesh(
    createRoundedBoxGeometry(1.2 * scaleX, 0.22, 0.92 * scaleZ, 3, 0.09),
    paintMat
  );
  nose.position.set(0, 0.35, -1.28 * scaleZ);
  nose.rotation.x = 0.16;
  nose.castShadow = true;
  group.add(nose);

  // 4. Curved Teardrop Glass Cockpit Canopy (smooth scaled sphere, NOT a box!)
  const cabin = new THREE.Mesh(new THREE.SphereGeometry(0.56, 22, 16), canopyMat);
  cabin.scale.set(0.92 * scaleX, 0.56, 1.38 * scaleZ);
  cabin.position.set(0, 0.56, -0.04 * scaleZ);
  cabin.castShadow = true;
  group.add(cabin);

  // 5. Rear Sculpted Deck + Twin Spoiler Pylons + Curved Wing
  const wing = new THREE.Mesh(
    createRoundedBoxGeometry(1.46 * scaleX, 0.065, 0.32, 2, 0.028),
    trimMat
  );
  wing.position.set(0, 0.8, 1.12 * scaleZ);
  wing.rotation.x = 0.08;
  wing.castShadow = true;
  const pylonGeo = createRoundedBoxGeometry(0.06, 0.28, 0.22, 2, 0.02);
  const pylonL = new THREE.Mesh(pylonGeo, trimMat);
  pylonL.position.set(-0.42 * scaleX, 0.64, 1.08 * scaleZ);
  const pylonR = pylonL.clone();
  pylonR.position.x = 0.42 * scaleX;
  group.add(wing, pylonL, pylonR);

  // 6. Sleek Recessed LED Taillight Bar + Split Front Headlights
  const tailBar = new THREE.Mesh(
    createRoundedBoxGeometry(1.22 * scaleX, 0.065, 0.07, 2, 0.025),
    glowMat
  );
  tailBar.position.set(0, 0.44, 1.26 * scaleZ);

  const headGeo = createRoundedBoxGeometry(0.36 * scaleX, 0.055, 0.08, 2, 0.02);
  const headL = new THREE.Mesh(headGeo, headlightMat);
  headL.position.set(-0.38 * scaleX, 0.36, -1.7 * scaleZ);
  const headR = headL.clone();
  headR.position.x = 0.38 * scaleX;
  group.add(tailBar, headL, headR);

  // 7..10. Four Sport Wheels with Brushed Alloy Center Hubs
  const tireGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.23, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.245, 16);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelOffsets: Array<[number, number, number]> = [
    [-0.72 * scaleX, 0.28, -0.82 * scaleZ],
    [0.72 * scaleX, 0.28, -0.82 * scaleZ],
    [-0.72 * scaleX, 0.28, 0.82 * scaleZ],
    [0.72 * scaleX, 0.28, 0.82 * scaleZ],
  ];
  const wheels: THREE.Mesh[] = wheelOffsets.map(([wx, wy, wz]) => {
    const tire = new THREE.Mesh(tireGeo, trimMat);
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, alloyMat);
    tire.add(rim);
    group.add(tire);
    return tire;
  });

  // 11. Twin Exhaust Afterburners
  const flameGeo = new THREE.ConeGeometry(0.095, 0.52, 12);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: accentColor });
  const flameL = new THREE.Mesh(flameGeo, flameMat);
  flameL.position.set(-0.32 * scaleX, 0.3, 1.52 * scaleZ);
  const flameR = flameL.clone();
  flameR.position.x = 0.32 * scaleX;
  group.add(flameL, flameR);

  // Shield Dome + Ground Contact Shadow
  const shieldMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.85, 2),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.26,
    })
  );
  shieldMesh.position.y = 0.55;
  shieldMesh.visible = false;
  group.add(shieldMesh);

  group.add(buildContactShadowPlane3D(1.55 * scaleX, 0.54));

  return { group, wheels, flameL, flameR, shieldMesh };
}
