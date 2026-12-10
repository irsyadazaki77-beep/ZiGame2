// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  detectGamepadBrand,
  getBrandDisplayName,
  getGamepadButtonPrompt,
  gamepadController,
} from '../../sdk/gamepadController';
import {
  BGM_TRACKS,
  computeStepDurationSeconds,
} from '../../sdk/synthBgmController';
import { audioController } from '../../sdk/audioController';
import {
  BATTLE_PASS_TIERS,
  computeBattlePassProgress,
  getClaimedBattlePassRewardIds,
  isCyberPassPremiumUnlocked,
  markBattlePassRewardClaimed,
  unlockCyberPassPremium,
} from '../../config/battlePassConfig';
import { ugcLevelService, UgcTileType } from '../../services/ugcLevelService';
import { multiplayerService } from '../../services/multiplayerService';
import * as THREE from 'three';
import {
  ThreeStageController,
  STUDIO_ATMOSPHERES_3D,
  StudioAtmosphere3D,
  DIFFICULTY_MODES_3D,
  ARENA_WEATHERS_3D,
  dampValue,
  buildCyberTurret3D,
  buildGroundShadowRing3D,
  LaserBeamPool3D,
  CYBERPUNK_SKY_DOME_SHADER,
  STYLE_RANK_TIERS,
  computeStyleRank,
  PhysicsDebrisPool3D
} from '../../utils/threeStage';
import { BrickBreakerEngine } from '../../components/games/brick-breaker/BrickBreakerEngine';
import {
  CAMPAIGN_CHAPTERS,
  CYBER_GUILDS,
  TOURNAMENT_DIVISIONS,
  campaignAndGuildService,
} from '../../services/campaignAndGuildService';

describe('ZiGame v2.1 / v2.2 / v2.3 Roadmap Features — Comprehensive Unit Suite', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('Pilar 1: Real-Time 1v1 Multiplayer & Bot Matchmaking', () => {
    it('creates an instant 1v1 bot duel room and syncs live score progression', async () => {
      const room = multiplayerService.createBotMatch('neon-pong', 'CyberAce', '👾');
      expect(room.code).toMatch(/^BOT-\d{3}$/);
      expect(room.status).toBe('active');
      expect(room.guest?.name).toBe('NEON-AI v2');

      const synced = await multiplayerService.syncScore(room.code, 'host', 120, false);
      expect(synced).not.toBeNull();
      expect(synced?.host.score).toBe(120);
      expect(synced?.guest?.score).toBeGreaterThan(0);

      const finished = await multiplayerService.syncScore(room.code, 'host', 250, true);
      expect(finished?.status).toBe('finished');
      expect(finished?.host.finished).toBe(true);
    });
  });

  describe('Pilar 2: Hardware Gamepad Support (W3C Gamepad API)', () => {
    it('detects PlayStation, Xbox, Nintendo, and generic controller brands accurately', () => {
      expect(detectGamepadBrand('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation');
      expect(detectGamepadBrand('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
      expect(detectGamepadBrand('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo');
      expect(detectGamepadBrand('8BitDo Bluetooth Pad')).toBe('generic');

      expect(getBrandDisplayName('playstation')).toContain('PlayStation');
      expect(getGamepadButtonPrompt('PRIMARY', 'playstation')).toBe('[✕ Cross]');
      expect(getGamepadButtonPrompt('PRIMARY', 'xbox')).toBe('[A]');
      expect(getGamepadButtonPrompt('PRIMARY', 'nintendo')).toBe('[B]');
    });

    it('provides a safe hardware snapshot when no physical controller is attached', () => {
      const snap = gamepadController.getSnapshot();
      expect(snap.connected).toBe(false);
      expect(gamepadController.getFormattedControlHints('playstation')).toContain('[✕ Cross]');
    });
  });

  describe('Pilar 3: Season 2 Cyber Pass (50-Tier Progression)', () => {
    it('defines 50 tiers with deterministic XP thresholds and milestone cosmetics', () => {
      expect(BATTLE_PASS_TIERS).toHaveLength(50);
      expect(BATTLE_PASS_TIERS[0].tier).toBe(1);
      expect(BATTLE_PASS_TIERS[49].tier).toBe(50);
      expect(BATTLE_PASS_TIERS[49].cyberReward.rarity).toBe('legendary');
    });

    it('computes tier progress and persists reward claims & premium status', () => {
      const p0 = computeBattlePassProgress(0);
      expect(p0.currentTier).toBe(0);

      const p10 = computeBattlePassProgress(1260); // 10 * 120 + 60
      expect(p10.currentTier).toBe(10);
      expect(p10.progressPercent).toBe(50);

      expect(isCyberPassPremiumUnlocked()).toBe(false);
      unlockCyberPassPremium();
      expect(isCyberPassPremiumUnlocked()).toBe(true);

      const claimed = markBattlePassRewardClaimed('bp_free_1');
      expect(claimed).toContain('bp_free_1');
      expect(getClaimedBattlePassRewardIds()).toContain('bp_free_1');
    });
  });

  describe('Pilar 4: Procedural Chiptune Audio Synthesizer 2.0', () => {
    it('supports 4 synthwave/chiptune tracks and scales step tempo by intensity', () => {
      expect(Object.keys(BGM_TRACKS)).toEqual([
        'cyberpunk',
        'boss-battle',
        'cosmic-chill',
        'retro-overdrive',
      ]);

      const normalStep = computeStepDurationSeconds('cyberpunk', 'normal');
      const criticalStep = computeStepDurationSeconds('cyberpunk', 'critical');
      expect(criticalStep).toBeLessThan(normalStep);

      audioController.setBgmTrack('boss-battle');
      expect(audioController.getBgmTrack()).toBe('boss-battle');

      audioController.setBgmIntensity('high');
      expect(audioController.getBgmIntensity()).toBe('high');
    });
  });

  describe('Pilar 5: Custom Level Editor / Sandbox UGC', () => {
    it('encodes and decodes 8x8 custom grid level codes losslessly', () => {
      const tiles: UgcTileType[] = Array.from({ length: 64 }, (_, i) => (i % 5) as UgcTileType);
      const code = ugcLevelService.encodeLevelCode({
        title: 'Neon Fortress',
        author: 'Zakii',
        gameId: 'maze-runner',
        gridSize: 8,
        tiles,
      });

      expect(code.startsWith('ZGLVL-')).toBe(true);

      const decoded = ugcLevelService.decodeLevelCode(code);
      expect(decoded).not.toBeNull();
      expect(decoded?.title).toBe('Neon Fortress');
      expect(decoded?.author).toBe('Zakii');
      expect(decoded?.gameId).toBe('maze-runner');
      expect(decoded?.tiles).toEqual(tiles);

      expect(ugcLevelService.decodeLevelCode('INVALID-CODE')).toBeNull();
    });
  });

  describe('Pilar 6: Global 3D WebGL Engine Studio Atmospheres & Shockwave System', () => {
    it('defines 5 studio lighting & bloom atmospheres for all 40 3D games', () => {
      const keys = Object.keys(STUDIO_ATMOSPHERES_3D) as StudioAtmosphere3D[];
      expect(keys).toEqual([
        'cyber-neon',
        'synthwave-sunset',
        'emerald-matrix',
        'solar-flare',
        'abyssal-void',
      ]);
      for (const k of keys) {
        const cfg = STUDIO_ATMOSPHERES_3D[k];
        expect(cfg.exposure).toBeGreaterThanOrEqual(0.85);
        expect(cfg.exposure).toBeLessThanOrEqual(1.18);
        expect(cfg.bloomStrength).toBeGreaterThanOrEqual(0.12);
        expect(cfg.bloomStrength).toBeLessThanOrEqual(0.35);
      }
    });

    it('builds shared 3D visual kit primitives (CyberTurret, GroundShadowRing, LaserBeamPool, dampValue)', () => {
      expect(dampValue(0, 10, 14, 0.016)).toBeGreaterThan(0);
      expect(dampValue(0, 10, 14, 0)).toBe(0);

      const turret = buildCyberTurret3D(0x22c55e, 0x38bdf8);
      expect(turret.group).toBeInstanceOf(THREE.Group);
      expect(turret.head).toBeInstanceOf(THREE.Group);
      expect(turret.barrels).toBeInstanceOf(THREE.Group);

      const shadow = buildGroundShadowRing3D(0.85, 0x22c55e);
      expect(shadow.group).toBeInstanceOf(THREE.Group);

      const scene = new THREE.Scene();
      const pool = new LaserBeamPool3D(scene, 4, 0x22c55e);
      pool.fire([0, 0.85, 4.4], [2.5, 0.75, -5.0], 0x22c55e, 0.15);
      pool.update(0.05);
      pool.update(0.2);
      expect(scene.children.length).toBe(4);
    });
  });

  describe('Pilar 7: v2.3 Adaptive Difficulty Modes, 3D Weather, Brick Neon 3D Boss/UGC & Campaign/Guilds', () => {
    it('defines Normal, Hardcore, and Boss Rush 3D difficulty modes and 4 3D arena weather presets', () => {
      expect(DIFFICULTY_MODES_3D.normal.scoreMultiplier).toBe(1.0);
      expect(DIFFICULTY_MODES_3D.hardcore.scoreMultiplier).toBe(1.5);
      expect(DIFFICULTY_MODES_3D['boss-rush'].scoreMultiplier).toBe(2.0);

      expect(Object.keys(ARENA_WEATHERS_3D)).toEqual([
        'clear',
        'cyber-rain',
        'starfield',
        'matrix-embers',
      ]);
    });

    it('supports BrickBreakerEngine custom UGC 8x8 level loading and boss-rush wave initialization', () => {
      const engine = new BrickBreakerEngine();
      expect(engine.getBricks()).toHaveLength(40);
      expect(engine.getState().lives).toBe(3);

      const sampleTiles: UgcTileType[] = Array.from({ length: 64 }, (_, i) => (i < 16 ? 2 : 0) as UgcTileType);
      engine.loadUgcLevel(sampleTiles, 'Custom Sentinel Arena');
      expect(engine.getPowerUpStatus().ugcTitle).toBe('Custom Sentinel Arena');
      expect(engine.getBricks().filter((b) => b.alive)).toHaveLength(16);

      engine.clearUgcLevel();
      expect(engine.getPowerUpStatus().ugcTitle).toBeNull();
      expect(engine.getBricks()).toHaveLength(40);
    });

    it('manages 5-chapter Cyber Campaign, 4 Cyber Guilds, and Weekly 3D Tournament League', () => {
      expect(CAMPAIGN_CHAPTERS).toHaveLength(5);
      expect(CYBER_GUILDS).toHaveLength(4);
      expect(TOURNAMENT_DIVISIONS).toHaveLength(4);

      const joined = campaignAndGuildService.joinGuild('void-walkers');
      expect(joined.guildId).toBe('void-walkers');

      const contributed = campaignAndGuildService.contributeToGuild(250);
      expect(contributed.contributedXp).toBe(250);

      const standings = campaignAndGuildService.getWeeklyTournamentStandings(
        'CyberTester',
        [{ id: 'brick-breaker', title: 'Brick Neon 3D', genre: 'Arcade', highScore: 1500, plays: 10, description: '', icon: '', themeColor: '#22d3ee', accentShadow: '' }],
        5
      );
      expect(standings.rating).toBeGreaterThan(1000);
      expect(standings.standings.some((s) => s.isPlayer)).toBe(true);
    });
  });

  describe('Pilar 8: Cyberpunk 3D Impact Juice, Hit-Stop, DRS & Spatial 3D Stereo Audio', () => {
    it('exposes hit-stop, chromatic pulse, unified impact juice, and DRS methods on ThreeStageController', () => {
      expect(typeof ThreeStageController.prototype.triggerHitStop).toBe('function');
      expect(typeof ThreeStageController.prototype.triggerChromaticPulse).toBe('function');
      expect(typeof ThreeStageController.prototype.triggerImpactJuice).toBe('function');
      expect(typeof ThreeStageController.prototype.getDrsScale).toBe('function');
    });

    it('toggles spatial 3D stereo audio and escalates adaptive BGM intensity safely from gameplay metrics', () => {
      audioController.setSpatialAudioEnabled(false);
      expect(audioController.isSpatialAudioEnabled()).toBe(false);
      audioController.setSpatialAudioEnabled(true);
      expect(audioController.isSpatialAudioEnabled()).toBe(true);

      // Should not throw in headless jsdom without Web Audio hardware
      expect(() => audioController.playSpatialSfx('laser', -0.7, 1.1)).not.toThrow();
      expect(() => audioController.playSpatialSfx('explosion', 0.8, 0.9)).not.toThrow();
      expect(() => audioController.playSpatialSfx('capture', 0, 1.0)).not.toThrow();

      audioController.syncIntensityFromGameplay(0, false);
      expect(audioController.getBgmIntensity()).toBe('normal');

      audioController.syncIntensityFromGameplay(4, false);
      expect(audioController.getBgmIntensity()).toBe('high');

      audioController.syncIntensityFromGameplay(1, true);
      expect(audioController.getBgmIntensity()).toBe('critical');
    });
  });

  describe('Pilar 9: AA 3D Engine Suite (Living Sky Dome, Physics Debris, Style Rank D–SSS, Photo Mode & Overdrive)', () => {
    it('computes all 7 Style Ranks (D through SSS) with escalating score multipliers and progress clamping', () => {
      expect(STYLE_RANK_TIERS.map((t) => t.rank)).toEqual(['D', 'C', 'B', 'A', 'S', 'SS', 'SSS']);

      const rD = computeStyleRank(0);
      expect(rD.tier.rank).toBe('D');
      expect(rD.tier.multiplier).toBe(1.0);
      expect(rD.progress).toBe(0);

      const rB = computeStyleRank(260);
      expect(rB.tier.rank).toBe('B');
      expect(rB.tier.multiplier).toBe(1.35);

      const rS = computeStyleRank(850);
      expect(rS.tier.rank).toBe('S');
      expect(rS.tier.multiplier).toBe(2.0);

      const rSSS = computeStyleRank(2500);
      expect(rSSS.tier.rank).toBe('SSS');
      expect(rSSS.tier.multiplier).toBe(3.0);
      expect(rSSS.progress).toBe(1);
      expect(rSSS.nextRankPoints).toBeNull();
    });

    it('provides valid procedural GLSL uniforms and shaders for the living cyberpunk sky dome', () => {
      expect(CYBERPUNK_SKY_DOME_SHADER.uniforms.uTopColor.value).toBeInstanceOf(THREE.Color);
      expect(CYBERPUNK_SKY_DOME_SHADER.uniforms.uHorizonColor.value).toBeInstanceOf(THREE.Color);
      expect(CYBERPUNK_SKY_DOME_SHADER.uniforms.uAccentColor.value).toBeInstanceOf(THREE.Color);
      expect(CYBERPUNK_SKY_DOME_SHADER.uniforms.uTime.value).toBe(0);
      expect(CYBERPUNK_SKY_DOME_SHADER.vertexShader).toContain('gl_Position');
      expect(CYBERPUNK_SKY_DOME_SHADER.fragmentShader).toContain('uAccentColor');
    });

    it('simulates bouncing 3D physics debris via InstancedMesh and disposes cleanly', () => {
      const scene = new THREE.Scene();
      const pool = new PhysicsDebrisPool3D(scene, 48);
      expect(pool.getActiveCount()).toBe(0);

      pool.spawn(0, 1.2, 0, 12, 0x22d3ee, 6.5);
      expect(pool.getActiveCount()).toBe(12);

      // Step physics across several frames to trigger gravity and floor bounce
      for (let i = 0; i < 20; i++) {
        pool.update(0.05);
      }
      expect(pool.getActiveCount()).toBeGreaterThanOrEqual(0);

      // Advance past lifetime so shards expire back into the pool
      for (let i = 0; i < 30; i++) {
        pool.update(0.1);
      }
      expect(pool.getActiveCount()).toBe(0);

      pool.dispose();
      expect(scene.children.length).toBe(0);
    });

    it('exposes AA Intro Fly-In, Interactive Photo Mode, Style Rank, Finisher Slow-Mo, and Overdrive APIs on ThreeStageController', () => {
      const proto = ThreeStageController.prototype;
      expect(typeof proto.startIntroFlyIn).toBe('function');
      expect(typeof proto.skipIntroFlyIn).toBe('function');
      expect(typeof proto.isIntroActive).toBe('function');
      expect(typeof proto.isPhotoModeActive).toBe('function');
      expect(typeof proto.setPhotoMode).toBe('function');
      expect(typeof proto.togglePhotoMode).toBe('function');
      expect(typeof proto.adjustPhotoOrbit).toBe('function');
      expect(typeof proto.resetPhotoCamera).toBe('function');
      expect(typeof proto.capturePhotoSnapshot).toBe('function');
      expect(typeof proto.registerStyleAction).toBe('function');
      expect(typeof proto.resetStyleRank).toBe('function');
      expect(typeof proto.getStyleSnapshot).toBe('function');
      expect(typeof proto.setOverdriveHandler).toBe('function');
      expect(typeof proto.activateOverdrive).toBe('function');
      expect(typeof proto.triggerFinisherSlowMo).toBe('function');
    });
  });
});

