import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Stave, StaveNote } from 'vexflow';
import { Measure, RenderData } from '../../../chart-parser/types';
import { Engine } from '../../services/engine';
import { StrikeImprints } from './StrikeImprints';

describe('StrikeImprints', () => {
  it('draws translucent drum-specific heads and repositions them on layout changes', () => {
    const engine = {
      subscribeImprints: () => () => {},
      getImprints: () => imprints,
    } as unknown as Engine;
    const imprints = [
      { id: 1, tick: 200, key: 'c/5' },
      { id: 2, tick: 200, key: 'g/5' },
    ];
    const data: RenderData = {
      stave: new Stave(0, 0, 200),
      yOffset: 0,
      measure: { startTick: 0, endTick: 400 } as Measure,
      renderedNotes: [
        {
          tick: 200,
          note: { getAbsoluteX: () => 100, isRest: () => false } as StaveNote,
        },
      ],
    };
    const { rerender } = render(
      <StrikeImprints engine={engine} renderData={[data]} enableColors />,
    );
    const heads = screen.getAllByTestId('strike-imprint');

    expect(heads[0].querySelector('ellipse')).not.toBeNull();
    expect(heads[1].querySelector('path')).not.toBeNull();
    expect(heads[0].style.color).toBe('var(--color-snare)');
    expect(heads[1].style.color).toBe('var(--color-hihat)');
    expect(heads[0].getAttribute('transform')).toContain('translate(105 ');
    rerender(
      <StrikeImprints
        engine={engine}
        renderData={[{ ...data, yOffset: 200 }]}
        enableColors={false}
      />,
    );
    expect(heads[0].getAttribute('transform')).not.toBe(
      heads[1].getAttribute('transform'),
    );
    expect(heads[0].style.color).toBe('var(--color-ink)');
    expect(heads[1].style.color).toBe('var(--color-ink)');
    expect(heads[0].getAttribute('transform')).toBe(
      `translate(105 ${
        200 +
        new StaveNote({ keys: ['c/5'], duration: '4' })
          .setStave(data.stave)
          .getYs()[0]
      })`,
    );
  });
});
