import {
  RenderContext,
  Renderer,
  Stave,
  StaveNote,
  TextJustification,
  Formatter,
  Fraction,
  ModifierPosition,
  Beam,
  Dot,
  Barline,
  Tuplet,
  Voice,
  GraceNote,
  GraceNoteGroup,
  Parenthesis,
  Glyph,
  Flow,
} from 'vexflow';
import { ChartParser } from './parser';
import { Measure, RenderData } from './types';
import { KEY_TO_ELEMENT } from './constants';
import { StemDirection } from '../renderer/types';
import { classifyRhythmMeasures, drumElements, DRUM_NAMES } from './rhythm';

export interface SheetMusicColors {
  note: string;
  stave: string;
}

export const TARGET_ROW_WIDTH = 1200;

const MAX_MEASURES_PER_ROW = 2;
const MIN_MEASURE_WIDTH = 300;
const MEASURE_TRAILING_PAD = 20;
const FILL_LABEL_CHAR_WIDTH = 10;
const AID_LABEL_FONT_SIZE = 14;
const FILL_LABEL_GAP = 2;
const NOTATION_BOTTOM_CLEARANCE = 4;
const TUPLET_BOTTOM_CLEARANCE = 18;
const RHYTHM_LABEL_HEIGHT = 16;
const RHYTHM_LABEL_LANE_WIDTH = 65;
const UNCOLORED_NOTE_CLASS = 'vf-note-uncolored';
const UNCOLORED_ACCENT_CLASS = 'vf-accent-uncolored';
const REST_NOTE_CLASS = 'vf-note-rest';
const REST_KEY = 'b/4';
const ACCENT_SCALE = Flow.NOTATION_FONT_SCALE;
const ACCENT_SCALE_RIGHT = Flow.NOTATION_FONT_SCALE * 0.8;
const DRUM_ABBREVIATIONS: Record<string, string> = {
  kick: 'K',
  snare: 'S',
  hihat: 'HH',
  ride: 'R',
  crash: 'C',
  tom1: '1',
  tom2: '2',
  tom3: '3',
};

function fillLabel(keys: string[]): string {
  return drumElements(keys)
    .map((element) => DRUM_ABBREVIATIONS[element])
    .join(' ');
}

function separateFillLabels(labels: NodeListOf<Element>, rowWidth: number) {
  const placed: { left: number; right: number; y: number }[] = [];

  labels.forEach((label) => {
    const width = (label.textContent?.length ?? 0) * FILL_LABEL_CHAR_WIDTH;
    const x = Math.max(
      width / 2,
      Math.min(rowWidth - width / 2, Number(label.getAttribute('x'))),
    );
    const left = x - width / 2 - FILL_LABEL_GAP;
    const right = x + width / 2 + FILL_LABEL_GAP;
    let y = Number(label.getAttribute('y'));
    let collision = placed.find(
      (other) =>
        left < other.right &&
        right > other.left &&
        Math.abs(y - other.y) < AID_LABEL_FONT_SIZE + FILL_LABEL_GAP,
    );

    while (collision) {
      y = collision.y - AID_LABEL_FONT_SIZE - FILL_LABEL_GAP;
      collision = placed.find(
        (other) =>
          left < other.right &&
          right > other.left &&
          Math.abs(y - other.y) < AID_LABEL_FONT_SIZE + FILL_LABEL_GAP,
      );
    }

    label.setAttribute('x', String(x));
    label.setAttribute('y', String(y));
    placed.push({ left, right, y });
  });
}

export function renderMusic(
  container: HTMLDivElement | undefined,
  song: ChartParser,
  colors: SheetMusicColors,
  showBarNumbers: boolean = true,
  enableColors: boolean = false,
  showTempo: boolean = true,
  stemDirection: StemDirection = -1,
  drumNameAid: boolean = false,
): RenderData[] {
  if (!container) {
    return [];
  }

  container.replaceChildren();

  const lineHeight =
    showBarNumbers || (stemDirection === 1 && showTempo) ? 180 : 130;
  const renderData: RenderData[] = [];
  const rhythmMeasures = drumNameAid
    ? classifyRhythmMeasures(song.measures)
    : [];
  const widths = song.measures.map((measure) =>
    requiredMeasureWidth(measure, showTempo, stemDirection),
  );
  const rows = packRows(widths);
  let rowOffset = 0;
  let previousBottom = lineHeight - 8;

  rows.forEach((rowIndices) => {
    const rowMin = rowIndices.reduce((sum, index) => sum + widths[index], 0);
    const rowWidth = Math.max(TARGET_ROW_WIDTH, rowMin);
    const scale = rowMin > 0 ? rowWidth / rowMin : 1;
    const rowEl = document.createElement('div');

    rowEl.style.position = 'relative';
    rowEl.style.boxSizing = 'border-box';
    rowEl.style.width = `${rowWidth}px`;
    rowEl.style.height = `${lineHeight}px`;
    container.appendChild(rowEl);

    const renderer = new Renderer(rowEl, Renderer.Backends.SVG);
    const context = renderer.getContext();

    context.setFillStyle(colors.note);
    context.setStrokeStyle(colors.note);
    renderer.resize(rowWidth, lineHeight);

    const svgEl = rowEl.querySelector('svg');

    if (svgEl) {
      svgEl.style.overflow = 'visible';
      svgEl.style.display = 'block';
    }

    let x = 0;

    rowIndices.forEach((index) => {
      const measure = song.measures[index];
      const measureWidth = widths[index] * scale;
      const { stave, renderedNotes } = renderMeasure(
        context,
        measure,
        index,
        x,
        stemDirection === 1 ? 10 : 0,
        measureWidth,
        index === song.measures.length - 1,
        showBarNumbers,
        enableColors,
        showTempo,
        colors,
        stemDirection,
        drumNameAid,
        rhythmMeasures[index] ?? false,
      );

      renderData[index] = { measure, stave, renderedNotes, yOffset: 0 };
      x += measureWidth;
    });

    const fillLabels = rowEl.querySelectorAll(
      '[data-drum-name-aid="fill"] text',
    );

    separateFillLabels(fillLabels, rowWidth);

    const labelTop = Math.min(
      ...Array.from(
        fillLabels,
        (label) => Number(label.getAttribute('y')) - AID_LABEL_FONT_SIZE,
      ),
    );
    const topPadding = fillLabels.length
      ? Math.max(0, -labelTop, previousBottom - lineHeight + 8 - labelTop)
      : 0;

    rowEl.style.paddingTop = `${topPadding}px`;
    rowEl.style.height = `${lineHeight + topPadding}px`;
    rowIndices.forEach((index) => {
      renderData[index].yOffset = rowOffset + topPadding;
    });
    rowOffset += lineHeight + topPadding;
    previousBottom = Math.max(
      ...rowIndices.flatMap((index) => {
        const { stave, renderedNotes } = renderData[index];

        return [
          stave.getYForLine(4),
          ...renderedNotes.map(
            ({ note }, noteIndex) =>
              Math.max(
                ...note.getYs(),
                ...(note.hasStem()
                  ? [note.getStemExtents().baseY, note.getStemExtents().topY]
                  : []),
              ) +
              (stemDirection === -1 &&
              renderData[index].measure.notes[noteIndex].tupletId !== undefined
                ? TUPLET_BOTTOM_CLEARANCE
                : NOTATION_BOTTOM_CLEARANCE),
          ),
        ];
      }),
    );
  });

  return renderData;
}

export function packRows(widths: number[]): number[][] {
  const rows: number[][] = [];
  let current: number[] = [];
  let accumulated = 0;

  widths.forEach((width, index) => {
    if (
      current.length > 0 &&
      (current.length >= MAX_MEASURES_PER_ROW ||
        accumulated + width > TARGET_ROW_WIDTH)
    ) {
      rows.push(current);
      current = [];
      accumulated = 0;
    }

    current.push(index);
    accumulated += width;
  });

  if (current.length > 0) {
    rows.push(current);
  }

  return rows;
}

function staveHeaderOffset(
  stave: Stave,
  measure: Measure,
  showTempo: boolean,
): number {
  if (measure.hasClef) {
    stave.addClef('percussion');
  }

  if (measure.sigChange) {
    stave.addTimeSignature(`${measure.timeSig[0]}/${measure.timeSig[1]}`);
  }

  if (showTempo && measure.tempo) {
    stave.setTempo(measure.tempo, 0);
  }

  stave.format();

  return stave.getNoteStartX() - stave.getX();
}

function requiredMeasureWidth(
  measure: Measure,
  showTempo: boolean,
  stemDirection: StemDirection,
): number {
  const headerOffset = staveHeaderOffset(
    new Stave(0, 0, TARGET_ROW_WIDTH),
    measure,
    showTempo,
  );
  const { voice } = buildVoice(measure, stemDirection);
  const formatter = new Formatter().joinVoices([voice]);
  const minNoteWidth = formatter.preCalculateMinTotalWidth([voice]);
  const content = Number.isFinite(minNoteWidth) ? minNoteWidth : 0;

  return Math.max(
    MIN_MEASURE_WIDTH,
    headerOffset + content + MEASURE_TRAILING_PAD,
  );
}

function buildVoice(measure: Measure, stemDirection: StemDirection) {
  const tupletGroups = new Map<number, StaveNote[]>();
  const staveNotes = measure.notes.map((note) => {
    const isMeasureRest = note.isRest && measure.notes.length === 1;
    const staveNote = new StaveNote({
      keys: note.isRest ? [REST_KEY] : note.notes,
      duration: `${note.duration}${'d'.repeat(note.dots)}${
        note.isRest ? 'r' : ''
      }`,
      align_center: isMeasureRest,
      stem_direction: stemDirection,
    });

    if (note.dots > 0) {
      Dot.buildAndAttach([staveNote], {
        all: true,
      });
    }

    if (note.graceNotes?.length) {
      const graceNotes = note.graceNotes.map(
        (keys) =>
          new GraceNote({
            keys,
            duration: '8',
            slash: true,
            stem_direction: stemDirection,
          }),
      );
      const graceGroup = new GraceNoteGroup(graceNotes, false);

      if (graceNotes.length > 1) {
        graceGroup.beamNotes();
      }

      staveNote.addModifier(graceGroup, 0);
    }

    if (!note.isRest && note.ghosts?.length) {
      staveNote.keys.forEach((key, keyIndex) => {
        if (note.ghosts?.includes(key)) {
          staveNote.addModifier(
            new Parenthesis(ModifierPosition.LEFT),
            keyIndex,
          );
          staveNote.addModifier(
            new Parenthesis(ModifierPosition.RIGHT),
            keyIndex,
          );
        }
      });
    }

    if (note.tupletId !== undefined) {
      const group = tupletGroups.get(note.tupletId) ?? [];

      group.push(staveNote);
      tupletGroups.set(note.tupletId, group);
    }

    return staveNote;
  });
  const tuplets = measure.tuplets
    .filter((meta) => (tupletGroups.get(meta.id)?.length ?? 0) > 1)
    .map(
      (meta) =>
        new Tuplet(tupletGroups.get(meta.id) as StaveNote[], {
          num_notes: meta.numNotes,
          notes_occupied: meta.notesOccupied,
          ratioed: false,
          location: stemDirection,
        }),
    );
  const voice = new Voice({
    num_beats: measure.timeSig[0],
    beat_value: measure.timeSig[1],
  })
    .setStrict(false)
    .addTickables(staveNotes);
  const beams = Beam.generateBeams(staveNotes, {
    flat_beams: true,
    stem_direction: stemDirection,
    groups: measure.isCompound
      ? [new Fraction(3, measure.timeSig[1])]
      : undefined,
  });

  return { voice, beams, tuplets, staveNotes };
}

function noteClassFor(key: string, enableColors: boolean): string | undefined {
  const element = KEY_TO_ELEMENT[key];

  if (!element) {
    return undefined;
  }

  return enableColors ? `vf-note-${element}` : UNCOLORED_NOTE_CLASS;
}

function accentClassFor(
  key: string | undefined,
  enableColors: boolean,
): string {
  const element = key ? KEY_TO_ELEMENT[key] : undefined;

  return enableColors && element
    ? `vf-accent-${element}`
    : UNCOLORED_ACCENT_CLASS;
}

function applyNoteClasses(staveNotes: StaveNote[], enableColors: boolean) {
  staveNotes.forEach((staveNote) => {
    if (staveNote.isRest()) {
      staveNote.noteHeads.forEach(
        (noteHead) => noteHead?.getSVGElement()?.classList.add(REST_NOTE_CLASS),
      );

      return;
    }

    staveNote.getKeys().forEach((key, keyIndex) => {
      const noteClass = noteClassFor(key, enableColors);

      if (noteClass) {
        staveNote.noteHeads[keyIndex]
          ?.getSVGElement()
          ?.classList.add(noteClass);
      }
    });
  });
}

function drawAccentGlyph(
  context: RenderContext,
  x: number,
  y: number,
  originX: number,
  originY: number,
  scale: number,
  accentClass: string,
  noteColor: string,
) {
  const glyph = new Glyph('articAccentAbove', scale);

  glyph.setOrigin(originX, originY);

  const group = context.openGroup('accent') as SVGGElement;

  group.classList.add(accentClass);
  context.setFillStyle(noteColor);
  context.setStrokeStyle(noteColor);
  glyph.render(context, x, y);
  context.closeGroup();
}

function drawAccents(
  context: RenderContext,
  stave: Stave,
  measure: Measure,
  staveNotes: StaveNote[],
  enableColors: boolean,
  noteColor: string,
  stemDirection: StemDirection,
) {
  const gap = stave.getSpacingBetweenLines();
  const topLineY = stave.getYForLine(0);

  context.save();

  staveNotes.forEach((staveNote, index) => {
    const note = measure.notes[index];

    if (!note.accents?.length) {
      return;
    }

    const ys = staveNote.getYs();
    const wholeChord = note.notes.every((key) => note.accents?.includes(key));

    if (wholeChord) {
      const { x } = staveNote.getModifierStartXY(ModifierPosition.ABOVE, 0);
      const accentClass = accentClassFor(
        note.notes.length === 1 ? note.notes[0] : undefined,
        enableColors,
      );
      const topY =
        stemDirection === 1
          ? Math.min(...ys, topLineY, staveNote.getStemExtents().topY)
          : Math.min(...ys, topLineY);

      drawAccentGlyph(
        context,
        x,
        topY - gap,
        0.5,
        1,
        ACCENT_SCALE,
        accentClass,
        noteColor,
      );

      return;
    }

    note.accents.forEach((key) => {
      const keyIndex = note.notes.indexOf(key);

      if (keyIndex < 0) {
        return;
      }

      const { x } = staveNote.getModifierStartXY(
        ModifierPosition.RIGHT,
        keyIndex,
        { forceFlagRight: true },
      );

      drawAccentGlyph(
        context,
        x + gap / 2,
        ys[keyIndex],
        0.2,
        0.5,
        ACCENT_SCALE_RIGHT,
        accentClassFor(key, enableColors),
        noteColor,
      );
    });
  });

  context.restore();
}

function renderMeasure(
  context: RenderContext,
  measure: Measure,
  index: number,
  xOffset: number,
  yOffset: number,
  width: number,
  endMeasure: boolean,
  showBarNumbers: boolean,
  enableColors: boolean,
  showTempo: boolean,
  colors: SheetMusicColors,
  stemDirection: StemDirection,
  drumNameAid: boolean,
  isRhythm: boolean,
) {
  const stave = new Stave(xOffset, yOffset, width);
  const textYOffset = stemDirection === 1 ? -45 : 0;

  if (endMeasure) {
    stave.setEndBarType(Barline.type.END);
  }

  if (measure.hasClef) {
    stave.addClef('percussion');
  }

  if (measure.sigChange) {
    stave.addTimeSignature(`${measure.timeSig[0]}/${measure.timeSig[1]}`);
  }

  if (showTempo && measure.tempo) {
    stave.setTempo(measure.tempo, textYOffset);
  }

  if (showBarNumbers) {
    stave.setText(`${index + 1}`, ModifierPosition.ABOVE, {
      justification: TextJustification.LEFT,
      shift_y: textYOffset,
    });
  }

  stave
    .setStyle({
      fillStyle: colors.stave,
      strokeStyle: colors.stave,
    })
    .setContext(context)
    .draw();

  const { voice, beams, tuplets, staveNotes } = buildVoice(
    measure,
    stemDirection,
  );
  const headerOffset = stave.getNoteStartX() - stave.getX();

  new Formatter()
    .joinVoices([voice])
    .format([voice], Math.max(1, width - headerOffset - MEASURE_TRAILING_PAD));
  voice.draw(context, stave);
  beams.forEach((beam) => {
    beam.setContext(context).draw();
  });
  tuplets.forEach((tuplet) => {
    tuplet.setContext(context).draw();
  });

  applyNoteClasses(staveNotes, enableColors);
  drawAccents(
    context,
    stave,
    measure,
    staveNotes,
    enableColors,
    colors.note,
    stemDirection,
  );

  const renderedNotes = staveNotes.map((staveNote, i) => {
    const note = measure.notes[i];
    const elements = note.isRest ? [] : drumElements(note.notes);
    let rhythmLabel: SVGElement | undefined;

    if (drumNameAid && elements.length) {
      const svg = staveNote.getSVGElement()?.ownerSVGElement;

      if (svg) {
        let fillLabelY = 0;

        if (!isRhythm) {
          const topOfNote = Math.min(
            stave.getYForLine(0),
            ...staveNote.getYs(),
          );
          const topOfNotation =
            stemDirection === 1 && staveNote.hasStem()
              ? Math.min(topOfNote, staveNote.getStemExtents().topY)
              : topOfNote;

          fillLabelY =
            topOfNotation -
            12 -
            (note.accents?.length ? 16 : 0) -
            (stemDirection === 1 && note.tupletId !== undefined ? 18 : 0);
        }

        const group = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'g',
        );

        group.setAttribute('data-drum-name-aid', isRhythm ? 'rhythm' : 'fill');

        if (isRhythm) {
          group.style.display = 'none';
          rhythmLabel = group;
        }

        const rhythmLanes: { y: number; lane: number }[] = [];
        const keys = staveNote.getKeys();
        const ys = staveNote.getYs();

        (isRhythm ? elements : [elements[0]]).forEach((element) => {
          const text = document.createElementNS(
            'http://www.w3.org/2000/svg',
            'text',
          );
          const x = staveNote.getAbsoluteX();
          const keyIndex = keys.findIndex(
            (key) => KEY_TO_ELEMENT[key] === element,
          );
          const y = isRhythm ? ys[keyIndex] ?? Math.min(...ys) : fillLabelY;
          let lane = 0;

          if (isRhythm) {
            const occupied = new Set(
              rhythmLanes
                .filter((entry) => Math.abs(entry.y - y) < RHYTHM_LABEL_HEIGHT)
                .map((entry) => entry.lane),
            );

            while (occupied.has(lane)) {
              lane++;
            }

            rhythmLanes.push({ y, lane });
            text.setAttribute('dominant-baseline', 'central');
          }

          const label = isRhythm ? DRUM_NAMES[element] : fillLabel(note.notes);
          const rhythmX = x - 12 - lane * RHYTHM_LABEL_LANE_WIDTH;
          const placeRight =
            isRhythm && rhythmX < label.length * FILL_LABEL_CHAR_WIDTH;

          text.setAttribute(
            'x',
            String(
              isRhythm
                ? placeRight
                  ? x + 12 + lane * RHYTHM_LABEL_LANE_WIDTH
                  : rhythmX
                : x,
            ),
          );
          text.setAttribute('y', String(y));
          text.setAttribute(
            'text-anchor',
            isRhythm ? (placeRight ? 'start' : 'end') : 'middle',
          );
          text.setAttribute('font-size', String(AID_LABEL_FONT_SIZE));
          text.setAttribute('font-family', 'sans-serif');
          text.setAttribute('font-weight', '600');
          text.setAttribute(
            'fill',
            isRhythm ? `var(--color-${element})` : '#000000',
          );
          text.textContent = label;
          group.appendChild(text);
        });
        svg.appendChild(group);
      }
    }

    return {
      tick: note.tick,
      note: staveNote,
      accents: note.accents,
      ghosts: note.ghosts,
      rhythmLabel,
    };
  });

  return { stave, renderedNotes };
}
