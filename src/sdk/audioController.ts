import { IAudioController } from '../types/gameSdk';
import { audio } from '../utils/audio';
import { BgmIntensity, BgmTrackId } from './synthBgmController';

export class AudioController implements IAudioController {
  public playClick(): void {
    audio.playClick();
  }

  public playCoin(): void {
    audio.playCoin();
  }

  public playJump(): void {
    audio.playJump();
  }

  public playLaser(): void {
    audio.playLaser();
  }

  public playScore(): void {
    audio.playScore();
  }

  public playCombo(combo: number = 1): void {
    audio.playCombo(combo);
  }

  public playNearMiss(): void {
    audio.playNearMiss();
  }

  public playReflect(): void {
    audio.playReflect();
  }

  public playShield(): void {
    audio.playShield();
  }

  public playHitStop(): void {
    audio.playHitStop();
  }

  public playCountdown(step?: number): void {
    audio.playCountdown(step);
  }

  public playCountdownGo(): void {
    audio.playCountdownGo();
  }

  public playWin(): void {
    audio.playWin();
  }

  public playGameOver(): void {
    audio.playGameOver();
  }

  public playHit(): void {
    audio.playHit();
  }

  public playPowerup(): void {
    audio.playPowerup();
  }

  public playExplosion(): void {
    audio.playExplosion();
  }

  public playLevelUp(): void {
    audio.playLevelUp();
  }

  public startBgm(): void {
    audio.startBGM();
  }

  public stopBgm(): void {
    audio.stopBGM();
  }

  public isBgmPlaying(): boolean {
    return audio.getBGMState();
  }

  public toggleMute(): boolean {
    return audio.toggleMute();
  }

  public setMuted(muted: boolean): boolean {
    return audio.setMuted(muted);
  }

  public isMuted(): boolean {
    return audio.getMuteState();
  }

  public getMasterVolume(): number {
    return audio.getMasterVolume();
  }

  public setMasterVolume(vol: number): void {
    audio.setMasterVolume(vol);
  }

  public getSfxVolume(): number {
    return audio.getSfxVolume();
  }

  public setSfxVolume(vol: number): void {
    audio.setSfxVolume(vol);
  }

  public getMusicVolume(): number {
    return audio.getMusicVolume();
  }

  public setMusicVolume(vol: number): void {
    audio.setMusicVolume(vol);
  }

  public subscribe(listener: () => void): () => void {
    return audio.subscribe(listener);
  }

  public unlockAudio(): void {
    audio.unlockAudio();
  }

  public stopAll(): void {
    audio.stopAllSounds();
  }

  public getBgmTrack(): BgmTrackId {
    return audio.getBgmTrack();
  }

  public setBgmTrack(track: BgmTrackId): void {
    audio.setBgmTrack(track);
  }

  public getBgmIntensity(): BgmIntensity {
    return audio.getBgmIntensity();
  }

  public setBgmIntensity(intensity: BgmIntensity): void {
    audio.setBgmIntensity(intensity);
  }

  public syncIntensityFromGameplay(combo: number, isBossOrCritical = false): BgmIntensity {
    return audio.syncIntensityFromGameplay(combo, isBossOrCritical);
  }

  public playSpatialSfx(
    kind:
      | 'hit'
      | 'laser'
      | 'explosion'
      | 'powerup'
      | 'combo'
      | 'capture'
      | 'score'
      | 'bounce'
      | 'click'
      | 'jump',
    panNormalized = 0,
    pitchScale = 1.0
  ): void {
    audio.playSpatialSfx(kind, panNormalized, pitchScale);
  }

  public isSpatialAudioEnabled(): boolean {
    return audio.isSpatialAudioEnabled();
  }

  public setSpatialAudioEnabled(enabled: boolean): void {
    audio.setSpatialAudioEnabled(enabled);
  }

  public playSpatial3DSfx(
    kind:
      | 'hit'
      | 'laser'
      | 'explosion'
      | 'powerup'
      | 'combo'
      | 'capture'
      | 'score'
      | 'bounce'
      | 'click'
      | 'jump',
    worldX = 0,
    worldZ = 0,
    pitchScale = 1.0
  ): void {
    audio.playSpatial3DSfx(kind, worldX, worldZ, pitchScale);
  }

  public isAnnouncerEnabled(): boolean {
    return audio.isAnnouncerEnabled();
  }

  public setAnnouncerEnabled(enabled: boolean): void {
    audio.setAnnouncerEnabled(enabled);
  }

  public getActiveBgmStemCount(): number {
    return audio.getActiveBgmStemCount();
  }

  public announce(
    callout:
      | 'round-start'
      | 'double-combo'
      | 'mega-combo'
      | 'overdrive-ready'
      | 'style-s'
      | 'new-lead'
      | 'new-record'
      | 'victory'
      | 'boss-phase'
      | 'party-joined',
    customText?: string
  ): void {
    audio.announce(callout, customText);
  }

  public triggerSlowMoFilterSweep(durationSec = 3.5, minCutoffHz = 440): void {
    audio.triggerSlowMoFilterSweep(durationSec, minCutoffHz);
  }

  public playSkillActivation(skillId: 'emp' | 'chrono' | 'aegis'): void {
    audio.playSkillActivation(skillId);
  }

  public playArenaSurge(incoming = false): void {
    audio.playArenaSurge(incoming);
  }
}

export const audioController = new AudioController();
