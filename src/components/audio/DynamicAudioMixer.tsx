import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Radio, Headphones, Music, Play, Square } from 'lucide-react';
import { audioController } from '../../sdk/audioController';
import { BGM_TRACKS, type BgmIntensity, type BgmTrackId } from '../../sdk/synthBgmController';

interface DynamicAudioMixerProps {
  compact?: boolean;
}

export const DynamicAudioMixer: React.FC<DynamicAudioMixerProps> = ({ compact = false }) => {
  const [muted, setMuted] = useState(() => audioController.isMuted());
  const [masterVol, setMasterVol] = useState(() => Math.round(audioController.getMasterVolume() * 100));
  const [musicVol, setMusicVol] = useState(() => Math.round(audioController.getMusicVolume() * 100));
  const [sfxVol, setSfxVol] = useState(() => Math.round(audioController.getSfxVolume() * 100));
  const [track, setTrack] = useState<BgmTrackId>(() => audioController.getBgmTrack());
  const [intensity, setIntensity] = useState<BgmIntensity>(() => audioController.getBgmIntensity());
  const [bgmPlaying, setBgmPlaying] = useState(() => audioController.isBgmPlaying());
  const [spatialEnabled, setSpatialEnabled] = useState(() => audioController.isSpatialAudioEnabled());
  const [announcerEnabled, setAnnouncerEnabled] = useState(() => audioController.isAnnouncerEnabled());

  useEffect(() => {
    return audioController.subscribe(() => {
      setMuted(audioController.isMuted());
      setMasterVol(Math.round(audioController.getMasterVolume() * 100));
      setMusicVol(Math.round(audioController.getMusicVolume() * 100));
      setSfxVol(Math.round(audioController.getSfxVolume() * 100));
      setTrack(audioController.getBgmTrack());
      setIntensity(audioController.getBgmIntensity());
      setBgmPlaying(audioController.isBgmPlaying());
      setSpatialEnabled(audioController.isSpatialAudioEnabled());
      setAnnouncerEnabled(audioController.isAnnouncerEnabled());
    });
  }, []);

  const activeStems = intensity === 'critical' ? 4 : intensity === 'high' ? 3 : 2;

  return (
    <div
      data-testid="dynamic-audio-mixer"
      className={`bg-surface-card border border-border-subtle rounded-xl ${compact ? 'p-4' : 'p-5'} space-y-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-text-primary">Studio Audio Dinamis &amp; Announcer</h3>
          <p className="text-xs text-text-secondary mt-0.5">
            {activeStems} stem adaptif aktif · {BGM_TRACKS[track]?.name} · Mode {intensity}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              audioController.unlockAudio();
              if (bgmPlaying) {
                audioController.stopBgm();
              } else {
                audioController.startBgm();
              }
              setBgmPlaying(audioController.isBgmPlaying());
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition cursor-pointer whitespace-nowrap"
          >
            {bgmPlaying ? <Square size={13} /> : <Play size={13} />}
            {bgmPlaying ? 'Hentikan Musik' : 'Uji Musik'}
          </button>
          <button
            type="button"
            onClick={() => audioController.toggleMute()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${
              muted
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                : 'bg-surface-subtle border-border-subtle text-text-primary hover:bg-surface-hover'
            }`}
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            {muted ? 'Dibisukan' : 'Aktif'}
          </button>
        </div>
      </div>

      {/* Volume Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <label className="space-y-1.5 block">
          <div className="flex justify-between text-xs text-text-secondary">
            <span>Volume Utama</span>
            <span className="font-mono tabular-nums text-text-primary">{masterVol}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={masterVol}
            onChange={(e) => audioController.setMasterVolume(Number(e.target.value) / 100)}
            className="w-full accent-cyan-500 cursor-pointer"
          />
        </label>
        <label className="space-y-1.5 block">
          <div className="flex justify-between text-xs text-text-secondary">
            <span>Musik Adaptif</span>
            <span className="font-mono tabular-nums text-text-primary">{musicVol}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={musicVol}
            onChange={(e) => audioController.setMusicVolume(Number(e.target.value) / 100)}
            className="w-full accent-indigo-500 cursor-pointer"
          />
        </label>
        <label className="space-y-1.5 block">
          <div className="flex justify-between text-xs text-text-secondary">
            <span>Efek SFX 3D</span>
            <span className="font-mono tabular-nums text-text-primary">{sfxVol}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={sfxVol}
            onChange={(e) => audioController.setSfxVolume(Number(e.target.value) / 100)}
            className="w-full accent-emerald-500 cursor-pointer"
          />
        </label>
      </div>

      {/* Soundtrack & Intensity Selector */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-border-subtle">
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
            <Music size={13} />
            <span>Tema Soundtrack Prosedural</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(BGM_TRACKS) as BgmTrackId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  audioController.unlockAudio();
                  audioController.setBgmTrack(id);
                  audioController.playClick();
                }}
                className={`px-3 py-2 rounded-lg text-xs font-medium text-left transition cursor-pointer truncate ${
                  track === id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-surface-subtle text-text-secondary hover:text-text-primary hover:bg-surface-hover'
                }`}
              >
                {BGM_TRACKS[id].name}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-text-secondary">
            <span>Pratinjau Intensitas Stem</span>
            <span className="font-mono tabular-nums text-cyan-400">{activeStems}/4 Stem</span>
          </div>
          <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-lg">
            {(['normal', 'high', 'critical'] as BgmIntensity[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  audioController.unlockAudio();
                  audioController.setBgmIntensity(lvl);
                }}
                className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  intensity === lvl
                    ? 'bg-surface-card text-text-primary shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {lvl === 'normal' ? 'Normal' : lvl === 'high' ? 'Aksi + Beat' : 'Fever 4-Stem'}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                const next = !spatialEnabled;
                audioController.setSpatialAudioEnabled(next);
                if (next) audioController.playSpatial3DSfx('powerup', -6, 0, 1.05);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                spatialEnabled
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                  : 'bg-surface-subtle border-border-subtle text-text-secondary'
              }`}
            >
              <Headphones size={13} />
              SFX 3D Spasial: {spatialEnabled ? 'Aktif' : 'Mati'}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !announcerEnabled;
                audioController.setAnnouncerEnabled(next);
                if (next) {
                  audioController.unlockAudio();
                  audioController.announce('overdrive-ready');
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                announcerEnabled
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  : 'bg-surface-subtle border-border-subtle text-text-secondary'
              }`}
            >
              <Radio size={13} />
              Announcer: {announcerEnabled ? 'Aktif' : 'Mati'}
            </button>
            <button
              type="button"
              onClick={() => {
                audioController.unlockAudio();
                audioController.announce('style-s', 'ZIGAME Arena online. Ready to play!');
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-text-primary transition cursor-pointer"
            >
              Uji Suara
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
