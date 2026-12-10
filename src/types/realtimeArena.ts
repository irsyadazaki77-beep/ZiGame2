export type ArenaRoomMode = 'duel' | 'party';
export type ArenaRoomStatus = 'waiting' | 'countdown' | 'active' | 'finished';

export interface ArenaParticipant {
  clientId: string;
  name: string;
  avatar: string;
  role: 'host' | 'player';
  ready: boolean;
  score: number;
  combo: number;
  styleRank: string;
  finished: boolean;
  connected: boolean;
  accentHex?: string;
}

export interface ArenaSpectator {
  clientId: string;
  name: string;
  avatar: string;
  joinedAt: number;
}

export interface ArenaChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  isSpectator: boolean;
  text: string;
  timestamp: number;
}

export interface ArenaEmoteEvent {
  id: string;
  senderName: string;
  emoji: string;
  isSpectator: boolean;
  timestamp: number;
}

export type ArenaSurgeKind = 'emp' | 'speed' | 'fog';

export interface ArenaSurgeEvent {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  surgeKind: ArenaSurgeKind;
  intensity: number;
  timestamp: number;
}

export interface ArenaTelemetryPoint {
  t: number;
  scores: Record<string, number>;
}

export interface ArenaRoomSnapshot {
  code: string;
  title: string;
  mode: ArenaRoomMode;
  gameId: string;
  status: ArenaRoomStatus;
  isPublic: boolean;
  maxPlayers: number;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  countdownEndsAt?: number;
  participants: ArenaParticipant[];
  spectators: ArenaSpectator[];
  spectatorCount: number;
  chatLog: ArenaChatMessage[];
  telemetry: ArenaTelemetryPoint[];
  rematchVotes: string[];
  leaderId: string | null;
}

export interface ArenaDirectoryItem {
  code: string;
  title: string;
  mode: ArenaRoomMode;
  gameId: string;
  status: ArenaRoomStatus;
  playerCount: number;
  maxPlayers: number;
  spectatorCount: number;
  hostName: string;
  hostAvatar: string;
  topScore: number;
  updatedAt: number;
}

export type ArenaClientMessage =
  | {
      type: 'room:create';
      eventId?: string;
      clientId: string;
      mode: ArenaRoomMode;
      gameId: string;
      title?: string;
      isPublic?: boolean;
      playerName: string;
      playerAvatar: string;
      accentHex?: string;
    }
  | {
      type: 'room:join';
      eventId?: string;
      clientId: string;
      code: string;
      asSpectator?: boolean;
      playerName: string;
      playerAvatar: string;
      accentHex?: string;
    }
  | {
      type: 'room:leave';
      clientId: string;
      code: string;
    }
  | {
      type: 'room:ready';
      clientId: string;
      code: string;
      ready: boolean;
    }
  | {
      type: 'room:select_game';
      clientId: string;
      code: string;
      gameId: string;
    }
  | {
      type: 'room:start';
      clientId: string;
      code: string;
    }
  | {
      type: 'room:score_update';
      clientId: string;
      code: string;
      score: number;
      combo?: number;
      styleRank?: string;
      finished?: boolean;
    }
  | {
      type: 'room:chat';
      eventId?: string;
      clientId: string;
      code: string;
      text: string;
    }
  | {
      type: 'room:emote';
      eventId?: string;
      clientId: string;
      code: string;
      emoji: string;
    }
  | {
      type: 'room:rematch_vote';
      clientId: string;
      code: string;
    }
  | {
      type: 'room:surge';
      eventId?: string;
      clientId: string;
      code: string;
      surgeKind: ArenaSurgeKind;
    }
  | {
      type: 'directory:subscribe';
    };

export type ArenaServerMessage =
  | {
      type: 'welcome';
      serverTime: number;
    }
  | {
      type: 'directory:update';
      rooms: ArenaDirectoryItem[];
      onlineCount: number;
    }
  | {
      type: 'room:state';
      room: ArenaRoomSnapshot;
    }
  | {
      type: 'room:emote';
      code: string;
      emote: ArenaEmoteEvent;
    }
  | {
      type: 'room:lead_change';
      code: string;
      leaderId: string;
      leaderName: string;
      score: number;
    }
  | {
      type: 'room:surge_incoming';
      code: string;
      surge: ArenaSurgeEvent;
    }
  | {
      type: 'room:closed';
      code: string;
      reason: string;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };
