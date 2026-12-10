import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Boxes, Play, Swords, Wrench, ChevronRight } from 'lucide-react';
import { ArenaClientSnapshot, realtimeArenaClient } from '../../services/realtimeArenaClient';
import { GameStats, PlayerProfile } from '../../types';
import { getSkillTreeLevels, getTotalSkillPower } from '../../services/hangarSkillTreeService';
import { audioController } from '../../sdk/audioController';

interface LiveArenaSpotlightStripProps {
  lastPlayedGame?: GameStats | null;
  onSelectGame?: (id: string) => void;
  profile?: PlayerProfile;
}

export const LiveArenaSpotlightStrip: React.FC<LiveArenaSpotlightStripProps> = ({
  lastPlayedGame,
  onSelectGame,
  profile,
}) => {
  const navigate = useNavigate();
  const [snap, setSnap] = useState<ArenaClientSnapshot>(() => realtimeArenaClient.getSnapshot());

  useEffect(() => {
    const unsub = realtimeArenaClient.subscribe(setSnap);
    realtimeArenaClient.fetchDirectoryOnce();
    return unsub;
  }, []);

  const activeRoomsCount = snap.directory.length;
  const skillPower = getTotalSkillPower(getSkillTreeLevels(profile));

  return (
    <section
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      data-testid="live-arena-spotlight"
      aria-label="Akses Cepat Studio"
    >
      {/* 1. Continue Playing or Quick Explore */}
      <button
        type="button"
        onClick={() => {
          audioController.playClick();
          if (lastPlayedGame && onSelectGame) {
            onSelectGame(lastPlayedGame.id);
          } else {
            navigate('/games');
          }
        }}
        className="group min-h-[64px] flex items-center justify-between gap-3 rounded-2xl bg-surface-card hover:bg-surface-card-hover border border-border-subtle px-4 py-3.5 text-left transition cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-white">
            <Play size={15} fill="currentColor" className="ml-0.5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-text-muted">
              {lastPlayedGame ? 'Lanjutkan' : 'Mulai Cepat'}
            </div>
            <div className="text-sm font-semibold text-text-primary truncate">
              {lastPlayedGame ? lastPlayedGame.title : 'Semua Game 3D'}
            </div>
          </div>
        </div>
        <ChevronRight size={15} className="text-text-muted group-hover:text-white group-hover:translate-x-0.5 transition shrink-0" />
      </button>

      {/* 2. Arena Live 1v1 */}
      <button
        type="button"
        onClick={() => {
          audioController.playClick();
          navigate('/arena');
        }}
        className="group min-h-[64px] flex items-center justify-between gap-3 rounded-2xl bg-surface-card hover:bg-surface-card-hover border border-border-subtle px-4 py-3.5 text-left transition cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-sky-400">
            <Swords size={16} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-text-muted tabular-nums">
              {activeRoomsCount > 0 ? `${activeRoomsCount} room aktif` : 'Duel 1v1 & Party'}
            </div>
            <div className="text-sm font-semibold text-text-primary truncate">
              Arena Live
            </div>
          </div>
        </div>
        <ChevronRight size={15} className="text-text-muted group-hover:text-white group-hover:translate-x-0.5 transition shrink-0" />
      </button>

      {/* 3. Hangar 3D & Skill Tree */}
      <button
        type="button"
        onClick={() => {
          audioController.playClick();
          navigate('/hangar');
        }}
        className="group min-h-[64px] flex items-center justify-between gap-3 rounded-2xl bg-surface-card hover:bg-surface-card-hover border border-border-subtle px-4 py-3.5 text-left transition cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-cyan-300">
            <Wrench size={16} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-text-muted tabular-nums">
              {skillPower > 0 ? `Skill Tree Lv.${skillPower}/27` : 'Kustomisasi PBR & Skill'}
            </div>
            <div className="text-sm font-semibold text-text-primary truncate">
              Hangar 3D
            </div>
          </div>
        </div>
        <ChevronRight size={15} className="text-text-muted group-hover:text-white group-hover:translate-x-0.5 transition shrink-0" />
      </button>

      {/* 4. Studio 3D */}
      <button
        type="button"
        onClick={() => {
          audioController.playClick();
          navigate('/studio');
        }}
        className="group min-h-[64px] flex items-center justify-between gap-3 rounded-2xl bg-surface-card hover:bg-surface-card-hover border border-border-subtle px-4 py-3.5 text-left transition cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-zinc-200">
            <Boxes size={16} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-text-muted">Editor & Replay</div>
            <div className="text-sm font-semibold text-text-primary truncate">
              Studio 3D
            </div>
          </div>
        </div>
        <ChevronRight size={15} className="text-text-muted group-hover:text-white group-hover:translate-x-0.5 transition shrink-0" />
      </button>
    </section>
  );
};
