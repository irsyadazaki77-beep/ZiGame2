import { describe, expect, it, beforeEach } from 'vitest';
import { RealtimeArenaManager } from '../../server/realtimeArenaServer';
import {
  DEFAULT_LOADOUT_3D,
  getActiveLoadout3D,
  isHangarItemUnlocked,
  persistHangarLoadout,
  unlockHangarItem,
} from '../../services/hangarLoadoutService';
import { ugcLevelService, UgcTileType } from '../../services/ugcLevelService';
import { audioController } from '../../sdk/audioController';
import type { PlayerProfile } from '../../types';

describe('ZIGAME 4.0 Core Systems', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  describe('RealtimeArenaManager (WebSocket Server-Authoritative Engine)', () => {
    it('supports 1v1 Duel & Party Room creation, joining, spectators, score lead changes, chat, and rematch', () => {
      const manager = new RealtimeArenaManager();
      const created = manager.createRoom({
        clientId: 'p1',
        mode: 'party',
        gameId: 'brick-breaker',
        title: 'Mabar Neon Party',
        isPublic: true,
        playerName: 'Zaki',
        playerAvatar: '⚡',
      });

      expect(created.code).toHaveLength(6);
      expect(created.maxPlayers).toBe(6);
      expect(created.participants).toHaveLength(1);
      expect(manager.getPublicDirectory()).toHaveLength(1);

      // Player 2 joins as participant
      const join2 = manager.joinRoom({
        code: created.code,
        clientId: 'p2',
        playerName: 'RivalX',
        playerAvatar: '🚀',
      });
      expect(join2.room?.participants).toHaveLength(2);

      // Spectator joins
      const spec = manager.joinRoom({
        code: created.code,
        clientId: 'spec1',
        playerName: 'Watcher',
        playerAvatar: '👀',
        asSpectator: true,
      });
      expect(spec.room?.spectatorCount).toBe(1);

      // Start match & test score updates + lead change detection
      const started = manager.startMatch(created.code, 'p1');
      expect(started.room?.status).toBe('countdown');

      const upd1 = manager.updateScore({
        code: created.code,
        clientId: 'p1',
        score: 420,
        combo: 4,
        styleRank: 'A',
      });
      expect(upd1.room?.leaderId).toBe('p1');

      const upd2 = manager.updateScore({
        code: created.code,
        clientId: 'p2',
        score: 880,
        combo: 9,
        styleRank: 'S',
      });
      expect(upd2.leadChanged?.leaderId).toBe('p2');
      expect(upd2.room?.leaderId).toBe('p2');

      // Spectator chat message
      const initialChatLen = upd2.room?.chatLog.length || 0;
      const chat1 = manager.addChatMessage(created.code, 'spec1', 'Gokil banget!');
      expect(chat1?.chatLog.length).toBe(initialChatLen + 1);

      // Finish both players & verify rematch reset
      manager.updateScore({ code: created.code, clientId: 'p1', score: 900, finished: true });
      const fin = manager.updateScore({ code: created.code, clientId: 'p2', score: 950, finished: true });
      expect(fin.room?.status).toBe('finished');

      manager.voteRematch(created.code, 'p1');
      const rematched = manager.voteRematch(created.code, 'p2');
      expect(rematched?.status).toBe('waiting');
      expect(rematched?.participants.every((p) => p.score === 0)).toBe(true);
    });
  });

  describe('Hangar 3D Customization Service', () => {
    it('loads default 3D loadout, unlocks premium chassis with coins, and persists loadout', () => {
      let profile: PlayerProfile = {
        name: 'Commander',
        avatar: '⚡',
        colorTheme: '#6366f1',
        coins: 500,
        xp: 0,
        level: 1,
        streak: 1,
        lastPlayDate: '2026-12-08',
        unlockedVfx: [],
      };

      const initial = getActiveLoadout3D(profile);
      expect(initial).toEqual(DEFAULT_LOADOUT_3D);
      expect(isHangarItemUnlocked('hangar_chassis_interceptor', profile)).toBe(true);
      expect(isHangarItemUnlocked('hangar_chassis_hypercar', profile)).toBe(false);

      const unlockRes = unlockHangarItem('hangar_chassis_hypercar', 250, profile, (updater) => {
        profile = typeof updater === 'function' ? updater(profile) : { ...profile, ...updater };
      });
      expect(unlockRes.success).toBe(true);
      expect(profile.coins).toBe(250);
      expect(isHangarItemUnlocked('hangar_chassis_hypercar', profile)).toBe(true);

      persistHangarLoadout(
        {
          ...DEFAULT_LOADOUT_3D,
          chassisId: 'hypercar',
          primaryHex: '#1d4ed8',
          accentHex: '#38bdf8',
        },
        (updater) => {
          profile = typeof updater === 'function' ? updater(profile) : { ...profile, ...updater };
        }
      );

      expect(profile.loadout3D?.chassisId).toBe('hypercar');
      expect(getActiveLoadout3D(profile).primaryHex).toBe('#1d4ed8');
    });
  });

  describe('UGC 3D Arena Editor Service', () => {
    it('validates BFS solvability (including Jump Pad leap) and round-trips ZGLVL share codes', () => {
      const tiles: UgcTileType[] = Array(64).fill(0);
      tiles[0] = 6; // Start
      tiles[1] = 5; // Jump Pad (leaps over hazard at index 2!)
      tiles[2] = 3; // Laser Hazard
      tiles[3] = 4; // Goal Portal
      tiles[8] = 1; // Wall blocking row 1
      tiles[9] = 1;

      const validation = ugcLevelService.validateArena3D({ gridSize: 8, tiles });
      expect(validation.valid).toBe(true);
      expect(validation.reachableGoal).toBe(true);

      const code = ugcLevelService.encodeLevelCode({
        title: 'Jump Test 3D',
        author: 'Zaki',
        gameId: 'maze-runner',
        theme: 'void-obsidian',
        gridSize: 8,
        tiles,
        heights: tiles.map((t) => (t === 1 ? 3 : 1)),
      });
      expect(code.startsWith('ZGLVL-')).toBe(true);

      const decoded = ugcLevelService.decodeLevelCode(code);
      expect(decoded).not.toBeNull();
      expect(decoded?.title).toBe('Jump Test 3D');
      expect(decoded?.theme).toBe('void-obsidian');
      expect(decoded?.tiles[1]).toBe(5);
      expect(decoded?.heights?.[8]).toBe(3);
    });
  });

  describe('Dynamic Audio Controller (4-Stem & Announcer)', () => {
    it('tracks active adaptive BGM stems and persists announcer toggle', () => {
      expect(audioController.getActiveBgmStemCount()).toBe(0);

      audioController.setBgmIntensity('normal');
      audioController.setBgmIntensity('high');
      audioController.setBgmIntensity('critical');

      audioController.setAnnouncerEnabled(false);
      expect(audioController.isAnnouncerEnabled()).toBe(false);
      audioController.setAnnouncerEnabled(true);
      expect(audioController.isAnnouncerEnabled()).toBe(true);
    });
  });
});
