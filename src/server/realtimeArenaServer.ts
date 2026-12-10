import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ArenaChatMessage,
  ArenaClientMessage,
  ArenaDirectoryItem,
  ArenaEmoteEvent,
  ArenaParticipant,
  ArenaRoomMode,
  ArenaRoomSnapshot,
  ArenaServerMessage,
  ArenaSurgeEvent,
  ArenaSurgeKind,
} from '../types/realtimeArena';
import { serverLogger } from './logger';

const SURGE_COOLDOWN_MS = 5000;
const ALLOWED_SURGES = new Set<ArenaSurgeKind>(['emp', 'speed', 'fog']);

const ROOM_TTL_MS = 1000 * 60 * 45;
const MAX_ROOMS = 250;
const MAX_CHAT_HISTORY = 40;
const MAX_TELEMETRY_POINTS = 32;
const MAX_SPECTATORS_PER_ROOM = 24;
const ALLOWED_EMOTES = new Set(['🔥', '⚡', '🏆', '👏', '😮', '💀', '🚀', '💎', 'GG', 'NICE']);

function sanitizeText(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, maxLen) : fallback;
}

function generateArenaCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export class RealtimeArenaManager {
  private rooms = new Map<string, ArenaRoomSnapshot>();
  private processedEvents = new Set<string>();
  private countdownTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private surgeCooldowns = new Map<string, number>();

  public pruneExpired(now = Date.now()): void {
    for (const [code, room] of this.rooms.entries()) {
      const everyoneDisconnected =
        room.participants.every((p) => !p.connected) && room.spectators.length === 0;
      const ttl = everyoneDisconnected ? 1000 * 60 * 5 : ROOM_TTL_MS;
      if (now - room.updatedAt > ttl) {
        this.clearCountdown(code);
        this.rooms.delete(code);
      }
    }
    if (this.rooms.size > MAX_ROOMS) {
      const excess = this.rooms.size - MAX_ROOMS;
      let removed = 0;
      for (const key of this.rooms.keys()) {
        this.clearCountdown(key);
        this.rooms.delete(key);
        removed++;
        if (removed >= excess) break;
      }
    }
    if (this.processedEvents.size > 4000) {
      this.processedEvents.clear();
    }
  }

  private clearCountdown(code: string): void {
    const t = this.countdownTimers.get(code);
    if (t) {
      clearTimeout(t);
      this.countdownTimers.delete(code);
    }
  }

  public isDuplicateEvent(eventId?: string): boolean {
    if (!eventId || typeof eventId !== 'string') return false;
    const key = eventId.slice(0, 96);
    if (this.processedEvents.has(key)) return true;
    this.processedEvents.add(key);
    return false;
  }

  public getRoom(code: string): ArenaRoomSnapshot | null {
    const clean = String(code || '').toUpperCase().trim();
    return this.rooms.get(clean) || null;
  }

  public getPublicDirectory(): ArenaDirectoryItem[] {
    this.pruneExpired();
    const list: ArenaDirectoryItem[] = [];
    for (const room of this.rooms.values()) {
      if (!room.isPublic) continue;
      const host = room.participants.find((p) => p.role === 'host') || room.participants[0];
      const topScore = room.participants.reduce((acc, p) => Math.max(acc, p.score), 0);
      list.push({
        code: room.code,
        title: room.title,
        mode: room.mode,
        gameId: room.gameId,
        status: room.status,
        playerCount: room.participants.length,
        maxPlayers: room.maxPlayers,
        spectatorCount: room.spectators.length,
        hostName: host?.name || 'Host',
        hostAvatar: host?.avatar || '👾',
        topScore,
        updatedAt: room.updatedAt,
      });
    }
    list.sort((a, b) => {
      const activeRank = (s: string) => (s === 'active' ? 0 : s === 'waiting' ? 1 : 2);
      const diff = activeRank(a.status) - activeRank(b.status);
      return diff !== 0 ? diff : b.updatedAt - a.updatedAt;
    });
    return list.slice(0, 30);
  }

  public createRoom(params: {
    clientId: string;
    mode: ArenaRoomMode;
    gameId: string;
    title?: string;
    isPublic?: boolean;
    playerName: string;
    playerAvatar: string;
    accentHex?: string;
  }): ArenaRoomSnapshot {
    this.pruneExpired();
    let code = generateArenaCode();
    while (this.rooms.has(code)) {
      code = generateArenaCode();
    }
    const mode: ArenaRoomMode = params.mode === 'party' ? 'party' : 'duel';
    const maxPlayers = mode === 'party' ? 6 : 2;
    const now = Date.now();
    const hostName = sanitizeText(params.playerName, 24, 'Player 1');
    const hostAvatar = sanitizeText(params.playerAvatar, 8, '👾');
    const gameId = sanitizeText(params.gameId, 48, 'snake');
    const defaultTitle =
      mode === 'party' ? `Party ${hostName}` : `Duel 1v1 ${hostName}`;

    const room: ArenaRoomSnapshot = {
      code,
      title: sanitizeText(params.title, 40, defaultTitle),
      mode,
      gameId,
      status: 'waiting',
      isPublic: params.isPublic !== false,
      maxPlayers,
      createdAt: now,
      updatedAt: now,
      participants: [
        {
          clientId: sanitizeText(params.clientId, 64, 'host'),
          name: hostName,
          avatar: hostAvatar,
          role: 'host',
          ready: true,
          score: 0,
          combo: 0,
          styleRank: 'D',
          finished: false,
          connected: true,
          accentHex: sanitizeText(params.accentHex, 16, '#06b6d4'),
        },
      ],
      spectators: [],
      spectatorCount: 0,
      chatLog: [
        {
          id: `sys_${now}`,
          senderId: 'system',
          senderName: 'Arena System',
          senderAvatar: '⚡',
          isSpectator: false,
          text: `${hostName} membuka ${mode === 'party' ? 'Party Room' : 'Duel 1v1'} (${code}).`,
          timestamp: now,
        },
      ],
      telemetry: [],
      rematchVotes: [],
      leaderId: null,
    };

    this.rooms.set(code, room);
    return room;
  }

  public joinRoom(params: {
    code: string;
    clientId: string;
    playerName: string;
    playerAvatar: string;
    asSpectator?: boolean;
    accentHex?: string;
  }): { room?: ArenaRoomSnapshot; error?: string } {
    const cleanCode = String(params.code || '').toUpperCase().trim();
    const room = this.rooms.get(cleanCode);
    if (!room) {
      return { error: 'Kode room tidak ditemukan atau sesi sudah selesai.' };
    }
    const clientId = sanitizeText(params.clientId, 64, `guest_${Date.now()}`);
    const name = sanitizeText(params.playerName, 24, 'Challenger');
    const avatar = sanitizeText(params.playerAvatar, 8, '🚀');
    const now = Date.now();

    // Reconnect existing participant idempotently
    const existingParticipant = room.participants.find((p) => p.clientId === clientId);
    if (existingParticipant) {
      existingParticipant.connected = true;
      existingParticipant.name = name;
      existingParticipant.avatar = avatar;
      room.updatedAt = now;
      return { room };
    }

    const wantsSpectator =
      Boolean(params.asSpectator) ||
      room.status !== 'waiting' ||
      room.participants.length >= room.maxPlayers;

    if (wantsSpectator) {
      const existingSpec = room.spectators.find((s) => s.clientId === clientId);
      if (!existingSpec) {
        if (room.spectators.length >= MAX_SPECTATORS_PER_ROOM) {
          return { error: 'Kapasitas penonton di room ini sudah penuh.' };
        }
        room.spectators.push({ clientId, name, avatar, joinedAt: now });
      }
      room.spectatorCount = room.spectators.length;
      room.updatedAt = now;
      return { room };
    }

    const participant: ArenaParticipant = {
      clientId,
      name,
      avatar,
      role: 'player',
      ready: false,
      score: 0,
      combo: 0,
      styleRank: 'D',
      finished: false,
      connected: true,
      accentHex: sanitizeText(params.accentHex, 16, '#6366f1'),
    };
    room.participants.push(participant);
    room.chatLog.push({
      id: `join_${now}_${clientId.slice(-4)}`,
      senderId: 'system',
      senderName: 'Arena System',
      senderAvatar: '⚡',
      isSpectator: false,
      text: `${name} bergabung ke lobi.`,
      timestamp: now,
    });
    if (room.chatLog.length > MAX_CHAT_HISTORY) {
      room.chatLog = room.chatLog.slice(-MAX_CHAT_HISTORY);
    }
    room.updatedAt = now;
    return { room };
  }

  public leaveRoom(code: string, clientId: string): ArenaRoomSnapshot | null {
    const cleanCode = String(code || '').toUpperCase().trim();
    const room = this.rooms.get(cleanCode);
    if (!room) return null;

    const specIdx = room.spectators.findIndex((s) => s.clientId === clientId);
    if (specIdx >= 0) {
      room.spectators.splice(specIdx, 1);
      room.spectatorCount = room.spectators.length;
      room.updatedAt = Date.now();
      return room;
    }

    const pIdx = room.participants.findIndex((p) => p.clientId === clientId);
    if (pIdx >= 0) {
      const leaving = room.participants[pIdx];
      if (room.status === 'waiting') {
        room.participants.splice(pIdx, 1);
        if (leaving.role === 'host' && room.participants.length > 0) {
          room.participants[0].role = 'host';
          room.participants[0].ready = true;
        }
      } else {
        leaving.connected = false;
      }
      room.updatedAt = Date.now();
      if (room.participants.length === 0 && room.spectators.length === 0) {
        this.clearCountdown(cleanCode);
        this.rooms.delete(cleanCode);
        return null;
      }
      return room;
    }
    return room;
  }

  public setReady(code: string, clientId: string, ready: boolean): ArenaRoomSnapshot | null {
    const room = this.getRoom(code);
    if (!room || room.status !== 'waiting') return null;
    const participant = room.participants.find((p) => p.clientId === clientId);
    if (!participant) return null;
    participant.ready = Boolean(ready);
    room.updatedAt = Date.now();
    return room;
  }

  public selectGame(code: string, clientId: string, gameId: string): ArenaRoomSnapshot | null {
    const room = this.getRoom(code);
    if (!room || room.status !== 'waiting') return null;
    const participant = room.participants.find((p) => p.clientId === clientId);
    if (!participant || participant.role !== 'host') return null;
    room.gameId = sanitizeText(gameId, 48, room.gameId);
    room.updatedAt = Date.now();
    return room;
  }

  public startMatch(
    code: string,
    clientId: string,
    onCountdownComplete?: (room: ArenaRoomSnapshot) => void
  ): { room?: ArenaRoomSnapshot; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { error: 'Room tidak ditemukan.' };
    const host = room.participants.find((p) => p.clientId === clientId);
    if (!host || host.role !== 'host') {
      return { error: 'Hanya host yang dapat memulai pertandingan.' };
    }
    if (room.status === 'active' || room.status === 'countdown') {
      return { room };
    }

    const now = Date.now();
    room.status = 'countdown';
    room.countdownEndsAt = now + 3000;
    room.rematchVotes = [];
    room.telemetry = [];
    room.leaderId = null;
    room.participants.forEach((p) => {
      p.score = 0;
      p.combo = 0;
      p.styleRank = 'D';
      p.finished = false;
    });
    room.updatedAt = now;

    this.clearCountdown(room.code);
    const timer = setTimeout(() => {
      const liveRoom = this.rooms.get(room.code);
      if (liveRoom && liveRoom.status === 'countdown') {
        liveRoom.status = 'active';
        liveRoom.startedAt = Date.now();
        liveRoom.updatedAt = Date.now();
        onCountdownComplete?.(liveRoom);
      }
      this.countdownTimers.delete(room.code);
    }, 3000);
    this.countdownTimers.set(room.code, timer);

    return { room };
  }

  public updateScore(params: {
    code: string;
    clientId: string;
    score: number;
    combo?: number;
    styleRank?: string;
    finished?: boolean;
  }): {
    room: ArenaRoomSnapshot | null;
    leadChanged?: { leaderId: string; leaderName: string; score: number };
  } {
    const room = this.getRoom(params.code);
    if (!room) return { room: null };
    const participant = room.participants.find((p) => p.clientId === params.clientId);
    if (!participant) return { room };

    const safeScore = Number.isFinite(params.score)
      ? Math.max(0, Math.min(99_999_999, Math.floor(params.score)))
      : participant.score;
    participant.score = Math.max(participant.score, safeScore);
    if (typeof params.combo === 'number' && Number.isFinite(params.combo)) {
      participant.combo = Math.max(0, Math.min(9999, Math.floor(params.combo)));
    }
    if (typeof params.styleRank === 'string') {
      participant.styleRank = sanitizeText(params.styleRank, 6, participant.styleRank);
    }
    if (params.finished) {
      participant.finished = true;
    }

    if (room.status === 'waiting' || room.status === 'countdown') {
      room.status = 'active';
      room.startedAt = room.startedAt || Date.now();
    }

    // Track leader changes
    let top: ArenaParticipant | null = null;
    for (const p of room.participants) {
      if (!top || p.score > top.score) {
        top = p;
      }
    }

    let leadChanged: { leaderId: string; leaderName: string; score: number } | undefined;
    if (top && top.score > 0 && room.leaderId !== top.clientId) {
      if (room.leaderId !== null) {
        leadChanged = { leaderId: top.clientId, leaderName: top.name, score: top.score };
      }
      room.leaderId = top.clientId;
    }

    // Append telemetry snapshot at most once per 900ms
    const now = Date.now();
    const lastPt = room.telemetry[room.telemetry.length - 1];
    if (!lastPt || now - lastPt.t >= 900 || params.finished) {
      const scores: Record<string, number> = {};
      room.participants.forEach((p) => {
        scores[p.clientId] = p.score;
      });
      room.telemetry.push({ t: now, scores });
      if (room.telemetry.length > MAX_TELEMETRY_POINTS) {
        room.telemetry = room.telemetry.slice(-MAX_TELEMETRY_POINTS);
      }
    }

    if (room.participants.length > 0 && room.participants.every((p) => p.finished || !p.connected)) {
      room.status = 'finished';
    }

    room.updatedAt = now;
    return { room, leadChanged };
  }

  public addChatMessage(code: string, clientId: string, text: string): ArenaRoomSnapshot | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const cleanText = sanitizeText(text, 160, '');
    if (!cleanText) return null;

    const participant = room.participants.find((p) => p.clientId === clientId);
    const spectator = room.spectators.find((s) => s.clientId === clientId);
    if (!participant && !spectator) return null;

    const now = Date.now();
    const msg: ArenaChatMessage = {
      id: `chat_${now}_${crypto.randomBytes(3).toString('hex')}`,
      senderId: clientId,
      senderName: participant?.name || spectator?.name || 'Guest',
      senderAvatar: participant?.avatar || spectator?.avatar || '👀',
      isSpectator: !participant,
      text: cleanText,
      timestamp: now,
    };
    room.chatLog.push(msg);
    if (room.chatLog.length > MAX_CHAT_HISTORY) {
      room.chatLog = room.chatLog.slice(-MAX_CHAT_HISTORY);
    }
    room.updatedAt = now;
    return room;
  }

  public createEmote(code: string, clientId: string, emoji: string): ArenaEmoteEvent | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const cleanEmoji = String(emoji || '').trim();
    if (!ALLOWED_EMOTES.has(cleanEmoji)) return null;

    const participant = room.participants.find((p) => p.clientId === clientId);
    const spectator = room.spectators.find((s) => s.clientId === clientId);
    if (!participant && !spectator) return null;

    room.updatedAt = Date.now();
    return {
      id: `emo_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      senderName: participant?.name || spectator?.name || 'Spectator',
      emoji: cleanEmoji,
      isSpectator: !participant,
      timestamp: Date.now(),
    };
  }

  public voteRematch(code: string, clientId: string): ArenaRoomSnapshot | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const participant = room.participants.find((p) => p.clientId === clientId);
    if (!participant) return null;
    if (!room.rematchVotes.includes(clientId)) {
      room.rematchVotes.push(clientId);
    }
    const connectedCount = room.participants.filter((p) => p.connected).length;
    if (connectedCount > 0 && room.rematchVotes.length >= connectedCount) {
      room.status = 'waiting';
      room.rematchVotes = [];
      room.participants.forEach((p) => {
        p.score = 0;
        p.combo = 0;
        p.styleRank = 'D';
        p.finished = false;
        p.ready = p.role === 'host';
      });
    }
    room.updatedAt = Date.now();
    return room;
  }

  public createSurge(
    code: string,
    clientId: string,
    surgeKind: ArenaSurgeKind,
    now = Date.now()
  ): { surge?: ArenaSurgeEvent; error?: string } {
    const cleanCode = String(code || '').toUpperCase().trim();
    const room = this.rooms.get(cleanCode);
    if (!room) return { error: 'Room tidak ditemukan.' };

    const participant = room.participants.find((p) => p.clientId === clientId && p.connected);
    if (!participant) return { error: 'Hanya pemain aktif yang dapat mengirim Arena Surge.' };

    if (!ALLOWED_SURGES.has(surgeKind)) {
      return { error: 'Jenis Arena Surge tidak valid.' };
    }

    const cooldownKey = `${cleanCode}:${clientId}`;
    const lastAt = this.surgeCooldowns.get(cooldownKey) ?? 0;
    if (now - lastAt < SURGE_COOLDOWN_MS) {
      return { error: 'Arena Surge sedang mengisi ulang.' };
    }
    this.surgeCooldowns.set(cooldownKey, now);
    if (this.surgeCooldowns.size > 1000) {
      this.surgeCooldowns.clear();
    }

    room.updatedAt = now;
    return {
      surge: {
        id: `srg_${now}_${crypto.randomBytes(3).toString('hex')}`,
        senderId: participant.clientId,
        senderName: participant.name,
        senderAvatar: participant.avatar,
        surgeKind,
        intensity: Math.min(2.0, 1.0 + Math.floor(participant.combo / 5) * 0.2),
        timestamp: now,
      },
    };
  }
}

export const arenaManager = new RealtimeArenaManager();

interface TrackedSocket {
  ws: WebSocket;
  clientId: string | null;
  roomCode: string | null;
  subscribedDirectory: boolean;
  isAlive: boolean;
}

export function attachArenaWebSocketServer(httpServer: http.Server): WebSocketServer {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/arena',
    maxPayload: 32 * 1024,
  });

  const clients = new Set<TrackedSocket>();

  const sendJson = (ws: WebSocket, msg: ArenaServerMessage) => {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(msg));
      } catch {}
    }
  };

  const broadcastDirectory = () => {
    const payload: ArenaServerMessage = {
      type: 'directory:update',
      rooms: arenaManager.getPublicDirectory(),
      onlineCount: Math.max(1, clients.size),
    };
    const serialized = JSON.stringify(payload);
    clients.forEach((c) => {
      if (c.subscribedDirectory && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(serialized);
        } catch {}
      }
    });
  };

  const broadcastRoom = (room: ArenaRoomSnapshot) => {
    const serialized = JSON.stringify({ type: 'room:state', room } satisfies ArenaServerMessage);
    clients.forEach((c) => {
      if (c.roomCode === room.code && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(serialized);
        } catch {}
      }
    });
  };

  const broadcastToRoom = (code: string, msg: ArenaServerMessage) => {
    const serialized = JSON.stringify(msg);
    clients.forEach((c) => {
      if (c.roomCode === code && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(serialized);
        } catch {}
      }
    });
  };

  wss.on('connection', (ws) => {
    const tracked: TrackedSocket = {
      ws,
      clientId: null,
      roomCode: null,
      subscribedDirectory: true,
      isAlive: true,
    };
    clients.add(tracked);

    ws.on('pong', () => {
      tracked.isAlive = true;
    });

    sendJson(ws, { type: 'welcome', serverTime: Date.now() });
    sendJson(ws, {
      type: 'directory:update',
      rooms: arenaManager.getPublicDirectory(),
      onlineCount: Math.max(1, clients.size),
    });

    ws.on('message', (raw) => {
      let msg: ArenaClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ArenaClientMessage;
      } catch {
        sendJson(ws, { type: 'error', code: 'BAD_JSON', message: 'Format pesan tidak valid.' });
        return;
      }

      if ('eventId' in msg && arenaManager.isDuplicateEvent(msg.eventId)) {
        return;
      }

      switch (msg.type) {
        case 'directory:subscribe': {
          tracked.subscribedDirectory = true;
          sendJson(ws, {
            type: 'directory:update',
            rooms: arenaManager.getPublicDirectory(),
            onlineCount: Math.max(1, clients.size),
          });
          break;
        }

        case 'room:create': {
          if (tracked.roomCode && tracked.clientId) {
            const prev = arenaManager.leaveRoom(tracked.roomCode, tracked.clientId);
            if (prev) broadcastRoom(prev);
          }
          tracked.clientId = msg.clientId;
          const room = arenaManager.createRoom(msg);
          tracked.roomCode = room.code;
          broadcastRoom(room);
          broadcastDirectory();
          break;
        }

        case 'room:join': {
          const targetCode = String(msg.code || '').toUpperCase().trim();
          if (tracked.roomCode && tracked.roomCode !== targetCode && tracked.clientId) {
            const prev = arenaManager.leaveRoom(tracked.roomCode, tracked.clientId);
            if (prev) broadcastRoom(prev);
          }
          tracked.clientId = msg.clientId;
          const result = arenaManager.joinRoom(msg);
          if (result.error || !result.room) {
            sendJson(ws, {
              type: 'error',
              code: 'JOIN_FAILED',
              message: result.error || 'Gagal bergabung ke room.',
            });
            return;
          }
          tracked.roomCode = result.room.code;
          broadcastRoom(result.room);
          broadcastDirectory();
          break;
        }

        case 'room:leave': {
          const updated = arenaManager.leaveRoom(msg.code, msg.clientId);
          tracked.roomCode = null;
          if (updated) broadcastRoom(updated);
          broadcastDirectory();
          break;
        }

        case 'room:ready': {
          const updated = arenaManager.setReady(msg.code, msg.clientId, msg.ready);
          if (updated) broadcastRoom(updated);
          break;
        }

        case 'room:select_game': {
          const updated = arenaManager.selectGame(msg.code, msg.clientId, msg.gameId);
          if (updated) {
            broadcastRoom(updated);
            broadcastDirectory();
          }
          break;
        }

        case 'room:start': {
          const result = arenaManager.startMatch(msg.code, msg.clientId, (activeRoom) => {
            broadcastRoom(activeRoom);
            broadcastDirectory();
          });
          if (result.error || !result.room) {
            sendJson(ws, {
              type: 'error',
              code: 'START_FAILED',
              message: result.error || 'Gagal memulai pertandingan.',
            });
            return;
          }
          broadcastRoom(result.room);
          broadcastDirectory();
          break;
        }

        case 'room:score_update': {
          const { room, leadChanged } = arenaManager.updateScore(msg);
          if (room) {
            broadcastRoom(room);
            if (leadChanged) {
              broadcastToRoom(room.code, {
                type: 'room:lead_change',
                code: room.code,
                leaderId: leadChanged.leaderId,
                leaderName: leadChanged.leaderName,
                score: leadChanged.score,
              });
            }
          }
          break;
        }

        case 'room:chat': {
          const updated = arenaManager.addChatMessage(msg.code, msg.clientId, msg.text);
          if (updated) broadcastRoom(updated);
          break;
        }

        case 'room:emote': {
          const emote = arenaManager.createEmote(msg.code, msg.clientId, msg.emoji);
          if (emote) {
            broadcastToRoom(String(msg.code || '').toUpperCase().trim(), {
              type: 'room:emote',
              code: String(msg.code || '').toUpperCase().trim(),
              emote,
            });
          }
          break;
        }

        case 'room:rematch_vote': {
          const updated = arenaManager.voteRematch(msg.code, msg.clientId);
          if (updated) {
            broadcastRoom(updated);
            broadcastDirectory();
          }
          break;
        }

        case 'room:surge': {
          const res = arenaManager.createSurge(msg.code, msg.clientId, msg.surgeKind);
          if (res.surge) {
            const cleanCode = String(msg.code || '').toUpperCase().trim();
            broadcastToRoom(cleanCode, {
              type: 'room:surge_incoming',
              code: cleanCode,
              surge: res.surge,
            });
          }
          break;
        }
      }
    });

    ws.on('close', () => {
      clients.delete(tracked);
      if (tracked.roomCode && tracked.clientId) {
        const updated = arenaManager.leaveRoom(tracked.roomCode, tracked.clientId);
        if (updated) broadcastRoom(updated);
      }
      broadcastDirectory();
    });
  });

  const heartbeat = setInterval(() => {
    clients.forEach((c) => {
      if (!c.isAlive) {
        try {
          c.ws.terminate();
        } catch {}
        clients.delete(c);
        return;
      }
      c.isAlive = false;
      try {
        c.ws.ping();
      } catch {}
    });
    arenaManager.pruneExpired();
  }, 25000);
  heartbeat.unref?.();

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  serverLogger.info('WS_ARENA_READY', 'Real-time WebSocket Arena Server attached at /ws/arena');
  return wss;
}
