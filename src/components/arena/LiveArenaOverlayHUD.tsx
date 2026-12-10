import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crown, Eye, Radio, LogOut, Sparkles, Zap } from 'lucide-react';
import { realtimeArenaClient, ArenaClientSnapshot } from '../../services/realtimeArenaClient';
import { audioController } from '../../sdk/audioController';
import { activeSkillBus } from '../../utils/hangarRuntime3D';
import { ThreeStageController } from '../../utils/threeStage';
import type { ArenaSurgeKind } from '../../types/realtimeArena';

interface LiveArenaOverlayHUDProps {
  currentGameId: string;
}

const QUICK_EMOTES = ['🔥', '⚡', '👏', '🏆'];

const SURGE_LABELS: Record<ArenaSurgeKind, string> = {
  emp: 'EMP Shock',
  speed: 'Hyper Surge',
  fog: 'Pulse Distortion',
};

export const LiveArenaOverlayHUD: React.FC<LiveArenaOverlayHUDProps> = ({ currentGameId }) => {
  const navigate = useNavigate();
  const [snap, setSnap] = useState<ArenaClientSnapshot>(() => realtimeArenaClient.getSnapshot());
  const lastAnnouncedLeadRef = useRef<number>(0);
  const lastHandledSurgeIdRef = useRef<string | null>(null);
  const [surgeNotice, setSurgeNotice] = useState<string | null>(null);

  useEffect(() => {
    return realtimeArenaClient.subscribe(setSnap);
  }, []);

  // Automatically fire a server-validated Arena Surge when the player activates their Hangar Active Skill
  useEffect(() => {
    return activeSkillBus.subscribe((evt) => {
      const currentSnap = realtimeArenaClient.getSnapshot();
      if (!currentSnap.activeRoom || currentSnap.activeRoom.gameId !== currentGameId) return;
      const surgeKind: ArenaSurgeKind =
        evt.skillId === 'chrono' ? 'speed' : evt.skillId === 'aegis' ? 'fog' : 'emp';
      realtimeArenaClient.sendArenaSurge(surgeKind);
      audioController.playArenaSurge(false);
    });
  }, [currentGameId]);

  useEffect(() => {
    const lc = snap.lastLeadChange;
    if (lc && lc.at > lastAnnouncedLeadRef.current) {
      lastAnnouncedLeadRef.current = lc.at;
      audioController.announce('new-lead');
    }
  }, [snap.lastLeadChange]);

  // React to incoming rival Arena Surges with real-time 3D stage visual feedback + audio
  useEffect(() => {
    const latest = snap.recentSurges[snap.recentSurges.length - 1];
    if (!latest || latest.id === lastHandledSurgeIdRef.current) return;
    lastHandledSurgeIdRef.current = latest.id;

    const isFromMe = latest.senderId === snap.clientId;
    const label = SURGE_LABELS[latest.surgeKind] || 'Arena Surge';
    setSurgeNotice(
      isFromMe
        ? `Mengirim ${label} ke lawan!`
        : `${latest.senderName} mengirim ${label}!`
    );

    if (!isFromMe) {
      audioController.playArenaSurge(true);
      const stage = ThreeStageController.getActiveStage();
      if (stage) {
        stage.triggerChromaticPulse(0.65);
        stage.triggerTrauma(0.32);
        stage.spawnFloatingText(`⚡ ${label.toUpperCase()}!`, 0, 2.3, 0, '#fb7185', { scale: 1.25 });
      }
    }

    const timer = window.setTimeout(() => setSurgeNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [snap.recentSurges, snap.clientId]);

  const room = snap.activeRoom;
  const recentEmotes = useMemo(() => {
    const cutoff = Date.now() - 5000;
    return snap.recentEmotes.filter((e) => e.timestamp >= cutoff).slice(-3);
  }, [snap.recentEmotes]);

  if (!room) return null;

  const sortedParticipants = [...room.participants].sort((a, b) => b.score - a.score);
  const myId = snap.clientId;
  const isSpectator = !room.participants.some((p) => p.clientId === myId);
  const gameMismatch = room.gameId !== currentGameId;

  return (
    <div
      className="w-full max-w-5xl mb-1.5 rounded-2xl bg-[#0d1017] border border-white/[0.1] px-3.5 py-2 flex flex-col gap-1.5 shadow-xl"
      data-testid="live-arena-overlay-hud"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-white tracking-wider">
            <Radio size={13} className="text-sky-400" />
            LIVE {room.mode === 'duel' ? '1V1' : 'PARTY'} · {room.code}
          </span>
          <span className="text-zinc-700">|</span>
          <span className="inline-flex items-center gap-1 text-zinc-400 font-mono text-[11px] tabular-nums">
            <Eye size={12} className="text-zinc-400" />
            {room.spectatorCount} penonton
          </span>
          {surgeNotice && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
              <Zap size={11} className="text-amber-300" />
              {surgeNotice}
            </span>
          )}
          {isSpectator && (
            <span className="text-[11px] font-medium text-amber-300">Mode Spectator</span>
          )}
          {gameMismatch && (
            <button
              onClick={() => navigate(`/game/${room.gameId}`)}
              className="text-[11px] font-medium text-sky-300 underline hover:text-sky-200 cursor-pointer"
            >
              Pindah ke arena room
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {QUICK_EMOTES.map((emoji) => (
            <button
              key={emoji}
              onClick={() => realtimeArenaClient.sendEmote(emoji)}
              className="px-1.5 py-0.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] text-xs transition-colors cursor-pointer"
              title={`Kirim emote ${emoji}`}
            >
              {emoji}
            </button>
          ))}
          <button
            onClick={() => navigate('/arena')}
            className="ml-1 px-2.5 py-0.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] font-medium text-zinc-200 cursor-pointer"
          >
            Ruang Arena
          </button>
          <button
            onClick={() => realtimeArenaClient.leaveRoom()}
            className="p-1 rounded-lg bg-white/[0.04] hover:bg-rose-950/70 border border-white/[0.07] text-zinc-400 hover:text-rose-300 cursor-pointer"
            title="Keluar dari Live Arena"
          >
            <LogOut size={12} />
          </button>
        </div>
      </div>

      {/* Live Participant Score Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
        {sortedParticipants.map((p, idx) => {
          const isMe = p.clientId === myId;
          const isLeader = idx === 0 && p.score > 0;
          return (
            <div
              key={p.clientId}
              className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border text-xs shrink-0 ${
                isMe
                  ? 'bg-white/[0.09] border-white/20 text-white'
                  : 'bg-white/[0.03] border-white/[0.07] text-zinc-300'
              }`}
            >
              <span className="font-mono text-[10px] text-zinc-500 tabular-nums">#{idx + 1}</span>
              {isLeader && <Crown size={11} className="text-amber-400" />}
              <span className="text-sm leading-none">{p.avatar}</span>
              <span className="font-medium truncate max-w-[92px]">{p.name}</span>
              <span className="font-mono font-semibold text-white tabular-nums">
                {p.score.toLocaleString()}
              </span>
              {p.finished && <span className="text-[10px] text-emerald-400 font-mono">DONE</span>}
            </div>
          );
        })}

        {recentEmotes.length > 0 && (
          <div className="ml-auto flex items-center gap-1.5 pl-2 text-[11px] text-zinc-300 shrink-0">
            <Sparkles size={11} className="text-amber-400" />
            {recentEmotes.map((e) => (
              <span key={e.id} className="font-medium text-zinc-200">
                {e.senderName} {e.emoji}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
