import path from 'path';
import { test, expect, Page } from '@playwright/test';
import { launchApp, Harness } from './support';
import { toAssetUrl } from '../src/main/util';

let harness: Harness;
let page: Page;

// eslint-disable-next-line no-empty-pattern
test.afterEach(async ({}, testInfo) => {
  if (page && testInfo.status !== testInfo.expectedStatus) {
    await testInfo.attach('screenshot', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }

  await harness?.app.close();
});

test.describe('first run', () => {
  test('guides the user to select a library folder', async () => {
    harness = await launchApp({ seedLibrary: false });
    page = await harness.app.firstWindow();

    await expect(page.getByText('Pick a folder for your songs.')).toBeVisible();
    await expect(page.getByText('Select folder')).toBeVisible();
  });
});

test.describe('seeded library', () => {
  test('finds a song by normalized album and charter metadata', async () => {
    harness = await launchApp({ seedLibrary: true });
    page = await harness.app.firstWindow();

    await page.getByTestId('settings-trigger').click();
    await page.getByTestId('rescan-folder').click();

    const song = page.getByText('Master of Puppets').first();

    await expect(song).toBeVisible({ timeout: 30_000 });

    for (const query of ['metal masters', 'test charter']) {
      await page.getByTestId('song-search').fill(query);
      await expect(song).toBeVisible();
    }
  });

  test('scans the folder, lists the song, and renders real sheet music', async () => {
    harness = await launchApp({ seedLibrary: true, denseAidFixture: true });
    page = await harness.app.firstWindow();

    await expect(page.getByText('No songs in this folder.')).toBeVisible();

    await page.getByTestId('settings-trigger').click();
    await page.getByTestId('rescan-folder').click();

    const song = page.getByText('Master of Puppets').first();

    await expect(song).toBeVisible({ timeout: 30_000 });

    const albumUrl = toAssetUrl(
      path.join(harness.libraryDir, 'test-song', 'album.png'),
    );
    const fetched = await page.evaluate(async (url) => {
      const response = await fetch(url);

      return { ok: response.ok, size: (await response.blob()).size };
    }, albumUrl);

    expect(fetched.ok).toBe(true);
    expect(fetched.size).toBeGreaterThan(0);

    const cover = page.locator('img[src^="sightkick://"]').first();

    await expect(cover).toBeVisible();
    await expect
      .poll(
        async () => cover.evaluate((el: HTMLImageElement) => el.naturalWidth),
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0);

    await song.click();

    await page.getByRole('button', { name: 'perform' }).click();

    const sheet = page.locator('svg').first();

    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('strike-imprints')).toBeAttached();
    await expect
      .poll(async () => page.locator('svg path').count(), { timeout: 30_000 })
      .toBeGreaterThan(0);

    await page
      .getByTestId('back-button')
      .locator('..')
      .getByTestId('settings-trigger')
      .click();
    await page.getByTestId('more-settings').click();
    await page.getByTestId('setting-drum-name-aid').click();
    await page.getByTestId('setting-tempo').click();

    const fillLabels = page.locator('[data-drum-name-aid="fill"] text');

    await expect(fillLabels.first()).toBeVisible();

    const firstMeasure = page.getByTestId('measure-overlay').nth(0);
    const secondMeasure = page.getByTestId('measure-overlay').nth(1);

    expect((await firstMeasure.boundingBox())!.y).toBeCloseTo(
      (await secondMeasure.boundingBox())!.y,
    );

    for (const direction of ['down', 'up']) {
      await page.getByTestId(`stem-direction-${direction}`).click();
      await expect(fillLabels.first()).toBeVisible();

      const positions = await page.evaluate(() => {
        const labels = Array.from(
          document.querySelectorAll('[data-drum-name-aid="fill"] text'),
          (element) => {
            const rect = element.getBoundingClientRect();

            return {
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
            };
          },
        );
        const notes = Array.from(
          document.querySelectorAll('.vf-notehead'),
          (element) => {
            const rect = element.getBoundingClientRect();

            return {
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
            };
          },
        );
        const markings = Array.from(
          document.querySelectorAll(
            '.vf-stem, .vf-beam, .vf-tuplet, .vf-stavetempo, .vf-stavetext, .vf-accent',
          ),
          (element) => {
            const rect = element.getBoundingClientRect();

            return {
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
            };
          },
        );
        const labelGaps = Array.from(
          document.querySelectorAll('[data-drum-name-aid="fill"]'),
          (group) => {
            const label = group.querySelector('text:last-child')!;
            const labelRect = label.getBoundingClientRect();
            const svg = group.closest('svg')!;
            const nearbyNotes = Array.from(svg.querySelectorAll('.vf-notehead'))
              .map((note) => note.getBoundingClientRect())
              .filter(
                (rect) =>
                  Math.abs(
                    (rect.left +
                      rect.right -
                      labelRect.left -
                      labelRect.right) /
                      2,
                  ) < 25,
              );

            return (
              Math.min(...nearbyNotes.map((rect) => rect.top)) -
              labelRect.bottom
            );
          },
        );

        return { labels, notes, markings, labelGaps };
      });
      const overlaps = (a: (typeof positions.labels)[number], b: typeof a) =>
        a.left < b.right &&
        b.left < a.right &&
        a.top < b.bottom &&
        b.top < a.bottom;

      expect(
        positions.labels.some((label, index) =>
          positions.labels
            .slice(index + 1)
            .some((other) => overlaps(label, other)),
        ),
      ).toBe(false);
      expect(
        positions.labels.some((label) =>
          positions.notes.some((note) => overlaps(label, note)),
        ),
      ).toBe(false);
      expect(
        positions.labels.some((label) =>
          positions.markings.some((marking) => overlaps(label, marking)),
        ),
      ).toBe(false);
      expect(positions.labelGaps.length).toBeGreaterThan(0);
      positions.labelGaps.forEach((gap) => {
        expect(gap).toBeGreaterThanOrEqual(0);
        expect(gap).toBeLessThan(80);
      });

      const rhythmPositions = await page.evaluate(() => {
        const group = Array.from(
          document.querySelectorAll<SVGGElement>(
            '[data-drum-name-aid="rhythm"]',
          ),
        ).find(
          (element) =>
            element.textContent?.includes('Kick') &&
            element.textContent.includes('Snare') &&
            element.textContent.includes('Hi-Hat'),
        )!;
        const previousDisplay = group.style.display;

        group.style.display = '';

        const result = Array.from(group.querySelectorAll('text'), (label) => {
          const element = label
            .getAttribute('fill')!
            .match(/--color-(\w+)/)![1];
          const labelRect = label.getBoundingClientRect();
          const noteCenters = Array.from(
            group.closest('svg')!.querySelectorAll(`.vf-note-${element}`),
            (note) => {
              const rect = note.getBoundingClientRect();

              return (rect.top + rect.bottom) / 2;
            },
          );

          return {
            left: labelRect.left,
            right: labelRect.right,
            top: labelRect.top,
            bottom: labelRect.bottom,
            centerError: Math.min(
              ...noteCenters.map((center) =>
                Math.abs(center - (labelRect.top + labelRect.bottom) / 2),
              ),
            ),
          };
        });

        group.style.display = previousDisplay;

        return result;
      });

      expect(rhythmPositions).toHaveLength(3);
      rhythmPositions.forEach((label) =>
        expect(label.centerError).toBeLessThan(4),
      );
      expect(
        rhythmPositions.some((label, index) =>
          rhythmPositions
            .slice(index + 1)
            .some((other) => overlaps(label, other)),
        ),
      ).toBe(false);
    }

    await page.getByTestId('setting-drum-name-aid').click();
    await expect(fillLabels).toHaveCount(0);
  });
});
