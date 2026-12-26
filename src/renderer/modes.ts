import { GameMode, PlayheadStyle } from './types';

export interface ModePolicy {
  player: 'default' | 'speed' | 'adaptive';
  scoring: boolean;
  finishAfterLastNote: boolean;
  allowScrubbing: boolean;
  looping: boolean;
  speedControl: boolean;
  playheadOverride?: PlayheadStyle;
  parkAtStartOnEnd: boolean;
}

export const MODE_POLICIES: Record<GameMode, ModePolicy> = {
  perform: {
    player: 'adaptive',
    scoring: true,
    finishAfterLastNote: true,
    allowScrubbing: false,
    looping: false,
    speedControl: true,
    parkAtStartOnEnd: false,
  },
  practice: {
    player: 'speed',
    scoring: false,
    finishAfterLastNote: false,
    allowScrubbing: true,
    looping: true,
    speedControl: true,
    playheadOverride: 'Cursor',
    parkAtStartOnEnd: true,
  },
};

export function resolveModePolicy(gameMode: GameMode | undefined): ModePolicy {
  return MODE_POLICIES[gameMode ?? 'perform'];
}
