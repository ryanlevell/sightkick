import { StaveNote } from 'vexflow';
import { RenderData } from '../../../chart-parser/types';

const CYMBAL_KEYS = new Set(['g/5', 'f/5', 'a/5']);

export function getImprintPosition(
  tick: number,
  key: string,
  data: RenderData,
): { x: number; y: number; cymbal: boolean } {
  const { measure, stave, renderedNotes, yOffset } = data;
  const first = renderedNotes[0];
  let x = stave.getNoteStartX();

  if (first && renderedNotes.every(({ note }) => note.isRest())) {
    const span = measure.endTick - measure.startTick;
    const progress = span > 0 ? (tick - measure.startTick) / span : 0;

    x +=
      Math.max(0, Math.min(1, progress)) *
      (stave.getX() + stave.getWidth() - x);
  } else if (first && tick < first.tick) {
    const span = first.tick - measure.startTick;
    const progress = span > 0 ? (tick - measure.startTick) / span : 0;

    x += Math.max(0, Math.min(1, progress)) * (first.note.getAbsoluteX() - x);
  } else if (first) {
    let index = 0;

    while (
      index + 1 < renderedNotes.length &&
      renderedNotes[index + 1].tick <= tick
    ) {
      index += 1;
    }

    const current = renderedNotes[index];
    const next = renderedNotes[index + 1];
    const endTick = next?.tick ?? measure.endTick;
    const endX = next?.note.getAbsoluteX() ?? stave.getX() + stave.getWidth();
    const startX = current.note.getAbsoluteX();
    const span = endTick - current.tick;
    const progress = span > 0 ? (tick - current.tick) / span : 0;

    x = startX + Math.max(0, Math.min(1, progress)) * (endX - startX);
  }

  const cymbal = CYMBAL_KEYS.has(key);
  const note = new StaveNote({
    keys: [cymbal ? `${key}/x2` : key],
    duration: '4',
  });

  note.setStave(stave);

  return { x: x + 5, y: yOffset + note.getYs()[0], cymbal };
}
