import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { performanceService } from '../services/performanceService';
import type { PerformanceSettings } from '../types';
import { disposeThreeScene } from './threeCleanup';
import { audioController } from '../sdk/audioController';
import { haptics } from './haptics';
import { buildContactShadowPlane3D, createRoundedBoxGeometry } from './proceduralModels3D';
export { createRoundedBoxGeometry };
import {
  getResolvedHangarVisuals,
  activeSkillBus,
  type ActiveSkillId,
} from './hangarRuntime3D';

let rectAreaUniformsInitialized = false;
let sharedRoomEnvironment: RoomEnvironment | null = null;
const cachedGridCanvases = new Map<string, HTMLCanvasElement>();
const cachedBrushedMetalCanvases = new Map<string, HTMLCanvasElement>();
const cachedWetAsphaltCanvases = new Map<
  string,
  { albedo: HTMLCanvasElement; rough: HTMLCanvasElement; bump: HTMLCanvasElement }
>();

function getSharedRoomEnvironment(): RoomEnvironment {
  if (!sharedRoomEnvironment) {
    sharedRoomEnvironment = new RoomEnvironment();
  }
  return sharedRoomEnvironment;
}

/**
 * Ultra-fast (<0.2ms) procedural studio environment map for software WebGL
 * (avoids multi-second CPU PMREM mipmap blur while preserving crisp PBR metal reflections).
 */
function createLightweightStudioEnvTexture(): THREE.DataTexture {
  const width = 64;
  const height = 32;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1); // 0 = bottom, 1 = zenith
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      // High-contrast AAA dark studio environment with dual key/rim softboxes & warm/cool horizon fill
      const zenith = Math.pow(Math.max(0, v), 1.25);
      const keySoftbox = Math.exp(-Math.pow((u - 0.26) * 4.6, 2) - Math.pow((v - 0.76) * 4.0, 2));
      const coolSoftbox = Math.exp(-Math.pow((u - 0.76) * 4.8, 2) - Math.pow((v - 0.7) * 4.2, 2));
      const fillStrip = Math.exp(-Math.pow((u - 0.5) * 3.2, 2) - Math.pow((v - 0.88) * 5.0, 2)) * 0.55;
      const horizonBand = Math.exp(-Math.pow((v - 0.48) * 5.5, 2)) * 0.52;
      const r = Math.min(255, Math.round(34 + zenith * 58 + keySoftbox * 235 + coolSoftbox * 115 + fillStrip * 180 + horizonBand * 96));
      const g = Math.min(255, Math.round(40 + zenith * 68 + keySoftbox * 226 + coolSoftbox * 175 + fillStrip * 190 + horizonBand * 112));
      const b = Math.min(255, Math.round(54 + zenith * 88 + keySoftbox * 210 + coolSoftbox * 235 + fillStrip * 215 + horizonBand * 142));
      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

/**
 * Procedural GLSL Living Cyberpunk Sky Dome Shader:
 * Deep zenith gradient, subtle animated aurora/synthwave horizon ribbons, and twinkling upper starfield.
 */
export const CYBERPUNK_SKY_DOME_SHADER = {
  uniforms: {
    uTopColor: { value: new THREE.Color(0x030612) },
    uHorizonColor: { value: new THREE.Color(0x0d1b36) },
    uAccentColor: { value: new THREE.Color(0x22d3ee) },
    uTime: { value: 0.0 },
  },
  vertexShader: `
    varying vec3 vWorldDir;
    void main() {
      vWorldDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 uTopColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uAccentColor;
    uniform float uTime;
    varying vec3 vWorldDir;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      float h = clamp(dir.y, -0.25, 1.0);
      float horizonBlend = pow(1.0 - clamp(h, 0.0, 1.0), 2.35);
      vec3 col = mix(uTopColor, uHorizonColor, horizonBlend);

      // Restrained atmospheric ribbon along mid-sky
      float az = atan(dir.z, dir.x);
      float wave1 = sin(az * 2.5 + uTime * 0.18 + h * 4.0) * 0.5 + 0.5;
      float wave2 = sin(az * 4.0 - uTime * 0.14 + h * 6.0) * 0.5 + 0.5;
      float auroraMask = smoothstep(0.04, 0.30, h) * smoothstep(0.65, 0.22, h);
      col += uAccentColor * (wave1 * wave2) * auroraMask * 0.08;

      // Soft architectural horizon gradient rim
      float rim = exp(-abs(h - 0.02) * 12.0);
      col += uAccentColor * rim * 0.11;

      // Crisp procedural starfield in upper hemisphere
      if (h > 0.12) {
        vec2 starUv = vec2(az * 14.0, h * 26.0);
        vec2 cell = floor(starUv);
        vec2 local = fract(starUv) - 0.5;
        float rnd = hash21(cell);
        if (rnd > 0.965) {
          float dist = length(local);
          float twinkle = 0.65 + 0.35 * sin(uTime * (2.5 + rnd * 4.0) + rnd * 40.0);
          float star = smoothstep(0.16, 0.02, dist) * twinkle * smoothstep(0.12, 0.32, h);
          col += mix(vec3(0.85, 0.94, 1.0), uAccentColor, 0.35) * star * 0.85;
        }
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export const CYBERPUNK_IMPACT_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uImpact: { value: 0.0 },
    uVignette: { value: 0.24 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uImpact;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      float shift = uImpact * 0.011 * dist;
      vec2 offset = centered * shift;
      float r = texture2D(tDiffuse, clamp(vUv + offset, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, clamp(vUv - offset, 0.0, 1.0)).b;
      vec3 col = vec3(r, g, b);
      float vig = smoothstep(0.92, 0.36, dist);
      col *= mix(1.0 - uVignette, 1.0, vig);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export type CameraPreset3D = 'chase' | 'isometric' | 'diorama';
export type QualityLevel3D = 'ultra' | 'balanced' | 'performance';
export type StudioAtmosphere3D =
  | 'cyber-neon'
  | 'synthwave-sunset'
  | 'emerald-matrix'
  | 'solar-flare'
  | 'abyssal-void';

export type GameDifficultyMode3D = 'normal' | 'hardcore' | 'boss-rush';
export type ArenaWeather3D = 'clear' | 'cyber-rain' | 'starfield' | 'matrix-embers';

export interface DifficultyModeConfig3D {
  id: GameDifficultyMode3D;
  label: string;
  speedMultiplier: number;
  scoreMultiplier: number;
  rewardBonusPercent: number;
}

export const DIFFICULTY_MODES_3D: Record<GameDifficultyMode3D, DifficultyModeConfig3D> = {
  normal: {
    id: 'normal',
    label: 'Normal 1.0x',
    speedMultiplier: 1.0,
    scoreMultiplier: 1.0,
    rewardBonusPercent: 0,
  },
  hardcore: {
    id: 'hardcore',
    label: 'Hardcore 1.5x',
    speedMultiplier: 1.32,
    scoreMultiplier: 1.5,
    rewardBonusPercent: 50,
  },
  'boss-rush': {
    id: 'boss-rush',
    label: 'Boss Rush 2.0x',
    speedMultiplier: 1.45,
    scoreMultiplier: 2.0,
    rewardBonusPercent: 100,
  },
};

export const ARENA_WEATHERS_3D: Record<ArenaWeather3D, { id: ArenaWeather3D; label: string; colorHex: number }> = {
  clear: { id: 'clear', label: 'Clear Studio', colorHex: 0x38bdf8 },
  'cyber-rain': { id: 'cyber-rain', label: 'Cyber Rain', colorHex: 0x22d3ee },
  starfield: { id: 'starfield', label: 'Starfield', colorHex: 0xa855f7 },
  'matrix-embers': { id: 'matrix-embers', label: 'Matrix Embers', colorHex: 0x10b981 },
};

export interface StudioAtmosphereConfig3D {
  id: StudioAtmosphere3D;
  label: string;
  hemiSky: number;
  hemiGround: number;
  keyColor: number;
  rimColor: number;
  accentColor: number;
  exposure: number;
  bloomStrength: number;
}

export const STUDIO_ATMOSPHERES_3D: Record<StudioAtmosphere3D, StudioAtmosphereConfig3D> = {
  'cyber-neon': {
    id: 'cyber-neon',
    label: 'Studio Gelap',
    hemiSky: 0xdbeafe,
    hemiGround: 0x111520,
    keyColor: 0xfff8ef,
    rimColor: 0x7dd3fc,
    accentColor: 0x38bdf8,
    exposure: 1.12,
    bloomStrength: 0.18,
  },
  'synthwave-sunset': {
    id: 'synthwave-sunset',
    label: 'Senja Studio',
    hemiSky: 0xfde2e4,
    hemiGround: 0x161224,
    keyColor: 0xfff1d6,
    rimColor: 0xfda4af,
    accentColor: 0xf472b6,
    exposure: 1.1,
    bloomStrength: 0.22,
  },
  'emerald-matrix': {
    id: 'emerald-matrix',
    label: 'Zamrud Studio',
    hemiSky: 0xd1fae5,
    hemiGround: 0x0c1916,
    keyColor: 0xf7fee7,
    rimColor: 0x5eead4,
    accentColor: 0x34d399,
    exposure: 1.1,
    bloomStrength: 0.2,
  },
  'solar-flare': {
    id: 'solar-flare',
    label: 'Kuning Hangat',
    hemiSky: 0xfef3c7,
    hemiGround: 0x191410,
    keyColor: 0xfffbeb,
    rimColor: 0xfbbf24,
    accentColor: 0xf59e0b,
    exposure: 1.12,
    bloomStrength: 0.22,
  },
  'abyssal-void': {
    id: 'abyssal-void',
    label: 'Obsidian Malam',
    hemiSky: 0xc7d2fe,
    hemiGround: 0x0b0e17,
    keyColor: 0xf1f5f9,
    rimColor: 0xa5b4fc,
    accentColor: 0x818cf8,
    exposure: 1.08,
    bloomStrength: 0.2,
  },
};

export type StyleRank3D = 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

export interface StyleRankTierConfig {
  rank: StyleRank3D;
  minPoints: number;
  multiplier: number;
  colorHex: number;
  colorCss: string;
  label: string;
}

export const STYLE_RANK_TIERS: StyleRankTierConfig[] = [
  { rank: 'D', minPoints: 0, multiplier: 1.0, colorHex: 0x94a3b8, colorCss: '#94a3b8', label: 'Dismal' },
  { rank: 'C', minPoints: 100, multiplier: 1.15, colorHex: 0x38bdf8, colorCss: '#38bdf8', label: 'Cruising' },
  { rank: 'B', minPoints: 260, multiplier: 1.35, colorHex: 0x10b981, colorCss: '#10b981', label: 'Brutal' },
  { rank: 'A', minPoints: 500, multiplier: 1.6, colorHex: 0xf59e0b, colorCss: '#f59e0b', label: 'Apex' },
  { rank: 'S', minPoints: 850, multiplier: 2.0, colorHex: 0xf43f5e, colorCss: '#f43f5e', label: 'Savage' },
  { rank: 'SS', minPoints: 1350, multiplier: 2.5, colorHex: 0xd946ef, colorCss: '#d946ef', label: 'Stylish' },
  { rank: 'SSS', minPoints: 2000, multiplier: 3.0, colorHex: 0xfef08a, colorCss: '#fde047', label: 'Supremacy' },
];

export interface StyleSnapshot3D {
  rank: StyleRank3D;
  points: number;
  nextRankPoints: number | null;
  progress: number;
  multiplier: number;
  colorCss: string;
  label: string;
  lastAction: string;
  overdriveCharge: number;
  overdriveReady: boolean;
  overdriveActive: boolean;
  activeSkillId?: ActiveSkillId;
  activeSkillLabel?: string;
  activeSkillAccentHex?: string;
  overdriveRemainingSec?: number;
}

export function computeStyleRank(points: number): {
  tier: StyleRankTierConfig;
  nextRankPoints: number | null;
  progress: number;
} {
  const safePts = Math.max(0, points);
  let idx = 0;
  for (let i = STYLE_RANK_TIERS.length - 1; i >= 0; i--) {
    if (safePts >= STYLE_RANK_TIERS[i].minPoints) {
      idx = i;
      break;
    }
  }
  const tier = STYLE_RANK_TIERS[idx];
  const next = STYLE_RANK_TIERS[idx + 1] || null;
  if (!next) {
    return { tier, nextRankPoints: null, progress: 1 };
  }
  const span = Math.max(1, next.minPoints - tier.minPoints);
  const progress = Math.max(0, Math.min(1, (safePts - tier.minPoints) / span));
  return { tier, nextRankPoints: next.minPoints, progress };
}

export interface CameraPresetConfig {
  position: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
}

export interface BloomOptions {
  enabled: boolean;
  strength?: number;
  radius?: number;
  threshold?: number;
}

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface ThreeStageOptions {
  container: HTMLElement;
  backgroundColor?: number;
  fogColor?: number;
  fogDensity?: number;
  fogEnabled?: boolean;
  cameraPresets?: Record<CameraPreset3D, CameraPresetConfig>;
  initialPreset?: CameraPreset3D;
  fov?: number;
  near?: number;
  far?: number;
  manualCamera?: boolean;
  enableDefaultLighting?: boolean;
  enableShadows?: boolean;
  shadowBounds?: number;
  toneMappingExposure?: number;
  enableGridFloor?: boolean;
  gridSize?: number;
  gridPrimaryColor?: string;
  gridSecondaryColor?: string;
  bloom?: BloomOptions;
  maxDpr?: number;
  particleCapacity?: number;
}

// Pre-allocated module-scope math scratchpads (Zero GC in render loop)
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _shakeOffset = new THREE.Vector3();
const _shadowOffset = new THREE.Vector3();
const _dummyMatrix = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _dummyEuler = new THREE.Euler();
const _dummyColor = new THREE.Color();

let cachedIsSoftwareGl: boolean | null = null;

/**
 * Detects Software WebGL (SwiftShader, llvmpipe, WARP) via GPU renderer string.
 */
export function detectSoftwareWebGL(): boolean {
  if (cachedIsSoftwareGl !== null) return cachedIsSoftwareGl;
  if (typeof document === 'undefined') {
    cachedIsSoftwareGl = true;
    return true;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) {
      cachedIsSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    if (!cachedIsSoftwareGl) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return cachedIsSoftwareGl;
  } catch {
    cachedIsSoftwareGl = true;
    return true;
  }
}

/**
 * Deterministic PRNG for procedural PBR surface synthesis (zero runtime Math.random drift).
 */
function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getSafeAnisotropy(renderer?: THREE.WebGLRenderer | null): number {
  try {
    return Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 1);
  } catch {
    return 1;
  }
}

/**
 * Generates a high-sharpness procedural grid texture with SRGBColorSpace & max anisotropy.
 */
export function createCyberGridTexture(
  renderer: THREE.WebGLRenderer,
  primaryHex = '#06b6d4',
  bgHex = '#090d16',
  subdivisions = 4
): THREE.CanvasTexture {
  const cacheKey = `${primaryHex}|${bgHex}|${subdivisions}`;
  let canvas = cachedGridCanvases.get(cacheKey);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Architectural dark slate studio tile base (eliminates harsh neon wireframe glare)
      const baseColor = new THREE.Color(bgHex);
      baseColor.lerp(new THREE.Color('#131824'), 0.55);
      const baseCss = `#${baseColor.getHexString()}`;
      ctx.fillStyle = baseCss;
      ctx.fillRect(0, 0, 512, 512);

      // Subtle stone/brushed-slate surface variation
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.032)');
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.0)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      // Clean architectural sub-tile seams with subtle bevel edge
      const step = 512 / subdivisions;
      for (let i = 0; i < subdivisions; i++) {
        for (let j = 0; j < subdivisions; j++) {
          const x = i * step;
          const y = j * step;
          // Recessed dark seam
          ctx.strokeStyle = 'rgba(2, 6, 14, 0.52)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          // Soft top-left chamfer catchlight
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 3, y + step - 3);
          ctx.lineTo(x + 3, y + 3);
          ctx.lineTo(x + step - 3, y + 3);
          ctx.stroke();
        }
      }

      // Whisper-quiet tinted primary seam & minimalist corner crosshair (never glaring)
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.strokeStyle = primaryHex;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(1.5, 1.5, 509, 509);
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = primaryHex;
      ctx.fillRect(0, 0, 6, 6);
      ctx.fillRect(506, 0, 6, 6);
      ctx.fillRect(0, 506, 6, 6);
      ctx.fillRect(506, 506, 6, 6);
      ctx.restore();
      setBoundedCache(cachedGridCanvases, cacheKey, canvas, 24);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = getSafeAnisotropy(renderer);
  return tex;
}

/**
 * Generates an emissive neon grid texture suitable for map / emissiveMap slots.
 */
export function createEmissiveGridTexture(
  renderer: THREE.WebGLRenderer,
  options: {
    primaryHex?: string;
    secondaryHex?: string;
    backgroundHex?: string;
    subdivisions?: number;
    repeatX?: number;
    repeatY?: number;
    size?: number;
  } = {}
): THREE.CanvasTexture {
  const size = options.size ?? 512;
  const subdivisions = options.subdivisions ?? 4;
  const primaryHex = options.primaryHex ?? '#22d3ee';
  const secondaryHex = options.secondaryHex ?? 'rgba(56, 189, 248, 0.25)';
  const backgroundHex = options.backgroundHex ?? '#050814';

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = backgroundHex;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = secondaryHex;
    ctx.lineWidth = Math.max(1, size / 256);
    const step = size / subdivisions;
    for (let i = 1; i < subdivisions; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Soft bloom halo along outer cell edges
    ctx.save();
    ctx.strokeStyle = primaryHex;
    ctx.lineWidth = Math.max(4, size / 64);
    ctx.globalAlpha = 0.25;
    ctx.strokeRect(2, 2, size - 4, size - 4);
    ctx.restore();

    ctx.strokeStyle = primaryHex;
    ctx.lineWidth = Math.max(2, size / 128);
    ctx.strokeRect(1, 1, size - 2, size - 2);

    const node = Math.max(8, size / 40);
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, node, node);
    ctx.fillRect(size - node, 0, node, node);
    ctx.fillRect(0, size - node, node, node);
    ctx.fillRect(size - node, size - node, node, node);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (options.repeatX || options.repeatY) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = getSafeAnisotropy(renderer);
  return tex;
}

/**
 * Generates a brushed metallic procedural bump/roughness texture.
 */
export function createBrushedMetalTexture(renderer: THREE.WebGLRenderer, baseHex = '#1e293b'): THREE.CanvasTexture {
  let canvas = cachedBrushedMetalCanvases.get(baseHex);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 400; i++) {
        const y = (i * 17) % 256;
        const alpha = 0.03 + ((i * 31) % 7) * 0.01;
        ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
        ctx.fillRect(0, y, 256, 1);
      }
      setBoundedCache(cachedBrushedMetalCanvases, baseHex, canvas, 12);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = getSafeAnisotropy(renderer);
  return tex;
}

/**
 * Procedural Wet Asphalt PBR texture maps (albedo, roughnessMap, bumpMap)
 * providing realistic specular puddle breakup and mineral grain for racing surfaces.
 */
export function createWetAsphaltMaps(
  renderer: THREE.WebGLRenderer,
  options: {
    baseColor?: string;
    stripeColor?: string;
    puddleIntensity?: number;
    repeatX?: number;
    repeatY?: number;
    size?: number;
  } = {}
): PBRTextureSet {
  const size = options.size ?? 512;
  const baseColor = options.baseColor ?? '#111622';
  const puddleIntensity = options.puddleIntensity ?? 0.65;
  const anisotropy = getSafeAnisotropy(renderer);
  const cacheKey = `${size}|${baseColor}|${options.stripeColor ?? ''}|${puddleIntensity.toFixed(2)}`;

  let cached = cachedWetAsphaltCanvases.get(cacheKey);
  if (!cached) {
    const rand = createSeededRandom(0x41a2b9c3);
    const albedoCanvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    albedoCanvas.width = roughCanvas.width = bumpCanvas.width = size;
    albedoCanvas.height = roughCanvas.height = bumpCanvas.height = size;

    const aCtx = albedoCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');
    const bCtx = bumpCanvas.getContext('2d');

    if (aCtx && rCtx && bCtx) {
      aCtx.fillStyle = baseColor;
      aCtx.fillRect(0, 0, size, size);

      // Dry asphalt default roughness (~0.78 -> grayscale 200)
      rCtx.fillStyle = 'rgb(202, 202, 202)';
      rCtx.fillRect(0, 0, size, size);

      // Neutral mid-height bump
      bCtx.fillStyle = 'rgb(128, 128, 128)';
      bCtx.fillRect(0, 0, size, size);

      // Subtle tire wear tracks along V axis
      const laneLeft = size * 0.28;
      const laneRight = size * 0.72;
      [laneLeft, laneRight].forEach((cx) => {
        const grad = rCtx.createLinearGradient(cx - size * 0.12, 0, cx + size * 0.12, 0);
        grad.addColorStop(0, 'rgba(130, 130, 130, 0)');
        grad.addColorStop(0.5, 'rgba(95, 95, 95, 0.35)');
        grad.addColorStop(1, 'rgba(130, 130, 130, 0)');
        rCtx.fillStyle = grad;
        rCtx.fillRect(cx - size * 0.14, 0, size * 0.28, size);
      });

      // Organic wet specular puddle patches (low roughness = bright reflections)
      const puddleCount = 14;
      for (let i = 0; i < puddleCount; i++) {
        const px = rand() * size;
        const py = rand() * size;
        const rx = size * (0.08 + rand() * 0.16);
        const ry = size * (0.14 + rand() * 0.22);

        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const x = px + ox * size;
            const y = py + oy * size;
            if (x + rx < 0 || x - rx > size || y + ry < 0 || y - ry > size) continue;

            rCtx.save();
            rCtx.translate(x, y);
            rCtx.scale(1, ry / rx);
            const pGrad = rCtx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
            const darkVal = Math.round(28 + (1 - puddleIntensity) * 55);
            pGrad.addColorStop(0, `rgba(${darkVal}, ${darkVal}, ${darkVal}, ${0.85 * puddleIntensity})`);
            pGrad.addColorStop(0.6, `rgba(${darkVal + 30}, ${darkVal + 30}, ${darkVal + 30}, ${0.45 * puddleIntensity})`);
            pGrad.addColorStop(1, 'rgba(180, 180, 180, 0)');
            rCtx.fillStyle = pGrad;
            rCtx.beginPath();
            rCtx.arc(0, 0, rx, 0, Math.PI * 2);
            rCtx.fill();
            rCtx.restore();

            aCtx.save();
            aCtx.translate(x, y);
            aCtx.scale(1, ry / rx);
            const aGrad = aCtx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
            aGrad.addColorStop(0, `rgba(4, 7, 15, ${0.38 * puddleIntensity})`);
            aGrad.addColorStop(1, 'rgba(4, 7, 15, 0)');
            aCtx.fillStyle = aGrad;
            aCtx.beginPath();
            aCtx.arc(0, 0, rx, 0, Math.PI * 2);
            aCtx.fill();
            aCtx.restore();
          }
        }
      }

      // Fine aggregate grit on albedo, roughness, and bump
      const grainCount = Math.floor(size * size * 0.045);
      for (let i = 0; i < grainCount; i++) {
        const gx = rand() * size;
        const gy = rand() * size;
        const gSize = 1 + (rand() > 0.72 ? 1.5 : 0);
        const bright = rand() > 0.48;

        aCtx.fillStyle = bright ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.14)';
        aCtx.fillRect(gx, gy, gSize, gSize);

        bCtx.fillStyle = bright ? 'rgba(230,230,230,0.38)' : 'rgba(40,40,40,0.38)';
        bCtx.fillRect(gx, gy, gSize, gSize);

        rCtx.fillStyle = bright ? 'rgba(235,235,235,0.22)' : 'rgba(155,155,155,0.18)';
        rCtx.fillRect(gx, gy, gSize, gSize);
      }

      if (options.stripeColor) {
        aCtx.fillStyle = options.stripeColor;
        aCtx.fillRect(size * 0.04, 0, size * 0.015, size);
        aCtx.fillRect(size * 0.945, 0, size * 0.015, size);
      }
      setBoundedCache(
        cachedWetAsphaltCanvases,
        cacheKey,
        { albedo: albedoCanvas, rough: roughCanvas, bump: bumpCanvas },
        8
      );
    }
    cached = { albedo: albedoCanvas, rough: roughCanvas, bump: bumpCanvas };
  }

  const repeatX = options.repeatX ?? 1;
  const repeatY = options.repeatY ?? 1;

  const configure = (canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = anisotropy;
    return tex;
  };

  const map = configure(cached.albedo, THREE.SRGBColorSpace);
  const roughnessMap = configure(cached.rough, THREE.NoColorSpace);
  const bumpMap = configure(cached.bump, THREE.NoColorSpace);

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    }
  };
}

/**
 * Procedural Stone Cathedral PBR texture maps (albedo, roughnessMap, bumpMap)
 * featuring ashlar masonry joints, aged patina, and chiseled micro-pitting.
 */
export function createStoneCathedralMaps(
  renderer: THREE.WebGLRenderer,
  options: {
    baseColor?: string;
    mortarColor?: string;
    tileRows?: number;
    tileCols?: number;
    repeatX?: number;
    repeatY?: number;
    size?: number;
  } = {}
): PBRTextureSet {
  const size = options.size ?? 512;
  const baseColor = options.baseColor ?? '#1b2030';
  const mortarColor = options.mortarColor ?? '#0b0e17';
  const rows = options.tileRows ?? 4;
  const cols = options.tileCols ?? 4;
  const rand = createSeededRandom(0x88d41f72);
  const anisotropy = getSafeAnisotropy(renderer);

  const albedoCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  albedoCanvas.width = roughCanvas.width = bumpCanvas.width = size;
  albedoCanvas.height = roughCanvas.height = bumpCanvas.height = size;

  const aCtx = albedoCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  if (aCtx && rCtx && bCtx) {
    aCtx.fillStyle = mortarColor;
    aCtx.fillRect(0, 0, size, size);

    // Mortar is rough (235) and recessed (30)
    rCtx.fillStyle = 'rgb(238, 238, 238)';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(28, 28, 28)';
    bCtx.fillRect(0, 0, size, size);

    const cellH = size / rows;
    const cellW = size / cols;
    const gap = Math.max(3, Math.round(size * 0.012));

    for (let r = 0; r < rows; r++) {
      const stagger = (r % 2) * (cellW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cellW + stagger + gap * 0.5;
        const y = r * cellH + gap * 0.5;
        const w = cellW - gap;
        const h = cellH - gap;

        const toneShift = Math.round((rand() - 0.5) * 18);
        aCtx.fillStyle = baseColor;
        aCtx.fillRect(x, y, w, h);
        aCtx.fillStyle = toneShift >= 0
          ? `rgba(148, 163, 184, ${toneShift / 220})`
          : `rgba(2, 6, 23, ${-toneShift / 140})`;
        aCtx.fillRect(x, y, w, h);

        // Polished slab faces vary between 120 and 185 roughness
        const roughVal = Math.round(125 + rand() * 58);
        rCtx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
        rCtx.fillRect(x, y, w, h);

        // Slab bevel + elevated height
        const bumpVal = Math.round(165 + rand() * 35);
        bCtx.fillStyle = `rgb(${bumpVal}, ${bumpVal}, ${bumpVal})`;
        bCtx.fillRect(x, y, w, h);
        bCtx.strokeStyle = 'rgba(235, 235, 235, 0.45)';
        bCtx.lineWidth = 2;
        bCtx.strokeRect(x + 1, y + 1, Math.max(2, w - 2), Math.max(2, h - 2));
      }
    }

    // Subtle stone veins & chiseled micro-pitting
    for (let i = 0; i < 65; i++) {
      const vx = rand() * size;
      const vy = rand() * size;
      const len = 18 + rand() * 44;
      const ang = (rand() - 0.5) * 1.2;
      aCtx.strokeStyle = rand() > 0.5 ? 'rgba(203, 213, 225, 0.05)' : 'rgba(2, 6, 23, 0.16)';
      aCtx.lineWidth = 1;
      aCtx.beginPath();
      aCtx.moveTo(vx, vy);
      aCtx.lineTo(vx + Math.cos(ang) * len, vy + Math.sin(ang) * len);
      aCtx.stroke();

      bCtx.strokeStyle = 'rgba(70, 70, 70, 0.35)';
      bCtx.beginPath();
      bCtx.moveTo(vx, vy);
      bCtx.lineTo(vx + Math.cos(ang) * len, vy + Math.sin(ang) * len);
      bCtx.stroke();
    }

    const pitCount = Math.floor(size * size * 0.02);
    for (let i = 0; i < pitCount; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const light = rand() > 0.5;
      bCtx.fillStyle = light ? 'rgba(220,220,220,0.22)' : 'rgba(40,40,40,0.28)';
      bCtx.fillRect(px, py, 2, 2);
      rCtx.fillStyle = light ? 'rgba(110,110,110,0.2)' : 'rgba(210,210,210,0.2)';
      rCtx.fillRect(px, py, 2, 2);
    }
  }

  const repeatX = options.repeatX ?? 1;
  const repeatY = options.repeatY ?? 1;

  const configure = (canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = anisotropy;
    return tex;
  };

  const map = configure(albedoCanvas, THREE.SRGBColorSpace);
  const roughnessMap = configure(roughCanvas, THREE.NoColorSpace);
  const bumpMap = configure(bumpCanvas, THREE.NoColorSpace);

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    }
  };
}

/**
 * Widens vertical FOV smoothly on narrow portrait screens (aspect < 1) so left/right arena bounds are never clipped.
 */
export function computeAdaptiveAspectFov(baseFov: number, aspect: number, minAspect = 0.62): number {
  if (!Number.isFinite(aspect) || aspect >= 1 || aspect <= 0) return baseFov;
  const clampedAspect = Math.max(minAspect, aspect);
  const scale = Math.min(1.42, 1 + (1 - clampedAspect) * 0.65);
  return Math.min(95, baseFov * scale);
}

/**
 * 3D Game-Feel Camera Rig Helper:
 * - Decayed quadratic trauma screen shake
 * - Smooth speed-driven dynamic FOV kicks
 */
export class CameraRigHelper {
  private trauma = 0;
  private traumaTime = 0;
  private fovOffset = 0;
  private lastAppliedOffset = new THREE.Vector3();

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1.0, Math.max(this.trauma, 0) + Math.max(0, amount));
  }

  public getTrauma(): number {
    return this.trauma;
  }

  public kickFov(deltaDegrees: number): void {
    this.fovOffset = THREE.MathUtils.clamp(this.fovOffset + deltaDegrees, -14, 20);
  }

  public getFovOffset(): number {
    return this.fovOffset;
  }

  /**
   * Computes current decayed quadratic trauma offset into `out` and decays trauma.
   */
  public stepShake(dt: number, out: THREE.Vector3 = _shakeOffset, amplitude = 0.55): THREE.Vector3 {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    if (this.trauma > 0.001) {
      this.traumaTime += clampedDt * 38;
      const shake = this.trauma * this.trauma;
      out.set(
        Math.sin(this.traumaTime * 1.7) * amplitude * shake,
        Math.cos(this.traumaTime * 2.3) * (amplitude * 0.82) * shake,
        Math.sin(this.traumaTime * 1.3) * (amplitude * 0.82) * shake
      );
      this.trauma = Math.max(0, this.trauma - clampedDt * 1.85);
    } else {
      out.set(0, 0, 0);
      this.trauma = 0;
    }
    this.lastAppliedOffset.copy(out);
    return out;
  }

  /**
   * Applies decayed trauma shake directly on top of a manual camera's basePosition.
   */
  public applyTraumaToCamera(
    camera: THREE.Camera,
    basePosition: THREE.Vector3,
    dt: number,
    amplitude = 0.45
  ): void {
    this.stepShake(dt, _shakeOffset, amplitude);
    camera.position.copy(basePosition).add(_shakeOffset);
  }

  /**
   * Applies additive shake on top of a camera managed externally (e.g. OrbitControls),
   * removing the previous frame's shake offset first so it never drifts.
   */
  public applyAdditiveShake(camera: THREE.Camera, dt: number, amplitude = 0.35): void {
    camera.position.sub(this.lastAppliedOffset);
    this.stepShake(dt, _shakeOffset, amplitude);
    camera.position.add(_shakeOffset);
  }

  /**
   * Smoothly adjusts camera FOV proportional to speedRatio [0..1+] + temporary fovOffset kicks.
   */
  public updateDynamicFov(
    camera: THREE.PerspectiveCamera,
    baseFov: number,
    speedRatio: number,
    dt: number,
    maxBoostDegrees = 14
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.fovOffset = THREE.MathUtils.damp(this.fovOffset, 0, 7.5, clampedDt);
    const clampedRatio = THREE.MathUtils.clamp(speedRatio, -0.25, 1.35);
    const adaptiveBase = computeAdaptiveAspectFov(baseFov, camera.aspect);
    const desiredFov = adaptiveBase + clampedRatio * maxBoostDegrees + this.fovOffset;
    const nextFov = THREE.MathUtils.damp(camera.fov, desiredFov, 8.5, clampedDt);
    if (Math.abs(camera.fov - nextFov) > 0.03) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }

  /**
   * Recovers manual FOV kicks back toward baseFov (with portrait aspect adaptation) when no speedRatio is driving it.
   */
  public stepFovRecovery(camera: THREE.PerspectiveCamera, baseFov: number, dt: number): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.fovOffset = THREE.MathUtils.damp(this.fovOffset, 0, 7.5, clampedDt);
    const adaptiveBase = computeAdaptiveAspectFov(baseFov, camera.aspect);
    const targetFov = adaptiveBase + this.fovOffset;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
  }

  public reset(): void {
    this.trauma = 0;
    this.traumaTime = 0;
    this.fovOffset = 0;
    this.lastAppliedOffset.set(0, 0, 0);
  }
}

/**
 * Keeps a DirectionalLight's shadow frustum tightly centered on a moving target,
 * optionally snapping target coordinates to shadow-map texels to prevent shadow shimmering.
 */
export function followDirectionalShadow(
  light: THREE.DirectionalLight,
  targetPosition: THREE.Vector3,
  frustumSize = 16,
  texelSnap = true,
  lightOffset?: THREE.Vector3
): void {
  if (!light.userData.baseShadowOffset) {
    light.userData.baseShadowOffset = light.position.clone();
  }
  const offset = lightOffset || (light.userData.baseShadowOffset as THREE.Vector3) || _shadowOffset.set(12, 22, 14);

  let sx = targetPosition.x;
  const sy = targetPosition.y;
  let sz = targetPosition.z;

  if (texelSnap) {
    const mapSize = Math.max(256, light.shadow.mapSize.width || 1024);
    const worldUnitsPerTexel = (frustumSize * 2) / mapSize;
    if (worldUnitsPerTexel > 0) {
      sx = Math.round(sx / worldUnitsPerTexel) * worldUnitsPerTexel;
      sz = Math.round(sz / worldUnitsPerTexel) * worldUnitsPerTexel;
    }
  }

  const cam = light.shadow.camera;
  if (
    cam.left !== -frustumSize ||
    cam.right !== frustumSize ||
    cam.top !== frustumSize ||
    cam.bottom !== -frustumSize
  ) {
    cam.left = -frustumSize;
    cam.right = frustumSize;
    cam.top = frustumSize;
    cam.bottom = -frustumSize;
    cam.updateProjectionMatrix();
  }

  light.target.position.set(sx, sy, sz);
  light.target.updateMatrixWorld();
  light.position.set(sx + offset.x, sy + offset.y, sz + offset.z);
}

/**
 * Zero-GC 3D Instanced Particle & Explosion System
 */
export interface ParticleSlot3D {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  life: number;
  maxLife: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

export class InstancedParticlePool3D {
  public readonly mesh: THREE.InstancedMesh;
  private readonly slots: ParticleSlot3D[];
  private readonly capacity: number;
  private cursor = 0;
  private densityScale = 1.0;

  constructor(scene: THREE.Scene, capacity = 240) {
    this.capacity = capacity;
    const geo = new THREE.OctahedronGeometry(0.18, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.2,
      metalness: 0.7,
      emissive: 0x222222,
      emissiveIntensity: 0.6
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    this.slots = Array.from({ length: capacity }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      scale: 0,
      life: 0,
      maxLife: 1,
      gravity: 0,
      r: 1,
      g: 1,
      b: 1
    }));

    _dummyScale.set(0, 0, 0);
    _dummyPos.set(0, -999, 0);
    _dummyQuat.identity();
    _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
    _dummyColor.setHex(0xffffff);

    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, _dummyMatrix);
      this.mesh.setColorAt(i, _dummyColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  public setDensityScale(scale: number): void {
    this.densityScale = Math.max(0.2, Math.min(1.0, scale));
  }

  public burst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number | string,
    speed = 6,
    scale = 1,
    gravity = 9.8
  ): void {
    _dummyColor.set(colorHex);
    const scaledCount = count <= 2 ? count : Math.max(2, Math.round(count * this.densityScale));
    for (let i = 0; i < scaledCount; i++) {
      const slot = this.slots[this.cursor];
      this.cursor = (this.cursor + 1) % this.capacity;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.4 + Math.random() * 0.8);

      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = Math.sin(phi) * Math.cos(theta) * spd;
      slot.vy = Math.abs(Math.cos(phi)) * spd * 0.85 + 1.2;
      slot.vz = Math.sin(phi) * Math.sin(theta) * spd;
      slot.rx = (Math.random() - 0.5) * 10;
      slot.ry = (Math.random() - 0.5) * 10;
      slot.rz = (Math.random() - 0.5) * 10;
      slot.scale = scale * (0.6 + Math.random() * 0.7);
      slot.maxLife = 0.35 + Math.random() * 0.45;
      slot.life = slot.maxLife;
      slot.gravity = gravity;
      slot.r = _dummyColor.r;
      slot.g = _dummyColor.g;
      slot.b = _dummyColor.b;
    }
  }

  public update(dt: number): void {
    let anyUpdated = false;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      anyUpdated = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _dummyPos.set(0, -999, 0);
        _dummyScale.set(0, 0, 0);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.mesh.setMatrixAt(i, _dummyMatrix);
        continue;
      }

      s.vy -= s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const ratio = Math.max(0, s.life / s.maxLife);
      const curScale = s.scale * ratio;
      _dummyPos.set(s.x, s.y, s.z);
      _dummyEuler.set(s.rx * s.life, s.ry * s.life, s.rz * s.life);
      _dummyQuat.setFromEuler(_dummyEuler);
      _dummyScale.set(curScale, curScale, curScale);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      this.mesh.setMatrixAt(i, _dummyMatrix);

      _dummyColor.setRGB(s.r, s.g, s.b);
      this.mesh.setColorAt(i, _dummyColor);
    }

    if (anyUpdated) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public getActiveCount(): number {
    let active = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.slots[i].active) active++;
    }
    return active;
  }

  public dispose(): void {
    this.mesh.parent?.remove(this.mesh);
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }
}

interface DebrisSlot3D {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  ay: number;
  az: number;
  avx: number;
  avy: number;
  avz: number;
  sx: number;
  sy: number;
  sz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
}

/**
 * AA Zero-GC Pooled 3D Bouncing Physics Debris System (single InstancedMesh draw call).
 * Simulates metallic shards with gravity, floor restitution bounce, friction, and 3D tumble.
 */
export class PhysicsDebrisPool3D {
  public readonly mesh: THREE.InstancedMesh;
  private readonly slots: DebrisSlot3D[];
  private readonly capacity: number;
  private cursor = 0;
  private disposed = false;
  private densityScale = 1.0;

  constructor(scene: THREE.Scene, capacity = 96) {
    this.capacity = capacity;
    const geo = new THREE.DodecahedronGeometry(0.16, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.82,
      emissive: 0x162033,
      emissiveIntensity: 0.45,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    this.slots = Array.from({ length: capacity }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      ax: 0,
      ay: 0,
      az: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
      life: 0,
      maxLife: 1.4,
      r: 1,
      g: 1,
      b: 1,
    }));

    _dummyPos.set(0, -999, 0);
    _dummyScale.set(0, 0, 0);
    _dummyQuat.identity();
    _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
    _dummyColor.setHex(0xffffff);

    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, _dummyMatrix);
      this.mesh.setColorAt(i, _dummyColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  public setDensityScale(scale: number): void {
    this.densityScale = Math.max(0.2, Math.min(1.0, scale));
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    count = 10,
    colorHex: number | string = 0x38bdf8,
    speed = 7.2,
    scale = 1.0
  ): void {
    if (this.disposed) return;
    _dummyColor.set(colorHex);
    const scaledCount = count <= 2 ? count : Math.max(2, Math.round(count * this.densityScale));
    const clampedCount = Math.min(scaledCount, this.capacity);
    for (let i = 0; i < clampedCount; i++) {
      const slot = this.slots[this.cursor];
      this.cursor = (this.cursor + 1) % this.capacity;

      const angle = Math.random() * Math.PI * 2;
      const horiz = speed * (0.35 + Math.random() * 0.85);
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.25;
      slot.y = Math.max(0.14, y + Math.random() * 0.2);
      slot.z = z + (Math.random() - 0.5) * 0.25;
      slot.vx = Math.cos(angle) * horiz;
      slot.vy = speed * (0.45 + Math.random() * 0.72);
      slot.vz = Math.sin(angle) * horiz;
      slot.ax = Math.random() * Math.PI;
      slot.ay = Math.random() * Math.PI;
      slot.az = Math.random() * Math.PI;
      slot.avx = (Math.random() - 0.5) * 14;
      slot.avy = (Math.random() - 0.5) * 14;
      slot.avz = (Math.random() - 0.5) * 14;
      const baseScale = scale * (0.55 + Math.random() * 0.85);
      slot.sx = baseScale * (0.7 + Math.random() * 0.7);
      slot.sy = baseScale * (0.45 + Math.random() * 0.65);
      slot.sz = baseScale * (0.7 + Math.random() * 0.7);
      slot.maxLife = 1.05 + Math.random() * 0.75;
      slot.life = slot.maxLife;
      slot.r = _dummyColor.r;
      slot.g = _dummyColor.g;
      slot.b = _dummyColor.b;
    }
  }

  public getActiveCount(): number {
    let active = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.slots[i].active) active++;
    }
    return active;
  }

  public update(dt: number): void {
    if (this.disposed || dt <= 0) return;
    let anyUpdated = false;
    const floorY = 0.09;
    const gravity = 19.5;

    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      anyUpdated = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _dummyPos.set(0, -999, 0);
        _dummyScale.set(0, 0, 0);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.mesh.setMatrixAt(i, _dummyMatrix);
        continue;
      }

      s.vy -= gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      // Ground bounce physics with restitution & surface drag
      if (s.y <= floorY) {
        s.y = floorY;
        if (Math.abs(s.vy) > 1.1) {
          s.vy = -s.vy * 0.48;
        } else {
          s.vy = 0;
        }
        s.vx *= 0.76;
        s.vz *= 0.76;
        s.avx *= 0.72;
        s.avy *= 0.72;
        s.avz *= 0.72;
      }

      s.ax += s.avx * dt;
      s.ay += s.avy * dt;
      s.az += s.avz * dt;

      const lifeRatio = Math.max(0, s.life / s.maxLife);
      const shrink = lifeRatio < 0.28 ? lifeRatio / 0.28 : 1.0;

      _dummyPos.set(s.x, s.y, s.z);
      _dummyEuler.set(s.ax, s.ay, s.az);
      _dummyQuat.setFromEuler(_dummyEuler);
      _dummyScale.set(s.sx * shrink, s.sy * shrink, s.sz * shrink);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      this.mesh.setMatrixAt(i, _dummyMatrix);

      _dummyColor.setRGB(s.r, s.g, s.b);
      this.mesh.setColorAt(i, _dummyColor);
    }

    if (anyUpdated) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
    this.mesh.parent?.remove(this.mesh);
  }
}

/**
 * Studio 3D Stage Controller with Adaptive Quality, Selective Bloom Post-Processing,
 * CameraRigHelper (3D Trauma Shake & Dynamic FOV), Slow-Mo, Living Sky/Skyline,
 * Physics Debris, Photo Mode, Intro Fly-In, and Style Rank / Overdrive System.
 */
export class ThreeStageController {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly particles: InstancedParticlePool3D;
  public readonly debris: PhysicsDebrisPool3D;
  public readonly cameraRig: CameraRigHelper;
  public readonly isSoftwareGl: boolean;
  public readonly keyLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly rimLight: THREE.DirectionalLight;

  private container: HTMLElement;
  private presets: Record<CameraPreset3D, CameraPresetConfig>;
  private currentPreset: CameraPreset3D;
  private quality: QualityLevel3D;
  private manualCamera: boolean;
  private enableShadowsOption: boolean;
  private maxAllowedDpr: number;
  private timeScale = 1.0;
  private slowMoTimer = 0;
  private currentCamPos = new THREE.Vector3();
  private currentCamLook = new THREE.Vector3();
  private targetOffset = new THREE.Vector3();
  private lookOffset = new THREE.Vector3();
  private frameId = 0;
  private resizeObserver: ResizeObserver | null = null;
  private fpsSamples: number[] = [];
  private isPaused = false;
  private disposed = false;
  private onTickCallback: ((dt: number, elapsed: number) => void) | null = null;

  private bloomConfig: BloomOptions;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private impactPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;
  private softboxKey: THREE.RectAreaLight | null = null;
  private softboxRim: THREE.RectAreaLight | null = null;

  private perfSettings: PerformanceSettings;
  private unsubscribePerf: (() => void) | null = null;
  private atmosphere: StudioAtmosphere3D = 'cyber-neon';
  private difficultyMode: GameDifficultyMode3D = 'normal';
  private weather: ArenaWeather3D = 'clear';
  private equippedVfxColor: number | null = null;
  private elapsedClock = 0;
  private smoothedFps = 60;
  private hitStopTimer = 0;
  private chromaticImpact = 0;
  private drsScale = 1.0;
  private lowFpsWindows = 0;
  private stableHighFpsWindows = 0;
  private lastQualityAdjustMs = 0;
  private autoDowngradedFrom: QualityLevel3D | null = null;
  private activeShadowMapSize = 1024;
  private lastResizeW = 0;
  private lastResizeH = 0;
  private lastResizeDpr = 0;
  private resetLoopClock = false;
  private activeWeatherCount = 110;
  private ambientDustPoints: THREE.Points | null = null;
  private ambientDustMat: THREE.PointsMaterial | null = null;
  private weatherPoints: THREE.Points | null = null;
  private weatherMat: THREE.PointsMaterial | null = null;
  private weatherPositions: Float32Array | null = null;
  private horizonRingMesh: THREE.Mesh | null = null;
  private horizonRingMat: THREE.MeshBasicMaterial | null = null;
  private shockwavePool: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    active: boolean;
    age: number;
    duration: number;
    maxRadius: number;
  }> = [];
  private floatingTexts: FloatingTextPool3D | null = null;
  private floorWetMaps: PBRTextureSet | null = null;
  private skyDomeMesh: THREE.Mesh | null = null;
  private skyDomeMat: THREE.ShaderMaterial | null = null;
  private skylineMesh: THREE.InstancedMesh | null = null;
  private skylineMat: THREE.MeshStandardMaterial | null = null;

  // Fast 1.5s Skippable Cinematic Intro Fly-In
  private introActive = false;
  private introElapsed = 0;
  private introDuration = 1.5;
  private introStartPos = new THREE.Vector3();
  private introListenersBound = false;

  // Interactive 3D Photo Mode
  private photoModeActive = false;
  private photoYaw = 0;
  private photoPitch = 0.34;
  private photoDistance = 12;
  private photoBaseYaw = 0;
  private photoBasePitch = 0.34;
  private photoBaseDistance = 12;
  private photoSavedPos = new THREE.Vector3();
  private photoSavedLook = new THREE.Vector3();
  private photoSavedFov = 55;

  // Unified AA Style Combo Rank (D -> SSS) & Overdrive Ultimate System
  private stylePoints = 0;
  private styleDecayDelay = 0;
  private lastStyleAction = '';
  private overdriveCharge = 0;
  private overdriveActiveTimer = 0;
  private overdriveHandler: (() => void) | null = null;
  private lastSyncedRank: StyleRank3D = 'D';
  private cameraBankTarget = 0;
  private cameraBankCurrent = 0;
  private cameraSpeedBoost = 0;
  private feverPulse = 0;
  private baseRimIntensity = 0.72;
  private rimFlashIntensity = 0;
  private baseBloomStrength = 0.36;

  private static activeInstance: ThreeStageController | null = null;

  public static getActiveStage(): ThreeStageController | null {
    return ThreeStageController.activeInstance;
  }

  constructor(options: ThreeStageOptions) {
    ThreeStageController.activeInstance = this;
    this.container = options.container;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.perfSettings = performanceService.getFastSettings();
    this.manualCamera = options.manualCamera ?? false;
    this.enableShadowsOption = options.enableShadows ?? true;
    this.bloomConfig = {
      enabled: options.bloom?.enabled ?? true,
      strength: options.bloom?.strength ?? 0.42,
      radius: options.bloom?.radius ?? 0.36,
      threshold: options.bloom?.threshold ?? 0.9
    };

    if (typeof localStorage !== 'undefined') {
      try {
        const savedAtmo = localStorage.getItem('zigame_3d_atmosphere') as StudioAtmosphere3D | null;
        if (savedAtmo && STUDIO_ATMOSPHERES_3D[savedAtmo]) {
          this.atmosphere = savedAtmo;
        }
        const savedDiff = localStorage.getItem('zigame_3d_difficulty') as GameDifficultyMode3D | null;
        if (savedDiff && DIFFICULTY_MODES_3D[savedDiff]) {
          this.difficultyMode = savedDiff;
        }
        const savedWeather = localStorage.getItem('zigame_3d_weather') as ArenaWeather3D | null;
        if (savedWeather && ARENA_WEATHERS_3D[savedWeather]) {
          this.weather = savedWeather;
        }
        const savedVfxHex =
          localStorage.getItem('zigame_equipped_3d_vfx_color') ||
          localStorage.getItem('zigame_equipped_vfx_color');
        if (savedVfxHex) {
          const parsed = Number(savedVfxHex);
          if (Number.isFinite(parsed) && parsed > 0) {
            this.equippedVfxColor = parsed;
          }
        }
      } catch {}
    }

    const isMobileDevice = typeof window !== 'undefined' && (
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      ('ontouchstart' in window && (window.innerWidth <= 840 || window.innerHeight <= 840))
    );
    this.maxAllowedDpr = options.maxDpr ?? (isMobileDevice ? 1.75 : 2.0);
    this.quality = this.resolveInitialQuality();

    this.presets = options.cameraPresets || {
      chase: { position: [0, 7.5, 13.5], lookAt: [0, 0.5, -1.5], fov: 55 },
      isometric: { position: [10.5, 13.5, 10.5], lookAt: [0, 0, 0], fov: 45 },
      diorama: { position: [0, 16.5, 4.5], lookAt: [0, 0, 0], fov: 48 }
    };
    this.currentPreset = options.initialPreset || 'chase';

    const bgHex = options.backgroundColor ?? 0x050811;
    const fogHex = options.fogColor ?? bgHex;
    const fogDensity = options.fogDensity ?? 0.024;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(bgHex);
    if (options.fogEnabled !== false && fogDensity > 0) {
      this.scene.fog = new THREE.FogExp2(fogHex, fogDensity);
    }

    const w = Math.max(320, this.container.clientWidth || 800);
    const h = Math.max(240, this.container.clientHeight || 500);
    const initialCfg = this.presets[this.currentPreset];
    const camFov = options.fov ?? initialCfg.fov;
    const camNear = options.near ?? 0.1;
    const camFar = options.far ?? 250;

    this.camera = new THREE.PerspectiveCamera(camFov, w / h, camNear, camFar);
    this.cameraRig = new CameraRigHelper();
    this.currentCamPos.set(...initialCfg.position);
    this.currentCamLook.set(...initialCfg.lookAt);
    if (!this.manualCamera) {
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamLook);
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = options.toneMappingExposure ?? 1.12;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'w-full h-full block select-none touch-none';

    this.applyRendererQuality();
    this.renderer.setSize(w, h, false);

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // WebGL Context Lost & Restored resilience for mobile multitasking
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange, false);
    }

    // Studio Environment Map: full RoomEnvironment PMREM on hardware GPUs, instant lightweight studio env on software WebGL
    try {
      if (this.isSoftwareGl) {
        this.scene.environment = createLightweightStudioEnvTexture();
        this.scene.environmentIntensity = 0.92;
      } else {
        const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmremGenerator.fromScene(getSharedRoomEnvironment(), 0.04).texture;
        this.scene.environmentIntensity = this.quality === 'performance' ? 0.82 : 0.96;
        pmremGenerator.dispose();
      }
    } catch {
      // Safe fallback if environment map creation fails on constrained context
    }

    // Three-Point Studio Lighting Rig (Crisp form readability, soft dark-studio separation)
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x161d2e, 0.95);
    this.hemiLight.position.set(0, 30, 0);

    const shadowD = options.shadowBounds ?? 16;
    this.keyLight = new THREE.DirectionalLight(0xfff8ef, 1.85);
    this.keyLight.position.set(12, 24, 14);
    this.keyLight.castShadow = !this.isSoftwareGl && this.enableShadowsOption;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 65;
    this.keyLight.shadow.camera.left = -shadowD;
    this.keyLight.shadow.camera.right = shadowD;
    this.keyLight.shadow.camera.top = shadowD;
    this.keyLight.shadow.camera.bottom = -shadowD;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;

    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.08);
    this.rimLight.position.set(-14, 13, -14);
    this.applyRendererQuality();

    if (options.enableDefaultLighting !== false) {
      this.scene.add(this.hemiLight);
      this.scene.add(this.keyLight);
      this.scene.add(this.keyLight.target);
      this.scene.add(this.rimLight);

      // Calibrated Dark Studio Softboxes (RectAreaLight) for clean PBR catchlights (GPU only)
      if (!this.isSoftwareGl) {
        try {
          if (!rectAreaUniformsInitialized) {
            RectAreaLightUniformsLib.init();
            rectAreaUniformsInitialized = true;
          }
          const activeAtmo = STUDIO_ATMOSPHERES_3D[this.atmosphere];
          this.softboxKey = new THREE.RectAreaLight(0xf8fafc, 0.95, 16, 4.5);
          this.softboxKey.position.set(0, 14, 10);
          this.softboxKey.lookAt(0, 0, 0);
          this.scene.add(this.softboxKey);

          this.softboxRim = new THREE.RectAreaLight(activeAtmo.rimColor, 0.72, 14, 3.5);
          this.softboxRim.position.set(0, 10, -12);
          this.softboxRim.lookAt(0, 0, 0);
          this.scene.add(this.softboxRim);
        } catch {
          this.softboxKey = null;
          this.softboxRim = null;
        }
      }
      // Living Procedural Cyberpunk Sky Dome (zenith aurora + starfield, 1 draw call)
      const skyGeo = new THREE.SphereGeometry(135, 24, 16);
      this.skyDomeMat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.clone(CYBERPUNK_SKY_DOME_SHADER.uniforms),
        vertexShader: CYBERPUNK_SKY_DOME_SHADER.vertexShader,
        fragmentShader: CYBERPUNK_SKY_DOME_SHADER.fragmentShader,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      });
      this.skyDomeMesh = new THREE.Mesh(skyGeo, this.skyDomeMat);
      this.skyDomeMesh.frustumCulled = false;
      this.scene.add(this.skyDomeMesh);
    }

    if (options.enableGridFloor !== false) {
      const gridSize = options.gridSize ?? 120;
      const gridTex = createCyberGridTexture(
        this.renderer,
        options.gridPrimaryColor || '#06b6d4',
        options.gridSecondaryColor || '#050811',
        4
      );
      gridTex.repeat.set(gridSize / 4, gridSize / 4);
      const floorGeo = new THREE.PlaneGeometry(gridSize, gridSize);

      if (!this.isSoftwareGl) {
        this.floorWetMaps = createWetAsphaltMaps(this.renderer, {
          size: 256,
          puddleIntensity: 0.56,
          repeatX: Math.max(4, gridSize / 12),
          repeatY: Math.max(4, gridSize / 12),
        });
      }

      const floorMat = new THREE.MeshStandardMaterial({
        map: gridTex,
        roughnessMap: this.floorWetMaps?.roughnessMap ?? null,
        bumpMap: this.floorWetMaps?.bumpMap ?? null,
        bumpScale: this.floorWetMaps ? 0.025 : 0,
        roughness: this.floorWetMaps ? 0.68 : 0.76,
        metalness: this.floorWetMaps ? 0.28 : 0.22,
        envMapIntensity: this.floorWetMaps ? 0.52 : 0.34
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = -0.02;
      floorMesh.receiveShadow = true;
      this.scene.add(floorMesh);

      // Subtle Architectural Horizon Ring
      const ringGeo = new THREE.TorusGeometry(Math.min(26, gridSize * 0.22), 0.06, 8, 64);
      ringGeo.rotateX(Math.PI / 2);
      this.horizonRingMat = new THREE.MeshBasicMaterial({
        color: STUDIO_ATMOSPHERES_3D[this.atmosphere].accentColor,
        transparent: true,
        opacity: 0.28
      });
      this.horizonRingMesh = new THREE.Mesh(ringGeo, this.horizonRingMat);
      this.horizonRingMesh.position.y = 0.03;
      this.scene.add(this.horizonRingMesh);

      // Living Distant Cyberpunk Skyline Horizon Ring (single InstancedMesh draw call on all devices)
      const towerCount = 40;
      const towerGeo = createRoundedBoxGeometry(1, 1, 1, 2, 0.1);
      this.skylineMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.38,
        metalness: 0.74,
        emissive: STUDIO_ATMOSPHERES_3D[this.atmosphere].accentColor,
        emissiveIntensity: 0.22,
      });
      this.skylineMesh = new THREE.InstancedMesh(towerGeo, this.skylineMat, towerCount);
      this.skylineMesh.frustumCulled = false;
      const rngSky = createSeededRandom(0x88c31a5f);
      const minR = Math.max(28, Math.min(44, gridSize * 0.3));
      for (let i = 0; i < towerCount; i++) {
        const theta = (i / towerCount) * Math.PI * 2 + (rngSky() - 0.5) * 0.08;
        const dist = minR + rngSky() * 14;
        const wTower = 1.6 + rngSky() * 2.8;
        const dTower = 1.6 + rngSky() * 2.8;
        const hTower = 4.5 + rngSky() * 17.5;
        _dummyPos.set(Math.cos(theta) * dist, hTower * 0.5 - 0.1, Math.sin(theta) * dist);
        _dummyEuler.set(0, -theta, 0);
        _dummyQuat.setFromEuler(_dummyEuler);
        _dummyScale.set(wTower, hTower, dTower);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.skylineMesh.setMatrixAt(i, _dummyMatrix);
      }
      this.skylineMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.skylineMesh);
    }

    // Ambient 3D Holographic Starfield / Holo-Dust Dome (Zero-GC in render loop, 1 draw call)
    const dustCount = 96;
    const positions = new Float32Array(dustCount * 3);
    const rng = createSeededRandom(0x51a7f30d);
    for (let i = 0; i < dustCount; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = 5 + rng() * 19;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = 0.6 + rng() * 12;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.ambientDustMat = new THREE.PointsMaterial({
      color: STUDIO_ATMOSPHERES_3D[this.atmosphere].accentColor,
      size: 0.15,
      transparent: true,
      opacity: 0.52,
      depthWrite: false
    });
    this.ambientDustPoints = new THREE.Points(dustGeo, this.ambientDustMat);
    this.scene.add(this.ambientDustPoints);

    // 3D Arena Weather Particle System (Zero-GC buffer updates)
    const weatherCount = 110;
    this.weatherPositions = new Float32Array(weatherCount * 3);
    for (let i = 0; i < weatherCount; i++) {
      this.weatherPositions[i * 3] = (rng() - 0.5) * 28;
      this.weatherPositions[i * 3 + 1] = rng() * 14;
      this.weatherPositions[i * 3 + 2] = (rng() - 0.5) * 28;
    }
    const weatherGeo = new THREE.BufferGeometry();
    weatherGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      color: ARENA_WEATHERS_3D[this.weather].colorHex,
      size: 0.22,
      transparent: true,
      opacity: this.weather === 'clear' ? 0 : 0.72,
      depthWrite: false
    });
    this.weatherPoints = new THREE.Points(weatherGeo, this.weatherMat);
    this.weatherPoints.visible = this.weather !== 'clear';
    this.scene.add(this.weatherPoints);

    // Pre-allocated 3D Expanding Shockwave Ring Pool (Zero-GC during gameplay)
    const swGeo = new THREE.RingGeometry(0.76, 1.0, 28);
    swGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const swMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const swMesh = new THREE.Mesh(swGeo, swMat);
      swMesh.visible = false;
      swMesh.position.y = 0.08;
      this.scene.add(swMesh);
      this.shockwavePool.push({
        mesh: swMesh,
        mat: swMat,
        active: false,
        age: 0,
        duration: 0.5,
        maxRadius: 5.5
      });
    }

    const defaultCapacity = this.isSoftwareGl ? 120 : 280;
    this.particles = new InstancedParticlePool3D(this.scene, options.particleCapacity ?? defaultCapacity);
    this.debris = new PhysicsDebrisPool3D(this.scene, this.isSoftwareGl ? 36 : 96);
    this.floatingTexts = new FloatingTextPool3D(this.scene, this.isSoftwareGl ? 10 : 22);

    // Initialize Post-Processing Pipeline (EffectComposer + UnrealBloomPass + OutputPass)
    if (this.bloomConfig.enabled && !this.isSoftwareGl) {
      this.initPostProcessing(w, h);
    }

    // Apply initial Studio Atmosphere lighting & bloom theme
    if (options.enableDefaultLighting !== false) {
      this.applyAtmosphereConfig(STUDIO_ATMOSPHERES_3D[this.atmosphere]);
    }

    // Start fast 1.5s skippable cinematic intro fly-in for standard cameras
    if (!this.manualCamera && !this.isSoftwareGl) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reducedMotion && !this.perfSettings.batterySaver) {
        this.startIntroFlyIn(1.5);
      }
    }

    // Subscribe to global PerformanceService for adaptive DPR, shadows, and bloom toggling
    this.unsubscribePerf = performanceService.subscribe((settings) => {
      if (this.disposed) return;
      this.perfSettings = settings;
      this.quality = this.resolveQualityFromSettings(settings);
      this.applyRendererQuality();
    });

    // Responsive ResizeObserver
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.handleResize);
  }

  private resolveInitialQuality(): QualityLevel3D {
    if (this.isSoftwareGl) return 'performance';
    return this.resolveQualityFromSettings(this.perfSettings);
  }

  private resolveQualityFromSettings(settings: PerformanceSettings): QualityLevel3D {
    if (this.isSoftwareGl || settings.tier === 'low' || settings.batterySaver) {
      return 'performance';
    }
    if (settings.tier === 'medium') {
      return 'balanced';
    }
    return 'ultra';
  }

  private initPostProcessing(width: number, height: number): void {
    try {
      const composer = new EffectComposer(this.renderer);
      composer.setPixelRatio(this.renderer.getPixelRatio());
      composer.setSize(width, height);

      const bloomScale = this.quality === 'ultra' ? 0.5 : 0.375;
      const renderPass = new RenderPass(this.scene, this.camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(128, Math.floor(width * bloomScale)), Math.max(96, Math.floor(height * bloomScale))),
        Math.min(0.26, this.bloomConfig.strength ?? 0.18),
        Math.min(0.35, this.bloomConfig.radius ?? 0.28),
        Math.max(0.86, this.bloomConfig.threshold ?? 0.88)
      );
      const impactPass = new ShaderPass(CYBERPUNK_IMPACT_SHADER);
      const outputPass = new OutputPass();

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(impactPass);
      composer.addPass(outputPass);

      this.composer = composer;
      this.renderPass = renderPass;
      this.bloomPass = bloomPass;
      this.impactPass = impactPass;
      this.outputPass = outputPass;
    } catch {
      this.composer = null;
      this.renderPass = null;
      this.bloomPass = null;
      this.impactPass = null;
      this.outputPass = null;
    }
  }

  public getLodLevel(): 0 | 1 | 2 {
    if (this.isSoftwareGl || this.quality === 'performance' || this.drsScale <= 0.80) {
      return 2;
    }
    if (this.quality === 'balanced' || this.drsScale < 0.96) {
      return 1;
    }
    return 0;
  }

  private applyRendererQuality(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      if (this.keyLight) {
        this.keyLight.castShadow = false;
      }
      this.particles?.setDensityScale(0.35);
      this.debris?.setDensityScale(0.35);
      return;
    }

    const rawDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const perfCap = this.perfSettings?.dprCap ?? 1.75;
    let baseDpr = 1;
    let shadowsAllowed = this.enableShadowsOption && (this.perfSettings?.enableShadows ?? true);
    let targetShadowSize = 1024;
    let targetDensity = this.perfSettings?.particlesMultiplier ?? 1.0;

    if (this.quality === 'performance' || this.drsScale <= 0.72) {
      baseDpr = this.quality === 'performance' ? 1 : Math.min(rawDpr, perfCap, 1.3, this.maxAllowedDpr);
      shadowsAllowed = false;
      targetShadowSize = 512;
      targetDensity = Math.min(targetDensity, 0.45);
    } else if (this.quality === 'balanced' || this.drsScale < 0.88) {
      baseDpr = Math.min(rawDpr, perfCap, 1.5, this.maxAllowedDpr);
      targetShadowSize = 512;
      targetDensity = Math.min(targetDensity, 0.72);
    } else {
      baseDpr = Math.min(rawDpr, perfCap, this.maxAllowedDpr);
      targetShadowSize = 1024;
    }

    const effectiveDpr = Math.max(0.75, baseDpr * this.drsScale);
    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.shadowMap.enabled = shadowsAllowed;
    if (this.keyLight) {
      this.keyLight.castShadow = shadowsAllowed;
      if (shadowsAllowed && this.activeShadowMapSize !== targetShadowSize) {
        this.activeShadowMapSize = targetShadowSize;
        this.keyLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
        if (this.keyLight.shadow.map) {
          this.keyLight.shadow.map.dispose();
          this.keyLight.shadow.map = null;
        }
      }
    }

    // RectAreaLight LTC shaders are per-fragment heavy: reserve for ultra quality
    if (this.softboxKey && this.softboxRim) {
      const showSoftboxes = this.quality === 'ultra' && this.drsScale > 0.88;
      this.softboxKey.visible = showSoftboxes;
      this.softboxRim.visible = showSoftboxes;
    }

    // Adaptive Geometry / Shader / Particle LOD (preserve horizon sky dome & skyline across all tiers)
    const lod = this.getLodLevel();
    if (this.skyDomeMesh) {
      this.skyDomeMesh.visible = true;
    }
    if (this.skylineMesh) {
      this.skylineMesh.visible = true;
    }
    if (this.ambientDustPoints) {
      const dustCount = lod === 0 ? 96 : lod === 1 ? 64 : 48;
      this.ambientDustPoints.visible = dustCount > 0;
      this.ambientDustPoints.geometry.setDrawRange(0, dustCount);
    }
    if (this.weatherPoints) {
      this.activeWeatherCount = lod === 0 ? 110 : lod === 1 ? 64 : 40;
      this.weatherPoints.geometry.setDrawRange(0, this.activeWeatherCount);
    }

    this.particles?.setDensityScale(targetDensity);
    this.debris?.setDensityScale(targetDensity);

    if (this.composer) {
      this.composer.setPixelRatio(effectiveDpr);
      if (this.bloomPass) {
        const w = Math.max(160, this.container.clientWidth || 320);
        const h = Math.max(160, this.container.clientHeight || 240);
        const bloomScale = this.quality === 'ultra' && this.drsScale >= 0.9 ? 0.5 : 0.35;
        this.bloomPass.resolution.set(
          Math.max(128, Math.floor(w * bloomScale)),
          Math.max(96, Math.floor(h * bloomScale))
        );
      }
    }
  }

  public isPostProcessingActive(): boolean {
    return Boolean(
      this.bloomConfig.enabled &&
      !this.isSoftwareGl &&
      this.quality !== 'performance' &&
      this.drsScale >= 0.72 &&
      this.perfSettings.enableGlow &&
      this.composer
    );
  }

  public getAdaptiveMetrics() {
    return {
      fps: Math.round(this.smoothedFps),
      drsScale: this.drsScale,
      quality: this.quality,
      lod: this.getLodLevel(),
      bloomActive: this.isPostProcessingActive(),
    };
  }

  public setBloomParams(params: Partial<BloomOptions>): void {
    if (params.enabled !== undefined) {
      this.bloomConfig.enabled = params.enabled;
      if (params.enabled && !this.composer && !this.isSoftwareGl) {
        const w = Math.max(300, this.container.clientWidth || 800);
        const h = Math.max(220, this.container.clientHeight || 500);
        this.initPostProcessing(w, h);
      }
    }
    if (this.bloomPass) {
      if (params.strength !== undefined) {
        this.bloomConfig.strength = params.strength;
        this.bloomPass.strength = params.strength;
      }
      if (params.radius !== undefined) {
        this.bloomConfig.radius = params.radius;
        this.bloomPass.radius = params.radius;
      }
      if (params.threshold !== undefined) {
        this.bloomConfig.threshold = params.threshold;
        this.bloomPass.threshold = params.threshold;
      }
    }
  }

  public followShadow(
    targetPosition: THREE.Vector3,
    frustumSize = 16,
    texelSnap = true,
    light: THREE.DirectionalLight = this.keyLight,
    lightOffset?: THREE.Vector3
  ): void {
    followDirectionalShadow(light, targetPosition, frustumSize, texelSnap, lightOffset);
  }

  public handleResize = (): void => {
    if (this.disposed || !this.container) return;
    const w = Math.max(160, Math.floor(this.container.clientWidth || 320));
    const h = Math.max(160, Math.floor(this.container.clientHeight || 240));
    const currentDpr = this.renderer.getPixelRatio();
    if (w === this.lastResizeW && h === this.lastResizeH && Math.abs(currentDpr - this.lastResizeDpr) < 0.01) {
      return;
    }
    this.lastResizeW = w;
    this.lastResizeH = h;
    this.lastResizeDpr = currentDpr;

    const aspect = w / h;
    this.camera.aspect = aspect;
    if (!this.manualCamera) {
      const cfg = this.presets[this.currentPreset];
      if (cfg) {
        this.camera.fov = computeAdaptiveAspectFov(cfg.fov, aspect);
      }
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(currentDpr);
      this.composer.setSize(w, h);
      if (this.bloomPass) {
        const bloomScale = this.quality === 'ultra' ? 0.5 : 0.375;
        this.bloomPass.resolution.set(
          Math.max(128, Math.floor(w * bloomScale)),
          Math.max(96, Math.floor(h * bloomScale))
        );
      }
    }
  };

  public setCameraPreset(preset: CameraPreset3D): void {
    if (this.presets[preset]) {
      this.currentPreset = preset;
    }
  }

  public getCameraPreset(): CameraPreset3D {
    return this.currentPreset;
  }

  public getQualityLevel(): QualityLevel3D {
    return this.quality;
  }

  public setQualityLevel(level: QualityLevel3D): void {
    this.quality = this.isSoftwareGl ? 'performance' : level;
    this.applyRendererQuality();
  }

  public getAtmosphere(): StudioAtmosphere3D {
    return this.atmosphere;
  }

  public setAtmosphere(atmo: StudioAtmosphere3D): void {
    const cfg = STUDIO_ATMOSPHERES_3D[atmo];
    if (!cfg) return;
    this.atmosphere = atmo;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('zigame_3d_atmosphere', atmo);
      } catch {}
    }
    this.applyAtmosphereConfig(cfg);
  }

  public cycleAtmosphere(): StudioAtmosphere3D {
    const keys = Object.keys(STUDIO_ATMOSPHERES_3D) as StudioAtmosphere3D[];
    const idx = keys.indexOf(this.atmosphere);
    const next = keys[(idx + 1) % keys.length];
    this.setAtmosphere(next);
    return next;
  }

  public getDifficultyMode(): GameDifficultyMode3D {
    return this.difficultyMode;
  }

  public setDifficultyMode(mode: GameDifficultyMode3D): void {
    if (!DIFFICULTY_MODES_3D[mode]) return;
    this.difficultyMode = mode;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('zigame_3d_difficulty', mode);
      } catch {}
    }
  }

  public cycleDifficultyMode(): GameDifficultyMode3D {
    const keys = Object.keys(DIFFICULTY_MODES_3D) as GameDifficultyMode3D[];
    const idx = keys.indexOf(this.difficultyMode);
    const next = keys[(idx + 1) % keys.length];
    this.setDifficultyMode(next);
    return next;
  }

  public getWeather(): ArenaWeather3D {
    return this.weather;
  }

  public setWeather(nextWeather: ArenaWeather3D): void {
    if (!ARENA_WEATHERS_3D[nextWeather]) return;
    this.weather = nextWeather;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('zigame_3d_weather', nextWeather);
      } catch {}
    }
    if (this.weatherPoints && this.weatherMat) {
      this.weatherPoints.visible = nextWeather !== 'clear';
      this.weatherMat.color.setHex(ARENA_WEATHERS_3D[nextWeather].colorHex);
      this.weatherMat.opacity = nextWeather === 'clear' ? 0 : 0.72;
      this.weatherMat.size = nextWeather === 'cyber-rain' ? 0.24 : nextWeather === 'matrix-embers' ? 0.26 : 0.19;
    }
  }

  public cycleWeather(): ArenaWeather3D {
    const keys = Object.keys(ARENA_WEATHERS_3D) as ArenaWeather3D[];
    const idx = keys.indexOf(this.weather);
    const next = keys[(idx + 1) % keys.length];
    this.setWeather(next);
    return next;
  }

  public setEquippedVfxColor(colorHex: number | null): void {
    this.equippedVfxColor = colorHex;
    if (typeof localStorage !== 'undefined') {
      try {
        if (colorHex !== null) {
          localStorage.setItem('zigame_equipped_3d_vfx_color', String(colorHex));
        } else {
          localStorage.removeItem('zigame_equipped_3d_vfx_color');
        }
      } catch {}
    }
  }

  public getEquippedVfxColor(): number | null {
    return this.equippedVfxColor;
  }

  private applyAtmosphereConfig(cfg: StudioAtmosphereConfig3D): void {
    if (this.disposed) return;
    if (this.hemiLight) {
      this.hemiLight.color.setHex(cfg.hemiSky);
      this.hemiLight.groundColor.setHex(cfg.hemiGround);
    }
    if (this.keyLight) {
      this.keyLight.color.setHex(cfg.keyColor);
    }
    if (this.rimLight) {
      this.rimLight.color.setHex(cfg.rimColor);
    }
    if (this.softboxKey) {
      this.softboxKey.color.setHex(cfg.accentColor);
    }
    if (this.softboxRim) {
      this.softboxRim.color.setHex(cfg.rimColor);
    }
    if (this.horizonRingMat) {
      this.horizonRingMat.color.setHex(cfg.accentColor);
    }
    if (this.ambientDustMat) {
      this.ambientDustMat.color.setHex(cfg.accentColor);
    }
    if (this.skyDomeMat?.uniforms) {
      this.skyDomeMat.uniforms.uTopColor.value.setHex(cfg.hemiGround).multiplyScalar(0.65);
      this.skyDomeMat.uniforms.uHorizonColor.value.setHex(cfg.hemiSky).multiplyScalar(0.32);
      this.skyDomeMat.uniforms.uAccentColor.value.setHex(cfg.accentColor);
    }
    if (this.skylineMat) {
      this.skylineMat.emissive.setHex(cfg.accentColor);
    }
    if (this.renderer) {
      this.renderer.toneMappingExposure = cfg.exposure;
    }
    if (this.bloomPass) {
      this.baseBloomStrength = cfg.bloomStrength;
      this.bloomPass.strength = cfg.bloomStrength;
    }
    this.baseRimIntensity = this.rimLight?.intensity ?? 0.72;
  }

  /**
   * Smoothly banks (rolls) the 3D camera during high-speed turns, drifts, or lane switches.
   */
  public setCameraBank(rollRadians: number): void {
    if (!Number.isFinite(rollRadians)) return;
    this.cameraBankTarget = THREE.MathUtils.clamp(rollRadians, -0.18, 0.18);
  }

  /**
   * Drives smooth speed-based FOV widening (0 = base FOV, 1 = max surge).
   */
  public setCameraSpeedBoost(speedRatio: number): void {
    if (!Number.isFinite(speedRatio)) return;
    this.cameraSpeedBoost = THREE.MathUtils.clamp(speedRatio, -0.2, 1.35);
  }

  /**
   * Returns active difficulty mode score multiplier (Normal 1.0x, Hardcore 1.5x, Boss Rush 2.0x).
   */
  public getDifficultyScoreMultiplier(): number {
    return DIFFICULTY_MODES_3D[this.difficultyMode]?.scoreMultiplier ?? 1.0;
  }

  /**
   * Returns combined Fever/Overdrive + Difficulty + Hangar Skill Tree score multiplier for unified arcade scoring.
   */
  public getEffectiveScoreMultiplier(): number {
    const diffMult = this.getDifficultyScoreMultiplier();
    const hangar = getResolvedHangarVisuals();
    const skillMult =
      this.overdriveActiveTimer > 0
        ? hangar.skill.scoreMultiplier
        : 1 + hangar.modifiers.scoreMultiplierBonus;
    return Number((diffMult * skillMult).toFixed(2));
  }

  /**
   * Triggers a crisp zero-allocation PBR rim light impact flash that decays smoothly.
   */
  public pulseRimFlash(intensityBoost = 1.15, colorHex?: number): void {
    if (this.disposed) return;
    this.rimFlashIntensity = Math.max(this.rimFlashIntensity, Math.min(3.0, intensityBoost));
    if (colorHex !== undefined && this.rimLight) {
      this.rimLight.color.setHex(colorHex);
    }
  }

  public isOverdriveActive(): boolean {
    return this.overdriveActiveTimer > 0;
  }

  public getCurrentFps(): number {
    return Math.round(this.smoothedFps);
  }

  public getDrsScale(): number {
    return Number(this.drsScale.toFixed(2));
  }

  /**
   * Triggers a crisp tactile micro hit-stop freeze (30–80ms) on heavy impacts.
   */
  public triggerHitStop(durationSec = 0.045): void {
    const safeDur = Math.max(0.015, Math.min(0.12, durationSec));
    this.hitStopTimer = Math.max(this.hitStopTimer, safeDur);
  }

  /**
   * Triggers a decaying radial chromatic aberration pulse on explosions or critical hits.
   */
  public triggerChromaticPulse(intensity = 0.65): void {
    const clamped = Math.max(0, Math.min(1.5, intensity));
    this.chromaticImpact = Math.max(this.chromaticImpact, clamped);
    if (this.impactPass?.uniforms?.uImpact) {
      this.impactPass.uniforms.uImpact.value = this.chromaticImpact;
    }
  }

  /**
   * Unified AA impact juice helper: combines hit-stop, chromatic pulse, trauma, FOV kick, shockwave & 3D debris.
   */
  public triggerImpactJuice(options?: {
    x?: number;
    y?: number;
    z?: number;
    colorHex?: number;
    hitStopSec?: number;
    trauma?: number;
    chromatic?: number;
    fovKick?: number;
    shockwaveRadius?: number;
    debrisCount?: number;
  }): void {
    const opts = options || {};
    const resolvedColor =
      opts.colorHex ?? this.equippedVfxColor ?? STUDIO_ATMOSPHERES_3D[this.atmosphere].accentColor;
    if (opts.hitStopSec && opts.hitStopSec > 0) this.triggerHitStop(opts.hitStopSec);
    if (opts.trauma && opts.trauma > 0) this.triggerTrauma(opts.trauma);
    if (opts.chromatic && opts.chromatic > 0) this.triggerChromaticPulse(opts.chromatic);
    if (opts.fovKick) this.kickFov(opts.fovKick);
    if ((opts.trauma && opts.trauma >= 0.35) || (opts.hitStopSec && opts.hitStopSec >= 0.035)) {
      this.pulseRimFlash(0.95);
    }
    if (opts.shockwaveRadius && opts.shockwaveRadius > 0) {
      this.triggerShockwave(opts.x ?? 0, opts.y ?? 0.12, opts.z ?? 0, resolvedColor, opts.shockwaveRadius, 0.48);
    }
    const debrisCount =
      opts.debrisCount !== undefined
        ? opts.debrisCount
        : (opts.shockwaveRadius && opts.shockwaveRadius > 0) || (opts.hitStopSec && opts.hitStopSec > 0)
          ? 8
          : 0;
    if (debrisCount > 0 && this.debris) {
      this.debris.spawn(opts.x ?? 0, Math.max(0.22, opts.y ?? 0.35), opts.z ?? 0, debrisCount, resolvedColor, 7.2);
    }
  }

  // ---- Fast 1.5s Skippable Cinematic Intro Fly-In ----

  private handleIntroSkipInput = (): void => {
    if (this.introActive) {
      this.skipIntroFlyIn();
    }
  };

  private bindIntroSkipListeners(): void {
    if (this.introListenersBound || typeof window === 'undefined') return;
    this.introListenersBound = true;
    window.addEventListener('keydown', this.handleIntroSkipInput, { passive: true });
    window.addEventListener('pointerdown', this.handleIntroSkipInput, { passive: true });
  }

  private unbindIntroSkipListeners(): void {
    if (!this.introListenersBound || typeof window === 'undefined') return;
    this.introListenersBound = false;
    window.removeEventListener('keydown', this.handleIntroSkipInput);
    window.removeEventListener('pointerdown', this.handleIntroSkipInput);
  }

  public startIntroFlyIn(duration = 1.5): void {
    if (this.disposed || this.manualCamera) return;
    const cfg = this.presets[this.currentPreset];
    const [tx, ty, tz] = cfg.position;
    const [lx, ly, lz] = cfg.lookAt;
    const dx = tx - lx;
    const dz = tz - lz;
    const radius = Math.max(6, Math.hypot(dx, dz));
    const baseAngle = Math.atan2(dz, dx);
    const sweepAngle = baseAngle + 0.62;
    this.introStartPos.set(
      lx + Math.cos(sweepAngle) * (radius * 1.38),
      ty + Math.max(4.5, radius * 0.42),
      lz + Math.sin(sweepAngle) * (radius * 1.38)
    );
    this.introDuration = Math.max(0.4, Math.min(2.5, duration));
    this.introElapsed = 0;
    this.introActive = true;
    this.currentCamPos.copy(this.introStartPos);
    this.camera.position.copy(this.introStartPos);
    this.camera.lookAt(lx, ly, lz);
    this.bindIntroSkipListeners();
  }

  public skipIntroFlyIn(): void {
    if (!this.introActive) return;
    this.introActive = false;
    this.introElapsed = this.introDuration;
    this.unbindIntroSkipListeners();
    if (!this.manualCamera) {
      const cfg = this.presets[this.currentPreset];
      this.currentCamPos.set(
        cfg.position[0] + this.targetOffset.x,
        cfg.position[1] + this.targetOffset.y,
        cfg.position[2] + this.targetOffset.z
      );
      this.currentCamLook.set(
        cfg.lookAt[0] + this.lookOffset.x,
        cfg.lookAt[1] + this.lookOffset.y,
        cfg.lookAt[2] + this.lookOffset.z
      );
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamLook);
    }
  }

  public isIntroActive(): boolean {
    return this.introActive;
  }

  // ---- Interactive 3D Photo Mode (Freeze + Free Orbit + PNG Snapshot) ----

  public isPhotoModeActive(): boolean {
    return this.photoModeActive;
  }

  public setPhotoMode(active: boolean): boolean {
    if (this.disposed) return false;
    if (active === this.photoModeActive) return this.photoModeActive;

    if (active) {
      this.skipIntroFlyIn();
      this.photoModeActive = true;
      this.photoSavedPos.copy(this.camera.position);
      this.photoSavedLook.copy(this.currentCamLook);
      this.photoSavedFov = this.camera.fov;

      const offset = _targetPos.copy(this.camera.position).sub(this.photoSavedLook);
      const dist = Math.max(3.5, offset.length());
      this.photoDistance = dist;
      this.photoYaw = Math.atan2(offset.x, offset.z);
      this.photoPitch = Math.max(0.08, Math.min(1.38, Math.asin(Math.max(-0.95, Math.min(0.95, offset.y / dist)))));

      this.photoBaseYaw = this.photoYaw;
      this.photoBasePitch = this.photoPitch;
      this.photoBaseDistance = this.photoDistance;
    } else {
      this.photoModeActive = false;
      this.camera.position.copy(this.photoSavedPos);
      this.camera.fov = this.photoSavedFov;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.photoSavedLook);
    }
    return this.photoModeActive;
  }

  public togglePhotoMode(): boolean {
    return this.setPhotoMode(!this.photoModeActive);
  }

  public adjustPhotoOrbit(dYaw: number, dPitch: number, dZoom = 0): void {
    if (!this.photoModeActive) return;
    this.photoYaw += dYaw;
    this.photoPitch = Math.max(0.08, Math.min(1.42, this.photoPitch + dPitch));
    if (dZoom !== 0) {
      this.photoDistance = Math.max(3.0, Math.min(48.0, this.photoDistance + dZoom));
    }
  }

  public resetPhotoCamera(): void {
    if (!this.photoModeActive) return;
    this.photoYaw = this.photoBaseYaw;
    this.photoPitch = this.photoBasePitch;
    this.photoDistance = this.photoBaseDistance;
  }

  public capturePhotoSnapshot(filename = `zigame-3d-${Date.now()}.png`): string | null {
    if (this.disposed || !this.renderer?.domElement) return null;
    try {
      // Force fresh synchronous render right before canvas readback
      this.render();
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      if (typeof document !== 'undefined' && dataUrl.startsWith('data:image/png')) {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      return dataUrl;
    } catch {
      return null;
    }
  }

  // ---- Unified AA Style Combo Rank (D -> SSS) & Overdrive Ultimate System ----

  public registerStyleAction(points: number, overdriveGain?: number, label?: string): StyleSnapshot3D {
    const safePts = Math.max(0, points);
    this.stylePoints = Math.min(3500, this.stylePoints + safePts);
    this.styleDecayDelay = 4.2;
    if (label) this.lastStyleAction = label;

    const prevCharge = this.overdriveCharge;
    const baseGain = overdriveGain ?? Math.max(2, Math.round(safePts * 0.14));
    const gain = Math.max(1, Math.round(baseGain * getResolvedHangarVisuals().modifiers.overdriveChargeMult));
    if (this.overdriveActiveTimer <= 0) {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + gain);
      if (prevCharge < 100 && this.overdriveCharge >= 100) {
        audioController.announce('overdrive-ready');
        haptics.trigger('medium');
      }
    }

    const snap = this.getStyleSnapshot();
    if (snap.rank !== this.lastSyncedRank) {
      const rankOrder: StyleRank3D[] = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
      const prevIdx = rankOrder.indexOf(this.lastSyncedRank);
      const nextIdx = rankOrder.indexOf(snap.rank);
      this.lastSyncedRank = snap.rank;
      if (nextIdx > prevIdx && nextIdx >= 3) {
        audioController.playSpatialSfx('combo', 0, 1.0 + nextIdx * 0.06);
        if (nextIdx === 4) {
          audioController.announce('style-s');
        } else if (nextIdx >= 6) {
          audioController.announce('mega-combo');
        }
      }
      audioController.syncIntensityFromGameplay(nextIdx, nextIdx >= 5);
    }
    return snap;
  }

  public resetStyleRank(): void {
    this.stylePoints = 0;
    this.styleDecayDelay = 0;
    this.lastStyleAction = '';
    this.overdriveCharge = 0;
    this.overdriveActiveTimer = 0;
    this.lastSyncedRank = 'D';
  }

  public getStyleSnapshot(): StyleSnapshot3D {
    const { tier, nextRankPoints, progress } = computeStyleRank(this.stylePoints);
    const hangar = getResolvedHangarVisuals();
    return {
      rank: tier.rank,
      points: Math.round(this.stylePoints),
      nextRankPoints,
      progress,
      multiplier: tier.multiplier,
      colorCss: tier.colorCss,
      label: tier.label,
      lastAction: this.lastStyleAction,
      overdriveCharge: Math.round(this.overdriveCharge),
      overdriveReady: this.overdriveCharge >= 100 && this.overdriveActiveTimer <= 0,
      overdriveActive: this.overdriveActiveTimer > 0,
      activeSkillId: hangar.skill.id,
      activeSkillLabel: hangar.skill.shortLabel,
      activeSkillAccentHex: hangar.skill.accentHex,
      overdriveRemainingSec: Number(this.overdriveActiveTimer.toFixed(1)),
    };
  }

  public setOverdriveHandler(handler: (() => void) | null): void {
    this.overdriveHandler = handler;
  }

  public activateOverdrive(): boolean {
    if (this.disposed || this.overdriveCharge < 100 || this.overdriveActiveTimer > 0) {
      return false;
    }
    const hangar = getResolvedHangarVisuals();
    const skill = hangar.skill;

    this.overdriveCharge = 0;
    this.overdriveActiveTimer = skill.durationSec;
    this.styleDecayDelay = Math.max(this.styleDecayDelay, skill.durationSec + 0.8);
    this.lastStyleAction = skill.name.toUpperCase();

    const accent = hangar.accentNum ?? this.equippedVfxColor ?? STUDIO_ATMOSPHERES_3D[this.atmosphere].accentColor;
    // Chrono Overdrive holds smooth bullet-time for full skill duration; others trigger punchy impact slow-mo
    const slowDur = skill.id === 'chrono' ? Math.min(skill.durationSec, 4.6) : 0.45;
    this.triggerSlowMo(skill.timeScale, slowDur);
    this.triggerImpactJuice({
      x: 0,
      y: 0.4,
      z: 0,
      colorHex: accent,
      hitStopSec: 0.055,
      trauma: 0.72,
      chromatic: 1.05,
      fovKick: skill.id === 'chrono' ? -4.5 : 7.5,
      shockwaveRadius: (skill.id === 'emp' ? 15.5 : 12.5) * hangar.modifiers.shockwaveScaleMult,
      debrisCount: 18,
    });
    this.pulseRimFlash(1.65, accent);
    haptics.trigger('heavy');
    this.spawnFloatingText(`${skill.shortLabel.toUpperCase()}!`, 0, 2.6, 0, skill.accentHex, { scale: 1.45, force: true });
    audioController.playSkillActivation(skill.id);

    activeSkillBus.emit({
      skillId: skill.id,
      skill,
      accentNum: accent,
      accentHex: skill.accentHex,
      triggeredAt: Date.now(),
    });

    if (this.overdriveHandler) {
      try {
        this.overdriveHandler();
      } catch {}
    }
    return true;
  }

  /**
   * Dramatic AA Finisher Slow-Mo for Boss Defeats, Checkmates, & Milestone Clears.
   */
  public triggerFinisherSlowMo(x = 0, y = 0.8, z = 0, colorHex?: number): void {
    if (this.disposed) return;
    const resolved = colorHex ?? this.equippedVfxColor ?? 0xf43f5e;
    this.triggerSlowMo(0.24, 0.72);
    this.triggerImpactJuice({
      x,
      y,
      z,
      colorHex: resolved,
      hitStopSec: 0.07,
      trauma: 0.82,
      chromatic: 1.15,
      fovKick: -5.5,
      shockwaveRadius: 11.0,
      debrisCount: 24,
    });
    this.particles.burst(x, y, z, 36, resolved, 11.5, 1.35, 9.5);
  }

  /**
   * Spawns a zero-GC expanding 3D neon shockwave ring on the stage floor.
   */
  public triggerShockwave(
    x = 0,
    y = 0.08,
    z = 0,
    colorHex?: number,
    maxRadius = 5.5,
    duration = 0.52
  ): void {
    if (this.disposed || this.shockwavePool.length === 0) return;
    const slot = this.shockwavePool.find((s) => !s.active) || this.shockwavePool[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = Math.max(0.15, duration);
    slot.maxRadius = Math.max(1.0, maxRadius);
    const resolvedColor =
      colorHex ?? this.equippedVfxColor ?? STUDIO_ATMOSPHERES_3D[this.atmosphere].accentColor;
    slot.mat.color.setHex(resolvedColor);
    slot.mat.opacity = 0.85;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.set(0.2, 0.2, 0.2);
    slot.mesh.visible = true;
  }

  /**
   * Spawns a zero-GC world-space 3D floating combat/score text popup.
   */
  public spawnFloatingText(
    text: string,
    x = 0,
    y = 1.2,
    z = 0,
    color: number | string = '#38bdf8',
    options?: FloatingTextOptions3D
  ): void {
    if (this.disposed || !this.floatingTexts) return;
    if (
      !options?.force &&
      (this.perfSettings.batterySaver ||
        (typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches))
    ) {
      return;
    }
    this.floatingTexts.spawn(text, x, y, z, color, options);
  }

  /**
   * Adds 3D camera trauma (0.0 to 1.0) for rotational & translational screen-shake.
   */
  public triggerTrauma(amount: number): void {
    this.cameraRig.addTrauma(amount);
  }

  /**
   * Triggers a temporary FOV kick (positive = zoom out speed sense, negative = zoom in focus).
   */
  public kickFov(deltaDegrees: number): void {
    this.cameraRig.kickFov(deltaDegrees);
  }

  /**
   * Triggers temporary slow-motion or hit-stop time dilation.
   */
  public triggerSlowMo(scale = 0.35, durationSec = 0.28): void {
    this.timeScale = scale;
    this.slowMoTimer = durationSec;
  }

  /**
   * Sets dynamic target tracking offset for chase/follow cameras.
   */
  public setFollowTarget(x: number, y: number, z: number, factor = 0.35): void {
    this.targetOffset.set(x * factor, y * factor * 0.5, z * factor);
    this.lookOffset.set(x * factor * 1.15, y * factor * 0.6, z * factor * 1.15);
  }

  /**
   * Advances camera kinematics, trauma shake, particles, and adaptive quality monitor.
   * Returns scaled delta time (incorporating slow-mo).
   */
  public step(rawDt: number): number {
    const clampedDt = Math.min(rawDt, 0.1);
    this.elapsedClock += clampedDt;

    // Live smoothed FPS telemetry & Bidirectional Adaptive Dynamic Resolution Scaling (DRS)
    if (clampedDt > 0.001) {
      performanceService.recordFrameTime(clampedDt * 1000);
      const instantFps = Math.min(144, Math.max(15, 1 / clampedDt));
      this.smoothedFps = this.smoothedFps * 0.9 + instantFps * 0.1;
    }
    if (!this.isSoftwareGl && clampedDt > 0) {
      const fps = 1 / clampedDt;
      this.fpsSamples.push(fps);
      if (this.fpsSamples.length >= 45) {
        let sum = 0;
        for (let i = 0; i < this.fpsSamples.length; i++) sum += this.fpsSamples[i];
        const avg = sum / this.fpsSamples.length;
        this.fpsSamples.length = 0;
        performanceService.recordFramePerformance(avg);
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const cooldownElapsed = nowMs - this.lastQualityAdjustMs;

        if (avg < 46) {
          this.stableHighFpsWindows = 0;
          this.lowFpsWindows++;
          const emergencyDrop = avg < 36;
          if ((emergencyDrop || this.lowFpsWindows >= 2) && cooldownElapsed >= (emergencyDrop ? 1800 : 3500)) {
            this.lowFpsWindows = 0;
            this.lastQualityAdjustMs = nowMs;
            if (this.drsScale > 0.78) {
              this.drsScale = Math.max(0.75, Number((this.drsScale - 0.12).toFixed(2)));
              this.applyRendererQuality();
            } else if (avg < 40 && this.quality === 'ultra') {
              this.autoDowngradedFrom = 'ultra';
              this.setQualityLevel('balanced');
            } else if (avg < 32 && this.quality === 'balanced') {
              this.autoDowngradedFrom = this.autoDowngradedFrom || 'balanced';
              this.setQualityLevel('performance');
            }
          }
        } else if (avg >= 57) {
          this.lowFpsWindows = 0;
          this.stableHighFpsWindows++;
          if (this.stableHighFpsWindows >= 3 && cooldownElapsed >= 5000) {
            this.stableHighFpsWindows = 0;
            this.lastQualityAdjustMs = nowMs;
            if (this.drsScale < 1.0) {
              this.drsScale = Math.min(1.0, Number((this.drsScale + 0.12).toFixed(2)));
              this.applyRendererQuality();
            } else if (this.autoDowngradedFrom && this.quality !== this.autoDowngradedFrom) {
              const targetQ = this.autoDowngradedFrom;
              this.autoDowngradedFrom = null;
              this.setQualityLevel(targetQ);
            }
          }
        } else {
          // Neutral band (46-56 FPS): hold current tier steady without thrashing
          this.lowFpsWindows = 0;
        }
      }
    }

    // Decay radial chromatic impact shader pulse smoothly
    if (this.chromaticImpact > 0.001) {
      this.chromaticImpact = THREE.MathUtils.damp(this.chromaticImpact, 0, 12, clampedDt);
      if (this.chromaticImpact < 0.004) this.chromaticImpact = 0;
      if (this.impactPass?.uniforms?.uImpact) {
        this.impactPass.uniforms.uImpact.value = this.chromaticImpact;
      }
    }

    // Update living sky dome shader clock
    if (this.skyDomeMat?.uniforms?.uTime) {
      this.skyDomeMat.uniforms.uTime.value = this.elapsedClock;
    }

    // Interactive 3D Photo Mode: freeze gameplay delta while smoothly orbiting inspection camera
    if (this.photoModeActive) {
      const cosP = Math.cos(this.photoPitch);
      const px = this.photoSavedLook.x + Math.sin(this.photoYaw) * cosP * this.photoDistance;
      const py = this.photoSavedLook.y + Math.sin(this.photoPitch) * this.photoDistance;
      const pz = this.photoSavedLook.z + Math.cos(this.photoYaw) * cosP * this.photoDistance;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, px, 10, clampedDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, py, 10, clampedDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, pz, 10, clampedDt);
      this.camera.lookAt(this.photoSavedLook);
      return 0;
    }

    // Style Combo Rank decay & Overdrive active timer
    if (this.overdriveActiveTimer > 0) {
      this.overdriveActiveTimer = Math.max(0, this.overdriveActiveTimer - clampedDt);
    }
    if (this.stylePoints > 0) {
      if (this.styleDecayDelay > 0) {
        this.styleDecayDelay = Math.max(0, this.styleDecayDelay - clampedDt);
      } else {
        this.stylePoints = Math.max(0, this.stylePoints - clampedDt * (55 + this.stylePoints * 0.12));
        if (this.stylePoints < 5) {
          this.stylePoints = 0;
          this.lastSyncedRank = 'D';
        }
      }
    }

    // Micro Hit-Stop & Slow-Motion Time Dilation
    const targetSpeedMult = DIFFICULTY_MODES_3D[this.difficultyMode]?.speedMultiplier ?? 1.0;
    let scaledDt: number;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - clampedDt);
      scaledDt = clampedDt * 0.025;
    } else if (this.slowMoTimer > 0) {
      this.slowMoTimer -= clampedDt;
      if (this.slowMoTimer <= 0) {
        this.timeScale = targetSpeedMult;
      }
      scaledDt = clampedDt * this.timeScale;
    } else {
      this.timeScale = THREE.MathUtils.damp(this.timeScale, targetSpeedMult, 10, clampedDt);
      scaledDt = clampedDt * this.timeScale;
    }

    if (!this.manualCamera) {
      // Smooth camera preset, target interpolation & subtle 3D cinema breathing
      const cfg = this.presets[this.currentPreset];
      const breatheX = Math.cos(this.elapsedClock * 1.15) * 0.07;
      const breatheY = Math.sin(this.elapsedClock * 1.65) * 0.09;
      _targetPos.set(
        cfg.position[0] + this.targetOffset.x + breatheX,
        cfg.position[1] + this.targetOffset.y + breatheY,
        cfg.position[2] + this.targetOffset.z
      );
      _targetLook.set(
        cfg.lookAt[0] + this.lookOffset.x,
        cfg.lookAt[1] + this.lookOffset.y,
        cfg.lookAt[2] + this.lookOffset.z
      );

      if (this.introActive) {
        this.introElapsed += clampedDt;
        const rawT = Math.min(1, this.introElapsed / this.introDuration);
        const eased = 1 - Math.pow(1 - rawT, 3);
        this.currentCamPos.lerpVectors(this.introStartPos, _targetPos, eased);
        this.currentCamLook.copy(_targetLook);
        this.camera.position.copy(this.currentCamPos);
        this.camera.lookAt(this.currentCamLook);
        if (rawT >= 1) {
          this.introActive = false;
          this.unbindIntroSkipListeners();
        }
      } else {
        this.currentCamPos.x = THREE.MathUtils.damp(this.currentCamPos.x, _targetPos.x, 6.5, clampedDt);
        this.currentCamPos.y = THREE.MathUtils.damp(this.currentCamPos.y, _targetPos.y, 6.5, clampedDt);
        this.currentCamPos.z = THREE.MathUtils.damp(this.currentCamPos.z, _targetPos.z, 6.5, clampedDt);

        this.currentCamLook.x = THREE.MathUtils.damp(this.currentCamLook.x, _targetLook.x, 8.5, clampedDt);
        this.currentCamLook.y = THREE.MathUtils.damp(this.currentCamLook.y, _targetLook.y, 8.5, clampedDt);
        this.currentCamLook.z = THREE.MathUtils.damp(this.currentCamLook.z, _targetLook.z, 8.5, clampedDt);

        this.cameraRig.applyTraumaToCamera(this.camera, this.currentCamPos, clampedDt, 0.55);
        this.camera.lookAt(this.currentCamLook);

        // Smooth dynamic camera banking (roll) on turns/drifts/strafes
        this.cameraBankCurrent = THREE.MathUtils.damp(this.cameraBankCurrent, this.cameraBankTarget, 9.5, clampedDt);
        this.cameraBankTarget = THREE.MathUtils.damp(this.cameraBankTarget, 0, 5.5, clampedDt);
        if (Math.abs(this.cameraBankCurrent) > 0.0008) {
          this.camera.rotation.z += this.cameraBankCurrent;
        }

        if (Math.abs(this.cameraSpeedBoost) > 0.015) {
          this.cameraRig.updateDynamicFov(this.camera, cfg.fov, this.cameraSpeedBoost, clampedDt, 11);
          this.cameraSpeedBoost = THREE.MathUtils.damp(this.cameraSpeedBoost, 0, 4.0, clampedDt);
        } else {
          this.cameraRig.stepFovRecovery(this.camera, cfg.fov, clampedDt);
        }
      }
    }

    // Dynamic Combo Fever, Impact Rim Flash & Overdrive Arena Lighting Escalation (A..SSS / Overdrive)
    if (this.rimFlashIntensity > 0.005) {
      this.rimFlashIntensity = THREE.MathUtils.damp(this.rimFlashIntensity, 0, 8.5, clampedDt);
      if (this.rimFlashIntensity < 0.01) this.rimFlashIntensity = 0;
    }
    const targetFever =
      this.overdriveActiveTimer > 0
        ? 1.0
        : this.stylePoints >= 850
          ? 0.72
          : this.stylePoints >= 500
            ? 0.42
            : 0;
    this.feverPulse = THREE.MathUtils.damp(this.feverPulse, targetFever, 4.5, clampedDt);
    if (this.feverPulse > 0.01 || targetFever > 0 || this.rimFlashIntensity > 0.005) {
      const pulseWave = 0.5 + 0.5 * Math.sin(this.elapsedClock * 7.5);
      if (this.rimLight) {
        this.rimLight.intensity =
          this.baseRimIntensity +
          this.feverPulse * (0.45 + pulseWave * 0.25) +
          this.rimFlashIntensity;
      }
      if (this.bloomPass) {
        this.bloomPass.strength =
          this.baseBloomStrength +
          this.feverPulse * 0.14 +
          this.rimFlashIntensity * 0.1;
      }
      if (this.horizonRingMat) {
        this.horizonRingMat.opacity = Math.min(0.85, 0.34 + this.feverPulse * 0.35 + pulseWave * 0.12);
      }
    }

    // Animate 3D Holographic Floating Dust & Cyber Horizon Perimeter Ring
    if (this.ambientDustPoints && this.ambientDustPoints.visible) {
      this.ambientDustPoints.rotation.y += scaledDt * 0.045;
    }
    if (this.weatherPoints && this.weatherPositions && this.weather !== 'clear') {
      const posAttr = this.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const count = Math.min(this.activeWeatherCount, this.weatherPositions.length / 3);
      for (let i = 0; i < count; i++) {
        const yIdx = i * 3 + 1;
        const zIdx = i * 3 + 2;
        if (this.weather === 'cyber-rain') {
          this.weatherPositions[yIdx] -= scaledDt * 11.5;
          if (this.weatherPositions[yIdx] < 0) this.weatherPositions[yIdx] = 14;
        } else if (this.weather === 'matrix-embers') {
          this.weatherPositions[yIdx] += scaledDt * 3.8;
          if (this.weatherPositions[yIdx] > 14) this.weatherPositions[yIdx] = 0.2;
        } else if (this.weather === 'starfield') {
          this.weatherPositions[zIdx] += scaledDt * 7.2;
          if (this.weatherPositions[zIdx] > 14) this.weatherPositions[zIdx] = -14;
        }
      }
      posAttr.needsUpdate = true;
    }
    if (this.horizonRingMesh && this.horizonRingMat) {
      this.horizonRingMesh.rotation.y -= scaledDt * 0.08;
      this.horizonRingMat.opacity = 0.28 + Math.sin(this.elapsedClock * 2.4) * 0.12;
    }

    // Update Zero-GC 3D Expanding Shockwave Rings
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const sw = this.shockwavePool[i];
      if (!sw.active) continue;
      sw.age += scaledDt;
      const t = sw.age / sw.duration;
      if (t >= 1) {
        sw.active = false;
        sw.mesh.visible = false;
      } else {
        const eased = 1 - Math.pow(1 - t, 3);
        const radius = 0.25 + eased * sw.maxRadius;
        sw.mesh.scale.set(radius, radius, radius);
        sw.mat.opacity = (1 - t) * 0.85;
      }
    }

    // Step instanced 3D particles, bouncing debris, floating combat text, and mesh hit-flashes
    this.particles.update(scaledDt);
    this.debris.update(scaledDt);
    this.floatingTexts?.update(clampedDt);
    stepMeshHitFlashes(clampedDt);

    return scaledDt;
  }

  public render(): void {
    if (this.disposed) return;
    if (this.isPostProcessingActive() && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private handleVisibilityChange = (): void => {
    if (this.disposed) return;
    if (typeof document !== 'undefined') {
      this.isPaused = document.hidden;
      if (this.isPaused) {
        this.stopLoop();
      } else {
        this.resetLoopClock = true;
        this.handleResize();
        if (this.onTickCallback && !this.frameId) {
          this.startLoop(this.onTickCallback);
        }
      }
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.stopLoop();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('zigame:webglcontextlost'));
    }
  };

  private handleContextRestored = (): void => {
    this.lastResizeW = 0;
    this.lastResizeH = 0;
    this.handleResize();
    if (this.onTickCallback && !this.disposed) {
      this.startLoop(this.onTickCallback);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('zigame:webglcontextrestored'));
    }
  };

  /**
   * Starts a hardware-accelerated or software-WebGL fence-paced animation loop.
   */
  public startLoop(onTick: (dt: number, elapsed: number) => void): void {
    this.onTickCallback = onTick;
    this.stopLoop();
    let lastTime = performance.now();
    const startTime = lastTime;

    const afterDraw = (cb: () => void) => {
      if (this.disposed) return;
      try {
        const gl = this.renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (this.disposed) return;
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              this.frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              this.frameId = window.setTimeout(cb, 80);
            }
          };
          this.frameId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // Fallback if WebGL2 sync not supported
      }
      this.frameId = window.setTimeout(cb, 80);
    };

    const loop = () => {
      if (this.disposed || this.isPaused) return;

      const now = performance.now();
      if (this.resetLoopClock) {
        this.resetLoopClock = false;
        lastTime = now;
      }
      const deltaMs = now - lastTime;
      // When batterySaver targets 30 FPS on hardware WebGL, skip half frames to save mobile battery & thermals
      if (!this.isSoftwareGl && this.perfSettings.batterySaver && this.perfSettings.targetFps <= 30 && deltaMs < 28) {
        this.frameId = window.requestAnimationFrame(loop);
        return;
      }

      const rawDt = Math.min(deltaMs / 1000, 0.1);
      lastTime = now;
      const elapsed = (now - startTime) / 1000;

      const scaledDt = this.step(rawDt);
      onTick(scaledDt, elapsed);
      this.render();

      if (this.isSoftwareGl) {
        afterDraw(loop);
      } else {
        this.frameId = window.requestAnimationFrame(loop);
      }
    };

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {}
    }

    this.frameId = window.requestAnimationFrame(loop);
  }

  public stopLoop(): void {
    if (this.frameId) {
      window.cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
      this.frameId = 0;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (ThreeStageController.activeInstance === this) {
      ThreeStageController.activeInstance = null;
    }
    this.stopLoop();
    this.unbindIntroSkipListeners();
    this.onTickCallback = null;
    this.overdriveHandler = null;

    if (this.unsubscribePerf) {
      this.unsubscribePerf();
      this.unsubscribePerf = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this.handleResize);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.renderer && this.renderer.domElement) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }

    if (this.bloomPass) {
      try {
        this.bloomPass.dispose();
      } catch {}
      this.bloomPass = null;
    }
    if (this.impactPass) {
      try {
        this.impactPass.dispose();
      } catch {}
      this.impactPass = null;
    }
    if (this.outputPass) {
      try {
        this.outputPass.dispose();
      } catch {}
      this.outputPass = null;
    }
    if (this.composer) {
      try {
        this.composer.dispose();
      } catch {}
      this.composer = null;
    }
    this.renderPass = null;
    this.softboxKey = null;
    this.softboxRim = null;
    this.skyDomeMesh = null;
    this.skyDomeMat = null;
    this.skylineMesh = null;
    this.skylineMat = null;

    if (this.floorWetMaps) {
      try {
        this.floorWetMaps.dispose();
      } catch {}
      this.floorWetMaps = null;
    }

    this.particles.dispose();
    this.debris.dispose();
    this.floatingTexts?.dispose();
    this.floatingTexts = null;
    activeHitFlashes.clear();

    disposeThreeScene(this.scene, this.renderer);
  }
}

/**
 * ============================================================================
 * COMPOSITE 3–12 PART PROCEDURAL 3D MODEL FACTORY
 * Every hero actor, vehicle, turret, and monster is assembled from 3–12 parts
 * with varied PBR roughness/metalness and grounded bottom-center pivots.
 * ============================================================================
 */

export function buildStarfighter3D(primaryColor = 0x6366f1, accentColor = 0x22d3ee, isSoftwareGl = false): {
  group: THREE.Group;
  shieldMesh: THREE.Mesh;
  thrusterL: THREE.Mesh;
  thrusterR: THREE.Mesh;
} {
  const group = new THREE.Group();
  const hangar = getResolvedHangarVisuals();
  const resolvedPrimary = primaryColor === 0x6366f1 ? hangar.primaryNum : primaryColor;
  const resolvedAccent = accentColor === 0x22d3ee ? hangar.accentNum : accentColor;

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: resolvedPrimary,
    metalness: hangar.metalness,
    roughness: hangar.roughness,
    clearcoat: hangar.clearcoat,
    clearcoatRoughness: hangar.clearcoatRoughness
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: resolvedPrimary,
    metalness: Math.min(0.88, hangar.metalness),
    roughness: Math.min(0.55, hangar.roughness + 0.14)
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.85,
    roughness: 0.18
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: resolvedAccent,
    metalness: 0.1,
    roughness: 0.12,
    transmission: isSoftwareGl ? 0 : 0.85,
    transparent: true,
    opacity: isSoftwareGl ? 0.6 : 0.95
  });

  // 1. Primary Fuselage Hull
  const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.4, 8), hullMat);
  fuselage.rotation.x = -Math.PI / 2;
  fuselage.scale.set(1, 1, 0.58);
  fuselage.castShadow = true;
  group.add(fuselage);

  // 2. Cockpit Glass Canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), canopyMat);
  canopy.scale.set(0.85, 0.55, 1.75);
  canopy.position.set(0, 0.18, -0.1);
  group.add(canopy);

  // 3. Swept Main Delta Wings (sculpted chamfered airfoil)
  const mainWing = new THREE.Mesh(createRoundedBoxGeometry(2.4, 0.08, 0.9, 2, 0.03), wingMat);
  mainWing.position.set(0, 0, 0.32);
  mainWing.castShadow = true;
  group.add(mainWing);

  // 4 & 5. Angled Forward Canards
  const canardL = new THREE.Mesh(createRoundedBoxGeometry(0.55, 0.055, 0.32, 2, 0.02), wingMat);
  canardL.position.set(-0.42, 0.02, -0.45);
  canardL.rotation.y = 0.35;
  const canardR = canardL.clone();
  canardR.position.x = 0.42;
  canardR.rotation.y = -0.35;
  group.add(canardL, canardR);

  // 6 & 7. Twin Vertical Tail Fins
  const finL = new THREE.Mesh(createRoundedBoxGeometry(0.065, 0.48, 0.62, 2, 0.025), trimMat);
  finL.position.set(-0.38, 0.24, 0.62);
  finL.rotation.z = 0.18;
  const finR = finL.clone();
  finR.position.x = 0.38;
  finR.rotation.z = -0.18;
  group.add(finL, finR);

  // 8 & 9. Wingtip Plasma Cannon Pods
  const podGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.95, 10);
  podGeo.rotateX(Math.PI / 2);
  const podL = new THREE.Mesh(podGeo, trimMat);
  podL.position.set(-1.18, 0, 0.22);
  const podR = podL.clone();
  podR.position.x = 1.18;
  group.add(podL, podR);

  // 10 & 11. Twin Afterburner Thruster Cones
  const flameGeo = new THREE.ConeGeometry(0.14, 0.75, 10);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: resolvedAccent });
  const thrusterL = new THREE.Mesh(flameGeo, flameMat);
  thrusterL.position.set(-0.24, 0, 1.38);
  const thrusterR = thrusterL.clone();
  thrusterR.position.x = 0.24;
  group.add(thrusterL, thrusterR);

  // 12. Energy Forcefield Sphere
  const shieldMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.45, 1),
    new THREE.MeshBasicMaterial({
      color: resolvedAccent,
      wireframe: true,
      transparent: true,
      opacity: 0.24
    })
  );
  shieldMesh.visible = false;
  group.add(shieldMesh);

  // Soft ground contact shadow
  group.add(buildContactShadowPlane3D(1.1, 0.42));

  return { group, shieldMesh, thrusterL, thrusterR };
}

export function buildEnemyShip3D(type: 'scout' | 'interceptor' | 'tank' | 'commander'): THREE.Group {
  const g = new THREE.Group();
  const colors = {
    scout: { hull: 0xf43f5e, glow: 0xfb7185 },
    interceptor: { hull: 0xf59e0b, glow: 0xfbbf24 },
    tank: { hull: 0xa855f7, glow: 0xc084fc },
    commander: { hull: 0x06b6d4, glow: 0x22d3ee }
  }[type];

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: colors.hull,
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 0.85
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.85,
    roughness: 0.48
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: colors.glow,
    emissive: colors.glow,
    emissiveIntensity: 0.95,
    roughness: 0.15
  });

  const bodySize = type === 'commander' ? 0.95 : type === 'tank' ? 0.78 : 0.52;
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(bodySize, 1), hullMat);
  body.scale.set(1, 0.55, 1.25);
  body.castShadow = true;
  g.add(body);

  const eye = new THREE.Mesh(new THREE.SphereGeometry(bodySize * 0.38, 12, 12), coreMat);
  eye.position.set(0, 0.12, bodySize * 0.55);
  g.add(eye);

  const wingSpan = type === 'commander' ? 2.4 : type === 'interceptor' ? 1.8 : 1.35;
  const wingL = new THREE.Mesh(createRoundedBoxGeometry(wingSpan * 0.5, 0.08, 0.65, 2, 0.03), darkMat);
  wingL.position.set(-wingSpan * 0.38, 0, 0);
  wingL.rotation.z = -0.22;
  const wingR = wingL.clone();
  wingR.position.x = wingSpan * 0.38;
  wingR.rotation.z = 0.22;
  g.add(wingL, wingR);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(bodySize * 0.45, 0.06, 10, 20), coreMat);
  ring.position.set(0, 0, -bodySize * 0.7);
  g.add(ring);

  g.add(buildContactShadowPlane3D(bodySize * 1.15, 0.36));

  return g;
}

export function buildCyberActionHero3D(primaryColor = 0x38bdf8, visorColor = 0xf43f5e): {
  group: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
} {
  const group = new THREE.Group();
  const hangar = getResolvedHangarVisuals();
  const resolvedPrimary = primaryColor === 0x38bdf8 ? hangar.primaryNum : primaryColor;
  const resolvedVisor = visorColor === 0xf43f5e ? hangar.accentNum : visorColor;

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: resolvedPrimary,
    metalness: hangar.metalness,
    roughness: hangar.roughness,
    clearcoat: hangar.clearcoat,
    clearcoatRoughness: hangar.clearcoatRoughness
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.4,
    roughness: 0.6
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: resolvedVisor,
    emissive: resolvedVisor,
    emissiveIntensity: 0.95,
    roughness: 0.15
  });

  const legGeo = new THREE.CapsuleGeometry(0.11, 0.38, 6, 8);
  const legL = new THREE.Mesh(legGeo, suitMat);
  legL.position.set(-0.15, 0.28, 0);
  legL.castShadow = true;
  const legR = legL.clone();
  legR.position.x = 0.15;
  group.add(legL, legR);

  const torso = new THREE.Mesh(createRoundedBoxGeometry(0.48, 0.56, 0.28, 3, 0.08), armorMat);
  torso.position.set(0, 0.78, 0);
  torso.castShadow = true;
  group.add(torso);

  const chestCore = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12), visorMat);
  chestCore.rotation.x = Math.PI / 2;
  chestCore.position.set(0, 0.82, 0.14);
  group.add(chestCore);

  const armGeo = new THREE.CapsuleGeometry(0.09, 0.34, 6, 8);
  const armL = new THREE.Mesh(armGeo, armorMat);
  armL.position.set(-0.34, 0.78, 0);
  const armR = armL.clone();
  armR.position.x = 0.34;
  group.add(armL, armR);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), armorMat);
  head.position.set(0, 1.24, 0);
  head.castShadow = true;
  group.add(head);

  const visor = new THREE.Mesh(createRoundedBoxGeometry(0.32, 0.08, 0.16, 2, 0.025), visorMat);
  visor.position.set(0, 1.25, 0.14);
  group.add(visor);

  // Soft radial contact shadow grounding the action hero
  group.add(buildContactShadowPlane3D(0.55, 0.44));

  return { group, legL, legR, armL, armR };
}

/**
 * Framerate-independent exponential smoothing helper for 60fps 3D animations.
 */
export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return current;
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export interface HoloLabelOptions3D {
  textColor?: string;
  highlightColor?: string;
  highlightPrefixLen?: number;
  borderColor?: string;
  bgColor?: string;
  scaleX?: number;
  scaleY?: number;
}

function drawHoloLabelCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  opts: HoloLabelOptions3D = {}
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const bgColor = opts.bgColor ?? 'rgba(6, 14, 26, 0.86)';
  const borderColor = opts.borderColor ?? '#22d3ee';
  const textColor = opts.textColor ?? '#f8fafc';
  const highlightColor = opts.highlightColor ?? '#4ade80';
  const prefixLen = Math.max(0, Math.min(text.length, opts.highlightPrefixLen ?? 0));

  // Rounded badge pill
  const pad = 10;
  const r = 18;
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, r);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 38px "JetBrains Mono", "Inter", monospace';
  ctx.textBaseline = 'middle';

  if (prefixLen > 0) {
    const prefix = text.slice(0, prefixLen);
    const rest = text.slice(prefixLen);
    const prefixW = ctx.measureText(prefix).width;
    const restW = ctx.measureText(rest).width;
    const totalW = prefixW + restW;
    const startX = (w - totalW) / 2;

    ctx.textAlign = 'left';
    ctx.fillStyle = highlightColor;
    ctx.fillText(prefix, startX, h / 2 + 2);

    ctx.fillStyle = textColor;
    ctx.fillText(rest, startX + prefixW, h / 2 + 2);
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = textColor;
    ctx.fillText(text, w / 2, h / 2 + 2);
  }
}

export function createHoloLabelSprite3D(
  text: string,
  opts: HoloLabelOptions3D = {}
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 88;
  drawHoloLabelCanvas(canvas, text, opts);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(opts.scaleX ?? 2.35, opts.scaleY ?? 0.65, 1);
  sprite.userData.holoCanvas = canvas;
  sprite.userData.holoTexture = texture;
  return sprite;
}

export function updateHoloLabelSprite3D(
  sprite: THREE.Sprite,
  text: string,
  opts: HoloLabelOptions3D = {}
): void {
  const canvas = sprite.userData.holoCanvas as HTMLCanvasElement | undefined;
  const texture = sprite.userData.holoTexture as THREE.CanvasTexture | undefined;
  if (!canvas || !texture) return;
  drawHoloLabelCanvas(canvas, text, opts);
  texture.needsUpdate = true;
}

export function buildCyberTurret3D(primaryColor = 0x22c55e, accentColor = 0x38bdf8): {
  group: THREE.Group;
  head: THREE.Group;
  barrels: THREE.Group;
  core: THREE.Mesh;
} {
  const group = new THREE.Group();
  const hangar = getResolvedHangarVisuals();
  const resolvedPrimary = primaryColor === 0x22c55e ? hangar.primaryNum : primaryColor;
  const resolvedAccent = accentColor === 0x38bdf8 ? hangar.accentNum : accentColor;

  const baseMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.85,
    roughness: 0.24,
    clearcoat: 0.8
  });
  const armorMat = new THREE.MeshPhysicalMaterial({
    color: resolvedPrimary,
    metalness: hangar.metalness,
    roughness: hangar.roughness,
    clearcoat: hangar.clearcoat,
    clearcoatRoughness: hangar.clearcoatRoughness
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: resolvedAccent,
    emissive: resolvedAccent,
    emissiveIntensity: 0.95,
    roughness: 0.15
  });

  // Octagonal Pedestal Base
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.32, 0.42, 12), baseMat);
  pedestal.position.y = 0.21;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);

  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.06, 10, 28), glowMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.42;
  group.add(baseRing);

  // Rotating Gimbal Head
  const head = new THREE.Group();
  head.position.y = 0.72;
  group.add(head);

  const hull = new THREE.Mesh(createRoundedBoxGeometry(1.1, 0.56, 1.24, 3, 0.12), armorMat);
  hull.castShadow = true;
  head.add(hull);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), glowMat);
  core.position.set(0, 0.36, 0);
  head.add(core);

  // Dual Recoil Barrels pointing towards -Z
  const barrels = new THREE.Group();
  head.add(barrels);

  const barrelGeo = new THREE.CylinderGeometry(0.1, 0.13, 1.25, 12);
  barrelGeo.rotateX(Math.PI / 2);
  const barrelL = new THREE.Mesh(barrelGeo, baseMat);
  barrelL.position.set(-0.32, 0.05, -0.78);
  barrelL.castShadow = true;
  const barrelR = barrelL.clone();
  barrelR.position.x = 0.32;

  const tipGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.18, 12);
  tipGeo.rotateX(Math.PI / 2);
  const tipL = new THREE.Mesh(tipGeo, glowMat);
  tipL.position.set(-0.32, 0.05, -1.38);
  const tipR = tipL.clone();
  tipR.position.x = 0.32;

  barrels.add(barrelL, barrelR, tipL, tipR);
  group.add(buildContactShadowPlane3D(1.5, 0.48));

  return { group, head, barrels, core };
}

export function buildGroundShadowRing3D(radius = 0.75, color = 0x22d3ee): {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  discMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.position.y = 0.03;

  const ringMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide
  });
  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.76, radius, 28),
    ringMat
  );
  ringMesh.rotation.x = -Math.PI / 2;

  const discMat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide
  });
  const discMesh = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.75, 24), discMat);
  discMesh.rotation.x = -Math.PI / 2;

  group.add(discMesh, ringMesh);
  return { group, ringMesh, discMesh };
}

interface LaserBeamSlot3D {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  active: boolean;
}

export class LaserBeamPool3D {
  private slots: LaserBeamSlot3D[] = [];
  private upVec = new THREE.Vector3(0, 1, 0);
  private pA = new THREE.Vector3();
  private pB = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private mid = new THREE.Vector3();

  constructor(scene: THREE.Scene, poolSize = 10, defaultColor = 0x22c55e) {
    const geo = new THREE.CylinderGeometry(0.06, 0.08, 1, 8);
    for (let i = 0; i < poolSize; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: defaultColor,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.slots.push({ mesh, mat, age: 0, maxAge: 0.16, active: false });
    }
  }

  fire(
    from: [number, number, number],
    to: [number, number, number],
    color = 0x22c55e,
    duration = 0.15
  ): void {
    let slot = this.slots.find((s) => !s.active);
    if (!slot) {
      slot = this.slots[0];
    }

    this.pA.set(from[0], from[1], from[2]);
    this.pB.set(to[0], to[1], to[2]);
    this.dir.subVectors(this.pB, this.pA);
    const len = this.dir.length();
    if (len < 0.01) return;

    this.mid.addVectors(this.pA, this.pB).multiplyScalar(0.5);
    slot.mesh.position.copy(this.mid);
    slot.mesh.scale.set(1, len, 1);
    this.dir.normalize();
    slot.mesh.quaternion.setFromUnitVectors(this.upVec, this.dir);

    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.95;
    slot.age = 0;
    slot.maxAge = Math.max(0.05, duration);
    slot.active = true;
    slot.mesh.visible = true;
  }

  update(dt: number): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const t = 1 - s.age / s.maxAge;
        s.mat.opacity = t * 0.95;
        s.mesh.scale.x = 0.4 + t * 0.9;
        s.mesh.scale.z = 0.4 + t * 0.9;
      }
    }
  }
}

/**
 * ============================================================================
 * 3D FLOATING COMBAT / SCORE TEXT POOL (ZERO-GC SPRITE BILLBOARDS)
 * ============================================================================
 */

export interface FloatingTextOptions3D {
  scale?: number;
  duration?: number;
  riseSpeed?: number;
  force?: boolean;
}

interface FloatingTextSlot3D {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
  active: boolean;
  age: number;
  duration: number;
  riseSpeed: number;
  baseScale: number;
  driftX: number;
}

function normalizeColorHexString(color: number | string): string {
  if (typeof color === 'number') {
    return `#${color.toString(16).padStart(6, '0')}`;
  }
  return color;
}

export class FloatingTextPool3D {
  private slots: FloatingTextSlot3D[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene, poolSize = 20) {
    if (typeof document === 'undefined') return;
    for (let i = 0; i < poolSize; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 96;
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        opacity: 1,
        depthTest: false,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 25;
      scene.add(sprite);
      this.slots.push({
        sprite,
        mat,
        canvas,
        ctx,
        texture,
        active: false,
        age: 0,
        duration: 0.85,
        riseSpeed: 2.1,
        baseScale: 1.0,
        driftX: 0
      });
    }
  }

  public spawn(
    text: string,
    x: number,
    y: number,
    z: number,
    color: number | string = '#38bdf8',
    options?: FloatingTextOptions3D
  ): void {
    if (this.slots.length === 0) return;
    let slot = this.slots.find((s) => !s.active);
    if (!slot) {
      slot = this.slots[this.cursor % this.slots.length];
      this.cursor += 1;
    }

    const hex = normalizeColorHexString(color);
    const { ctx, canvas } = slot;
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const fontSize = text.length > 10 ? 28 : text.length > 6 ? 34 : 42;
      ctx.font = `900 ${fontSize}px "Orbitron", "JetBrains Mono", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Dark crisp outline for contrast on any 3D backdrop
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.strokeText(text, canvas.width / 2, canvas.height / 2);

      // Neon glow fill
      ctx.shadowColor = hex;
      ctx.shadowBlur = 14;
      ctx.fillStyle = hex;
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);

      // Specular bright inner highlight
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.fillText(text, canvas.width / 2, canvas.height / 2 - 1);
      slot.texture.needsUpdate = true;
    }

    slot.active = true;
    slot.age = 0;
    slot.duration = Math.max(0.35, options?.duration ?? 0.85);
    slot.riseSpeed = options?.riseSpeed ?? 2.1;
    slot.baseScale = options?.scale ?? 1.0;
    slot.driftX = (Math.random() - 0.5) * 0.55;
    slot.mat.opacity = 1;
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.set(2.2 * slot.baseScale, 0.82 * slot.baseScale, 1);
    slot.sprite.visible = true;
  }

  public update(dt: number): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        s.active = false;
        s.sprite.visible = false;
        continue;
      }

      // Rise with smooth deceleration
      const easeOut = 1 - t * 0.55;
      s.sprite.position.y += s.riseSpeed * easeOut * dt;
      s.sprite.position.x += s.driftX * dt;

      // Elastic pop-in bounce (0..0.2) then steady
      let popScale = 1.0;
      if (t < 0.14) {
        const p = t / 0.14;
        popScale = 0.45 + p * 0.9; // up to 1.35
      } else if (t < 0.28) {
        const p = (t - 0.14) / 0.14;
        popScale = 1.35 - p * 0.35; // settle to 1.0
      }

      s.sprite.scale.set(
        2.35 * s.baseScale * popScale,
        0.88 * s.baseScale * popScale,
        1
      );

      // Fade out in final 40%
      s.mat.opacity = t > 0.6 ? Math.max(0, 1 - (t - 0.6) / 0.4) : 1;
    }
  }

  public dispose(): void {
    for (const s of this.slots) {
      s.texture.dispose();
      s.mat.dispose();
    }
    this.slots.length = 0;
  }
}

/**
 * ============================================================================
 * 3D MESH HIT-FLASH SYSTEM (WHITE-HOT KINETIC IMPACT FEEDBACK)
 * ============================================================================
 */

interface HitFlashEntry3D {
  mat: THREE.Material;
  remaining: number;
  origEmissive?: number;
  origEmissiveIntensity?: number;
  origColor?: number;
}

const activeHitFlashes = new Map<THREE.Material, HitFlashEntry3D>();

export function triggerMeshHitFlash(
  object3d: THREE.Object3D | null | undefined,
  durationSec = 0.085,
  flashColorHex = 0xffffff
): void {
  if (!object3d) return;
  object3d.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const existing = activeHitFlashes.get(mat);
      if (existing) {
        existing.remaining = Math.max(existing.remaining, durationSec);
        continue;
      }

      const std = mat as THREE.MeshStandardMaterial;
      if (std.emissive && typeof std.emissiveIntensity === 'number') {
        activeHitFlashes.set(mat, {
          mat,
          remaining: durationSec,
          origEmissive: std.emissive.getHex(),
          origEmissiveIntensity: std.emissiveIntensity
        });
        std.emissive.setHex(flashColorHex);
        std.emissiveIntensity = Math.max(1.5, std.emissiveIntensity + 1.15);
      } else {
        const basic = mat as THREE.MeshBasicMaterial;
        if (basic.color) {
          activeHitFlashes.set(mat, {
            mat,
            remaining: durationSec,
            origColor: basic.color.getHex()
          });
          basic.color.setHex(flashColorHex);
        }
      }
    }
  });
}

function stepMeshHitFlashes(dt: number): void {
  if (activeHitFlashes.size === 0) return;
  for (const [mat, entry] of activeHitFlashes.entries()) {
    entry.remaining -= dt;
    if (entry.remaining <= 0) {
      if (entry.origEmissive !== undefined) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std.emissive) {
          std.emissive.setHex(entry.origEmissive);
          std.emissiveIntensity = entry.origEmissiveIntensity ?? 0;
        }
      } else if (entry.origColor !== undefined) {
        const basic = mat as THREE.MeshBasicMaterial;
        if (basic.color) {
          basic.color.setHex(entry.origColor);
        }
      }
      activeHitFlashes.delete(mat);
    }
  }
}

/**
 * ============================================================================
 * UNIVERSAL 3D MOTION RIBBON & TRAIL ENGINE (INSTANCED ZERO-GC)
 * ============================================================================
 */

export interface MotionRibbonOptions3D {
  segments?: number;
  color?: number;
  radius?: number;
  decayRate?: number;
}

export class MotionRibbonPool3D {
  public readonly mesh: THREE.InstancedMesh;
  private mat: THREE.MeshBasicMaterial;
  private segments: number;
  private radius: number;
  private decayRate: number;
  private points: Array<{ x: number; y: number; z: number; life: number }> = [];
  private head = 0;
  private dummy = new THREE.Object3D();
  private baseColor = new THREE.Color();
  private tempColor = new THREE.Color();

  constructor(scene: THREE.Scene, options: MotionRibbonOptions3D = {}) {
    this.segments = Math.max(6, options.segments ?? 16);
    this.radius = options.radius ?? 0.22;
    this.decayRate = options.decayRate ?? 3.6;
    this.baseColor.setHex(options.color ?? 0x22d3ee);

    const geo = new THREE.SphereGeometry(1, 8, 8);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, this.segments);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < this.segments; i++) {
      this.points.push({ x: 0, y: -999, z: 0, life: 0 });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.baseColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  public setColor(hex: number): void {
    this.baseColor.setHex(hex);
  }

  public pushPoint(x: number, y: number, z: number): void {
    const slot = this.points[this.head];
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.life = 1.0;
    this.head = (this.head + 1) % this.segments;
  }

  public reset(): void {
    for (let i = 0; i < this.segments; i++) {
      this.points[i].life = 0;
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number): void {
    for (let i = 0; i < this.segments; i++) {
      const p = this.points[i];
      if (p.life <= 0) {
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.life = Math.max(0, p.life - dt * this.decayRate);
      const s = this.radius * p.life;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);

      this.tempColor.copy(this.baseColor).multiplyScalar(0.25 + p.life * 0.85);
      this.mesh.setColorAt(i, this.tempColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
