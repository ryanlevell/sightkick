import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameModeSelector } from './useGameModeSelector';
import { GameMode } from '../types';

vi.mock('../context/InputContext', () => ({
  useInput: () => ({
    controlMapping: { down: ['keyboard:ArrowDown'] },
  }),
}));

vi.mock('../input', () => ({
  inputBus: {
    subscribe: (listener: (event: { controlId: string; value: number }) => void) => {
      const handler = (event: KeyboardEvent) => {
        if (event.code === 'ArrowDown') {
          listener({ controlId: 'keyboard:ArrowDown', value: 127 });
        }
      };

      window.addEventListener('keydown', handler);

      return () => window.removeEventListener('keydown', handler);
    },
  },
}));

function Harness({
  onResult,
}: {
  onResult: (mode: GameMode | undefined) => void;
}) {
  const selector = useGameModeSelector();

  return (
    <>
      <button
        type="button"
        data-testid="open-selector"
        onClick={() => {
          void selector.open().then(onResult);
        }}
      >
        Open
      </button>
      {selector.element}
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useGameModeSelector', () => {
  it('counts down 5 seconds on the Perform button and auto-selects perform', async () => {
    const onResult = vi.fn();

    render(<Harness onResult={onResult} />);
    fireEvent.click(screen.getByTestId('open-selector'));

    expect(screen.getByTestId('game-mode-perform-countdown')).toHaveTextContent(
      '5s',
    );

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('game-mode-perform-countdown')).toHaveTextContent(
      '4s',
    );

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId('game-mode-perform-countdown')).toHaveTextContent(
      '1s',
    );
    expect(onResult).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(onResult).toHaveBeenCalledWith('perform');
  });

  it('cancels the countdown when the user selects practice', async () => {
    const onResult = vi.fn();

    render(<Harness onResult={onResult} />);
    fireEvent.click(screen.getByTestId('open-selector'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('game-mode-practice'));
    });

    expect(onResult).toHaveBeenCalledWith('practice');

    await act(async () => {
      vi.advanceTimersByTime(6000);
    });

    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('cancels the countdown when navigating to another option', async () => {
    const onResult = vi.fn();

    render(<Harness onResult={onResult} />);
    fireEvent.click(screen.getByTestId('open-selector'));

    expect(
      screen.getByTestId('game-mode-perform-countdown'),
    ).toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(window, { code: 'ArrowDown' });
    });

    expect(
      screen.queryByTestId('game-mode-perform-countdown'),
    ).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(6000);
    });

    expect(onResult).not.toHaveBeenCalled();
  });

  it('resets the countdown to 5s when reopened after closing', async () => {
    const onResult = vi.fn();

    render(<Harness onResult={onResult} />);
    fireEvent.click(screen.getByTestId('open-selector'));

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId('game-mode-perform-countdown')).toHaveTextContent(
      '2s',
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId('game-mode-perform'));
    });
    expect(onResult).toHaveBeenCalledWith('perform');

    fireEvent.click(screen.getByTestId('open-selector'));
    expect(screen.getByTestId('game-mode-perform-countdown')).toHaveTextContent(
      '5s',
    );
  });
});
