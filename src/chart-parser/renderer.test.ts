import React from 'react';
import { describe, it, expect, beforeAll } from 'vitest';
import { Stave } from 'vexflow';
import { packRows, renderMusic, TARGET_ROW_WIDTH } from './renderer';
import { ChartParser } from './parser';
import { Measure, Note, ParsedChart } from './types';

beforeAll(() => {
  (
    globalThis.SVGElement.prototype as unknown as {
      getBBox: () => DOMRect;
    }
  ).getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;
});

function note(overrides: Partial<Note> = {}): Note {
  return {
    notes: ['c/5'],
    duration: 'q',
    dots: 0,
    isRest: false,
    tick: 0,
    ...overrides,
  };
}

function measure(notes: Note[], overrides: Partial<Measure> = {}): Measure {
  return {
    timeSig: [4, 4],
    sigChange: true,
    hasClef: true,
    isCompound: false,
    startTick: 0,
    endTick: 768,
    notes,
    tuplets: [],
    ...overrides,
  };
}

function song(measures: Measure[]): ChartParser {
  return { measures } as ChartParser;
}

function ref(element: HTMLDivElement | null) {
  return { current: element } as React.RefObject<HTMLDivElement | null>;
}

const COLORS = { note: '#000000', stave: '#888888' };

function render(
  target: React.RefObject<HTMLDivElement | null>,
  chart: ChartParser,
  showBarNumbers?: boolean,
  enableColors?: boolean,
  showTempo?: boolean,
) {
  return renderMusic(
    target.current ?? undefined,
    chart,
    COLORS,
    showBarNumbers,
    enableColors,
    showTempo,
  );
}

function container() {
  const div = document.createElement('div');

  document.body.appendChild(div);

  return div;
}

const quarters: Note[] = [0, 192, 384, 576].map((tick) =>
  note({ tick, duration: 'q' }),
);

function accentBounds(div: HTMLDivElement) {
  return Array.from(div.querySelectorAll('.vf-accent path')).map((path) => {
    const numbers = (
      path.getAttribute('d')?.match(/-?\d+(?:\.\d+)?/g) ?? []
    ).map(Number);
    const xs = numbers.filter((_, i) => i % 2 === 0);
    const ys = numbers.filter((_, i) => i % 2 === 1);

    return { left: Math.min(...xs), top: Math.min(...ys) };
  });
}

describe('renderMusic', () => {
  it.each([-1, 1] as const)(
    'places fill labels close above the notation with stem direction %s',
    (stemDirection) => {
      const div = container();
      const data = renderMusic(
        div,
        song([
          measure([
            note({ notes: ['c/5', 'f/4'], duration: '16' }),
            ...[48, 96, 144].map((tick) =>
              note({ tick, notes: ['c/5'], duration: '16' }),
            ),
          ]),
        ]),
        COLORS,
        false,
        false,
        false,
        stemDirection,
        true,
      );
      const staveNote = data[0].renderedNotes[0].note;
      const closestLabel = div.querySelector(
        '[data-drum-name-aid="fill"] text:last-child',
      )!;
      const top = Math.min(
        data[0].stave.getYForLine(0),
        ...staveNote.getYs(),
        ...(stemDirection === 1 && staveNote.hasStem()
          ? [staveNote.getStemExtents().topY]
          : []),
      );

      expect(top - Number(closestLabel.getAttribute('y'))).toBe(12);
    },
  );

  it('renders opt-in rhythm and fill labels independently of note colors', () => {
    const div = container();
    const measures = [
      measure([note({ notes: ['c/5', 'f/4', 'g/5/x2'], tick: 0 })]),
      measure([note({ notes: ['f/4', 'g/5/x2'], tick: 768 })], {
        startTick: 768,
        endTick: 1536,
      }),
      measure(
        [
          note({ notes: ['g/5/x2'], tick: 1536, duration: '16' }),
          ...[1584, 1632, 1680, 1728].map((tick) =>
            note({ notes: ['c/5'], tick, duration: '16' }),
          ),
        ],
        {
          startTick: 1536,
          endTick: 2304,
        },
      ),
    ];
    const data = renderMusic(
      div,
      song(measures),
      COLORS,
      false,
      false,
      false,
      -1,
      true,
    );
    const rhythm = div.querySelector('[data-drum-name-aid="rhythm"]')!;
    const fill = div.querySelector('[data-drum-name-aid="fill"]')!;

    expect(rhythm.textContent).toContain('Snare');
    expect(rhythm.textContent).toContain('Kick');
    expect((rhythm as SVGElement).style.display).toBe('none');
    expect(rhythm.querySelector('text')?.getAttribute('fill')).toBe(
      'var(--color-snare)',
    );
    expect(fill.textContent).toBe('HH');
    expect(fill.querySelector('text')?.getAttribute('fill')).toBe('#000000');
    expect(data[0].renderedNotes[0].rhythmLabel).toBe(rhythm);
    expect(data[1].renderedNotes[0].rhythmLabel).toBeDefined();
    expect(div.querySelector('.vf-note-uncolored')).not.toBeNull();

    renderMusic(div, song(measures), COLORS);
    expect(div.querySelector('[data-drum-name-aid]')).toBeNull();
  });

  it.each([-1, 1] as const)(
    'aligns rhythm labels with their individual noteheads for stem direction %s',
    (stemDirection) => {
      const chord = ['a/4', 'c/5', 'd/5', 'f/4'];
      const measures = [0, 1].map((index) =>
        measure([note({ notes: chord, tick: index * 768 })], {
          startTick: index * 768,
          endTick: (index + 1) * 768,
        }),
      );
      const div = container();
      const data = renderMusic(
        div,
        song(measures),
        COLORS,
        false,
        false,
        false,
        stemDirection,
        true,
      );
      const staveNote = data[0].renderedNotes[0].note;
      const labels = Array.from(
        div
          .querySelectorAll('[data-drum-name-aid="rhythm"]')[0]
          .querySelectorAll('text'),
      );

      for (const [name, key] of [
        ['Kick', 'f/4'],
        ['Tom 3', 'a/4'],
        ['Snare', 'c/5'],
        ['Tom 2', 'd/5'],
      ]) {
        const label = labels.find((element) => element.textContent === name)!;
        const index = staveNote.getKeys().indexOf(key);

        expect(Number(label.getAttribute('y'))).toBe(staveNote.getYs()[index]);
        expect(label.getAttribute('dominant-baseline')).toBe('central');
      }

      const snare = labels.find((label) => label.textContent === 'Snare')!;
      const tom2 = labels.find((label) => label.textContent === 'Tom 2')!;

      expect(snare.getAttribute('x')).not.toBe(tom2.getAttribute('x'));

      for (const label of labels) {
        const x = Number(label.getAttribute('x'));
        const width = (label.textContent?.length ?? 0) * 10;

        expect(
          label.getAttribute('text-anchor') === 'end' ? x - width : x,
        ).toBeGreaterThanOrEqual(0);
      }
    },
  );

  it('returns nothing when the element ref is empty', () => {
    expect(render(ref(null), song([measure(quarters)]))).toEqual([]);
  });

  it('renders an SVG into the element', () => {
    const div = container();

    render(ref(div), song([measure(quarters)]));

    expect(div.querySelector('svg')).not.toBeNull();
  });

  it('returns one render entry per measure', () => {
    const div = container();
    const measures = [
      measure(quarters),
      measure([note({ notes: ['b/4'], duration: 'w', isRest: true })], {
        hasClef: false,
        sigChange: false,
      }),
    ];
    const data = render(ref(div), song(measures));

    expect(data).toHaveLength(2);
    expect(data[0].measure).toBe(measures[0]);
    expect(data[1].measure).toBe(measures[1]);
    expect(data[0].stave).toBeInstanceOf(Stave);
  });

  it('emits a rendered note for every note in a measure, ticks preserved', () => {
    const div = container();
    const notes = [
      note({ tick: 0 }),
      note({ tick: 96, duration: '8' }),
      note({ notes: ['b/4'], duration: 'q', isRest: true, tick: 288 }),
      note({ tick: 384, notes: ['f/4', 'c/5'] }),
    ];
    const data = render(ref(div), song([measure(notes)]));

    expect(data[0].renderedNotes).toHaveLength(notes.length);
    expect(data[0].renderedNotes.map((rn) => rn.tick)).toEqual([
      0, 96, 288, 384,
    ]);
  });

  it('lays staves out two per row', () => {
    const div = container();
    const measures = [
      measure(quarters),
      measure(quarters, { hasClef: false, sigChange: false }),
      measure(quarters, { hasClef: false, sigChange: false }),
    ];
    const data = render(ref(div), song(measures));
    const ys = data.map((d) => d.stave.getYForLine(0));

    expect(data[0].stave.getX()).toBe(0);
    expect(data[1].stave.getX()).toBe(
      data[0].stave.getX() + data[0].stave.getWidth(),
    );
    expect(data[2].stave.getX()).toBe(0);
    expect(ys[0]).toBe(ys[1]);
    expect(data[0].yOffset).toBe(data[1].yOffset);
    expect(data[2].yOffset).toBeGreaterThan(data[0].yOffset);
  });

  it.each([false, true])(
    'keeps normal horizontal note positions with drum aid (fill: %s)',
    (fill) => {
      const measures = Array.from({ length: 4 }, (_, index) =>
        measure(
          Array.from({ length: 16 }, (_unused, position) =>
            note({
              tick: index * 768 + position * 48,
              duration: '16',
              notes: fill
                ? ['f/4', 'a/4', ['c/5', 'd/5', 'e/5', 'g/5/x2'][index]]
                : ['c/5'],
            }),
          ),
          {
            startTick: index * 768,
            endTick: (index + 1) * 768,
            hasClef: index === 0,
            sigChange: index === 0,
          },
        ),
      );
      const div = container();
      const unaided = renderMusic(div, song(measures), COLORS);
      const aided = renderMusic(
        div,
        song(measures),
        COLORS,
        true,
        false,
        true,
        -1,
        true,
      );

      if (fill) {
        expect(div.querySelector('[data-drum-name-aid="fill"]')).not.toBeNull();
      } else {
        expect(
          div.querySelector('[data-drum-name-aid="rhythm"]'),
        ).not.toBeNull();
      }

      aided.forEach((entry, index) => {
        expect(entry.stave.getX()).toBe(unaided[index].stave.getX());
        expect(entry.stave.getWidth()).toBe(unaided[index].stave.getWidth());
        expect(
          entry.renderedNotes.map((rendered) => rendered.note.getAbsoluteX()),
        ).toEqual(
          unaided[index].renderedNotes.map((rendered) =>
            rendered.note.getAbsoluteX(),
          ),
        );
      });
    },
  );

  it('separates adjacent fill labels without moving the notes', () => {
    const div = container();
    const notes = Array.from({ length: 16 }, (_, position) =>
      note({
        tick: position * 48,
        duration: '16',
        notes: ['f/4', 'a/4', 'c/5', 'd/5', 'e/5', 'g/5/x2'],
      }),
    );

    renderMusic(
      div,
      song([measure(notes, { hasClef: false, sigChange: false })]),
      COLORS,
      false,
      false,
      false,
      -1,
      true,
    );

    const labels = Array.from(
      div.querySelectorAll('[data-drum-name-aid="fill"] text'),
      (label) => ({
        x: Number(label.getAttribute('x')),
        y: Number(label.getAttribute('y')),
        width: (label.textContent?.length ?? 0) * 10 + 4,
      }),
    );

    expect(labels).toHaveLength(notes.length);
    labels.forEach((label, index) => {
      expect(label.x - (label.width - 4) / 2).toBeGreaterThanOrEqual(0);
      labels.slice(0, index).forEach((other) => {
        expect(
          Math.abs(label.x - other.x) >= (label.width + other.width) / 2 ||
            Math.abs(label.y - other.y) >= 16,
        ).toBe(true);
      });
    });
  });

  it.each([-1, 1] as const)(
    'keeps rhythm rows as compact as unaided rows with stem direction %s',
    (stemDirection) => {
      const measures = Array.from({ length: 4 }, (_, index) =>
        measure(
          [note({ notes: ['f/4', 'a/4', 'c/5', 'd/5'], tick: index * 768 })],
          { startTick: index * 768, endTick: (index + 1) * 768 },
        ),
      );
      const div = container();
      const unaided = renderMusic(
        div,
        song(measures),
        COLORS,
        false,
        false,
        false,
        stemDirection,
      );
      const aided = renderMusic(
        div,
        song(measures),
        COLORS,
        false,
        false,
        false,
        stemDirection,
        true,
      );

      expect(div.querySelector('[data-drum-name-aid="fill"]')).toBeNull();
      expect(aided[2].yOffset - aided[0].yOffset).toBe(
        unaided[2].yOffset - unaided[0].yOffset,
      );
    },
  );

  it.each([-1, 1] as const)(
    'keeps compact fill labels clear of the previous row with stem direction %s',
    (stemDirection) => {
      const measures = Array.from({ length: 6 }, (_, index) =>
        measure(
          index === 2
            ? [0, 48, 96, 144].map((tick) =>
                note({
                  notes: ['f/4', 'a/4', 'c/5', 'd/5'],
                  duration: '16',
                  tick: index * 768 + tick,
                }),
              )
            : [note({ tick: index * 768 })],
          {
            startTick: index * 768,
            endTick: (index + 1) * 768,
            hasClef: index === 0,
            sigChange: index === 0,
          },
        ),
      );
      const div = container();
      const data = renderMusic(
        div,
        song(measures),
        COLORS,
        false,
        false,
        false,
        stemDirection,
        true,
      );
      const rows = Array.from(div.children) as HTMLDivElement[];
      const label = rows[1].querySelector('[data-drum-name-aid="fill"] text')!;
      const padding = parseFloat(rows[1].style.paddingTop);
      const labelTop = data[2].yOffset + Number(label.getAttribute('y')) - 14;
      const previousNote = data[0].renderedNotes[0].note;
      const previousBottom =
        data[0].yOffset +
        Math.max(...previousNote.getYs(), previousNote.getStemExtents().baseY);

      expect(label.textContent).toBe('K 3 S 2');
      expect(label.parentElement?.querySelectorAll('text')).toHaveLength(1);
      expect(padding).toBeLessThanOrEqual(32);
      expect(labelTop).toBeGreaterThanOrEqual(previousBottom + 8);
      expect(data[2].yOffset).toBe(parseFloat(rows[0].style.height) + padding);
      expect(data[4].yOffset - data[2].yOffset).toBe(130);
      expect(parseFloat(rows[1].style.height)).toBe(130 + padding);
    },
  );

  it('keeps first-row fill labels inside the sheet', () => {
    const div = container();
    const data = renderMusic(
      div,
      song([
        measure(
          [0, 48, 96, 144].map((tick) =>
            note({
              notes: ['f/4', 'a/4', 'c/5', 'd/5'],
              duration: '16',
              tick,
            }),
          ),
        ),
      ]),
      COLORS,
      false,
      false,
      false,
      1,
      true,
    );
    const label = div.querySelector('[data-drum-name-aid="fill"] text')!;

    expect(
      data[0].yOffset + Number(label.getAttribute('y')) - 14,
    ).toBeGreaterThanOrEqual(0);
    expect(
      parseFloat((div.firstElementChild as HTMLElement).style.paddingTop),
    ).toBe(data[0].yOffset);
  });

  it.each([false, true])(
    'keeps two ordinary eighth-note measures per row with aid (rhythm: %s)',
    (isRhythm) => {
      const measures = [0, 1, 2, 3].map((index) =>
        measure(
          Array.from({ length: 8 }, (_, position) =>
            note({
              tick: index * 768 + position * 96,
              duration: '8',
              notes: [
                isRhythm || position % 2 === 0
                  ? 'c/5'
                  : index % 2 === 0
                  ? 'e/5'
                  : 'd/5',
              ],
            }),
          ),
          {
            startTick: index * 768,
            endTick: (index + 1) * 768,
            hasClef: index === 0,
            sigChange: index === 0,
          },
        ),
      );
      const data = renderMusic(
        container(),
        song(measures),
        COLORS,
        false,
        false,
        false,
        -1,
        true,
      );

      expect(data[0].yOffset).toBe(data[1].yOffset);
      expect(data[2].yOffset).toBe(data[3].yOffset);
      expect(data[2].yOffset).toBeGreaterThan(data[1].yOffset);
    },
  );

  it('keeps dense repeated rhythms on the same row when the unaided sheet does', () => {
    const measures = [0, 1].map((index) =>
      measure(
        Array.from({ length: 16 }, (_, position) =>
          note({
            tick: index * 768 + position * 48,
            duration: '16',
          }),
        ),
        {
          startTick: index * 768,
          endTick: (index + 1) * 768,
          hasClef: index === 0,
          sigChange: index === 0,
        },
      ),
    );
    const data = renderMusic(
      container(),
      song(measures),
      COLORS,
      false,
      false,
      false,
      -1,
      true,
    );

    expect(data[0].yOffset).toBe(data[1].yOffset);
  });

  it('justifies a row to the full width, splitting evenly between identical measures', () => {
    const div = container();
    const measures = [
      measure(quarters),
      measure(quarters, { hasClef: false, sigChange: false }),
    ];
    const data = render(ref(div), song(measures));

    expect(data[0].stave.getWidth()).toBe(data[1].stave.getWidth());
    expect(data[1].stave.getX() + data[1].stave.getWidth()).toBe(
      TARGET_ROW_WIDTH,
    );
  });

  it('wraps to a new row after two measures', () => {
    const div = container();
    const measures = Array.from({ length: 4 }, (_, i) =>
      measure(quarters, { hasClef: i === 0, sigChange: i === 0 }),
    );
    const data = render(ref(div), song(measures));

    expect(data[0].yOffset).toBe(data[1].yOffset);
    expect(data[2].yOffset).toBeGreaterThan(data[1].yOffset);
    expect(data[2].yOffset).toBe(data[3].yOffset);
    expect(data[2].stave.getX()).toBe(0);
  });

  it('colours note heads with the per-drum colour when enabled', () => {
    const div = container();

    render(ref(div), song([measure([note({ notes: ['c/5'] })])]), true, true);

    expect(div.querySelector('.vf-notehead')!.classList).toContain(
      'vf-note-snare',
    );
  });

  it('does not colour note heads when colours are disabled', () => {
    const div = container();

    render(ref(div), song([measure([note({ notes: ['c/5'] })])]), true, false);

    expect(div.querySelector('.vf-notehead')!.classList).toContain(
      'vf-note-uncolored',
    );
  });

  it('classes rests so they are excluded from the note-head outline', () => {
    const div = container();

    render(
      ref(div),
      song([
        measure([note({ notes: ['b/4'], duration: 'w', isRest: true })], {
          timeSig: [4, 4],
        }),
      ]),
      true,
      true,
    );

    const noteHead = div.querySelector('.vf-notehead')!;

    expect(noteHead.classList).toContain('vf-note-rest');
    expect(noteHead.classList).not.toContain('vf-note-uncolored');
  });

  it('renders bar numbers when requested and omits them otherwise', () => {
    const withNumbers = container();
    const withoutNumbers = container();

    render(ref(withNumbers), song([measure(quarters)]), true);
    render(ref(withoutNumbers), song([measure(quarters)]), false);

    const textOf = (div: HTMLDivElement) =>
      Array.from(div.querySelectorAll('svg text')).map((el) => el.textContent);

    expect(textOf(withNumbers)).toContain('1');
    expect(textOf(withoutNumbers)).not.toContain('1');
  });

  it('renders flam grace notes without dropping the main note', () => {
    const div = container();
    const notes = [
      note({ tick: 0, notes: ['c/5'], graceNotes: [['c/5']] }),
      note({ tick: 192, duration: 'q' }),
    ];
    const data = render(ref(div), song([measure(notes)]));

    expect(data[0].renderedNotes).toHaveLength(2);
    expect(div.querySelector('svg')).not.toBeNull();
  });

  it('draws an accent only on an accented note', () => {
    const plain = container();
    const accented = container();

    render(ref(plain), song([measure([note({ notes: ['c/5'] })])]));
    render(
      ref(accented),
      song([measure([note({ notes: ['c/5'], accents: ['c/5'] })])]),
    );

    expect(plain.querySelectorAll('.vf-accent')).toHaveLength(0);
    expect(accented.querySelectorAll('.vf-accent')).toHaveLength(1);
  });

  it('puts the accent of a lone note above the staff', () => {
    const div = container();
    const data = render(
      ref(div),
      song([measure([note({ notes: ['c/5'], accents: ['c/5'] })])]),
    );

    expect(accentBounds(div)[0].top).toBeLessThan(data[0].stave.getYForLine(0));
  });

  it('draws a single accent above a fully accented chord', () => {
    const div = container();
    const data = render(
      ref(div),
      song([
        measure([
          note({ notes: ['c/5', 'g/5/x2'], accents: ['c/5', 'g/5/x2'] }),
        ]),
      ]),
    );
    const accents = accentBounds(div);

    expect(accents).toHaveLength(1);
    expect(accents[0].top).toBeLessThan(data[0].stave.getYForLine(0));
  });

  it('puts a partially accented chord note to the right of its head', () => {
    const div = container();
    const data = render(
      ref(div),
      song([measure([note({ notes: ['c/5', 'g/5/x2'], accents: ['c/5'] })])]),
    );
    const accents = accentBounds(div);
    const [noteHead] = data[0].renderedNotes;

    expect(accents).toHaveLength(1);
    expect(accents[0].top).toBeGreaterThan(data[0].stave.getYForLine(0));
    expect(accents[0].left).toBeGreaterThan(noteHead.note.getAbsoluteX());
  });

  it('classes a single-note accent like the note', () => {
    const div = container();

    render(
      ref(div),
      song([measure([note({ notes: ['c/5'], accents: ['c/5'] })])]),
      true,
      true,
    );

    expect(div.querySelector('.vf-accent')!.classList).toContain(
      'vf-accent-snare',
    );
  });

  it('classes an accent as uncolored when colours are disabled', () => {
    const div = container();

    render(
      ref(div),
      song([measure([note({ notes: ['c/5'], accents: ['c/5'] })])]),
      true,
      false,
    );

    const accent = div.querySelector('.vf-accent')!;

    expect(accent.classList).toContain('vf-accent-uncolored');
    expect(accent.classList).not.toContain('vf-accent-snare');
  });

  it('classes a partial-chord accent like its note', () => {
    const div = container();

    render(
      ref(div),
      song([measure([note({ notes: ['c/5', 'g/5/x2'], accents: ['c/5'] })])]),
      true,
      true,
    );

    expect(div.querySelector('.vf-accent')!.classList).toContain(
      'vf-accent-snare',
    );
  });

  it('classes a fully accented chord accent as uncolored, not a note colour', () => {
    const div = container();

    render(
      ref(div),
      song([
        measure([
          note({ notes: ['c/5', 'g/5/x2'], accents: ['c/5', 'g/5/x2'] }),
        ]),
      ]),
      true,
      true,
    );

    expect(div.querySelector('.vf-accent')!.classList).toContain(
      'vf-accent-uncolored',
    );
  });

  it('parenthesises a ghosted note head', () => {
    const plain = container();
    const ghosted = container();
    const pathCount = (div: HTMLDivElement) =>
      div.querySelectorAll('svg path').length;

    render(ref(plain), song([measure([note({ notes: ['c/5'] })])]));
    render(
      ref(ghosted),
      song([measure([note({ notes: ['c/5'], ghosts: ['c/5'] })])]),
    );

    expect(pathCount(ghosted)).toBeGreaterThan(pathCount(plain));
  });

  it('marks only the flagged head in a chord', () => {
    const div = container();
    const data = render(
      ref(div),
      song([measure([note({ notes: ['f/4', 'c/5'], accents: ['c/5'] })])]),
    );

    expect(data[0].renderedNotes).toHaveLength(1);
    expect(div.querySelector('svg')).not.toBeNull();
  });

  it('renders a tuplet group spanning its notes', () => {
    const div = container();
    const tripletNotes = [0, 64, 128].map((tick) =>
      note({ tick, duration: '8', tupletId: 0 }),
    );
    const measures = [
      measure(tripletNotes, {
        tuplets: [{ id: 0, numNotes: 3, notesOccupied: 2 }],
      }),
    ];
    const data = render(ref(div), song(measures));

    expect(data[0].renderedNotes).toHaveLength(3);
    expect(div.querySelector('svg')).not.toBeNull();
  });

  it('renders real parser output end to end', () => {
    const div = container();
    const chart = {
      resolution: 192,
      timeSignatures: [],
      trackData: [
        {
          instrument: 'drums',
          difficulty: 'expert',
          noteEventGroups: [0, 96, 192, 384, 576].map((tick) => [
            { tick, type: 14, flags: 0, length: 0 },
          ]),
        },
      ],
    } as unknown as ParsedChart;
    const parser = new ChartParser(chart, false);
    const data = render(ref(div), parser);

    expect(data).toHaveLength(parser.measures.length);
    data.forEach((entry, index) => {
      expect(entry.renderedNotes).toHaveLength(
        parser.measures[index].notes.length,
      );
    });
  });
});

describe('packRows', () => {
  it('packs at most two measures per row', () => {
    expect(packRows([300, 300, 300, 300])).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });

  it('starts a new row when the next measure would exceed the target width', () => {
    expect(packRows([700, 700])).toEqual([[0], [1]]);
    expect(packRows([800, 500])).toEqual([[0], [1]]);
  });

  it('keeps a measure wider than the row on its own row', () => {
    expect(packRows([TARGET_ROW_WIDTH + 400])).toEqual([[0]]);
    expect(packRows([TARGET_ROW_WIDTH + 400, 300])).toEqual([[0], [1]]);
  });

  it('breaks on the two-measure cap before the width limit', () => {
    expect(packRows([100, 100, 100])).toEqual([[0, 1], [2]]);
  });
});
