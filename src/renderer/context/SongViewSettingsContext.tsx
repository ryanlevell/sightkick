import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
} from 'react';
import { PlayheadStyle, PLAYHEAD_STYLES, StemDirection } from '../types';
import { usePersisted } from '../hooks/usePersisted';

interface SongViewSettingsValue {
  playheadStyle: PlayheadStyle;
  setPlayheadStyle: (s: PlayheadStyle) => void;
  enableColors: boolean;
  setEnableColors: (v: boolean) => void;
  showMissedStrikes: boolean;
  setShowMissedStrikes: (v: boolean) => void;
  drumNameAid: boolean;
  setDrumNameAid: (v: boolean) => void;
  showBarNumbers: boolean;
  setShowBarNumbers: (v: boolean) => void;
  showTempo: boolean;
  setShowTempo: (v: boolean) => void;
  showReference: boolean;
  setShowReference: (v: boolean) => void;
  countIn: boolean;
  setCountIn: (v: boolean) => void;
  zoom: number;
  setZoom: (z: number) => void;
  stemDirection: StemDirection;
  setStemDirection: (d: StemDirection) => void;
  hitOffsetMs: number;
  setHitOffsetMs: (ms: number) => void;
  visualOffsetMs: number;
  setVisualOffsetMs: (ms: number) => void;
  autoPlayPerform: boolean;
  setAutoPlayPerform: (v: boolean) => void;
}

const SongViewSettingsContext = createContext<SongViewSettingsValue | null>(
  null,
);

export function SongViewSettingsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [playheadStyle, setPlayheadStyle] = usePersisted<PlayheadStyle>(
    'settings.playheadStyle',
    PLAYHEAD_STYLES[0],
  );
  const [enableColors, setEnableColors] = usePersisted(
    'settings.enableColors',
    true,
  );
  const [showMissedStrikes, setShowMissedStrikes] = usePersisted(
    'settings.showMissedStrikes',
    true,
  );
  const [drumNameAid, setDrumNameAid] = usePersisted(
    'settings.drumNameAid',
    false,
  );
  const [showBarNumbers, setShowBarNumbers] = usePersisted(
    'settings.showBarNumbers',
    false,
  );
  const [showTempo, setShowTempo] = usePersisted('settings.showTempo', false);
  const [showReference, setShowReference] = usePersisted(
    'settings.showReference',
    true,
  );
  const [countIn, setCountIn] = usePersisted('settings.countIn', true);
  const [zoom, setZoom] = usePersisted<number>('settings.zoom', 1);
  const [stemDirection, setStemDirection] = usePersisted<StemDirection>(
    'settings.stemDirection',
    -1,
  );
  const [hitOffsetMs, setHitOffsetMs] = usePersisted<number>(
    'settings.hitOffsetMs',
    0,
  );
  const [visualOffsetMs, setVisualOffsetMs] = usePersisted<number>(
    'settings.visualOffsetMs',
    0,
  );
  const [autoPlayPerform, setAutoPlayPerform] = usePersisted(
    'settings.autoPlayPerform',
    false,
  );

  useEffect(() => {
    if (!PLAYHEAD_STYLES.includes(playheadStyle)) {
      setPlayheadStyle(PLAYHEAD_STYLES[0]);
    }
  }, [playheadStyle, setPlayheadStyle]);

  const value = useMemo(
    () => ({
      playheadStyle,
      setPlayheadStyle,
      enableColors,
      setEnableColors,
      showMissedStrikes,
      setShowMissedStrikes,
      drumNameAid,
      setDrumNameAid,
      showBarNumbers,
      setShowBarNumbers,
      showTempo,
      setShowTempo,
      showReference,
      setShowReference,
      countIn,
      setCountIn,
      zoom,
      setZoom,
      stemDirection,
      setStemDirection,
      hitOffsetMs,
      setHitOffsetMs,
      visualOffsetMs,
      setVisualOffsetMs,
      autoPlayPerform,
      setAutoPlayPerform,
    }),
    [
      playheadStyle,
      setPlayheadStyle,
      enableColors,
      setEnableColors,
      showMissedStrikes,
      setShowMissedStrikes,
      drumNameAid,
      setDrumNameAid,
      showBarNumbers,
      setShowBarNumbers,
      showTempo,
      setShowTempo,
      showReference,
      setShowReference,
      countIn,
      setCountIn,
      zoom,
      setZoom,
      stemDirection,
      setStemDirection,
      hitOffsetMs,
      setHitOffsetMs,
      visualOffsetMs,
      setVisualOffsetMs,
      autoPlayPerform,
      setAutoPlayPerform,
    ],
  );

  return (
    <SongViewSettingsContext.Provider value={value}>
      {children}
    </SongViewSettingsContext.Provider>
  );
}

export function useSongViewSettings(): SongViewSettingsValue {
  const ctx = useContext(SongViewSettingsContext);

  if (!ctx) {
    throw new Error(
      'useSongViewSettings must be used within SongViewSettingsProvider',
    );
  }

  return ctx;
}
