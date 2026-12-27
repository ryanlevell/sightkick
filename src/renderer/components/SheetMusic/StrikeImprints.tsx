import { useSyncExternalStore } from 'react';
import { RenderData } from '../../../chart-parser/types';
import { KEY_TO_ELEMENT } from '../../../chart-parser/constants';
import { Engine } from '../../services/engine';
import { getImprintPosition } from '../../services/engine/imprint-geometry';
import { StrikeImprint } from '../../services/engine/types';

const EMPTY: StrikeImprint[] = [];
const subscribeEmpty = () => () => {};
const getEmpty = () => EMPTY;

export function StrikeImprints({
  engine,
  renderData,
  enableColors,
}: {
  engine: Engine | undefined;
  renderData: RenderData[];
  enableColors: boolean;
}) {
  const imprints = useSyncExternalStore(
    engine?.subscribeImprints ?? subscribeEmpty,
    engine?.getImprints ?? getEmpty,
  );

  return (
    <svg
      className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
      aria-hidden="true"
      data-testid="strike-imprints"
    >
      {imprints.map((imprint) => {
        const data = renderData.find(
          ({ measure }) =>
            imprint.tick >= measure.startTick && imprint.tick < measure.endTick,
        );

        if (!data) {
          return null;
        }

        const { x, y, cymbal } = getImprintPosition(
          imprint.tick,
          imprint.key,
          data,
        );
        const element =
          KEY_TO_ELEMENT[imprint.key] ?? KEY_TO_ELEMENT[`${imprint.key}/x2`];

        return (
          <g
            key={imprint.id}
            className="strike-imprint"
            data-testid="strike-imprint"
            data-drum-key={imprint.key}
            style={{
              color:
                enableColors && element
                  ? `var(--color-${element})`
                  : 'var(--color-ink)',
            }}
            transform={`translate(${x} ${y})`}
          >
            {cymbal ? (
              <path d="M -5 -4 L 5 4 M -5 4 L 5 -4" />
            ) : (
              <ellipse rx="6" ry="4" transform="rotate(-20)" />
            )}
          </g>
        );
      })}
    </svg>
  );
}
