import { KEY_TO_ELEMENT } from './constants';
import { Measure } from './types';

export const DRUM_NAMES: Record<string, string> = {
  kick: 'Kick',
  snare: 'Snare',
  hihat: 'Hi-Hat',
  ride: 'Ride',
  crash: 'Crash',
  tom1: 'Tom 1',
  tom2: 'Tom 2',
  tom3: 'Tom 3',
};

export function drumElements(keys: string[]): string[] {
  return [...new Set(keys.map((key) => KEY_TO_ELEMENT[key]).filter(Boolean))];
}

interface DrumHit {
  tick: number;
  drums: string[];
}

interface MeasurePattern {
  measure: Measure;
  hits: DrumHit[];
  events: Set<string>;
}

function pattern(measure: Measure): MeasurePattern {
  const grouped = new Map<number, Set<string>>();

  measure.notes.forEach((note) => {
    if (note.isRest) {
      return;
    }

    const tick = note.tick - measure.startTick;
    const drums = grouped.get(tick) ?? new Set<string>();

    note.notes.forEach((key) => drums.add(KEY_TO_ELEMENT[key] ?? key));
    grouped.set(tick, drums);
  });

  const hits = Array.from(grouped, ([tick, drums]) => ({
    tick,
    drums: [...drums],
  })).sort((a, b) => a.tick - b.tick);
  const events = new Set(
    hits.flatMap(({ tick, drums }) => drums.map((drum) => `${tick}:${drum}`)),
  );

  return { measure, hits, events };
}

function sameMeter(a: MeasurePattern, b: MeasurePattern): boolean {
  return (
    a.events.size > 0 &&
    b.events.size > 0 &&
    a.measure.timeSig[0] === b.measure.timeSig[0] &&
    a.measure.timeSig[1] === b.measure.timeSig[1] &&
    a.measure.endTick - a.measure.startTick ===
      b.measure.endTick - b.measure.startTick
  );
}

function similar(a: MeasurePattern, b: MeasurePattern): boolean {
  if (!sameMeter(a, b)) {
    return false;
  }

  const common = [...a.events].filter((event) => b.events.has(event)).length;

  return common / Math.max(a.events.size, b.events.size) >= 0.7;
}

function longestRun(hits: DrumHit[], maxGap: number): number {
  let longest = 0;
  let length = 0;
  let previous: number | undefined;

  hits.forEach(({ tick }) => {
    length =
      previous !== undefined && tick - previous <= maxGap ? length + 1 : 1;
    longest = Math.max(longest, length);
    previous = tick;
  });

  return longest;
}

function isComplexFill({ measure, hits }: MeasurePattern): boolean {
  const beats = measure.isCompound
    ? measure.timeSig[0] / 3
    : measure.timeSig[0];
  const beatTicks = (measure.endTick - measure.startTick) / beats;
  const tomHits = hits.filter(({ drums }) =>
    drums.some((drum) => drum.startsWith('tom')),
  );
  const drumHits = hits.filter(({ drums }) =>
    drums.some((drum) => !['hihat', 'ride', 'crash'].includes(drum)),
  );

  if (longestRun(tomHits, beatTicks / 2) >= 3) {
    return true;
  }

  if (longestRun(drumHits, beatTicks / 3) >= 4) {
    return true;
  }

  for (let i = 0; i + 3 < drumHits.length; i++) {
    const run = drumHits.slice(i, i + 4);

    if (
      longestRun(run, beatTicks / 2) === 4 &&
      run.filter(({ drums }) => drums.some((drum) => drum.startsWith('tom')))
        .length >= 2
    ) {
      return true;
    }
  }

  return false;
}

export function classifyRhythmMeasures(measures: Measure[]): boolean[] {
  const patterns = measures.map(pattern);

  return patterns.map((current, index) => {
    if (current.events.size === 0) {
      return false;
    }

    if (!isComplexFill(current)) {
      return true;
    }

    return [-2, -1, 1, 2].some((offset) => {
      const neighbor = patterns[index + offset];
      const between = patterns[index + Math.sign(offset)];

      return (
        neighbor !== undefined &&
        between !== undefined &&
        sameMeter(current, between) &&
        similar(current, neighbor)
      );
    });
  });
}
