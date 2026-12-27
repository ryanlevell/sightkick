# Copilot instructions for SightKick

## Build, test, and lint

Use **Yarn 4** exclusively; do not use npm for local development. CI uses Node 20 and `yarn install --immutable`.

```bash
yarn install                 # install dependencies
yarn start                   # Electron + Vite development mode
yarn build                   # build main, preload, and renderer into ./out
yarn lint                    # ESLint (uses cache)
yarn lint:fix                # ESLint with fixes
yarn tsc --noEmit            # TypeScript check used by CI
yarn test                    # Vitest suite
yarn test:coverage           # Vitest with V8 coverage
yarn test:e2e                # build, then run Playwright/Electron tests
yarn test:e2e:only           # run e2e tests against the existing ./out build
yarn storybook               # Storybook on port 6006
yarn package                 # macOS package
yarn package:win             # Windows x64 package
yarn package:linux           # Linux x64 package
```

Run focused tests with Vitest or Playwright rather than the full suite:

```bash
yarn vitest run src/renderer/scoring.test.ts
yarn vitest run src/renderer/scoring.test.ts -t "partial test name"
yarn playwright test e2e/smoke.e2e.ts
yarn playwright test e2e/smoke.e2e.ts -g "partial test name"
```

Vitest runs `src/**/*.{test,spec}.{ts,tsx}` in jsdom and loads `src/__tests__/setup.ts`. Playwright tests in `e2e/` launch the real built Electron app with a temporary song library and user-data directory; on headless Linux use `xvfb-run --auto-servernum yarn test:e2e`.

## Architecture

- **Electron main process (`src/main`)**: `AppState` is the singleton application owner. It creates the window, registers the privileged asset protocol, owns `electron-store` persistence, wires IPC handlers, and cleans up MIDI listeners, stem splitting, downloads, and power-save blocking. Files under `src/main/ipc/` implement individual library, song, update, MIDI, stem-tool, and PDF operations.
- **Preload (`src/preload`)**: the only renderer bridge. It exposes `window.electron.ipcRenderer.sendMessage/on/once` through `contextBridge`; channel names are constrained by the `Channels` union.
- **Renderer (`src/renderer`)**: React 19 uses a memory router with `SongListView` as the library screen and `SongView` for playback/practice. Providers supply app state, input, persisted song-view settings, note colors, and stem tools. Hooks connect views to IPC and long-lived services.
- **Song/chart pipeline**: main-process scanning finds Clone Hero chart directories and persists metadata; the renderer loads chart bytes, `scan-chart` parses `.mid`/`.chart`, `ChartParser` converts the selected difficulty into measures, and `renderMusic` uses VexFlow SVG to produce `RenderData` used by the playhead.
- **Gameplay pipeline**: `Engine` coordinates chart timing, `TimeStore`, audio players, scoring, and the shared `inputBus`. The input bus merges keyboard and MIDI sources. Perform mode can auto-start from the song view setting and uses an adaptive audio player: normal speed stays on the default player, while non-1.0x playback switches to the speed player without re-decoding already loaded tracks. Practice mode owns looping, range selection, and playback-speed controls through `usePracticeSession`.
- **Packaging**: `electron-vite` builds main, preload, and renderer to `out`; `electron-builder` packages platform-specific artifacts and includes native modules. Windows packaging explicitly excludes the host MIDI build so the target prebuild is used.

## Repository-specific conventions

- Keep main/preload/renderer responsibilities separated. Renderer code must use the typed preload bridge for Electron operations rather than importing Electron APIs directly.
- When adding or changing an IPC operation, update the `Channels` union in `src/preload/index.ts`, register the handler in `src/main/AppState.ts`, and update the matching renderer sender/listener and tests. IPC handlers report failures in their reply payloads rather than silently swallowing them.
- Treat `electron-store` and renderer `localStorage` as separate persistence layers: library path/song metadata belongs to main-process storage, while UI/gameplay settings use `usePersisted` and browser storage.
- Keep the two timing offsets independent: `hitOffsetMs` shifts only the judge hit-window midpoint (scaled by playback speed), while `visualOffsetMs` shifts the cursor/active-note presentation relative to audio. Neither offset should move the song audio itself or silently change the other timing path.
- `autoPlayPerform` is a persisted renderer setting applied only when entering Perform mode; guard automatic playback so a song does not start more than once during a view lifecycle.
- Playback speed is supported in both Practice and Perform modes through the audio-player abstraction. Preserve the lazy `AdaptiveAudioPlayer` behavior and reuse its existing `AudioContext`/decoded tracks when changing speed.
- Preserve chart timing and rendering boundaries: parsing belongs in `src/chart-parser`, VexFlow DOM work belongs in `renderer` chart-rendering code, and playback/scoring changes should flow through `Engine` rather than duplicating timing logic in views.
- Reuse the shared `inputBus` and `InputSource` abstractions for new input behavior so keyboard and MIDI events remain interchangeable. Input capture is temporary and must be released by the returned cleanup function.
- Keep audio-player implementations behind the interfaces in `src/renderer/services/audio-player/types.ts`; use the player factories rather than constructing a concrete player in UI code.
- Components and hooks use single quotes, Prettier formatting, and ESLint rules including mandatory braces, unused-import errors, and blank-line padding. Names beginning with `_` are the configured exception for unused parameters/variables.
- Test native/Electron boundaries with mocks in the Vitest suite; use `e2e/support.ts` fixtures when behavior depends on the real IPC boundary, `electron-store`, on-disk chart scanning, or real VexFlow layout. Avoid adding audio-dependent behavior to the e2e fixture because its songs intentionally have no stems.
- Do not edit generated/build output such as `out/`, `release/`, coverage, or Storybook output; change source/configuration instead.
