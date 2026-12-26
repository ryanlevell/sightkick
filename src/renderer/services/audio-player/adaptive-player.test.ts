import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FakeAudioContext,
  installFetchByByteLength,
  installWebAudio,
} from './test-support';
import { AdaptiveAudioPlayer } from './adaptive-player';
import { TrackConfig } from './types';

const { streams } = vi.hoisted(() => ({
  streams: [] as {
    init: ReturnType<typeof vi.fn>;
    setSpeed: ReturnType<typeof vi.fn>;
    seek: ReturnType<typeof vi.fn>;
    produce: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  }[],
}));

vi.mock('./speed/stretch-stream', () => {
  class StretchStream {
    channels: Float32Array[] = [];

    init = vi.fn((channels: Float32Array[]) => {
      this.channels = channels;
    });

    setSpeed = vi.fn();

    seek = vi.fn();

    produce = vi.fn((frames: number) =>
      Promise.resolve(this.channels.map(() => new Float32Array(frames * 512))),
    );

    destroy = vi.fn();

    constructor() {
      streams.push(this);
    }
  }

  return { StretchStream };
});

const TRACKS: TrackConfig[] = [
  { name: 'drums', urls: ['drums.ogg'] },
  { name: 'guitar', urls: ['guitar.ogg'] },
];

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

let context: FakeAudioContext;

beforeEach(() => {
  streams.length = 0;
  context = installWebAudio();
  installFetchByByteLength(() => 100);
});

describe('AdaptiveAudioPlayer', () => {
  it('stays on DefaultAudioPlayer at 1x without creating a StretchStream', async () => {
    const player = new AdaptiveAudioPlayer(TRACKS, vi.fn());

    await player.ready;
    await player.start(0);

    expect(streams).toHaveLength(0);
    expect(player.playbackSpeed).toBe(1);
    expect(player.isInitialised).toBe(true);
    expect(context.bufferSources.length).toBeGreaterThan(0);

    player.destroy();
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('lazily creates SpeedAudioPlayer sharing context and decoded tracks when speed changes', async () => {
    const decodeSpy = vi.spyOn(context, 'decodeAudioData');
    const player = new AdaptiveAudioPlayer(TRACKS, vi.fn());

    await player.ready;
    expect(streams).toHaveLength(0);

    player.setPlaybackSpeed(0.5);
    await flush();

    expect(streams).toHaveLength(1);
    expect(decodeSpy).toHaveBeenCalledTimes(2);
    expect(player.playbackSpeed).toBe(0.5);

    player.destroy();
    expect(streams[0].destroy).toHaveBeenCalledTimes(1);
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('preserves stem volumes across default -> speed -> default transitions', async () => {
    const player = new AdaptiveAudioPlayer(TRACKS, vi.fn());

    await player.ready;
    player.audioTracks[0].setVolume(0.25);

    const beforeNodes = context.gainNodes.length;

    player.setPlaybackSpeed(0.75);
    await flush();

    const speedTrackGains = context.gainNodes.slice(beforeNodes);

    expect(
      speedTrackGains.some((node) =>
        node.gain.calls.some((call) => call.value === 0.25),
      ),
    ).toBe(true);

    player.audioTracks[0].setVolume(0.6);
    player.setPlaybackSpeed(1);
    await flush();

    expect(
      context.gainNodes.some((node) =>
        node.gain.calls.some((call) => call.value === 0.6),
      ),
    ).toBe(true);

    player.destroy();
  });

  it('resumes from the current time when switching mid-playback', async () => {
    const player = new AdaptiveAudioPlayer(TRACKS, vi.fn());

    await player.ready;
    await player.start(2);

    context.currentTime = 5;
    player.setPlaybackSpeed(0.5);
    await flush();

    expect(streams).toHaveLength(1);
    expect(streams[0].seek).toHaveBeenCalled();

    const targetSample = streams[0].seek.mock.calls.at(-1)?.[0];

    expect(targetSample).toBeCloseTo((7 / 0.5) * context.sampleRate, -4);

    player.setPlaybackSpeed(1);
    await flush();

    const latestStart = context.bufferSources.at(-1)?.starts[0];

    expect(latestStart?.offset).toBeCloseTo(7, 1);

    player.destroy();
  });

  it('only forwards onEnded from the active player', async () => {
    const onEnded = vi.fn();
    const player = new AdaptiveAudioPlayer(TRACKS, onEnded);

    await player.ready;
    await player.start(0);

    player.setPlaybackSpeed(0.5);
    await flush();

    expect(onEnded).not.toHaveBeenCalled();

    player.destroy();
  });
});
