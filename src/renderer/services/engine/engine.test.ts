import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Stave, StaveNote } from 'vexflow';
import { TrackConfig } from '../audio-player';
import {
  Measure,
  Note,
  ParsedChart,
  RenderData,
  RenderedNote,
} from '../../../chart-parser/types';
import { InputEvent } from '../../input/types';
import { Engine } from './engine';
import { EngineContext } from './types';

vi.mock('../click-track/metronome', () => ({
  renderClickBuffers: vi.fn(() => ({ downbeat: {}, beat: {} })),
}));

const { MockAudioPlayer } = vi.hoisted(() => {
  const fakeContext = () => ({
    state: 'running',
    currentTime: 0,
    destination: {},
    resume: () => Promise.resolve(),
    createGain: () => ({
      gain: {
        value: 0,
        setValueAtTime: () => {},
        linearRampToValueAtTime: () => {},
        cancelScheduledValues: () => {},
      },
      connect: () => {},
      disconnect: () => {},
    }),
    createBufferSource: () => ({
      buffer: undefined,
      connect: () => {},
      start: () => {},
      stop: () => {},
      addEventListener: () => {},
    }),
  });

  class MockAudioPlayerImpl {
    static instances: MockAudioPlayerImpl[] = [];
    onEnded: () => void;
    ready = Promise.resolve([]);
    context = fakeContext();
    audioTracks: { name: string; setVolume: () => void }[] = [];
    currentTime = 0;
    duration = 100;
    isInitialised = false;
    startedAt = -1;
    offset = 0;
    start = vi.fn((offset = 0, startAt?: number) => {
      this.isInitialised = true;
      this.offset = offset;
      this.startedAt = startAt ?? this.context.currentTime;
      this.currentTime = offset;
    });
    pause = vi.fn();
    stop = vi.fn();
    setMasterVolume = vi.fn();
    playbackSpeed = 1;
    setPlaybackSpeed = vi.fn((speed: number) => {
      this.playbackSpeed = speed;
    });
    destroy = vi.fn();

    contextTimeForSongTime(songTime: number) {
      return this.startedAt < 0
        ? this.context.currentTime
        : this.startedAt + (songTime - this.offset);
    }

    constructor(_trackData: unknown, onEnded: () => void) {
      this.onEnded = onEnded;
      MockAudioPlayerImpl.instances.push(this);
    }
  }

  return { MockAudioPlayer: MockAudioPlayerImpl };
});

vi.mock('../audio-player/factories', () => ({
  playerFactoryForMode: () => (trackData: unknown, onEnded: () => void) =>
    new MockAudioPlayer(trackData, onEnded),
}));

type MockPlayer = {
  onEnded: () => void;
  context: { currentTime: number };
  currentTime: number;
  start: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  setMasterVolume: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
};

const TRACKS: TrackConfig[] = [{ name: 'drums', urls: ['d.ogg'] }];
const CHART = {
  resolution: 480,
  tempos: [{ tick: 0, beatsPerMinute: 120, msTime: 0 }],
} as unknown as ParsedChart;

function svgEl(): SVGElement {
  return document.createElementNS(
    'http://www.w3.org/2000/svg',
    'path',
  ) as SVGElement;
}

function staveNote(keys: string[], isRest = false): StaveNote {
  const noteHeads = keys.map(() => {
    const el = svgEl();

    el.style.fill = '';

    return { getSVGElement: () => el };
  });

  return {
    isRest: () => isRest,
    getKeys: () => keys,
    getAbsoluteX: () => 0,
    noteHeads,
  } as unknown as StaveNote;
}

function fakeStave(): Stave {
  return {
    getX: () => 0,
    getY: () => 10,
    getWidth: () => 100,
    getHeight: () => 40,
  } as unknown as Stave;
}

function rendered(tick: number, note: StaveNote): RenderedNote {
  return { tick, note };
}

function measureData(
  startTick: number,
  endTick: number,
  notes: RenderedNote[],
  modelNotes: Note[] = [],
): RenderData {
  return {
    stave: fakeStave(),
    measure: {
      startTick,
      endTick,
      notes: modelNotes,
      timeSig: [4, 4],
    } as unknown as Measure,
    renderedNotes: notes,
    yOffset: 0,
  };
}

function hasClass(note: StaveNote, cls: string, head = 0): boolean {
  return (
    note.noteHeads[head].getSVGElement() as SVGElement
  ).classList.contains(cls);
}

function uncolored(note: StaveNote, head = 0): boolean {
  return (
    !hasClass(note, 'vf-note-hit', head) &&
    !hasClass(note, 'vf-note-missed', head)
  );
}

function getPlayerInstances(): MockPlayer[] {
  return MockAudioPlayer.instances as unknown as MockPlayer[];
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

let inputListeners: Set<(event: InputEvent) => void>;

function emitInput(controlId: string, value = 100) {
  inputListeners.forEach((listener) => listener({ controlId, value }));
}

async function setup(over: Partial<EngineContext> = {}) {
  const onEnded = vi.fn();
  const onError = vi.fn();
  const engine = new Engine({
    trackData: TRACKS,
    isDev: false,
    player: 'default',
    subscribeInput: (listener) => {
      inputListeners.add(listener);

      return () => {
        inputListeners.delete(listener);
      };
    },
    onEnded,
    onError,
  });
  const renderData = over.renderData ?? [];

  engine.setSettings({ playheadStyle: 'Cursor' });
  engine.setContext({
    chart: CHART,
    measures: renderData.map((rd) => rd.measure),
    renderData,
    delaySeconds: 0,
    minDurationSeconds: 0,
    countInEnabled: false,
    mapping: {},
    ...over,
  });

  await flush();

  const [player] = getPlayerInstances();

  return { engine, onEnded, player };
}

let frameQueue: FrameRequestCallback[] = [];

function flushFrame() {
  const callbacks = frameQueue;

  frameQueue = [];
  callbacks.forEach((cb) => cb(0));
}

function advanceClockTo(
  player: { context: { currentTime: number } },
  t: number,
) {
  player.context.currentTime = t;
  flushFrame();
}

beforeEach(() => {
  inputListeners = new Set();
  frameQueue = [];
  MockAudioPlayer.instances.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frameQueue.push(cb);

    return frameQueue.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Engine', () => {
  it('imprints only false strikes near notes at their actual chart time', async () => {
    const { engine, onEnded, player } = await setup({
      renderData: [
        measureData(
          0,
          3840,
          [rendered(960, staveNote(['e/5']))],
          [{ tick: 960, isRest: false, notes: ['e/5'] } as Note],
        ),
      ],
      mapping: { hihat: ['hat'], snare: ['snare'], tom1: ['tom'] },
    });
    const listener = vi.fn();

    engine.subscribeImprints(listener);
    engine.playFromTick(0);
    engine.timeStore.set(0.49);
    emitInput('hat');
    expect(engine.getImprints()).toHaveLength(0);
    engine.timeStore.set(0.5);
    emitInput('hat');
    engine.timeStore.set(0.8);
    emitInput('hat');
    engine.timeStore.set(1);
    emitInput('snare');
    emitInput('tom');
    emitInput('tom');
    emitInput('unknown');
    emitInput('hat', 0);

    expect(
      engine.getImprints().map(({ tick, key }) => ({ tick, key })),
    ).toEqual([
      { tick: 480, key: 'g/5' },
      { tick: 768, key: 'g/5' },
      { tick: 960, key: 'c/5' },
      { tick: 960, key: 'e/5' },
    ]);
    expect(listener).toHaveBeenCalledTimes(4);
    player.onEnded();
    expect(onEnded).toHaveBeenCalledWith({
      hitNotes: 1,
      falseHits: 5,
      totalNotes: 1,
    });
    engine.dispose();
  });

  it('uses real playback time for proximity and keeps offsets out of placement', async () => {
    const { engine } = await setup({
      renderData: [
        measureData(
          0,
          3840,
          [rendered(960, staveNote(['e/5']))],
          [{ tick: 960, isRest: false, notes: ['e/5'] } as Note],
        ),
      ],
      mapping: { snare: ['snare'] },
    });

    engine.setPlaybackSpeed(0.5);
    engine.setSettings({
      playheadStyle: 'Cursor',
      hitOffsetMs: 200,
      visualOffsetMs: 300,
    });
    engine.playFromTick(0);
    engine.timeStore.set(0.74);
    emitInput('snare');
    expect(engine.getImprints()).toHaveLength(0);
    engine.timeStore.set(0.75);
    emitInput('snare');
    expect(engine.getImprints()[0]).toMatchObject({ tick: 720, key: 'c/5' });
    engine.dispose();
  });

  it('measures proximity in seconds across tempo changes', async () => {
    const chart = {
      resolution: 480,
      tempos: [
        { tick: 0, beatsPerMinute: 120, msTime: 0 },
        { tick: 480, beatsPerMinute: 60, msTime: 500 },
      ],
    } as unknown as ParsedChart;
    const { engine } = await setup({
      chart,
      renderData: [
        measureData(
          0,
          3840,
          [rendered(960, staveNote(['e/5']))],
          [{ tick: 960, isRest: false, notes: ['e/5'] } as Note],
        ),
      ],
      mapping: { snare: ['snare'] },
    });

    engine.playFromTick(0);
    engine.timeStore.set(0.99);
    emitInput('snare');
    engine.timeStore.set(1);
    emitInput('snare');
    expect(engine.getImprints()).toMatchObject([{ tick: 720, key: 'c/5' }]);
    engine.dispose();
  });

  it('imprints late and velocity-rejected strikes and clears them for a fresh run', async () => {
    const { engine, player } = await setup({
      renderData: [
        measureData(
          0,
          3840,
          [rendered(960, staveNote(['c/5']))],
          [
            {
              tick: 960,
              isRest: false,
              notes: ['c/5'],
              accents: ['c/5'],
            } as Note,
          ],
        ),
      ],
      mapping: { snare: ['snare'] },
    });

    engine.playFromTick(0);
    engine.timeStore.set(1);
    emitInput('snare', 70);
    engine.timeStore.set(1.3);
    emitInput('snare');
    expect(engine.getImprints().map((i) => i.tick)).toEqual([960, 1248]);
    player.onEnded();
    engine.playFromTick(1920);
    expect(engine.getImprints()).toHaveLength(0);
    engine.dispose();
  });

  it('retains imprints on layout refresh and removes later ones on rewind and loop wrap', async () => {
    const data = measureData(
      0,
      3840,
      [rendered(960, staveNote(['e/5'])), rendered(2880, staveNote(['e/5']))],
      [
        { tick: 960, isRest: false, notes: ['e/5'] } as Note,
        { tick: 2880, isRest: false, notes: ['e/5'] } as Note,
      ],
    );
    const context = {
      chart: CHART,
      measures: [data.measure],
      renderData: [data],
      delaySeconds: 0,
      minDurationSeconds: 0,
      countInEnabled: false,
      mapping: { snare: ['snare'] },
    };
    const { engine } = await setup(context);

    engine.playFromTick(0);
    engine.timeStore.set(1);
    emitInput('snare');
    engine.timeStore.set(3);
    emitInput('snare');
    engine.setContext({ ...context, renderData: [{ ...data }] });
    expect(engine.getImprints()).toHaveLength(2);
    engine.seekSeconds(2);
    expect(engine.getImprints().map((i) => i.tick)).toEqual([960]);
    engine.setLoopRegion({ startTick: 1920, endTick: 3840 });
    engine.timeStore.set(3);
    emitInput('snare');
    expect(engine.getImprints()).toHaveLength(2);
    engine.timeStore.set(3.9);
    engine.timeStore.set(2.1);
    expect(engine.getImprints().map((i) => i.tick)).toEqual([960]);
    engine.setContext({
      ...context,
      measures: [{ ...data.measure }],
    });
    expect(engine.getImprints()).toHaveLength(0);
    engine.dispose();
  });

  it('delegates transport to playback and reflects state', async () => {
    const { engine, player } = await setup({
      renderData: [measureData(0, 1920, [])],
    });

    engine.playFromTick(0);

    expect(player.start).toHaveBeenCalledTimes(1);
    expect(engine.getSnapshot().isPlaying).toBe(true);
  });

  it('forwards master volume changes to the player', async () => {
    const { engine, player } = await setup({
      renderData: [measureData(0, 1920, [])],
    });

    engine.setMasterVolume(0.6);

    expect(player.setMasterVolume).toHaveBeenCalledWith(0.6);
  });

  it('forwards the score on ended, counting only non-rest model notes', async () => {
    const { onEnded, player } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [],
          [
            { isRest: false, notes: ['c/5', 'g/5'] } as Note,
            { isRest: true, notes: ['x'] } as Note,
            { isRest: false, notes: ['f/4'] } as Note,
          ],
        ),
      ],
    });

    player.onEnded();

    expect(onEnded).toHaveBeenCalledWith({
      hitNotes: 0,
      falseHits: 0,
      totalNotes: 3,
    });
  });

  it('positions the cursor element from the current time', async () => {
    const note = staveNote(['c/5'], true);
    const { engine } = await setup({
      renderData: [measureData(0, 1920, [rendered(0, note)])],
    });
    const cursorEl = document.createElement('div');

    engine.setRendererRefs({ cursorEl, highlightEls: [] });
    engine.timeStore.set(1);

    expect(cursorEl.style.display).toBe('');
    expect(cursorEl.style.transform).toBe(
      'translate3d(50px, 10px, 0) translateX(-50%)',
    );
    expect(cursorEl.style.height).toBe('70px');
  });

  it('hides the cursor when the playhead style is not Cursor', async () => {
    const note = staveNote(['c/5'], true);
    const { engine } = await setup({
      renderData: [measureData(0, 1920, [rendered(0, note)])],
    });

    engine.setSettings({ playheadStyle: 'Measure' });

    const cursorEl = document.createElement('div');

    engine.setRendererRefs({ cursorEl, highlightEls: [] });
    engine.timeStore.set(1);

    expect(cursorEl.style.display).toBe('none');
  });

  it('toggles the active measure highlight in Measure mode', async () => {
    const { engine } = await setup({
      renderData: [
        measureData(0, 1920, [rendered(0, staveNote(['c/5'], true))]),
        measureData(1920, 3840, [rendered(1920, staveNote(['c/5'], true))]),
      ],
    });

    engine.setSettings({ playheadStyle: 'Measure' });

    const a = document.createElement('div');
    const b = document.createElement('div');

    engine.setRendererRefs({ cursorEl: undefined, highlightEls: [a, b] });
    engine.timeStore.set(2.1);

    expect(b.style.border).toContain('var(--color-accent-bright)');
    expect(b.style.backgroundColor).toBe('var(--color-accent-soft-bg)');
    expect(a.style.backgroundColor).toBe('');
  });

  it('progress-colours notes before the active note', async () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const n2 = staveNote(['e/5']);
    const { engine } = await setup({
      renderData: [
        measureData(0, 1920, [
          rendered(0, n0),
          rendered(240, n1),
          rendered(480, n2),
        ]),
      ],
    });

    engine.setSettings({ playheadStyle: 'Cursor' });
    engine.setRendererRefs({
      cursorEl: document.createElement('div'),
      highlightEls: [],
    });
    engine.timeStore.set(0.5);

    expect(hasClass(n0, 'vf-note-missed')).toBe(true);
    expect(hasClass(n1, 'vf-note-missed')).toBe(true);
    expect(uncolored(n2)).toBe(true);
  });

  it('registers an input hit and hides the struck note head', async () => {
    const note = staveNote(['c/5']);
    const { engine, onEnded, player } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [rendered(480, note)],
          [{ tick: 480, isRest: false, notes: ['c/5'] } as Note],
        ),
      ],
    });

    engine.setSettings({ playheadStyle: 'Cursor' });
    engine.setRendererRefs({
      cursorEl: document.createElement('div'),
      highlightEls: [],
    });
    engine.setMapping({ snare: ['midi:38'] });
    engine.playFromTick(0);
    engine.seekSeconds(0.5);

    emitInput('midi:38');

    expect(hasClass(note, 'vf-note-hit')).toBe(true);

    player.onEnded();
    expect(onEnded).toHaveBeenCalledWith(
      expect.objectContaining({ hitNotes: 1, falseHits: 0 }),
    );
  });

  it('prunes a false hit made ahead of a seek when seeking back', async () => {
    const note = staveNote(['c/5']);
    const { engine, onEnded, player } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [rendered(480, note)],
          [{ tick: 480, isRest: false, notes: ['c/5'] } as Note],
        ),
      ],
    });

    engine.setMapping({ crash: ['midi:49'] });
    engine.playFromTick(0);
    engine.seekSeconds(0.5);
    emitInput('midi:49');
    engine.seekSeconds(0.1);

    player.onEnded();
    expect(onEnded).toHaveBeenCalledWith(
      expect.objectContaining({ falseHits: 0 }),
    );
  });

  it('clears a hit on the opening note when restarting from tick zero', async () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['c/5']);
    const { engine } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [rendered(0, n0), rendered(480, n1)],
          [
            { tick: 0, isRest: false, notes: ['c/5'] } as Note,
            { tick: 480, isRest: false, notes: ['c/5'] } as Note,
          ],
        ),
      ],
    });

    engine.setRendererRefs({
      cursorEl: document.createElement('div'),
      highlightEls: [],
    });
    engine.setMapping({ snare: ['midi:38'] });
    engine.playFromTick(0);
    emitInput('midi:38');

    expect(hasClass(n0, 'vf-note-hit')).toBe(true);

    engine.seekSeconds(1);
    engine.playFromTick(0);

    expect(uncolored(n0)).toBe(true);
  });

  it('does not register input hits before playback starts', async () => {
    const note = staveNote(['c/5']);
    const { engine } = await setup({
      renderData: [measureData(0, 1920, [rendered(480, note)])],
    });

    engine.setSettings({ playheadStyle: 'Cursor' });
    engine.setMapping({ snare: ['midi:38'] });
    engine.timeStore.set(1);

    emitInput('midi:38');

    expect(uncolored(note)).toBe(true);
  });

  it('does not score input during the count-in, only once playing', async () => {
    const note = staveNote(['c/5']);
    const { engine, player } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [rendered(480, note)],
          [{ tick: 480, isRest: false, notes: ['c/5'] } as Note],
        ),
      ],
      countInEnabled: true,
    });

    engine.setRendererRefs({
      cursorEl: document.createElement('div'),
      highlightEls: [],
    });
    engine.setMapping({ snare: ['midi:38'] });

    engine.playFromTick(0);
    engine.timeStore.set(0.5);
    emitInput('midi:38');

    expect(uncolored(note)).toBe(true);

    advanceClockTo(player, 5);
    flushFrame();
    engine.timeStore.set(0.5);
    emitInput('midi:38');

    expect(hasClass(note, 'vf-note-hit')).toBe(true);
  });

  it('stops scoring input after dispose', async () => {
    const { engine } = await setup();

    expect(inputListeners.size).toBe(1);

    engine.dispose();

    expect(inputListeners.size).toBe(0);
  });

  it('destroys the player on dispose', async () => {
    const { engine, player } = await setup();

    engine.dispose();

    expect(player.destroy).toHaveBeenCalledTimes(1);
  });

  it('scores an early hit near the loop seam on the first bar of the loop instead of the post-loop bar and preserves it across wrap', async () => {
    const preLoopNote = staveNote(['c/5']);
    const loopStartNote = staveNote(['c/5']);
    const loopEndBeatNote = staveNote(['f/4']);
    const postLoopNote = staveNote(['c/5']);
    const { engine, player } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [rendered(0, preLoopNote)],
          [{ tick: 0, isRest: false, notes: ['c/5'] } as Note],
        ),
        measureData(
          1920,
          3840,
          [rendered(1920, loopStartNote), rendered(3360, loopEndBeatNote)],
          [
            { tick: 1920, isRest: false, notes: ['c/5'] } as Note,
            { tick: 3360, isRest: false, notes: ['f/4'] } as Note,
          ],
        ),
        measureData(
          3840,
          5760,
          [rendered(3840, postLoopNote)],
          [{ tick: 3840, isRest: false, notes: ['c/5'] } as Note],
        ),
      ],
    });

    engine.setRendererRefs({
      cursorEl: document.createElement('div'),
      highlightEls: [],
    });
    engine.setMapping({ snare: ['midi:38'] });
    engine.setLoopRegion({ startTick: 1920, endTick: 3840 });
    engine.play();
    await flush();

    player.currentTime = 2.0;
    advanceClockTo(player, 0.1);
    emitInput('midi:38');
    expect(hasClass(loopStartNote, 'vf-note-hit')).toBe(true);

    player.currentTime = 3.96;
    advanceClockTo(player, 1.96);

    emitInput('midi:38');

    expect(hasClass(postLoopNote, 'vf-note-hit')).toBe(false);
    expect(hasClass(preLoopNote, 'vf-note-hit')).toBe(false);
    expect(hasClass(loopStartNote, 'vf-note-hit')).toBe(true);

    player.currentTime = 2.0;
    advanceClockTo(player, 2.05);

    expect(hasClass(loopStartNote, 'vf-note-hit')).toBe(true);
    expect(hasClass(preLoopNote, 'vf-note-hit')).toBe(false);
    expect(hasClass(postLoopNote, 'vf-note-hit')).toBe(false);
  });

  it('shifts only the judge midpoint forward for a positive hit timing offset without moving the cursor', async () => {
    const note = staveNote(['c/5']);
    const { engine, player } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [rendered(480, note)],
          [{ tick: 480, isRest: false, notes: ['c/5'] } as Note],
        ),
      ],
    });
    const cursorEl = document.createElement('div');

    engine.setRendererRefs({ cursorEl, highlightEls: [] });
    engine.setMapping({ snare: ['midi:38'] });
    engine.play();
    await flush();

    player.currentTime = 0.7;
    advanceClockTo(player, 0.7);

    const cursorTransformAtDefault = cursorEl.style.transform;

    emitInput('midi:38');
    expect(hasClass(note, 'vf-note-hit')).toBe(false);

    engine.setSettings({ playheadStyle: 'Cursor', hitOffsetMs: 200 });
    expect(cursorEl.style.transform).toBe(cursorTransformAtDefault);

    emitInput('midi:38');
    expect(hasClass(note, 'vf-note-hit')).toBe(true);
  });

  it('shifts only the judge midpoint backward for a negative hit timing offset without moving the cursor', async () => {
    const note = staveNote(['c/5']);
    const { engine, player } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [rendered(960, note)],
          [{ tick: 960, isRest: false, notes: ['c/5'] } as Note],
        ),
      ],
    });
    const cursorEl = document.createElement('div');

    engine.setRendererRefs({ cursorEl, highlightEls: [] });
    engine.setMapping({ snare: ['midi:38'] });
    engine.play();
    await flush();

    player.currentTime = 0.8;
    advanceClockTo(player, 0.8);

    const cursorTransformAtDefault = cursorEl.style.transform;

    emitInput('midi:38');
    expect(hasClass(note, 'vf-note-hit')).toBe(false);

    engine.setSettings({ playheadStyle: 'Cursor', hitOffsetMs: -200 });
    expect(cursorEl.style.transform).toBe(cursorTransformAtDefault);

    emitInput('midi:38');
    expect(hasClass(note, 'vf-note-hit')).toBe(true);
  });

  it('scales hit timing offset by playback speed so real-time lag stays constant', async () => {
    const note = staveNote(['c/5']);
    const { engine, player } = await setup({
      renderData: [
        measureData(
          0,
          1920,
          [rendered(480, note)],
          [{ tick: 480, isRest: false, notes: ['c/5'] } as Note],
        ),
      ],
    });

    engine.setRendererRefs({
      cursorEl: document.createElement('div'),
      highlightEls: [],
    });
    engine.setMapping({ snare: ['midi:38'] });
    engine.setSettings({ playheadStyle: 'Cursor', hitOffsetMs: 200 });
    engine.setPlaybackSpeed(0.5);
    engine.play();
    await flush();

    // At 0.5x speed, 200ms wall-clock offset equals 100ms in song time.
    // Note is at 0.5s; at 0.6s chartTime, judgeTime = 0.6 - 0.1 = 0.5s (dead center).
    // At 0.8s chartTime, judgeTime = 0.8 - 0.1 = 0.7s (outside ±0.1s window).
    player.currentTime = 0.8;
    advanceClockTo(player, 0.8);
    emitInput('midi:38');
    expect(hasClass(note, 'vf-note-hit')).toBe(false);

    player.currentTime = 0.6;
    advanceClockTo(player, 0.6);
    emitInput('midi:38');
    expect(hasClass(note, 'vf-note-hit')).toBe(true);
  });

  it('shifts the visual cursor without shifting judge timing for a visual offset', async () => {
    const restNote = staveNote(['c/5'], true);
    const { engine } = await setup({
      renderData: [measureData(0, 1920, [rendered(0, restNote)])],
    });
    const cursorEl = document.createElement('div');

    engine.setRendererRefs({ cursorEl, highlightEls: [] });
    engine.timeStore.set(1);

    // At t = 1.0s (tick 960 / 1920), stave width is 100 -> x = 50px.
    expect(cursorEl.style.transform).toBe(
      'translate3d(50px, 10px, 0) translateX(-50%)',
    );

    // +200ms visual offset draws at t = 1.2s (tick 1152 / 1920) -> x = 60px.
    engine.setSettings({ playheadStyle: 'Cursor', visualOffsetMs: 200 });
    expect(cursorEl.style.transform).toBe(
      'translate3d(60px, 10px, 0) translateX(-50%)',
    );

    // -200ms visual offset draws at t = 0.8s (tick 768 / 1920) -> x = 40px.
    engine.setSettings({ playheadStyle: 'Cursor', visualOffsetMs: -200 });
    expect(cursorEl.style.transform).toBe(
      'translate3d(40px, 10px, 0) translateX(-50%)',
    );
  });

  it('scales visual offset by playback speed and leaves judge timing unchanged', async () => {
    const note = staveNote(['c/5']);
    const restNote = staveNote(['c/5'], true);
    const { engine, player } = await setup({
      renderData: [
        measureData(0, 1920, [rendered(0, restNote)]),
        measureData(
          1920,
          3840,
          [rendered(2400, note)],
          [{ tick: 2400, isRest: false, notes: ['c/5'] } as Note],
        ),
      ],
    });
    const cursorEl = document.createElement('div');

    engine.setRendererRefs({ cursorEl, highlightEls: [] });
    engine.setMapping({ snare: ['midi:38'] });
    engine.setSettings({ playheadStyle: 'Cursor', visualOffsetMs: 200 });
    engine.setPlaybackSpeed(0.5);
    engine.play();
    await flush();

    // At 0.5x speed, +200ms wall-clock visual offset = +100ms song time.
    // At t = 1.0s -> visualTime = 1.1s (tick 1056 / 1920) -> x = 55px.
    player.currentTime = 1.0;
    advanceClockTo(player, 1.0);

    const match = cursorEl.style.transform.match(/translate3d\(([\d.]+)px,/);

    expect(Number(match?.[1])).toBeCloseTo(55, 5);

    // Note is at tick 2400 (2.5s). At chartTime = 2.3s (200ms early for judge),
    // visualTime is 2.4s (within ±100ms), yet judge stays at 2.3s -> miss.
    player.currentTime = 2.3;
    advanceClockTo(player, 2.3);
    emitInput('midi:38');
    expect(hasClass(note, 'vf-note-hit')).toBe(false);

    // At chartTime = 2.5s, judge hits the note directly.
    player.currentTime = 2.5;
    advanceClockTo(player, 2.5);
    emitInput('midi:38');
    expect(hasClass(note, 'vf-note-hit')).toBe(true);
  });
});
