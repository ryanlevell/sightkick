import { describe, expect, it } from 'vitest';
import { classifyRhythmMeasures } from './rhythm';
import { Measure, Note } from './types';

function measure(startTick: number, hits: [number, string[]][]): Measure {
  return {
    timeSig: [4, 4],
    sigChange: false,
    hasClef: false,
    isCompound: false,
    startTick,
    endTick: startTick + 1920,
    tuplets: [],
    notes: hits.map(
      ([offset, notes]) =>
        ({
          tick: startTick + offset,
          notes,
          duration: 'q',
          dots: 0,
          isRest: false,
        }) as Note,
    ),
  };
}

describe('classifyRhythmMeasures', () => {
  it('keeps groove variations rhythmic when a snare or kick is added or omitted', () => {
    const groove: [number, string[]][] = [
      [0, ['g/5/x2', 'f/4']],
      [240, ['g/5/x2']],
      [480, ['g/5/x2', 'c/5']],
      [720, ['g/5/x2']],
      [960, ['g/5/x2', 'f/4']],
      [1200, ['g/5/x2']],
      [1440, ['g/5/x2', 'c/5']],
      [1680, ['g/5/x2']],
    ];
    const variation: [number, string[]][] = groove.map(([tick, drums]) => [
      tick,
      tick === 480 ? ['g/5/x2'] : drums,
    ]);

    expect(
      classifyRhythmMeasures([
        measure(0, groove),
        measure(1920, variation),
        measure(3840, [[0, ['c/5']]]),
        measure(5760, []),
      ]),
    ).toEqual([true, true, true, false]);
  });

  it('marks a rapid snare or tom fill between simple grooves as complex', () => {
    const groove: [number, string[]][] = [
      [0, ['f/4']],
      [480, ['c/5']],
      [960, ['f/4']],
      [1440, ['c/5']],
    ];
    const snareRoll: [number, string[]][] = [0, 120, 240, 360].map((tick) => [
      tick,
      ['c/5'],
    ]);
    const tomFill: [number, string[]][] = [
      [0, ['c/5']],
      [240, ['e/5']],
      [480, ['c/5']],
      [720, ['d/5']],
    ];

    expect(
      classifyRhythmMeasures([
        measure(0, groove),
        measure(1920, snareRoll),
        measure(3840, groove),
        measure(5760, tomFill),
        measure(7680, groove),
      ]),
    ).toEqual([true, false, true, false, true]);
  });

  it('keeps repeated fast grooves rhythmic, including small variations', () => {
    const groove: [number, string[]][] = Array.from({ length: 16 }, (_, i) => [
      i * 120,
      i === 4 ? ['g/5/x2', 'c/5'] : ['g/5/x2', 'f/4'],
    ]);
    const variation: [number, string[]][] = groove.map(([tick, drums]) => [
      tick,
      tick === 480 ? ['g/5/x2'] : drums,
    ]);

    expect(
      classifyRhythmMeasures([
        measure(0, groove),
        measure(1920, variation),
        measure(3840, groove),
      ]),
    ).toEqual([true, true, true]);
  });

  it('recognizes a recurring two-measure groove with a fast bar', () => {
    const fast: [number, string[]][] = [0, 120, 240, 360].map((tick) => [
      tick,
      ['c/5'],
    ]);
    const simple: [number, string[]][] = [
      [0, ['g/5/x2']],
      [480, ['g/5/x2', 'c/5']],
    ];

    expect(
      classifyRhythmMeasures([
        measure(0, fast),
        measure(1920, simple),
        measure(3840, fast),
        measure(5760, simple),
      ]),
    ).toEqual([true, true, true, true]);
  });

  it('does not count a steady cymbal pulse or a few separate tom hits as a fill', () => {
    const pulse: [number, string[]][] = Array.from({ length: 16 }, (_, i) => [
      i * 120,
      ['g/5/x2'],
    ]);

    expect(
      classifyRhythmMeasures([
        measure(0, pulse),
        measure(1920, [
          [0, ['e/5']],
          [960, ['d/5']],
        ]),
      ]),
    ).toEqual([true, true]);
  });

  it('does not compare repeated patterns across different meters or empty bars', () => {
    const roll: [number, string[]][] = [0, 120, 240, 360].map((tick) => [
      tick,
      ['c/5'],
    ]);
    const otherMeter = measure(1920, roll);

    otherMeter.timeSig = [3, 4];

    expect(
      classifyRhythmMeasures([
        measure(0, roll),
        otherMeter,
        measure(3840, []),
        measure(5760, roll),
      ]),
    ).toEqual([false, false, false, false]);
  });
});
