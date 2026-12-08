import { CompetitiveRating, CompetitiveProfile, RankedSubmissionResult } from '../types';
import { isFirebaseReady, auth } from './firebase';
import { logger } from '../utils/logger';
import { computePayloadProofClient } from '../utils/sessionCrypto';
import { toCanonicalGameId } from '../config/canonicalGames';
import { fetchWithTimeout } from '../utils/resilience';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (isFirebaseReady() && auth?.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
    } catch (e) {
      logger.warn('Failed to retrieve Firebase ID token for competitive service', { error: e });
    }
  }
  return headers;
}

class CompetitiveService {
  private profile: CompetitiveProfile | null = null;
  private rankedSessionMeta = new Map<string, { nonce: string; signature?: string; gameId: string }>();

  public async fetchProfile(): Promise<CompetitiveProfile | null> {
    try {
      const headers = await getAuthHeaders();
      if (!headers['Authorization']) {
        return null;
      }
      const res = await fetchWithTimeout('/api/competitive/profile', { headers, timeoutMs: 6500 });
      if (res.ok) {
        const data = await res.json();
        this.profile = data.profile;
        return this.profile;
      }
    } catch (e) {
      logger.warn('Failed to fetch competitive profile', { error: e });
    }
    return null;
  }

  public getRating(gameId: string): CompetitiveRating | null {
    return this.profile?.gameRatings[gameId] || null;
  }

  public getAllRatings(): Record<string, CompetitiveRating> {
    return this.profile?.gameRatings || {};
  }

  public getGlobalStats() {
    return {
      rating: this.profile?.globalRating || 1000,
      tier: this.profile?.globalTier || 'Silver',
      matches: this.profile?.rankedGames || 0
    };
  }

  public async startRankedSession(gameId: string): Promise<{ sessionId?: string; nonce?: string; signature?: string; startTime?: number }> {
    try {
      const headers = await getAuthHeaders();
      if (!headers['Authorization']) {
        return {};
      }
      const res = await fetchWithTimeout('/api/competitive/session/start', {
        method: 'POST',
        headers,
        body: JSON.stringify({ gameId }),
        timeoutMs: 7000
      });
      if (res.ok) {
        const data = await res.json();
        if (data.sessionId && data.nonce) {
          this.rankedSessionMeta.set(data.sessionId, {
            nonce: data.nonce,
            signature: data.signature,
            gameId: toCanonicalGameId(gameId)
          });
        }
        return data;
      }
    } catch (e) {
      logger.warn('Failed to start ranked session', { error: e });
    }
    return {};
  }

  public async submitRankedScore(params: {
    gameId: string;
    score: number;
    sessionId: string;
    playerName?: string;
    playerAvatar?: string;
    durationMs?: number;
    masteryLevel?: number;
    idempotencyKey?: string;
  }): Promise<RankedSubmissionResult | null> {
    try {
      const headers = await getAuthHeaders();
      if (!headers['Authorization']) {
        return null;
      }
      const meta = this.rankedSessionMeta.get(params.sessionId);
      const canonicalGameId = meta?.gameId || toCanonicalGameId(params.gameId);
      const cleanScore = Math.floor(params.score);
      let clientProof: string | undefined;

      if (meta?.nonce) {
        clientProof = await computePayloadProofClient(params.sessionId, canonicalGameId, cleanScore, meta.nonce);
      }
      if (meta?.signature) {
        headers['X-Session-Signature'] = meta.signature;
      }
      if (clientProof) {
        headers['X-Client-Proof'] = clientProof;
      }

      const res = await fetchWithTimeout('/api/competitive/submit', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...params,
          score: cleanScore,
          nonce: meta?.nonce,
          signature: meta?.signature,
          clientProof
        }),
        timeoutMs: 8000
      });
      if (res.ok) {
        this.rankedSessionMeta.delete(params.sessionId);
        const data = await res.json();
        await this.fetchProfile();
        return data;
      }
    } catch (e) {
      logger.warn('Failed to submit ranked score', { error: e });
    }
    return null;
  }

  public async getRankedLeaderboard(gameId: string, limit: number = 50) {
    try {
      const res = await fetchWithTimeout(`/api/competitive/leaderboard/${encodeURIComponent(gameId)}?limit=${limit}`, {
        timeoutMs: 6500
      });
      if (res.ok) {
        const data = await res.json();
        return data.entries;
      }
    } catch (e) {
      logger.warn('Failed to fetch ranked leaderboard', { error: e });
    }
    return [];
  }
}

export const competitiveService = new CompetitiveService();

