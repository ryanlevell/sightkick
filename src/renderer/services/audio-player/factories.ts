import { DefaultAudioPlayer } from './default/player';
import { SpeedAudioPlayer } from './speed/player';
import { AdaptiveAudioPlayer } from './adaptive-player';
import { AudioPlayerFactory } from './types';

export type PlayerMode = 'default' | 'speed' | 'adaptive';

export const createDefaultPlayer: AudioPlayerFactory = (
  trackConfigs,
  onEnded,
  getMinDurationSeconds,
) => new DefaultAudioPlayer(trackConfigs, onEnded, getMinDurationSeconds);

export const createSpeedPlayer: AudioPlayerFactory = (
  trackConfigs,
  onEnded,
  getMinDurationSeconds,
) => new SpeedAudioPlayer(trackConfigs, onEnded, getMinDurationSeconds);

export const createAdaptivePlayer: AudioPlayerFactory = (
  trackConfigs,
  onEnded,
  getMinDurationSeconds,
) => new AdaptiveAudioPlayer(trackConfigs, onEnded, getMinDurationSeconds);

export function playerFactoryForMode(mode: PlayerMode): AudioPlayerFactory {
  if (mode === 'speed') {
    return createSpeedPlayer;
  }

  if (mode === 'adaptive') {
    return createAdaptivePlayer;
  }

  return createDefaultPlayer;
}
