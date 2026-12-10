import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  FAIR_HITBOX_SCALES,
  computeFairRadius,
  InputBuffer3D,
  CoyoteTimer3D,
  AdaptiveDifficultyDirector3D,
  pointToSegmentDistSq2D,
  sweptCircleHit2D,
  sweptAABBOverlap2D,
  checkNearMissGraze,
  computePredictiveIntercept,
  SpringDamper1D,
} from '../../utils/gameLogic3D';
import {
  buildContactShadowPlane3D,
  buildPowerUpOrb3D,
  animatePowerUpOrb3D,
  buildHoverPaddle3D,
  buildCyberDrone3D,
  buildCyberVehicle3D,
} from '../../utils/proceduralModels3D';

describe('ZIGAME 3.0 — Adaptive 3D Gameplay Logic Kernel (gameLogic3D)', () => {
  it('computes arcade-fair hitbox radii (smaller hurtbox, generous pickup & target)', () => {
    expect(computeFairRadius(1.0, 'player-hurtbox')).toBeCloseTo(FAIR_HITBOX_SCALES.playerHurtbox);
    expect(computeFairRadius(1.0, 'pickup')).toBeCloseTo(FAIR_HITBOX_SCALES.pickupMagnet);
    expect(computeFairRadius(1.0, 'enemy-hitbox')).toBeCloseTo(FAIR_HITBOX_SCALES.enemyHitbox);
    expect(computeFairRadius(1.0, 'projectile')).toBeCloseTo(FAIR_HITBOX_SCALES.projectileHitbox);
    expect(computeFairRadius(1.0, 'player-hurtbox')).toBeLessThan(1.0);
    expect(computeFairRadius(1.0, 'pickup')).toBeGreaterThan(1.0);
  });

  it('InputBuffer3D buffers actions within window, expires past window, and consumes once', () => {
    const buf = new InputBuffer3D(3);
    buf.buffer('JUMP', 150, 1000);

    expect(buf.hasBuffered('JUMP', 1050)).toBe(true);
    expect(buf.consume('JUMP', 1100)).toBe(true);
    // Consumed once -> no double trigger
    expect(buf.consume('JUMP', 1105)).toBe(false);

    // Expired input returns false
    buf.buffer('DASH', 120, 2000);
    expect(buf.hasBuffered('DASH', 2180)).toBe(false);
    expect(buf.consume('DASH', 2180)).toBe(false);
  });

  it('InputBuffer3D FIFO direction queue deduplicates adjacent repeats and bounds queue length', () => {
    const buf = new InputBuffer3D(2);
    buf.enqueueDirection('UP');
    buf.enqueueDirection('UP'); // duplicate tail ignored
    buf.enqueueDirection('RIGHT');
    expect(buf.peekDirection()).toBe('UP');
    expect(buf.dequeueDirection()).toBe('UP');
    expect(buf.dequeueDirection()).toBe('RIGHT');
    expect(buf.dequeueDirection()).toBeNull();

    // Queue capacity overflow shifts oldest entry
    buf.enqueueDirection('LEFT');
    buf.enqueueDirection('DOWN');
    buf.enqueueDirection('RIGHT');
    expect(buf.dequeueDirection()).toBe('DOWN');
    expect(buf.dequeueDirection()).toBe('RIGHT');
  });

  it('CoyoteTimer3D refreshes, ticks down, consumes cleanly, and expires', () => {
    const coyote = new CoyoteTimer3D();
    coyote.refresh('grounded', 0.14);
    expect(coyote.isActive('grounded')).toBe(true);

    coyote.step(0.08);
    expect(coyote.isActive('grounded')).toBe(true);
    expect(coyote.remaining('grounded')).toBeCloseTo(0.06, 4);

    expect(coyote.consume('grounded')).toBe(true);
    expect(coyote.isActive('grounded')).toBe(false);

    coyote.refresh('lock-grace', 0.1);
    coyote.step(0.12);
    expect(coyote.isActive('lock-grace')).toBe(false);
  });

  it('AdaptiveDifficultyDirector3D ramps pace on streaks, eases on mistakes (mercy), and protects power-up drops via pity', () => {
    const director = new AdaptiveDifficultyDirector3D();
    const initialSnap = director.getSnapshot(1.0, 1);
    expect(initialSnap.mercyActive).toBe(false);

    // Build strong streak -> momentum & pace ramp smoothly
    for (let i = 0; i < 12; i++) {
      director.recordSuccess(1.0);
    }
    director.recordGraze();
    const hotSnap = director.getSnapshot(1.0, 3);
    expect(hotSnap.momentum).toBeGreaterThan(initialSnap.momentum);
    expect(hotSnap.paceMultiplier).toBeGreaterThan(initialSnap.paceMultiplier);
    expect(hotSnap.spawnIntervalScale).toBeLessThan(initialSnap.spawnIntervalScale);
    expect(hotSnap.aiSkill).toBeGreaterThan(initialSnap.aiSkill);

    // Take damage -> triggers mercy window and softens pace/spawn pressure
    director.recordMistake(1.0);
    const mercySnap = director.getSnapshot(1.0, 3);
    expect(mercySnap.mercyActive).toBe(true);
    expect(mercySnap.streak).toBe(0);
    expect(mercySnap.paceMultiplier).toBeLessThan(hotSnap.paceMultiplier);
    expect(mercySnap.spawnIntervalScale).toBeGreaterThan(hotSnap.spawnIntervalScale);

    // Step past 4.2s mercy duration
    for (let s = 0; s < 50; s++) director.step(0.1);
    expect(director.getSnapshot().mercyActive).toBe(false);

    // Pity counter escalates power-up drop chance after repeated misses
    director.reset();
    let droppedOnFixedHighRoll = false;
    for (let i = 0; i < 12; i++) {
      // Fixed rng = 0.50 will initially miss (base 0.14) and eventually trigger once pity builds
      if (director.shouldDropPowerUp(0.14, false, () => 0.5)) {
        droppedOnFixedHighRoll = true;
        break;
      }
    }
    expect(droppedOnFixedHighRoll).toBe(true);
  });

  it('sweptCircleHit2D prevents high-speed tunneling across targets while rejecting misses', () => {
    // Bullet jumps from z = -10 to z = +10 in one frame straight through target at (0, 0)
    expect(sweptCircleHit2D(0, -10, 0, 10, 0, 0, 0.5)).toBe(true);
    expect(pointToSegmentDistSq2D(0, 0, 0, -10, 0, 10)).toBeCloseTo(0);

    // Parallel miss outside radius
    expect(sweptCircleHit2D(2.0, -10, 2.0, 10, 0, 0, 0.8)).toBe(false);

    // Endpoint proximity hit
    expect(sweptCircleHit2D(0, 0, 0, 0, 0.3, 0.4, 0.55)).toBe(true);
  });

  it('sweptAABBOverlap2D detects high-speed lane/traffic passes cleanly', () => {
    expect(sweptAABBOverlap2D(0, -12, 0, 12, 0.7, 1.0, 0, 0, 0.8, 1.4)).toBe(true);
    expect(sweptAABBOverlap2D(4.5, -12, 4.5, 12, 0.7, 1.0, 0, 0, 0.8, 1.4)).toBe(false);
  });

  it('checkNearMissGraze distinguishes direct hit, close graze, and safe clearance', () => {
    const direct = checkNearMissGraze(0, 0, 0.4, 0, 0.6, 0.9);
    expect(direct.hit).toBe(true);
    expect(direct.grazed).toBe(false);

    const graze = checkNearMissGraze(0, 0, 1.05, 0, 0.6, 0.9);
    expect(graze.hit).toBe(false);
    expect(graze.grazed).toBe(true);

    const safe = checkNearMissGraze(0, 0, 3.2, 0, 0.6, 0.9);
    expect(safe.hit).toBe(false);
    expect(safe.grazed).toBe(false);
  });

  it('computePredictiveIntercept leads moving targets accurately when accuracy=1 and aims directly when accuracy=0', () => {
    // Shooter at (0, -10), target at (0, 0) moving right (+X) at 5 u/s, projectile speed 10 u/s
    const lead = computePredictiveIntercept(0, -10, 0, 0, 5, 0, 10, 1.0);
    expect(lead.leadTime).toBeGreaterThan(0.5);
    expect(lead.vx).toBeGreaterThan(0); // Leads ahead to +X
    expect(lead.vz).toBeGreaterThan(0);
    expect(Math.hypot(lead.vx, lead.vz)).toBeCloseTo(10, 3);

    // Direct aim (accuracy = 0) shoots straight along +Z
    const direct = computePredictiveIntercept(0, -10, 0, 0, 5, 0, 10, 0.0);
    expect(direct.leadTime).toBe(0);
    expect(direct.vx).toBeCloseTo(0, 3);
    expect(direct.vz).toBeCloseTo(10, 3);
  });

  it('SpringDamper1D smoothly bounces on impulse and settles back to target', () => {
    const spring = new SpringDamper1D(1.0, 260, 20);
    spring.impulse(-6.0);
    const dipped = spring.step(0.016);
    expect(dipped).toBeLessThan(1.0);

    for (let i = 0; i < 180; i++) {
      spring.step(0.016);
    }
    expect(spring.value).toBeCloseTo(1.0, 2);
  });
});

describe('ZIGAME 3.0 — Procedural Composite PBR 3D Models (proceduralModels3D)', () => {
  it('builds grounded contact shadow plane with anti-z-fighting polygonOffset', () => {
    const shadow = buildContactShadowPlane3D(1.2, 0.5);
    expect(shadow).toBeInstanceOf(THREE.Mesh);
    expect(shadow.position.y).toBeGreaterThan(0);
    const mat = shadow.material as THREE.MeshBasicMaterial;
    expect(mat.transparent).toBe(true);
    expect(mat.polygonOffset).toBe(true);
  });

  it('builds multi-part Studio PBR power-up orb and animates smoothly', () => {
    const orb = buildPowerUpOrb3D('overdrive', true);
    expect(orb.group.children.length).toBeGreaterThanOrEqual(5);
    expect(orb.core.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);

    const prevRotY = orb.core.rotation.y;
    animatePowerUpOrb3D(orb, 1.2, 0.016);
    expect(orb.core.rotation.y).toBeGreaterThan(prevRotY);
  });

  it('builds 7+ part composite hover paddle, 6+ part cyber drone, and 10+ part cyber vehicle with MeshPhysicalMaterial', () => {
    const paddle = buildHoverPaddle3D(2.6, 0x22d3ee, 0xf43f5e);
    expect(paddle.group.children.length).toBeGreaterThanOrEqual(7);
    expect((paddle.group.children[0] as THREE.Mesh).material).toBeInstanceOf(THREE.MeshPhysicalMaterial);

    const drone = buildCyberDrone3D('elite');
    expect(drone.group.children.length).toBeGreaterThanOrEqual(6);
    expect((drone.group.children[0] as THREE.Mesh).material).toBeInstanceOf(THREE.MeshPhysicalMaterial);

    const vehicle = buildCyberVehicle3D('racer', 0x22d3ee, 0xf43f5e, true);
    expect(vehicle.group.children.length).toBeGreaterThanOrEqual(10);
    expect(vehicle.wheels.length).toBe(4);
    expect((vehicle.group.children[0] as THREE.Mesh).material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
  });
});
