import { mkdtempSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { _electron as electron, ElectronApplication } from '@playwright/test';

const MAIN_ENTRY = path.join(__dirname, '..', 'out', 'main', 'index.js');

export interface Harness {
  app: ElectronApplication;
  libraryDir: string;
}

const ALBUM_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function writeFixtureLibrary(denseAidFixture = false): string {
  const libraryDir = mkdtempSync(path.join(tmpdir(), 'sightkick-library-'));
  const songDir = path.join(libraryDir, 'test-song');

  mkdirSync(songDir, { recursive: true });

  writeFileSync(path.join(songDir, 'album.png'), ALBUM_PNG);

  writeFileSync(
    path.join(songDir, 'song.ini'),
    [
      '[song]',
      'name = Master of Puppets',
      'artist = Metallica',
      'album = Métal Masters',
      'charter = Test Charter',
      'pro_drums = True',
      'five_lane_drums = False',
      'diff_drums = 4',
      '',
    ].join('\n'),
  );

  writeFileSync(
    path.join(songDir, 'notes.chart'),
    [
      '[Song]',
      '{',
      '  Resolution = 480',
      '}',
      '[SyncTrack]',
      '{',
      '  0 = TS 4',
      '  0 = B 120000',
      '}',
      '[ExpertDrums]',
      '{',
      '  0 = N 0 0',
      ...(denseAidFixture ? ['  240 = N 1 0'] : []),
      '  480 = N 1 0',
      ...(denseAidFixture ? ['  720 = N 0 0'] : []),
      '  960 = N 0 0',
      ...(denseAidFixture ? ['  1200 = N 1 0'] : []),
      '  1440 = N 1 0',
      ...(denseAidFixture ? ['  1680 = N 0 0'] : []),
      '  1920 = N 0 0',
      ...(denseAidFixture ? ['  2160 = N 1 0'] : []),
      '  2400 = N 2 0',
      '  2400 = N 66 0',
      ...(denseAidFixture ? ['  2640 = N 0 0'] : []),
      '  2880 = N 0 0',
      ...(denseAidFixture ? ['  3120 = N 1 0'] : []),
      '  3360 = N 1 0',
      ...(denseAidFixture ? ['  3600 = N 0 0'] : []),
      ...(denseAidFixture
        ? [
            ...Array.from(
              { length: 16 },
              (_, index) =>
                `  ${3840 + index * 120} = N ${index % 2 ? 1 : 0} 0`,
            ),
            '  4320 = N 2 0',
            '  4320 = N 66 0',
            '  5760 = N 1 0',
            '  5880 = N 1 0',
            '  6000 = N 1 0',
            '  6120 = N 1 0',
            '  7200 = N 1 0',
            '  7440 = N 1 0',
            ...[7680, 9600].flatMap((start) => [
              `  ${start} = N 0 0`,
              `  ${start} = N 1 0`,
              `  ${start} = N 2 0`,
              `  ${start} = N 66 0`,
              `  ${start + 480} = N 1 0`,
              `  ${start + 480} = N 3 0`,
              `  ${start + 960} = N 0 0`,
              `  ${start + 1440} = N 1 0`,
            ]),
          ]
        : []),
      '}',
      '',
    ].join('\n'),
  );

  return libraryDir;
}

function seedUserData(seed: Record<string, unknown>): string {
  const userDataDir = mkdtempSync(path.join(tmpdir(), 'sightkick-userdata-'));

  writeFileSync(
    path.join(userDataDir, 'config.json'),
    JSON.stringify(seed, undefined, 2),
  );

  return userDataDir;
}

export async function launchApp(
  options: { seedLibrary?: boolean; denseAidFixture?: boolean } = {},
): Promise<Harness> {
  const libraryDir = writeFixtureLibrary(options.denseAidFixture);
  const userDataDir = seedUserData(
    options.seedLibrary ? { lastOpenedPath: libraryDir } : {},
  );
  const app = await electron.launch({
    args: [MAIN_ENTRY, `--user-data-dir=${userDataDir}`],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      START_MINIMIZED: '1',
    },
  });

  return { app, libraryDir };
}
