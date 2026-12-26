import { DefaultAudioPlayer } from './default/player';
import { SpeedAudioPlayer } from './speed/player';
import {
  AudioPlayer,
  AudioTrackHandle,
  LoopWindow,
  SpeedControllableAudioPlayer,
  TrackConfig,
} from './types';

export class AdaptiveAudioPlayer implements SpeedControllableAudioPlayer {
  readonly ready: Promise<AudioTrackHandle[]>;
  private defaultPlayer: DefaultAudioPlayer;
  private speedPlayer: SpeedAudioPlayer | undefined;
  private activePlayer: AudioPlayer;
  private onEnded: () => void;
  private getMinDurationSeconds: () => number;
  private _playbackSpeed = 1;
  private loop: LoopWindow | undefined;
  private trackVolumes = new Map<string, number>();
  private trackHandles: AudioTrackHandle[] = [];
  private isReady = false;
  private disposed = false;

  constructor(
    trackConfigs: TrackConfig[],
    onEnded: () => void,
    getMinDurationSeconds: () => number = () => 0,
  ) {
    this.onEnded = onEnded;
    this.getMinDurationSeconds = getMinDurationSeconds;
    this.defaultPlayer = new DefaultAudioPlayer(
      trackConfigs,
      () => this.handleEnded(this.defaultPlayer),
      getMinDurationSeconds,
    );
    this.activePlayer = this.defaultPlayer;
    this.ready = this.defaultPlayer.ready.then((tracks) => {
      if (this.disposed) {
        return [];
      }

      this.isReady = true;
      this.trackHandles = tracks.map((track) => ({
        name: track.name,
        setVolume: (gain: number) => this.setTrackVolume(track.name, gain),
      }));

      if (this._playbackSpeed !== 1) {
        const player = this.ensureSpeedPlayer();

        player.setPlaybackSpeed(this._playbackSpeed);
        this.activePlayer = player;
      }

      return this.trackHandles;
    });
  }

  get context(): AudioContext {
    return this.defaultPlayer.context;
  }

  get audioTracks(): AudioTrackHandle[] {
    return this.trackHandles;
  }

  get duration(): number {
    return this.defaultPlayer.duration;
  }

  get isInitialised(): boolean {
    return this.activePlayer.isInitialised;
  }

  get currentTime(): number {
    return this.activePlayer.currentTime;
  }

  get playbackSpeed(): number {
    return this._playbackSpeed;
  }

  setPlaybackSpeed(speed: number): void {
    if (speed === this._playbackSpeed) {
      return;
    }

    const running =
      this.activePlayer.isInitialised && this.context.state === 'running';
    const resumeAt = running ? this.activePlayer.currentTime : undefined;

    this._playbackSpeed = speed;

    if (!this.isReady) {
      return;
    }

    if (speed === 1) {
      if (this.activePlayer === this.defaultPlayer) {
        return;
      }

      this.speedPlayer?.stop();
      this.activePlayer = this.defaultPlayer;
      this.defaultPlayer.setLoop(this.loop);

      if (resumeAt !== undefined) {
        void this.defaultPlayer.start(resumeAt);
      }

      return;
    }

    if (this.activePlayer === this.speedPlayer && this.speedPlayer) {
      this.speedPlayer.setPlaybackSpeed(speed);

      return;
    }

    const speedPlayer = this.ensureSpeedPlayer();

    this.defaultPlayer.stop();
    speedPlayer.setLoop(this.loop);
    speedPlayer.setPlaybackSpeed(speed);
    this.activePlayer = speedPlayer;

    if (resumeAt !== undefined) {
      void speedPlayer.start(resumeAt);
    }
  }

  setLoop(loop: LoopWindow | undefined): void {
    this.loop = loop;
    this.activePlayer.setLoop?.(loop);
  }

  start(offset?: number, startAt?: number): Promise<void> | void {
    return this.activePlayer.start(offset, startAt);
  }

  stop(): void {
    this.activePlayer.stop();
  }

  pause(): void {
    this.activePlayer.pause();
  }

  setMasterVolume(volume: number): void {
    this.defaultPlayer.setMasterVolume(volume);
  }

  contextTimeForSongTime(songTime: number): number {
    return this.activePlayer.contextTimeForSongTime(songTime);
  }

  destroy(): void {
    this.disposed = true;
    this.speedPlayer?.destroy();
    this.speedPlayer = undefined;
    this.defaultPlayer.destroy();
  }

  private setTrackVolume(name: string, gain: number): void {
    this.trackVolumes.set(name, gain);
    this.defaultPlayer.audioTracks
      .find((track) => track.name === name)
      ?.setVolume(gain);
    this.speedPlayer?.audioTracks
      .find((track) => track.name === name)
      ?.setVolume(gain);
  }

  private ensureSpeedPlayer(): SpeedAudioPlayer {
    if (this.speedPlayer) {
      return this.speedPlayer;
    }

    const player = new SpeedAudioPlayer(
      [],
      () => this.handleEnded(player),
      this.getMinDurationSeconds,
      {
        context: this.defaultPlayer.context,
        masterGain: this.defaultPlayer.masterGain,
        duration: this.defaultPlayer.duration,
        tracks: this.defaultPlayer.audioTracks.map((track) => ({
          name: track.name,
          buffers: track.buffers,
        })),
      },
    );

    this.trackVolumes.forEach((gain, name) => {
      player.audioTracks.find((track) => track.name === name)?.setVolume(gain);
    });
    player.setLoop(this.loop);
    this.speedPlayer = player;

    return player;
  }

  private handleEnded(source: AudioPlayer): void {
    if (this.disposed || this.activePlayer !== source) {
      return;
    }

    this.onEnded();
  }
}
