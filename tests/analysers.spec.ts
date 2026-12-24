import { expect, test } from '@playwright/test';

type Analysers = { made: AnalyserNode[] };

test('seeks use the analysers of the earlier starts again', async ({ page }) => {
  // WebKit never frees an analyser, so a new one for each start would slow the sound down
  await page.addInitScript(() => {
    const made: AnalyserNode[] = [];
    Object.assign(window, { made });
    window.AnalyserNode = class extends AnalyserNode {
      constructor(context: BaseAudioContext, options?: AnalyserOptions) {
        super(context, options);
        made.push(this);
      }
    };
  });
  await page.goto('/');
  const count = () => page.evaluate(() => (window as unknown as Analysers).made.length);

  const machine = page.locator('.machine');
  await machine.locator('.play').click();
  await expect(machine).toHaveAttribute('data-playing', '');
  const first = await count();
  expect(first).toBeGreaterThan(0);

  await machine.getByRole('slider', { name: 'Position in the song' }).focus();
  for (let press = 0; press < 12; press += 1) {
    await page.keyboard.press(press % 2 ? 'ArrowLeft' : 'ArrowRight');
    // Longer than the last start takes to fade out
    await page.waitForTimeout(300);
  }
  // Those of the last start are still in use when the next one begins, and a slow computer may
  // have a few more starts under way
  expect(await count()).toBeLessThanOrEqual(first * 4);

  // The ones used again hear the song: the scope, the two sides and the channels
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as Analysers).made.filter((analyser) => {
            const samples = new Float32Array(analyser.fftSize);
            analyser.getFloatTimeDomainData(samples);
            return samples.some((sample) => Math.abs(sample) > 0.001);
          }).length
      )
    )
    .toBeGreaterThanOrEqual(3);
});
