import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Copy,
  Check,
  Crown,
  Eye,
  Gamepad2,
  LogOut,
  Play,
  Radio,
  RefreshCw,
  Send,
  Swords,
  Users,
  Wifi,
  WifiOff,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { GameStats, PlayerProfile } from '../types';
import { ArenaRoomMode, ArenaRoomSnapshot } from '../types/realtimeArena';
import { ArenaClientSnapshot, realtimeArenaClient } from '../services/realtimeArenaClient';
import { getSkillTreeLevels, getTotalSkillPower } from '../services/hangarSkillTreeService';
import { audioController } from '../sdk/audioController';
import { haptics } from '../utils/haptics';
import { useToast } from '../utils/ToastContext';

interface ArenaPageProps {
  games: GameStats[];
  profile: PlayerProfile;
}

const EMOTE_BAR = ['🔥', '⚡', '👏', '🏆', '💥', '👑'];
const SPARKLINE_COLORS = ['#22d3ee', '#f59e0b', '#f43f5e', '#10b981', '#a855f7', '#38bdf8'];

function TelemetrySparkline({ room }: { room: ArenaRoomSnapshot }) {
  const width = 560;
  const height = 148;
  const padX = 14;
  const padY = 14;

  const points = room.telemetry;
  if (!points || points.length < 2) {
    return (
      <div className="h-[148px] rounded-xl bg-zinc-950 border border-zinc-800/80 flex items-center justify-center text-xs text-zinc-500 font-mono">
        Grafik momentum skor akan tampil otomatis saat peserta mulai mencetak skor.
      </div>
    );
  }

  let maxScore = 100;
  for (const pt of points) {
    for (const val of Object.values(pt.scores)) {
      if (val > maxScore) maxScore = val;
    }
  }

  const tStart = points[0].t;
  const tEnd = Math.max(tStart + 1, points[points.length - 1].t);

  return (
    <div className="rounded-xl bg-zinc-950 border border-zinc-800/80 p-3">
      <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 mb-2">
        <span>MOMENTUM SKOR REAL-TIME</span>
        <span className="tabular-nums">Puncak: {maxScore.toLocaleString()}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[132px] overflow-visible">
        {[0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = height - padY - ratio * (height - padY * 2);
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="#27272a"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          );
        })}

        {room.participants.map((p, idx) => {
          const stroke = SPARKLINE_COLORS[idx % SPARKLINE_COLORS.length];
          const pathD = points
            .map((pt, i) => {
              const x = padX + ((pt.t - tStart) / (tEnd - tStart)) * (width - padX * 2);
              const score = pt.scores[p.clientId] ?? 0;
              const y = height - padY - (score / maxScore) * (height - padY * 2);
              return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <path
              key={p.clientId}
              d={pathD}
              fill="none"
              stroke={stroke}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </svg>
      <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-zinc-300">
        {room.participants.map((p, idx) => (
          <span key={p.clientId} className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm inline-block"
              style={{ backgroundColor: SPARKLINE_COLORS[idx % SPARKLINE_COLORS.length] }}
            />
            {p.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function ArenaPage({ games, profile }: ArenaPageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const [snap, setSnap] = useState<ArenaClientSnapshot>(() => realtimeArenaClient.getSnapshot());
  const [activeTab, setActiveTab] = useState<'lobby' | 'room' | 'spectate'>(() => {
    const q = searchParams.get('tab');
    if (q === 'spectate' || q === 'room') return q;
    return 'lobby';
  });

  // Create Room Form
  const [createMode, setCreateMode] = useState<ArenaRoomMode>('duel');
  const [selectedGameId, setSelectedGameId] = useState<string>(() => games[0]?.id || 'brick-breaker');
  const [roomTitle, setRoomTitle] = useState('');
  const [isPublic, setIsPublic] = useState(true);

  // Join Room Form
  const [joinCode, setJoinCode] = useState(() => (searchParams.get('code') || '').toUpperCase());

  // Chat & Clipboard
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [hasAutoLaunchedMatch, setHasAutoLaunchedMatch] = useState<string | null>(null);

  useEffect(() => {
    const unsub = realtimeArenaClient.subscribe(setSnap);
    realtimeArenaClient.fetchDirectoryOnce();
    return unsub;
  }, []);

  const room = snap.activeRoom;
  const myId = snap.clientId;
  const amIParticipant = useMemo(
    () => Boolean(room?.participants.some((p) => p.clientId === myId)),
    [room, myId]
  );
  const amIHost = useMemo(
    () => Boolean(room?.participants.some((p) => p.clientId === myId && p.role === 'host')),
    [room, myId]
  );
  const myParticipant = useMemo(
    () => room?.participants.find((p) => p.clientId === myId) || null,
    [room, myId]
  );

  // Auto-switch to Room or Spectator tab when entering a room
  useEffect(() => {
    if (!room) return;
    if (amIParticipant && activeTab === 'lobby') {
      setActiveTab('room');
    } else if (!amIParticipant && activeTab === 'lobby') {
      setActiveTab('spectate');
    }
  }, [room, amIParticipant, activeTab]);

  // Countdown tick & automatic match launch for active participants
  useEffect(() => {
    if (!room || room.status !== 'countdown' || !room.countdownEndsAt) {
      setCountdownSec(null);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil(((room.countdownEndsAt || 0) - Date.now()) / 1000));
      setCountdownSec(rem);
    };
    update();
    const timer = window.setInterval(update, 200);
    return () => window.clearInterval(timer);
  }, [room?.status, room?.countdownEndsAt]);

  useEffect(() => {
    if (!room || !amIParticipant) return;
    const matchKey = `${room.code}:${room.startedAt || 0}`;
    if (room.status === 'active' && room.startedAt && hasAutoLaunchedMatch !== matchKey) {
      setHasAutoLaunchedMatch(matchKey);
      audioController.announce('round-start');
      navigate(`/game/${room.gameId}`);
    }
  }, [room, amIParticipant, hasAutoLaunchedMatch, navigate]);

  useEffect(() => {
    if (snap.lastError) {
      showToast('Live Arena', snap.lastError, 'error');
      realtimeArenaClient.clearError();
    }
  }, [snap.lastError, showToast]);

  const gameLookup = useMemo(() => {
    const map = new Map<string, GameStats>();
    games.forEach((g) => map.set(g.id, g));
    return map;
  }, [games]);

  const mySkillPower = useMemo(() => getTotalSkillPower(getSkillTreeLevels(profile)), [profile]);

  const handleQuickMatch = () => {
    audioController.playPowerup();
    haptics.trigger('medium');
    const openRoom = snap.directory.find(
      (item) => item.status === 'waiting' && item.playerCount < item.maxPlayers
    );
    if (openRoom) {
      showToast(
        'Lawan Ditemukan',
        `Masuk cepat ke room ${openRoom.code} (${gameLookup.get(openRoom.gameId)?.title || openRoom.gameId}).`,
        'success',
        '⚡'
      );
      handleJoinRoom(openRoom.code, false);
      return;
    }
    realtimeArenaClient.createRoom({
      mode: 'duel',
      gameId: selectedGameId,
      title: `Quick Duel · ${profile.name || 'Pilot'}`,
      isPublic: true,
      playerName: profile.name || 'Commander',
      playerAvatar: profile.avatar || '⚡',
      accentHex: profile.loadout3D?.accentHex || profile.colorTheme || '#22d3ee',
    });
    showToast(
      'Room Quick Match Dibuat',
      'Menunggu penantang publik bergabung ke duel 1v1 Anda.',
      'info',
      '⚔️'
    );
    setActiveTab('room');
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    audioController.playClick();
    haptics.trigger('light');
    realtimeArenaClient.createRoom({
      mode: createMode,
      gameId: selectedGameId,
      title: roomTitle.trim() || undefined,
      isPublic,
      playerName: profile.name || 'Commander',
      playerAvatar: profile.avatar || '⚡',
      accentHex: profile.loadout3D?.accentHex || profile.colorTheme || '#22d3ee',
    });
  };

  const handleJoinRoom = (code: string, asSpectator: boolean) => {
    const clean = code.trim().toUpperCase();
    if (!clean) {
      showToast('Kode Kosong', 'Masukkan kode room 6 karakter terlebih dahulu.', 'error');
      return;
    }
    audioController.playClick();
    haptics.trigger('light');
    realtimeArenaClient.joinRoom({
      code: clean,
      asSpectator,
      playerName: profile.name || 'Commander',
      playerAvatar: profile.avatar || '⚡',
      accentHex: profile.loadout3D?.accentHex || profile.colorTheme || '#22d3ee',
    });
    if (asSpectator) {
      setActiveTab('spectate');
    } else {
      setActiveTab('room');
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      showToast('Kode Disalin', `Bagikan kode ${code} ke teman untuk bergabung.`, 'success');
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showToast('Kode Room', `Kode room Anda: ${code}`, 'info');
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    realtimeArenaClient.sendChat(chatText);
    setChatText('');
  };

  const recentEmotes = useMemo(() => {
    const cutoff = Date.now() - 8000;
    return snap.recentEmotes.filter((e) => e.timestamp >= cutoff).slice(-6);
  }, [snap.recentEmotes]);

  const sortedParticipants = useMemo(
    () => (room ? [...room.participants].sort((a, b) => b.score - a.score) : []),
    [room]
  );

  const isConnected = snap.connectionState === 'connected';

  return (
    <div
      className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 space-y-6"
      data-testid="live-arena-page"
    >
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.07] pb-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              {isConnected ? (
                <Wifi size={13} className="text-emerald-400" />
              ) : (
                <WifiOff size={13} className="text-zinc-500" />
              )}
              {isConnected ? 'Terhubung' : 'Menyambungkan...'}
            </span>
            <span className="text-zinc-700">·</span>
            <span className="tabular-nums text-zinc-300">{snap.onlineCount} pemain aktif</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Arena Live
          </h1>
          <p className="text-sm text-zinc-400 max-w-xl">
            Duel 1v1 secara real-time, buka Party Room hingga 6 pemain, atau tonton pertandingan langsung.
          </p>
        </div>

        {/* Clean Tab Switcher + Quick Match */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={handleQuickMatch}
            data-testid="arena-quick-match-btn"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Zap size={14} />
            Quick Match 1v1
          </button>
          <div className="flex items-center gap-1 bg-[#121620] p-1 rounded-xl border border-white/[0.07]">
            <button
              onClick={() => setActiveTab('lobby')}
              data-testid="arena-tab-lobby"
              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'lobby'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Lobby
            </button>
            <button
              onClick={() => setActiveTab('room')}
              data-testid="arena-tab-room"
              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'room'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Ruang Aktif {room && amIParticipant ? `(${room.code})` : ''}
            </button>
            <button
              onClick={() => setActiveTab('spectate')}
              data-testid="arena-tab-spectate"
              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'spectate'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Spectator
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: LOBBY & PUBLIC DIRECTORY */}
      {activeTab === 'lobby' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Create Room Form */}
          <form
            onSubmit={handleCreateRoom}
            className="lg:col-span-5 rounded-2xl bg-[#121620] border border-white/[0.07] p-6 space-y-5"
            data-testid="create-arena-room-form"
          >
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Swords size={16} className="text-zinc-300" />
              Buat Room Baru
            </h2>

            {/* Mode Selector */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setCreateMode('duel')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  createMode === 'duel'
                    ? 'bg-white/[0.09] border-white/25 text-white'
                    : 'bg-[#0b0e15] border-white/[0.06] text-zinc-400 hover:border-white/15'
                }`}
              >
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Swords size={13} />
                  1v1 Duel
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">Head-to-head 2 pemain</div>
              </button>
              <button
                type="button"
                onClick={() => setCreateMode('party')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  createMode === 'party'
                    ? 'bg-white/[0.09] border-white/25 text-white'
                    : 'bg-[#0b0e15] border-white/[0.06] text-zinc-400 hover:border-white/15'
                }`}
              >
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Users size={13} />
                  Party Room
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">Hingga 6 pemain</div>
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Pilih Game</label>
              <select
                value={selectedGameId}
                onChange={(e) => setSelectedGameId(e.target.value)}
                className="w-full rounded-xl bg-[#0b0e15] border border-white/[0.08] px-3 py-2.5 text-sm text-white focus:outline-none focus:border-white/25"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} ({g.genre || 'Arcade'})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Nama Room (Opsional)</label>
              <input
                type="text"
                maxLength={40}
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                placeholder={createMode === 'duel' ? 'Duel Cepat' : 'Party Malam Ini'}
                className="w-full rounded-xl bg-[#0b0e15] border border-white/[0.08] px-3 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-white/25"
              />
            </div>

            <label className="flex items-center justify-between rounded-xl bg-[#0b0e15] border border-white/[0.07] px-3.5 py-2.5 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-zinc-200">Tampilkan di Direktori Publik</div>
                <div className="text-[11px] text-zinc-500">Pemain lain dapat bergabung atau menonton</div>
              </div>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="accent-white w-4 h-4"
              />
            </label>

            <button
              type="submit"
              data-testid="create-arena-room-btn"
              className="w-full py-3 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Buat {createMode === 'duel' ? 'Room Duel 1v1' : 'Party Room'}
            </button>

            {/* Quick Join by Code */}
            <div className="pt-4 border-t border-white/[0.07] space-y-2">
              <div className="text-xs font-medium text-zinc-400">Gabung dengan Kode Room</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="X7K9P2"
                  className="flex-1 rounded-xl bg-[#0b0e15] border border-white/[0.08] px-3 py-2 font-mono text-sm uppercase tracking-widest text-white placeholder-zinc-600 focus:outline-none focus:border-white/25"
                />
                <button
                  type="button"
                  onClick={() => handleJoinRoom(joinCode, false)}
                  className="px-3.5 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-white text-xs font-medium cursor-pointer"
                >
                  Gabung
                </button>
                <button
                  type="button"
                  onClick={() => handleJoinRoom(joinCode, true)}
                  className="px-3 py-2 rounded-xl bg-[#0b0e15] hover:bg-white/[0.06] border border-white/[0.08] text-zinc-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  title="Tonton sebagai Spectator"
                >
                  <Eye size={13} />
                  Tonton
                </button>
              </div>
            </div>
          </form>

          {/* Public Live Rooms Directory */}
          <div className="lg:col-span-7 rounded-2xl bg-[#121620] border border-white/[0.07] p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Radio size={16} className="text-zinc-300" />
                  Direktori Room Publik
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Pilih room untuk ikut bertanding atau menonton secara langsung.
                </p>
              </div>
              <button
                onClick={() => realtimeArenaClient.fetchDirectoryOnce()}
                className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                title="Segarkan direktori"
              >
                <RefreshCw size={14} />
              </button>
            </div>

            {snap.directory.length === 0 ? (
              <div className="flex-1 min-h-[260px] rounded-xl bg-zinc-950 border border-dashed border-zinc-800 flex flex-col items-center justify-center p-6 text-center gap-2">
                <Users size={28} className="text-zinc-600" />
                <div className="text-sm font-bold text-zinc-300">Belum ada room publik aktif saat ini</div>
                <p className="text-xs text-zinc-500 max-w-sm">
                  Jadilah host pertama! Buat Room Duel 1v1 atau Party Room di sebelah kiri lalu bagikan kodenya ke teman atau komunitas.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 overflow-y-auto max-h-[460px] pr-1">
                {snap.directory.map((item) => {
                  const game = gameLookup.get(item.gameId);
                  const isFull = item.playerCount >= item.maxPlayers;
                  return (
                    <div
                      key={item.code}
                      className="rounded-xl bg-zinc-950 border border-zinc-800/90 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-cyan-400">{item.code}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="uppercase font-mono text-[11px] text-amber-300">
                            {item.mode === 'duel' ? '1V1 DUEL' : 'PARTY'}
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-zinc-400 capitalize">{item.status}</span>
                        </div>
                        <div className="text-sm font-bold text-white truncate">{item.title}</div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400 font-mono tabular-nums">
                          <span>{game?.title || item.gameId}</span>
                          <span>Host: {item.hostAvatar} {item.hostName}</span>
                          <span>Pemain: {item.playerCount}/{item.maxPlayers}</span>
                          <span>Penonton: {item.spectatorCount}</span>
                          {item.topScore > 0 && (
                            <span className="text-emerald-400">Top: {item.topScore.toLocaleString()}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!isFull && item.status === 'waiting' && (
                          <button
                            onClick={() => handleJoinRoom(item.code, false)}
                            className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-black cursor-pointer"
                          >
                            Gabung
                          </button>
                        )}
                        <button
                          onClick={() => handleJoinRoom(item.code, true)}
                          className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Eye size={13} />
                          Tonton Live
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVE ROOM / PARTY LOBBY */}
      {activeTab === 'room' && (
        <>
          {!room ? (
            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-10 text-center space-y-3">
              <Gamepad2 size={32} className="mx-auto text-zinc-600" />
              <div className="text-base font-bold text-white">Anda belum bergabung di room mana pun</div>
              <p className="text-xs text-zinc-400">
                Buat room 1v1 atau Party Room baru di tab Lobby & Direktori untuk mulai bermain bersama.
              </p>
              <button
                onClick={() => setActiveTab('lobby')}
                className="px-4 py-2 rounded-xl bg-cyan-500 text-zinc-950 text-xs font-black cursor-pointer"
              >
                Kembali ke Lobby
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" data-testid="active-arena-room-panel">
              {/* Left 8 cols: Room Control & Roster */}
              <div className="lg:col-span-8 space-y-5">
                <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
                        <span className="text-cyan-400 font-bold">
                          {room.mode === 'duel' ? '1V1 DUEL' : 'PARTY ROOM'}
                        </span>
                        <span>·</span>
                        <span>STATUS: {room.status.toUpperCase()}</span>
                        <span>·</span>
                        <span className="tabular-nums">{room.spectatorCount} PENONTON</span>
                      </div>
                      <h2 className="text-xl font-black text-white mt-1">{room.title}</h2>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleCopyCode(room.code)}
                        className="px-3 py-2 rounded-xl bg-zinc-950 border border-cyan-500/40 font-mono text-sm font-black text-cyan-300 tracking-widest inline-flex items-center gap-2 cursor-pointer"
                      >
                        {room.code}
                        {copiedCode ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                      </button>
                      <button
                        onClick={() => {
                          realtimeArenaClient.leaveRoom();
                          setActiveTab('lobby');
                        }}
                        className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-rose-400 cursor-pointer"
                        title="Keluar Room"
                      >
                        <LogOut size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Synchronized Countdown Banner */}
                  {room.status === 'countdown' && countdownSec !== null && (
                    <div className="rounded-xl bg-cyan-950/70 border border-cyan-400/50 p-4 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-mono text-cyan-300 uppercase">Sinkronisasi Arena</div>
                        <div className="text-base font-black text-white">
                          Pertandingan dimulai dalam {countdownSec} detik...
                        </div>
                      </div>
                      <div className="text-3xl font-black font-mono text-cyan-300 tabular-nums">
                        {countdownSec}
                      </div>
                    </div>
                  )}

                  {/* Active Game Picker / Info */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-zinc-950 border border-zinc-800 p-3.5">
                    <div>
                      <div className="text-[11px] font-mono uppercase text-zinc-500">Arena Game Terpilih</div>
                      <div className="text-sm font-bold text-white">
                        {gameLookup.get(room.gameId)?.title || room.gameId}
                      </div>
                    </div>
                    {amIHost && room.status === 'waiting' && (
                      <select
                        value={room.gameId}
                        onChange={(e) => realtimeArenaClient.selectGame(e.target.value)}
                        className="rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-1.5 text-xs text-white"
                      >
                        {games.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Participants Roster */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                      <span>PESERTA ({room.participants.length}/{room.maxPlayers})</span>
                      <span>SKOR LIVE</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {sortedParticipants.map((p, idx) => {
                        const leaderScore = sortedParticipants[0]?.score || 0;
                        const delta = idx > 0 && leaderScore > p.score ? leaderScore - p.score : 0;
                        return (
                          <div
                            key={p.clientId}
                            className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                              p.clientId === myId
                                ? 'bg-cyan-950/40 border-cyan-500/40'
                                : 'bg-zinc-950 border-zinc-800'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="font-mono text-xs font-black text-amber-400 tabular-nums w-5 shrink-0">
                                #{idx + 1}
                              </span>
                              <span className="text-xl leading-none">{p.avatar}</span>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                                  {idx === 0 && p.score > 0 && <Crown size={12} className="text-amber-400 shrink-0" />}
                                  <span className="truncate">{p.name}</span>
                                  {p.role === 'host' && (
                                    <span className="text-[10px] font-mono text-amber-300">HOST</span>
                                  )}
                                  {p.clientId === myId && (
                                    <span className="text-[10px] font-mono text-cyan-300 tabular-nums">
                                      Skill Lv.{mySkillPower}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-zinc-400">
                                  {p.ready ? 'Siap bertanding' : 'Menunggu siap'}
                                  {p.finished ? ' · Selesai' : ''}
                                </div>
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div className="text-sm font-black text-cyan-300">
                                {p.score.toLocaleString()}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                Rank {p.styleRank}{delta > 0 ? ` · -${delta.toLocaleString()}` : ''}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Primary Action Bar */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    {amIParticipant && room.status === 'waiting' && (
                      <button
                        onClick={() => realtimeArenaClient.setReady(!myParticipant?.ready)}
                        className={`px-4 py-2.5 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                          myParticipant?.ready
                            ? 'bg-emerald-500 text-zinc-950'
                            : 'bg-zinc-800 text-white hover:bg-zinc-700'
                        }`}
                      >
                        {myParticipant?.ready ? '✓ Status: Siap' : 'Tandai Siap'}
                      </button>
                    )}

                    {amIHost && room.status === 'waiting' && (
                      <button
                        onClick={() => realtimeArenaClient.startMatch()}
                        data-testid="start-arena-match-btn"
                        className="px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Play size={14} />
                        Mulai Pertandingan
                      </button>
                    )}

                    {room.status === 'active' && amIParticipant && (
                      <button
                        onClick={() => navigate(`/game/${room.gameId}`)}
                        className="px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Gamepad2 size={14} />
                        Masuk ke Arena 3D
                      </button>
                    )}

                    {room.status === 'finished' && amIParticipant && (
                      <button
                        onClick={() => realtimeArenaClient.voteRematch()}
                        className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-black inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Trophy size={14} />
                        Vote Rematch ({room.rematchVotes.length}/{room.participants.length})
                      </button>
                    )}
                  </div>
                </div>

                {/* Momentum Chart */}
                <TelemetrySparkline room={room} />
              </div>

              {/* Right 4 cols: Live Chat & Quick Emotes */}
              <div className="lg:col-span-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 p-4 flex flex-col h-[520px]">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Chat & Sorakan Room
                  </h3>
                  <span className="text-[11px] font-mono text-zinc-500">{room.chatLog.length} pesan</span>
                </div>

                {/* Live Emote Feed */}
                {recentEmotes.length > 0 && (
                  <div className="py-2 border-b border-zinc-800/70 flex flex-wrap gap-2 text-xs text-amber-300">
                    {recentEmotes.map((e) => (
                      <span key={e.id} className="inline-flex items-center gap-1">
                        <span>{e.emoji}</span>
                        <span className="text-zinc-400 text-[11px]">{e.senderName}</span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Chat Log */}
                <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
                  {room.chatLog.length === 0 ? (
                    <div className="text-xs text-zinc-500 text-center py-10">
                      Mulai percakapan atau kirim emote untuk menyemangati peserta!
                    </div>
                  ) : (
                    room.chatLog.map((m) => (
                      <div key={m.id} className="text-xs leading-relaxed">
                        <span className="mr-1.5">{m.senderAvatar}</span>
                        <span
                          className={`font-bold ${
                            m.isSpectator ? 'text-amber-300' : 'text-cyan-300'
                          }`}
                        >
                          {m.senderName}
                        </span>
                        {m.isSpectator && (
                          <span className="ml-1 text-[10px] font-mono text-zinc-500">[SPEC]</span>
                        )}
                        <span className="text-zinc-500 mx-1">:</span>
                        <span className="text-zinc-200">{m.text}</span>
                      </div>
                    ))
                  )}
                </div>

                {/* Quick Emote Buttons */}
                <div className="flex items-center justify-between gap-1 py-2 border-t border-zinc-800">
                  {EMOTE_BAR.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        haptics.trigger('selection');
                        realtimeArenaClient.sendEmote(emoji);
                      }}
                      className="flex-1 min-h-[44px] py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-sm cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                {/* Chat Input */}
                <form onSubmit={handleSendChat} className="flex gap-2 pt-2">
                  <input
                    type="text"
                    maxLength={160}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Tulis pesan..."
                    className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 cursor-pointer"
                    title="Kirim pesan"
                  >
                    <Send size={14} />
                  </button>
                </form>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 3: SPECTATOR HALL */}
      {activeTab === 'spectate' && (
        <div className="space-y-6" data-testid="spectator-hall-panel">
          {room ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 space-y-4">
                <div className="rounded-2xl bg-zinc-900/90 border border-amber-400/30 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-mono text-amber-300">
                        <Eye size={14} />
                        SIARAN SPECTATOR LANGSUNG · ROOM {room.code}
                      </div>
                      <h2 className="text-xl font-black text-white mt-1">
                        {room.title} — {gameLookup.get(room.gameId)?.title || room.gameId}
                      </h2>
                    </div>
                    <button
                      onClick={() => realtimeArenaClient.leaveRoom()}
                      className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Keluar Siaran
                    </button>
                  </div>

                  {/* Broadcast Scoreboard */}
                  <div className="space-y-2">
                    {sortedParticipants.map((p, idx) => (
                      <div
                        key={p.clientId}
                        className="rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-3 flex items-center justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-sm font-black text-amber-400 w-6 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="text-xl">{p.avatar}</span>
                          <div>
                            <div className="text-sm font-bold text-white">{p.name}</div>
                            <div className="text-[11px] font-mono text-zinc-500">
                              Combo {p.combo}x · Rank {p.styleRank}
                            </div>
                          </div>
                        </div>
                        <div className="font-mono text-lg font-black text-cyan-300 tabular-nums">
                          {p.score.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Cheer Cannon */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800">
                    <span className="text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5">
                      <Sparkles size={14} className="text-amber-400" />
                      Kirim Sorakan Langsung ke Layar Pemain:
                    </span>
                    <div className="flex items-center gap-1.5">
                      {EMOTE_BAR.map((emoji) => (
                        <button
                          key={emoji}
                          onClick={() => realtimeArenaClient.sendEmote(emoji)}
                          className="px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-sm cursor-pointer"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <TelemetrySparkline room={room} />
              </div>

              {/* Spectator Chat */}
              <div className="lg:col-span-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 p-4 flex flex-col h-[500px]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 pb-3 border-b border-zinc-800">
                  Live Chat Penonton ({room.spectatorCount})
                </h3>
                <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
                  {room.chatLog.map((m) => (
                    <div key={m.id} className="text-xs leading-relaxed">
                      <span className="mr-1.5">{m.senderAvatar}</span>
                      <span className="font-bold text-amber-300">{m.senderName}</span>
                      <span className="text-zinc-500 mx-1">:</span>
                      <span className="text-zinc-200">{m.text}</span>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendChat} className="flex gap-2 pt-2 border-t border-zinc-800">
                  <input
                    type="text"
                    maxLength={160}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Komentar pertandingan..."
                    className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 cursor-pointer"
                  >
                    <Send size={14} />
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">Pilih Siaran Pertandingan untuk Ditonton</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Tonton duel 1v1 atau Party Room dengan grafik momentum skor real-time dan kirim sorakan langsung.
                  </p>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Kode Room..."
                    className="w-32 rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 font-mono text-xs uppercase text-white"
                  />
                  <button
                    onClick={() => handleJoinRoom(joinCode, true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-zinc-950 text-xs font-black cursor-pointer"
                  >
                    Tonton
                  </button>
                </div>
              </div>

              {snap.directory.length === 0 ? (
                <div className="rounded-xl bg-zinc-950 border border-dashed border-zinc-800 p-8 text-center space-y-2">
                  <Eye size={26} className="mx-auto text-zinc-600" />
                  <div className="text-sm font-bold text-zinc-300">Belum ada siaran publik berlangsung</div>
                  <p className="text-xs text-zinc-500">
                    Buka tab Lobby & Direktori untuk memulai pertandingan baru yang dapat ditonton komunitas.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {snap.directory.map((item) => (
                    <div
                      key={item.code}
                      className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono text-amber-300">
                          {item.code} · {item.mode === 'duel' ? '1V1' : 'PARTY'} · {item.spectatorCount} menonton
                        </div>
                        <div className="text-sm font-bold text-white truncate mt-0.5">{item.title}</div>
                        <div className="text-xs text-zinc-400">
                          {gameLookup.get(item.gameId)?.title || item.gameId}
                        </div>
                      </div>
                      <button
                        onClick={() => handleJoinRoom(item.code, true)}
                        className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-black shrink-0 cursor-pointer"
                      >
                        Masuk Siaran
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
