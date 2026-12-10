import type {
  ArenaClientMessage,
  ArenaDirectoryItem,
  ArenaEmoteEvent,
  ArenaRoomMode,
  ArenaRoomSnapshot,
  ArenaServerMessage,
  ArenaSurgeEvent,
  ArenaSurgeKind,
} from '../types/realtimeArena';
import { fetchWithTimeout } from '../utils/resilience';

export type ArenaConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface ArenaClientSnapshot {
  connectionState: ArenaConnectionState;
  clientId: string;
  onlineCount: number;
  directory: ArenaDirectoryItem[];
  activeRoom: ArenaRoomSnapshot | null;
  recentEmotes: ArenaEmoteEvent[];
  recentSurges: ArenaSurgeEvent[];
  lastLeadChange: { leaderId: string; leaderName: string; score: number; at: number } | null;
  lastError: string | null;
}

const CLIENT_ID_KEY = 'zigame_arena_client_id_v1';

function getOrCreateClientId(): string {
  if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') {
    return `cli_${Math.random().toString(36).slice(2, 10)}`;
  }
  try {
    const existing = sessionStorage.getItem(CLIENT_ID_KEY);
    if (existing) return existing;
    const next = `cli_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    sessionStorage.setItem(CLIENT_ID_KEY, next);
    return next;
  } catch {
    return `cli_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function buildWebSocketUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/arena`;
}

class RealtimeArenaClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private pendingQueue: ArenaClientMessage[] = [];
  private listeners = new Set<(snap: ArenaClientSnapshot) => void>();
  private lastScoreSentAt = 0;
  private lastJoinedInfo: {
    code: string;
    playerName: string;
    playerAvatar: string;
    asSpectator?: boolean;
    accentHex?: string;
  } | null = null;

  private state: ArenaClientSnapshot = {
    connectionState: 'disconnected',
    clientId: getOrCreateClientId(),
    onlineCount: 1,
    directory: [],
    activeRoom: null,
    recentEmotes: [],
    recentSurges: [],
    lastLeadChange: null,
    lastError: null,
  };

  public getSnapshot(): ArenaClientSnapshot {
    return this.state;
  }

  public getClientId(): string {
    return this.state.clientId;
  }

  public subscribe(listener: (snap: ArenaClientSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    this.connect();
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = { ...this.state };
    this.state = snap;
    this.listeners.forEach((fn) => {
      try {
        fn(snap);
      } catch {}
    });
  }

  public async fetchDirectoryOnce(): Promise<ArenaDirectoryItem[]> {
    try {
      const res = await fetchWithTimeout('/api/multiplayer/arena/rooms', { timeoutMs: 4000 });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.rooms)) {
          this.state.directory = data.rooms;
          this.emit();
          return data.rooms;
        }
      }
    } catch {}
    return this.state.directory;
  }

  public connect(): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const url = buildWebSocketUrl();
    if (!url) return;

    this.state.connectionState = this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting';
    this.emit();

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.reconnectAttempts = 0;
        this.state.connectionState = 'connected';
        this.state.lastError = null;
        this.emit();

        this.sendRaw({ type: 'directory:subscribe' });

        // Rejoin active room idempotently after reconnect
        if (this.lastJoinedInfo) {
          this.sendRaw({
            type: 'room:join',
            clientId: this.state.clientId,
            code: this.lastJoinedInfo.code,
            playerName: this.lastJoinedInfo.playerName,
            playerAvatar: this.lastJoinedInfo.playerAvatar,
            asSpectator: this.lastJoinedInfo.asSpectator,
            accentHex: this.lastJoinedInfo.accentHex,
          });
        }

        // Flush queued messages
        while (this.pendingQueue.length > 0) {
          const queued = this.pendingQueue.shift();
          if (queued) this.sendRaw(queued);
        }
      };

      socket.onmessage = (event) => {
        let msg: ArenaServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ArenaServerMessage;
        } catch {
          return;
        }
        this.handleServerMessage(msg);
      };

      socket.onclose = () => {
        this.ws = null;
        if (this.listeners.size === 0) {
          this.state.connectionState = 'disconnected';
          return;
        }
        this.state.connectionState = 'reconnecting';
        this.emit();
        this.scheduleReconnect();
      };

      socket.onerror = () => {
        // Handled cleanly by onclose retry
      };
    } catch {
      this.state.connectionState = 'disconnected';
      this.emit();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    this.reconnectAttempts = Math.min(this.reconnectAttempts + 1, 6);
    const delayMs = Math.min(1200 * Math.pow(1.6, this.reconnectAttempts - 1), 10000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.listeners.size > 0) {
        this.connect();
      }
    }, delayMs);
  }

  private handleServerMessage(msg: ArenaServerMessage): void {
    switch (msg.type) {
      case 'directory:update':
        this.state.directory = msg.rooms;
        this.state.onlineCount = msg.onlineCount;
        this.emit();
        break;
      case 'room:state':
        this.state.activeRoom = msg.room;
        this.state.lastError = null;
        if (this.lastJoinedInfo) {
          this.lastJoinedInfo.code = msg.room.code;
        }
        this.emit();
        break;
      case 'room:emote': {
        const nextEmotes = [...this.state.recentEmotes, msg.emote].slice(-12);
        this.state.recentEmotes = nextEmotes;
        this.emit();
        break;
      }
      case 'room:lead_change':
        this.state.lastLeadChange = {
          leaderId: msg.leaderId,
          leaderName: msg.leaderName,
          score: msg.score,
          at: Date.now(),
        };
        this.emit();
        break;
      case 'room:surge_incoming': {
        if (!this.state.recentSurges.some((s) => s.id === msg.surge.id)) {
          this.state.recentSurges = [...this.state.recentSurges, msg.surge].slice(-8);
          this.emit();
        }
        break;
      }
      case 'room:closed':
        if (this.state.activeRoom?.code === msg.code) {
          this.state.activeRoom = null;
          this.lastJoinedInfo = null;
          this.state.lastError = msg.reason;
          this.emit();
        }
        break;
      case 'error':
        this.state.lastError = msg.message;
        this.emit();
        break;
    }
  }

  private sendRaw(msg: ArenaClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
        return;
      } catch {}
    }
    this.pendingQueue.push(msg);
    if (this.pendingQueue.length > 20) {
      this.pendingQueue.shift();
    }
    this.connect();
  }

  private nextEventId(): string {
    return `${this.state.clientId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  public createRoom(params: {
    mode: ArenaRoomMode;
    gameId: string;
    title?: string;
    isPublic?: boolean;
    playerName: string;
    playerAvatar: string;
    accentHex?: string;
  }): void {
    this.lastJoinedInfo = {
      code: '',
      playerName: params.playerName,
      playerAvatar: params.playerAvatar,
      asSpectator: false,
      accentHex: params.accentHex,
    };
    this.sendRaw({
      type: 'room:create',
      eventId: this.nextEventId(),
      clientId: this.state.clientId,
      ...params,
    });
  }

  public joinRoom(params: {
    code: string;
    playerName: string;
    playerAvatar: string;
    asSpectator?: boolean;
    accentHex?: string;
  }): void {
    const cleanCode = params.code.toUpperCase().trim();
    this.lastJoinedInfo = {
      code: cleanCode,
      playerName: params.playerName,
      playerAvatar: params.playerAvatar,
      asSpectator: params.asSpectator,
      accentHex: params.accentHex,
    };
    this.sendRaw({
      type: 'room:join',
      eventId: this.nextEventId(),
      clientId: this.state.clientId,
      code: cleanCode,
      playerName: params.playerName,
      playerAvatar: params.playerAvatar,
      asSpectator: params.asSpectator,
      accentHex: params.accentHex,
    });
  }

  public leaveRoom(): void {
    const code = this.state.activeRoom?.code;
    this.lastJoinedInfo = null;
    if (code) {
      this.sendRaw({
        type: 'room:leave',
        clientId: this.state.clientId,
        code,
      });
    }
    this.state.activeRoom = null;
    this.state.recentEmotes = [];
    this.state.recentSurges = [];
    this.emit();
  }

  public setReady(ready: boolean): void {
    const code = this.state.activeRoom?.code;
    if (!code) return;
    this.sendRaw({
      type: 'room:ready',
      clientId: this.state.clientId,
      code,
      ready,
    });
  }

  public selectGame(gameId: string): void {
    const code = this.state.activeRoom?.code;
    if (!code) return;
    this.sendRaw({
      type: 'room:select_game',
      clientId: this.state.clientId,
      code,
      gameId,
    });
  }

  public startMatch(): void {
    const code = this.state.activeRoom?.code;
    if (!code) return;
    this.sendRaw({
      type: 'room:start',
      clientId: this.state.clientId,
      code,
    });
  }

  public sendScoreUpdate(score: number, combo = 0, styleRank = 'D', finished = false): void {
    const code = this.state.activeRoom?.code;
    if (!code) return;
    const now = Date.now();
    if (!finished && now - this.lastScoreSentAt < 280) return;
    this.lastScoreSentAt = now;
    this.sendRaw({
      type: 'room:score_update',
      clientId: this.state.clientId,
      code,
      score,
      combo,
      styleRank,
      finished,
    });
  }

  public sendChat(text: string): void {
    const code = this.state.activeRoom?.code;
    if (!code || !text.trim()) return;
    this.sendRaw({
      type: 'room:chat',
      eventId: this.nextEventId(),
      clientId: this.state.clientId,
      code,
      text: text.trim().slice(0, 160),
    });
  }

  public sendEmote(emoji: string): void {
    const code = this.state.activeRoom?.code;
    if (!code) return;
    this.sendRaw({
      type: 'room:emote',
      eventId: this.nextEventId(),
      clientId: this.state.clientId,
      code,
      emoji,
    });
  }

  public sendArenaSurge(surgeKind: ArenaSurgeKind): void {
    const code = this.state.activeRoom?.code;
    if (!code) return;
    this.sendRaw({
      type: 'room:surge',
      eventId: this.nextEventId(),
      clientId: this.state.clientId,
      code,
      surgeKind,
    });
  }

  public voteRematch(): void {
    const code = this.state.activeRoom?.code;
    if (!code) return;
    this.sendRaw({
      type: 'room:rematch_vote',
      clientId: this.state.clientId,
      code,
    });
  }

  public clearError(): void {
    this.state.lastError = null;
    this.emit();
  }
}

export const realtimeArenaClient = new RealtimeArenaClient();
