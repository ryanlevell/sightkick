import { Button, Modal } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useInput } from '../context/InputContext';
import { modalStyles, MODAL_ABOVE_POPOVER_Z_INDEX } from '../overlayStyles';
import { GameMode } from '../types';
import { useInputControls } from './useInputControls';

const GAME_MODES: GameMode[] = ['perform', 'practice'];
const PERFORM_AUTO_SELECT_SECONDS = 5;

export function useGameModeSelector() {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<GameMode>('perform');
  const [countdown, setCountdown] = useState<number | undefined>(undefined);
  const resolveRef = useRef<(gameMode?: GameMode) => void>(undefined);
  const { controlMapping } = useInput();
  const open = useCallback(() => {
    resolveRef.current?.(undefined);
    setSelectedMode('perform');
    setCountdown(PERFORM_AUTO_SELECT_SECONDS);
    setIsOpen(true);

    return new Promise<GameMode | undefined>((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);
  const close = useCallback((gameMode?: GameMode) => {
    setIsOpen(false);
    setCountdown(undefined);
    resolveRef.current?.(gameMode);
    resolveRef.current = undefined;
  }, []);
  const moveFocus = (delta: number) => {
    setCountdown(undefined);
    setSelectedMode(
      (current) =>
        GAME_MODES[
          (GAME_MODES.indexOf(current) + delta + GAME_MODES.length) %
            GAME_MODES.length
        ],
    );
  };

  useEffect(() => {
    if (!isOpen || countdown === undefined) {
      return undefined;
    }

    if (countdown <= 0) {
      close('perform');

      return undefined;
    }

    const timer = setTimeout(() => {
      setCountdown(countdown - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [isOpen, countdown, close]);

  useInputControls(
    controlMapping,
    {
      up: () => moveFocus(-1),
      down: () => moveFocus(1),
      confirm: () => close(selectedMode),
      back: () => close(),
    },
    isOpen,
  );

  const element = (
    <Modal
      open={isOpen}
      onCancel={() => close()}
      title={<div className="font-semibold text-xl">Select Game Mode</div>}
      footer={null}
      width={560}
      destroyOnHidden
      centered
      styles={modalStyles}
      wrapProps={{ 'data-testid': 'game-mode-selector-modal' }}
      zIndex={MODAL_ABOVE_POPOVER_Z_INDEX}
    >
      <div className="flex flex-col gap-3 items-center">
        {GAME_MODES.map((name) => (
          <Button
            key={name}
            data-testid={`game-mode-${name}`}
            size="large"
            className="w-full relative"
            type={name === selectedMode ? 'primary' : 'default'}
            onClick={() => close(name)}
          >
            <span className="capitalize">{name}</span>
            {name === 'perform' && countdown !== undefined && (
              <span
                data-testid="game-mode-perform-countdown"
                className="absolute right-4 text-xs opacity-80 tabular-nums"
              >
                {countdown}s
              </span>
            )}
          </Button>
        ))}
      </div>
    </Modal>
  );

  return { open, isOpen, element };
}
