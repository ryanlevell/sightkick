import { describe, expect, it } from 'vitest';
import { Stave, StaveNote } from 'vexflow';
import { Measure, RenderData, RenderedNote } from '../../../chart-parser/types';
import { getImprintPosition } from './imprint-geometry';

function data(): RenderData {
  const stave = new Stave(20, 30, 200);

  return {
    stave,
    yOffset: 150,
    measure: { startTick: 0, endTick: 1000 } as Measure,
    renderedNotes: [
      { tick: 250, note: { getAbsoluteX: () => 80, isRest: () => false } },
      { tick: 750, note: { getAbsoluteX: () => 180, isRest: () => false } },
    ] as RenderedNote[],
  };
}

describe('getImprintPosition', () => {
  it('interpolates before the first note and between notes without snapping', () => {
    const measure = data();
    const start = measure.stave.getNoteStartX();

    expect(getImprintPosition(125, 'c/5', measure).x).toBeCloseTo(
      (start + 80) / 2 + 5,
    );
    expect(getImprintPosition(500, 'c/5', measure).x).toBe(135);
    expect(getImprintPosition(875, 'c/5', measure).x).toBe(205);
  });

  it('uses the VexFlow staff position and identifies cymbals', () => {
    const measure = data();
    const snare = new StaveNote({ keys: ['c/5'], duration: '4' }).setStave(
      measure.stave,
    );
    const hihat = new StaveNote({
      keys: ['g/5/x2'],
      duration: '4',
    }).setStave(measure.stave);

    expect(getImprintPosition(250, 'c/5', measure)).toMatchObject({
      x: 85,
      y: 150 + snare.getYs()[0],
      cymbal: false,
    });
    expect(getImprintPosition(250, 'g/5', measure)).toMatchObject({
      x: 85,
      y: 150 + hihat.getYs()[0],
      cymbal: true,
    });
  });

  it('positions strikes across a whole-measure rest instead of at its centered rest glyph', () => {
    const measure = data();

    measure.renderedNotes = [
      {
        tick: 0,
        note: {
          getAbsoluteX: () => 120,
          isRest: () => true,
        } as StaveNote,
      },
    ];
    expect(getImprintPosition(500, 'c/5', measure).x).toBeCloseTo(
      (measure.stave.getNoteStartX() + 220) / 2 + 5,
    );
  });
});
