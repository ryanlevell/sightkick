import { Measure, ParsedChart } from '../../../chart-parser/types';
import { InputMapping, ScoreData } from '../../../types';
import { secondsToTicks, ticksToSeconds } from '../../../chart-parser/timing';
import { TimeStore } from '../time-store';
import { lowerBound } from '../../helpers';
import { AudioPlayer } from '../audio-player/types';
import { playerFactoryForMode } from '../audio-player/factories';
import { Transport } from './transport';
import { Judge } from './judge';
import { GameRenderer } from './game-renderer';
import {
  EngineContext,
  EngineOptions,
  GameRendererRefs,
  EngineSettings,
  LoopRegion,
  PlaybackSnapshot,
  StrikeImprint,
} from './types';

export class Engine {
  private transport: Transport;
  private player: AudioPlayer | undefined;
  private judge = new Judge();
  private renderer = new GameRenderer((tick, key) =>
    this.judge.isHit(tick, key),
  );
  private onEndedCb: (score: ScoreData) => void;
  private chart: ParsedChart | undefined;
  private measures: Measure[] = [];
  private delaySeconds = 0;
  private hitOffsetSeconds = 0;
  private visualOffsetSeconds = 0;
  private mapping: InputMapping = {};
  private timeUnsub: () => void;
  private transportUnsub: () => void;
  private inputUnsub: () => void;
  private hitUnsub: () => void;
  private falseHitUnsub: () => void;
  private imprints: StrikeImprint[] = [];
  private imprintListeners = new Set<() => void>();
  private nextImprintId = 0;
  private loopRegion: LoopRegion | undefined;
  private previousChartTick: number | undefined;
  private noteTimes: { tick: number; time: number }[] = [];

  constructor(options: EngineOptions) {
    this.onEndedCb = options.onEnded;

    const createPlayer = playerFactoryForMode(options.player);

    this.transport = new Transport({
      trackData: options.trackData,
      isDev: options.isDev,
      createPlayer: (trackConfigs, onEnded, getMinDurationSeconds) => {
        this.player = createPlayer(
          trackConfigs,
          onEnded,
          getMinDurationSeconds,
        );

        return this.player;
      },
      onEnded: () => this.handleEnded(),
      onError: options.onError,
      onSeek: (tick, playbackStart) => {
        this.judge.rewindTo(tick);

        const snapshot = this.transport.getSnapshot();

        if (playbackStart && (!snapshot.isStarted || snapshot.isEnded)) {
          this.clearImprints();
        } else if (
          this.previousChartTick !== undefined &&
          tick <= this.previousChartTick
        ) {
          this.rewindImprints(tick);
        }

        this.previousChartTick = undefined;
        this.renderer.seek(
          !playbackStart && this.transport.getSnapshot().isPlaying,
        );
      },
    });
    this.timeUnsub = this.transport.timeStore.subscribe(this.handleFrame);
    this.transportUnsub = this.transport.subscribe(this.handleTransportChange);
    this.inputUnsub = options.subscribeInput((event) =>
      this.judge.handleInput(event),
    );
    this.hitUnsub = this.judge.onHit((pos, prefixes) =>
      this.renderer.paintHit(pos, prefixes),
    );
    this.falseHitUnsub = this.judge.onFalseHit((key) =>
      this.recordImprint(key),
    );
  }

  get timeStore(): TimeStore {
    return this.transport.timeStore;
  }

  subscribe = (listener: () => void): (() => void) =>
    this.transport.subscribe(listener);

  getSnapshot = (): PlaybackSnapshot => this.transport.getSnapshot();

  subscribeImprints = (listener: () => void): (() => void) => {
    this.imprintListeners.add(listener);

    return () => {
      this.imprintListeners.delete(listener);
    };
  };

  getImprints = (): StrikeImprint[] => this.imprints;

  setContext(context: EngineContext): void {
    const chartChanged =
      this.chart !== context.chart ||
      this.measures.length !== context.measures.length ||
      this.measures.some(
        (measure, index) => measure !== context.measures[index],
      );

    if (chartChanged) {
      this.clearImprints();
      this.previousChartTick = undefined;
    }

    this.chart = context.chart;
    this.measures = context.measures;
    this.delaySeconds = context.delaySeconds;
    this.mapping = context.mapping;

    if (chartChanged) {
      this.noteTimes = context.chart
        ? context.measures
            .flatMap((measure) => measure.notes)
            .filter((note) => !note.isRest)
            .map((note) => ({
              tick: note.tick,
              time: ticksToSeconds(
                note.tick,
                context.chart!.resolution,
                context.chart!.tempos,
              ),
            }))
            .sort((a, b) => a.tick - b.tick)
        : [];
    }

    this.renderer.setContext({
      chart: context.chart,
      renderData: context.renderData,
    });
    this.transport.setContext({
      chart: context.chart,
      measures: context.measures,
      delaySeconds: context.delaySeconds,
      countInEnabled: context.countInEnabled,
      finishAfterLastNote: context.finishAfterLastNote,
      minDurationSeconds: context.minDurationSeconds,
    });
    this.judge.setContext({
      chart: context.chart,
      measures: context.measures,
      mapping: context.mapping,
    });

    this.renderFrame();
  }

  setSettings(settings: EngineSettings): void {
    this.hitOffsetSeconds = (settings.hitOffsetMs ?? 0) / 1000;
    this.visualOffsetSeconds = (settings.visualOffsetMs ?? 0) / 1000;
    this.renderer.setSettings(settings.playheadStyle);
    this.renderFrame();
  }

  setClickSettings(volume: number, tone: number): void {
    this.transport.setClickSettings(volume, tone);
  }

  setMapping(mapping: InputMapping): void {
    this.mapping = mapping;
    this.judge.setContext({
      chart: this.chart,
      measures: this.measures,
      mapping,
    });
  }

  setRendererRefs(rendererRefs: GameRendererRefs): void {
    this.renderer.setRefs(rendererRefs);
    this.renderFrame();
  }

  setDev(isDev: boolean): void {
    this.transport.setDev(isDev);
  }

  setLoopRegion(region: LoopRegion | undefined): void {
    this.loopRegion = region;
    this.judge.setLoopRegion(region);
    this.transport.setLoopRegion(region);
  }

  play(): void {
    this.transport.play();
  }

  playFromTick(tick: number): void {
    this.transport.playFromTick(tick);
  }

  pause(): void {
    this.transport.pause();
  }

  cancel(): void {
    this.transport.cancel();
  }

  seekSeconds(seconds: number): void {
    this.transport.seekSeconds(seconds);
  }

  setStemVolume(name: string, gain: number): void {
    this.transport.setStemVolume(name, gain);
  }

  setMasterVolume(gain: number): void {
    this.transport.setMasterVolume(gain);
  }

  setPlaybackSpeed(speed: number): void {
    this.transport.setPlaybackSpeed(speed);
  }

  renderFrame(): void {
    if (!this.chart) {
      return;
    }

    const chartTime = this.transport.timeStore.get() - this.delaySeconds;
    const speed = this.transport.playbackSpeed;
    const visualTime = chartTime + this.visualOffsetSeconds * speed;
    const visualTick = secondsToTicks(
      visualTime,
      this.chart.resolution,
      this.chart.tempos,
    );
    const judgeTick = secondsToTicks(
      chartTime - this.hitOffsetSeconds * speed,
      this.chart.resolution,
      this.chart.tempos,
    );
    const chartTick = secondsToTicks(
      chartTime,
      this.chart.resolution,
      this.chart.tempos,
    );

    if (
      this.loopRegion &&
      this.previousChartTick !== undefined &&
      chartTick < this.previousChartTick
    ) {
      this.rewindImprints(this.loopRegion.startTick);
    }

    this.previousChartTick = chartTick;
    this.judge.setTick(judgeTick);
    this.renderer.render(
      visualTime,
      visualTick,
      this.transport.getSnapshot().isPlaying,
      speed,
    );
  }

  dispose(): void {
    this.renderer.stopRhythmLabel();
    this.timeUnsub();
    this.transportUnsub();
    this.inputUnsub();
    this.hitUnsub();
    this.falseHitUnsub();
    this.imprintListeners.clear();
    this.transport.dispose();
  }

  private recordImprint(key: string): void {
    const chart = this.chart;

    if (!chart) {
      return;
    }

    const time = this.transport.timeStore.get() - this.delaySeconds;
    const tick = secondsToTicks(time, chart.resolution, chart.tempos);
    const loop = this.loopRegion;
    const loopStart = loop
      ? ticksToSeconds(loop.startTick, chart.resolution, chart.tempos)
      : 0;
    const loopEnd = loop
      ? ticksToSeconds(loop.endTick, chart.resolution, chart.tempos)
      : 0;
    const span = loopEnd - loopStart;
    const window = 0.5 * this.transport.playbackSpeed + 1e-9;
    const hasNoteNear = (target: number) => {
      let index = lowerBound(
        this.noteTimes.length,
        (i) => this.noteTimes[i].time >= target - window,
      );

      while (
        index < this.noteTimes.length &&
        this.noteTimes[index].time <= target + window
      ) {
        const note = this.noteTimes[index];

        if (
          !loop ||
          (note.tick >= loop.startTick && note.tick < loop.endTick)
        ) {
          return true;
        }

        index += 1;
      }

      return false;
    };
    const near =
      hasNoteNear(time) ||
      (loop &&
        span > 0 &&
        (hasNoteNear(time - span) || hasNoteNear(time + span)));

    if (
      !near ||
      !this.measures.some((m) => tick >= m.startTick && tick < m.endTick)
    ) {
      return;
    }

    this.imprints = [...this.imprints, { id: this.nextImprintId++, tick, key }];
    this.imprintListeners.forEach((listener) => listener());
  }

  private rewindImprints(tick: number): void {
    const retained = this.imprints.filter((imprint) => imprint.tick < tick);

    if (retained.length !== this.imprints.length) {
      this.imprints = retained;
      this.imprintListeners.forEach((listener) => listener());
    }
  }

  private clearImprints(): void {
    this.rewindImprints(-Infinity);
  }

  private handleFrame = (): void => {
    this.renderFrame();
  };

  private handleTransportChange = (): void => {
    const isPlaying = this.transport.getSnapshot().isPlaying;

    this.judge.setEnabled(isPlaying);

    if (!isPlaying) {
      this.renderer.stopRhythmLabel();
    }
  };

  private handleEnded(): void {
    this.onEndedCb({
      hitNotes: this.judge.hitCount,
      falseHits: this.judge.falseHitCount,
      totalNotes: this.totalNotes(),
    });
  }

  private totalNotes(): number {
    return this.measures
      .flatMap((measure) => measure.notes)
      .filter((note) => !note.isRest)
      .reduce((sum, note) => sum + note.notes.length, 0);
  }
}
