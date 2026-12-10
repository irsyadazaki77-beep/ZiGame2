import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  ACTIVE_SKILL_CATALOG,
  WaveDirector3D,
  activeSkillBus,
  applyHangarLoadoutToGroup,
  attachSkillModulesToGroup,
  getResolvedHangarVisuals,
  resolveSkillForChassis,
  sampleGhostTransformAtTime,
} from '../../utils/hangarRuntime3D';
import {
  DEFAULT_SKILL_TREE_LEVELS,
  canUpgradeSkillNode,
  computeHangarSkillModifiers,
  getSkillTreeLevels,
  resetHangarSkillTree,
  upgradeHangarSkillNode,
} from '../../services/hangarSkillTreeService';
import {
  ROTATING_WEEKLY_BOSSES,
  getWeeklyBossMetaForWeek,
  getWeeklyResetCountdown,
} from '../../services/bossRaidService';
import { RealtimeArenaManager } from '../../server/realtimeArenaServer';
import { audioController } from '../../sdk/audioController';
import type { GhostRunData, PlayerProfile } from '../../types';

describe('ZIGAME 4.0 Hangar Runtime 3D & Active Skill System', () => {
  it('maps each Hangar 3D chassis to its dedicated Active Skill', () => {
    expect(resolveSkillForChassis('interceptor').id).toBe('emp');
    expect(resolveSkillForChassis('hypercar').id).toBe('chrono');
    expect(resolveSkillForChassis('vanguard-mech').id).toBe('aegis');
    expect(ACTIVE_SKILL_CATALOG.chrono.timeScale).toBe(0.55);
    expect(ACTIVE_SKILL_CATALOG.chrono.scoreMultiplier).toBe(2.0);
  });

  it('resolves PBR finish properties and hex colors from a PlayerProfile loadout', () => {
    const mockProfile = {
      loadout3D: {
        chassisId: 'hypercar',
        primaryHex: '#f59e0b',
        accentHex: '#22d3ee',
        materialFinish: 'gold-chrome',
        trailEffectId: 'solar-flare',
      },
    } as unknown as PlayerProfile;

    const visuals = getResolvedHangarVisuals(mockProfile);
    expect(visuals.skill.id).toBe('chrono');
    expect(visuals.primaryNum).toBe(0xf59e0b);
    expect(visuals.accentNum).toBe(0x22d3ee);
    expect(visuals.metalness).toBeGreaterThan(0.5);
  });

  it('skins MeshPhysicalMaterial hull meshes while leaving transparent canopies intact', () => {
    const group = new THREE.Group();
    const hullMat = new THREE.MeshPhysicalMaterial({ color: 0x111111, metalness: 0.2, roughness: 0.8 });
    const canopyMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1224,
      transparent: true,
      opacity: 0.65,
      transmission: 0.75,
    });
    group.add(
      new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), hullMat),
      new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), canopyMat)
    );

    const mockProfile = {
      loadout3D: {
        chassisId: 'vanguard-mech',
        primaryHex: '#6366f1',
        accentHex: '#a855f7',
        materialFinish: 'obsidian-carbon',
        trailEffectId: 'void-plasma',
      },
    } as unknown as PlayerProfile;

    applyHangarLoadoutToGroup(group, mockProfile);
    expect(hullMat.color.getHex()).toBe(0x6366f1);
    expect(canopyMat.color.getHex()).toBe(0x0b1224);
  });

  it('publishes and unsubscribes Active Skill trigger events via activeSkillBus', () => {
    const spy = vi.fn();
    const unsub = activeSkillBus.subscribe(spy);

    activeSkillBus.emit({
      skillId: 'emp',
      skill: ACTIVE_SKILL_CATALOG.emp,
      accentNum: 0x22d3ee,
      accentHex: '#22d3ee',
      triggeredAt: 12345,
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ skillId: 'emp' }));

    unsub();
    activeSkillBus.emit({
      skillId: 'aegis',
      skill: ACTIVE_SKILL_CATALOG.aegis,
      accentNum: 0xa855f7,
      accentHex: '#a855f7',
      triggeredAt: 23456,
    });
    expect(spy).toHaveBeenCalledTimes(1);
    activeSkillBus.clear();
  });

  it('smoothly interpolates 3D Ghost Race coordinates across keyframes', () => {
    const ghost: GhostRunData = {
      gameId: 'vaporwave-racer',
      score: 1000,
      durationMs: 2000,
      recordedAt: Date.now(),
      points: [
        { t: 0, x: -3.6, y: 0, s: 0 },
        { t: 1000, x: 0, y: 1.0, s: 500 },
        { t: 2000, x: 3.6, y: 0, s: 1000 },
      ],
      sampleIntervalMs: 100,
      gameVersion: '4.0.0',
      checksum: '00000000',
    };

    const mid = sampleGhostTransformAtTime(ghost, 500);
    expect(mid.active).toBe(true);
    expect(mid.x).toBeCloseTo(-1.8, 3);
    expect(mid.y).toBeCloseTo(0.5, 3);
    expect(mid.score).toBe(250);

    const end = sampleGhostTransformAtTime(ghost, 5000);
    expect(end.x).toBeCloseTo(3.6, 3);
    expect(end.progress).toBe(1);
  });

  it('escalates waves and flags Boss Waves periodically via WaveDirector3D', () => {
    const dir = new WaveDirector3D(4, 3);
    expect(dir.getWave()).toBe(1);
    expect(dir.isBossWave()).toBe(false);

    // Advance Wave 1 -> Wave 2 (target 4)
    expect(dir.recordProgress(3).advanced).toBe(false);
    const w2 = dir.recordProgress(1);
    expect(w2.advanced).toBe(true);
    expect(w2.wave).toBe(2);
    expect(w2.isBossWave).toBe(false);

    // Advance Wave 2 -> Wave 3 Boss Wave (target 7)
    const w3 = dir.recordProgress(7);
    expect(w3.advanced).toBe(true);
    expect(w3.wave).toBe(3);
    expect(w3.isBossWave).toBe(true);
    expect(w3.label).toContain('BOSS');
  });
});

describe('ZIGAME 4.0 Live Arena Surge & Dynamic Audio', () => {
  it('validates participants and enforces 5s anti-spam cooldown in RealtimeArenaManager.createSurge', () => {
    const manager = new RealtimeArenaManager();
    const room = manager.createRoom({
      clientId: 'host-1',
      mode: 'duel',
      gameId: 'vaporwave-racer',
      playerName: 'Nova',
      playerAvatar: '🚀',
    });

    // Reject unknown sender
    const unauth = manager.createSurge(room.code, 'intruder-99', 'emp', 10000);
    expect(unauth.error).toBeTruthy();

    // Accept valid participant surge
    const ok = manager.createSurge(room.code, 'host-1', 'emp', 10000);
    expect(ok.error).toBeUndefined();
    expect(ok.surge?.surgeKind).toBe('emp');
    expect(ok.surge?.senderId).toBe('host-1');

    // Enforce 5s cooldown
    const tooFast = manager.createSurge(room.code, 'host-1', 'speed', 12000);
    expect(tooFast.error).toBeTruthy();

    // Allow again after cooldown
    const afterCooldown = manager.createSurge(room.code, 'host-1', 'fog', 15500);
    expect(afterCooldown.error).toBeUndefined();
    expect(afterCooldown.surge?.surgeKind).toBe('fog');
  });

  it('safely invokes adaptive audio slow-mo sweep, skill activation, and Arena Surge cues without throwing', () => {
    expect(() => audioController.triggerSlowMoFilterSweep(2.0, 520)).not.toThrow();
    expect(() => audioController.playSkillActivation('emp')).not.toThrow();
    expect(() => audioController.playSkillActivation('chrono')).not.toThrow();
    expect(() => audioController.playSkillActivation('aegis')).not.toThrow();
    expect(() => audioController.playArenaSurge(true)).not.toThrow();
    expect(() => audioController.playArenaSurge(false)).not.toThrow();
  });
});

describe('ZIGAME Next-Gen Hangar Skill Tree & Rotating World Bosses', () => {
  it('enforces node prerequisites, upgrades tiers, computes modifiers, and refunds 100% coins on reset', () => {
    let profile = {
      name: 'AcePilot',
      coins: 1000,
      loadout3D: {
        chassisId: 'interceptor',
        pilotAvatarId: '⚡',
        materialFinish: 'anodized-carbon',
        primaryHex: '#1e293b',
        accentHex: '#22d3ee',
        trailEffectId: 'cyan-ion',
        announcerEnabled: true,
        spatialAudioEnabled: true,
        skillTree: { ...DEFAULT_SKILL_TREE_LEVELS },
      },
    } as unknown as PlayerProfile;

    // Tier 2 node blocked before Tier 1
    const locked = canUpgradeSkillNode('emp_capacitor', getSkillTreeLevels(profile), profile.coins);
    expect(locked.canUpgrade).toBe(false);
    expect(locked.prerequisiteMet).toBe(false);

    // Upgrade Tier 1 plasma_overclock
    const upg1 = upgradeHangarSkillNode('plasma_overclock', profile, (updater) => {
      profile = typeof updater === 'function' ? updater(profile) : { ...profile, ...updater };
    });
    expect(upg1.success).toBe(true);
    expect(upg1.spentCoins).toBe(100);
    expect(profile.coins).toBe(900);
    expect(profile.loadout3D?.skillTree?.plasma_overclock).toBe(1);

    // Now Tier 2 emp_capacitor is unlocked
    const unlocked = canUpgradeSkillNode('emp_capacitor', getSkillTreeLevels(profile), profile.coins);
    expect(unlocked.canUpgrade).toBe(true);
    expect(unlocked.prerequisiteMet).toBe(true);

    const upg2 = upgradeHangarSkillNode('emp_capacitor', profile, (updater) => {
      profile = typeof updater === 'function' ? updater(profile) : { ...profile, ...updater };
    });
    expect(upg2.success).toBe(true);
    expect(profile.coins).toBe(760);

    // Check modifiers & resolved hangar skill scaling
    const mods = computeHangarSkillModifiers(getSkillTreeLevels(profile));
    expect(mods.totalTiers).toBe(2);
    expect(mods.fireRateMult).toBeGreaterThan(1.0);
    expect(mods.shockwaveScaleMult).toBeGreaterThan(1.0);

    // Reset refunds exact spent coins (100 + 140 = 240)
    const reset = resetHangarSkillTree(profile, (updater) => {
      profile = typeof updater === 'function' ? updater(profile) : { ...profile, ...updater };
    });
    expect(reset.refundedCoins).toBe(240);
    expect(profile.coins).toBe(1000);
    expect(profile.loadout3D?.skillTree?.plasma_overclock).toBe(0);
  });

  it('mounts 3D Skill Tree hardware modules onto ship groups and scales Active Skill duration & multiplier', () => {
    const mockProfile = {
      loadout3D: {
        chassisId: 'hypercar',
        primaryHex: '#1e293b',
        accentHex: '#f59e0b',
        materialFinish: 'obsidian-carbon',
        trailEffectId: 'solar-flare',
        skillTree: {
          ...DEFAULT_SKILL_TREE_LEVELS,
          plasma_overclock: 2,
          chrono_catalyst: 2,
          hyper_combo: 2,
          aegis_plating: 2,
          dash_capacitor: 2,
        },
      },
    } as unknown as PlayerProfile;

    const visuals = getResolvedHangarVisuals(mockProfile);
    expect(visuals.skill.durationSec).toBeGreaterThan(ACTIVE_SKILL_CATALOG.chrono.durationSec);
    expect(visuals.skill.scoreMultiplier).toBeGreaterThan(ACTIVE_SKILL_CATALOG.chrono.scoreMultiplier);
    expect(visuals.modifiers.bonusShields).toBe(1);

    const ship = new THREE.Group();
    const modGroup = attachSkillModulesToGroup(ship, mockProfile, 'hypercar');
    expect(modGroup).not.toBeNull();
    expect(ship.getObjectByName('hangarSkillModules')).toBeTruthy();
    expect(modGroup?.getObjectByName('chronoGyroRing')).toBeTruthy();
  });

  it('rotates weekly World Bosses deterministically across consecutive weeks and formats countdown', () => {
    const seenIds = new Set<string>();
    for (let w = 1; w <= 4; w++) {
      const boss = getWeeklyBossMetaForWeek(`2026-W0${w}`);
      seenIds.add(boss.bossId);
      expect(boss.weakSkillId).toMatch(/^(emp|chrono|aegis)$/);
      expect(boss.modifierName.length).toBeGreaterThan(3);
    }
    expect(seenIds.size).toBe(ROTATING_WEEKLY_BOSSES.length);

    const countdown = getWeeklyResetCountdown(new Date('2026-12-09T12:00:00Z'));
    expect(countdown.days).toBeGreaterThanOrEqual(0);
    expect(countdown.hours).toBeGreaterThanOrEqual(0);
    expect(countdown.label).toContain('h ');
  });
});

