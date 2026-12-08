// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import {
  ThreeStageController,
  InstancedParticlePool3D,
  PhysicsDebrisPool3D,
} from '../../utils/threeStage';
import { classifyError, withRetry, fetchWithTimeout, AppError } from '../../utils/resilience';
import { economyService } from '../../services/economyService';
import { multiplayerService } from '../../services/multiplayerService';

describe('Stability, Adaptive 3D LOD & Resilience Hardening', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('Adaptive 3D LOD & Instanced Pool Density Scaling', () => {
    it('exposes getLodLevel on ThreeStageController and setDensityScale on particle & debris pools', () => {
      expect(typeof ThreeStageController.prototype.getLodLevel).toBe('function');
      expect(typeof InstancedParticlePool3D.prototype.setDensityScale).toBe('function');
      expect(typeof PhysicsDebrisPool3D.prototype.setDensityScale).toBe('function');
    });

    it('scales active spawn budget cleanly on InstancedParticlePool3D without leaking Three.js objects', () => {
      const scene = new THREE.Scene();
      const pool = new InstancedParticlePool3D(scene, 40);

      pool.setDensityScale(0.25);
      pool.burst(0, 0, 0, 20, 0x22d3ee);
      expect(pool.getActiveCount()).toBe(5);

      pool.setDensityScale(1.0);
      pool.burst(0, 0, 0, 10, 0x22d3ee);
      expect(pool.getActiveCount()).toBe(15);

      pool.dispose();
      expect(scene.children.length).toBe(0);
    });

    it('scales active spawn budget cleanly on PhysicsDebrisPool3D and clamps density bounds', () => {
      const scene = new THREE.Scene();
      const pool = new PhysicsDebrisPool3D(scene, 40);

      pool.setDensityScale(0.1); // Clamped to minimum 0.2 -> round(16 * 0.2) = 3
      pool.spawn(0, 1, 0, 16, 0xf43f5e, 5);
      expect(pool.getActiveCount()).toBe(3);

      pool.dispose();
      expect(scene.children.length).toBe(0);
    });
  });

  describe('Error Classification & Non-Retryable Fast-Fail', () => {
    it('marks Firebase permission, auth, and HTTP 4xx errors as non-retryable', () => {
      const perm = classifyError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });
      expect(perm.code).toBe('PERMISSION_DENIED');
      expect(perm.isRetryable).toBe(false);

      const unauth = classifyError({ code: 'unauthenticated', message: 'Request had invalid authentication credentials' });
      expect(unauth.code).toBe('AUTH_EXPIRED');
      expect(unauth.isRetryable).toBe(false);

      const badReq = classifyError({ status: 400, message: 'Invalid score payload' });
      expect(badReq.code).toBe('VALIDATION_ERROR');
      expect(badReq.isRetryable).toBe(false);

      const forbidden = classifyError({ status: 403, message: 'Forbidden' });
      expect(forbidden.code).toBe('PERMISSION_DENIED');
      expect(forbidden.isRetryable).toBe(false);
    });

    it('marks transient network/rate-limit/timeout errors as retryable', () => {
      expect(classifyError(new TypeError('Failed to fetch')).isRetryable).toBe(true);
      expect(classifyError({ status: 429, message: 'Too Many Requests' }).isRetryable).toBe(true);
      expect(classifyError(new Error('Request timed out')).isRetryable).toBe(true);
    });

    it('does not retry permission-denied errors inside withRetry', async () => {
      const op = vi.fn().mockRejectedValue({
        code: 'permission-denied',
        message: 'Missing or insufficient permissions.',
      });

      await expect(withRetry(op, { maxRetries: 3, initialDelayMs: 5 })).rejects.toMatchObject({
        code: 'PERMISSION_DENIED',
        isRetryable: false,
      });
      expect(op).toHaveBeenCalledTimes(1);
    });

    it('retries transient network errors up to maxRetries', async () => {
      const op = vi
        .fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce('recovered');

      const result = await withRetry(op, { maxRetries: 2, initialDelayMs: 5, maxDelayMs: 10 });
      expect(result).toBe('recovered');
      expect(op).toHaveBeenCalledTimes(2);
    });
  });

  describe('Bounded Network Timeouts & Offline Service Fallbacks', () => {
    it('aborts hanging requests in fetchWithTimeout with API_TIMEOUT AppError', async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      });

      const pending = fetchWithTimeout('/api/economy', { timeoutMs: 250 });
      const assertion = expect(pending).rejects.toBeInstanceOf(AppError);
      await vi.advanceTimersByTimeAsync(300);
      await assertion;
    });

    it('falls back cleanly to local economy and multiplayer room storage when offline/guest', async () => {
      const coins = await economyService.syncBalance();
      expect(typeof coins).toBe('number');

      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      const room = await multiplayerService.createRoom('snake', 'OfflineAce', '👾');
      expect(room.code).toHaveLength(6);
      expect(room.host.name).toBe('OfflineAce');

      const synced = await multiplayerService.syncScore(room.code, 'host', 420, true);
      expect(synced?.host.score).toBe(420);
      expect(synced?.host.finished).toBe(true);
    });
  });
});
