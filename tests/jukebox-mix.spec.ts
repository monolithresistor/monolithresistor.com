import { expect, test } from '@playwright/test';

interface MixTrace {
  curves: number[][];
  rates: number[];
  seeks: number[];
  routes: number;
  holds: number;
}

declare global {
  interface Window {
    mixTrace: MixTrace;
  }
}

// Exercise the same path as an iPhone, whose media element volume setter does nothing.
// The browser still decodes media and runs a real AudioContext.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.mixTrace = { curves: [], rates: [], seeks: [], routes: 0, holds: 0 };
    Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
      get: () => 1,
      set: () => {},
      configurable: true,
    });
    for (const key of ['playbackRate', 'currentTime'] as const) {
      const property = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, key)!;
      Object.defineProperty(HTMLMediaElement.prototype, key, {
        ...property,
        set(this: HTMLMediaElement, value: number) {
          if (this.closest('[data-side="B"]')) {
            window.mixTrace[key === 'playbackRate' ? 'rates' : 'seeks'].push(performance.now());
          }
          property.set!.call(this, value);
        },
      });
    }
    const source = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function (element) {
      window.mixTrace.routes++;
      return source.call(this, element);
    };
    const curve = AudioParam.prototype.setValueCurveAtTime;
    AudioParam.prototype.setValueCurveAtTime = function (values, time, duration) {
      const samples = Array.from(values);
      window.mixTrace.curves.push([samples[0], samples[samples.length - 1], duration]);
      return curve.call(this, values, time, duration);
    };
    const hold = AudioParam.prototype.cancelAndHoldAtTime;
    AudioParam.prototype.cancelAndHoldAtTime = function (time) {
      window.mixTrace.holds++;
      return hold.call(this, time);
    };
  });
  await page.goto('/albums/');
});

test('phone mix schedules both gains once and avoids audible decoder seeks', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const box = page.locator('.jukebox');
  const tracks = box.locator('ol button:visible');
  const fader = box.getByRole('slider', { name: 'Crossfader' });
  const a = box.locator('.deck[data-side="A"]');
  const b = box.locator('.deck[data-side="B"]');
  const trace = () => page.evaluate(() => window.mixTrace);
  // Find two adjacent tracks that can sync.
  const index = await tracks.evaluateAll((buttons) =>
    buttons.findIndex((button, i) => {
      const bpm = Number((button as HTMLElement).dataset.bpm);
      const next = Number((buttons[i + 1] as HTMLElement | undefined)?.dataset.bpm);
      return bpm && next && Math.abs(next / bpm - 1) < 0.1;
    })
  );
  expect(index).toBeGreaterThanOrEqual(0);
  await tracks.nth(index).click();
  await expect(a).toHaveAttribute('data-playing');
  await box.getByRole('slider', { name: 'Position in track A' }).fill('60');
  await tracks.nth(index + 1).click();
  await expect(b.locator('audio')).toHaveAttribute('preload', 'auto');
  expect((await trace()).routes).toBe(0);
  await box.locator('.mix').click();
  await expect.poll(async () => Number(await fader.inputValue())).toBeGreaterThan(10);
  const started = await trace();
  expect(started.routes).toBe(2);
  expect(started.curves).toHaveLength(2);
  expect(started.curves[0][0]).toBeCloseTo(1);
  expect(started.curves[0][1]).toBeCloseTo(0);
  expect(started.curves[1]).toEqual([0, 1, 8]);
  await expect.poll(async () => Number(await fader.inputValue())).toBeGreaterThan(65);
  const during = await trace();
  expect(during.seeks).toEqual(started.seeks);
  const rates = during.rates.slice(started.rates.length);
  for (let i = 1; i < rates.length; i++) expect(rates[i] - rates[i - 1]).toBeGreaterThanOrEqual(480);
  await expect(fader).toHaveValue('100', { timeout: 10000 });
  await expect(a.locator('.song')).toHaveText('Empty');
  expect(errors).toEqual([]);
});

test('manual crossfader cancels gain curves and another mix can start', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const box = page.locator('.jukebox');
  const tracks = box.locator('ol button:visible');
  const fader = box.getByRole('slider', { name: 'Crossfader' });
  const mix = box.locator('.mix');
  await tracks.nth(1).click();
  await tracks.nth(2).click();
  await mix.click();
  await expect.poll(async () => Number(await fader.inputValue())).toBeGreaterThan(10);
  await fader.fill('20');
  await expect(mix).not.toHaveAttribute('data-on');
  await page.waitForTimeout(500);
  await expect(fader).toHaveValue('20');
  expect(await page.evaluate(() => window.mixTrace.holds)).toBeGreaterThanOrEqual(2);
  await mix.click();
  await expect.poll(() => page.evaluate(() => window.mixTrace.curves.length)).toBe(4);
  await expect(fader).toHaveValue('100', { timeout: 12000 });
  expect(await page.evaluate(() => window.mixTrace.routes)).toBe(2);
  expect(errors).toEqual([]);
});

test('if the incoming phone deck stalls, the outgoing deck remains audible', async ({ page }) => {
  const box = page.locator('.jukebox');
  const tracks = box.locator('ol button:visible');
  const fader = box.getByRole('slider', { name: 'Crossfader' });
  const mix = box.locator('.mix');
  const a = box.locator('.deck[data-side="A"]');
  const b = box.locator('.deck[data-side="B"]');
  await tracks.nth(1).click();
  await tracks.nth(2).click();
  await mix.click();
  await expect.poll(async () => Number(await fader.inputValue())).toBeGreaterThan(10);
  await b.locator('audio').evaluate((audio) => audio.dispatchEvent(new Event('waiting')));
  await expect(mix).not.toHaveAttribute('data-on');
  await expect(fader).toHaveValue('0');
  await expect(a).toHaveAttribute('data-playing');
  await expect(b).not.toHaveAttribute('data-playing');
  await expect(mix).toBeEnabled();
  await page.waitForTimeout(300);
  await expect(fader).toHaveValue('0');
  await mix.click();
  await expect.poll(async () => Number(await fader.inputValue())).toBeGreaterThan(10);
  await fader.fill('0');
});
