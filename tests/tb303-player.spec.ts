import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Tb303Note } from '../src/scripts/tb303';
import type { Tb303Message } from '../src/scripts/tb303-worklet';

interface Voice {
  node: AudioWorkletNode;
  notes: Tb303Note[];
  ended: boolean;
}

declare global {
  interface Window {
    voices: Voice[];
  }
}

test('the built 303 holds into slides, accents consecutive steps and releases each processor', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.voices = [];
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(context, name, options);
        if (name !== 'tb-303') return;
        const voice: Voice = { node: this, notes: [], ended: false };
        window.voices.push(voice);
        const post = this.port.postMessage.bind(this.port);
        this.port.postMessage = (message: Tb303Message) => {
          if (message.type === 'notes') voice.notes.push(...message.notes);
          post(message);
        };
        this.port.onmessage = ({ data }) => {
          voice.ended = data === 'ended';
        };
      }
    };
  });
  await page.goto('/');
  const machine = page.locator('.machine');
  const deck = machine.locator('[data-deck="electrostatic"]');
  const play = machine.locator('.play');
  // Bar nine has two slides, successive accents and a slide into the next bar.
  await machine.locator('[data-show="mixers"]').click();
  await deck.locator('.song').press('PageUp');
  await play.click();
  await expect(machine.locator('[data-deck="electrostatic"] [data-meter="bass"]')).toHaveAttribute(
    'style',
    /--l: (0\.[1-9]|1)/
  );
  const notes = () => page.evaluate(() => window.voices[0]?.notes ?? []);
  await expect.poll(async () => (await notes()).length, { timeout: 10000 }).toBeGreaterThan(16);
  const line = await notes();
  expect(line[0].end - line[0].start).toBeCloseTo(0.55 * 0.125, 6);
  for (const i of [2, 3, 16]) {
    expect(line[i].slide).toBe(true);
    expect(line[i - 1].end).toBeCloseTo(line[i].start, 6);
  }
  expect(line[1].slide).toBe(false);
  expect(line[4].accent && line[5].accent).toBe(true);

  const bass = deck.locator('[data-synth="bass"]');
  for (const name of ['Cutoff', 'Reso', 'Env', 'Decay', 'Accent', 'Tuning']) {
    await bass.getByRole('slider', { name, exact: true }).fill('75');
  }
  await bass.getByRole('button', { name: 'Saw', exact: true }).click();
  const params = () =>
    page.evaluate(() => {
      const { parameters } = window.voices[0].node;
      return ['cutoff', 'resonance', 'envMod', 'decay', 'accent', 'tuning', 'wave'].map(
        (key) => parameters.get(key)!.value
      );
    });
  await expect.poll(params).toEqual([0.75, 0.75, 0.75, 0.75, 0.75, 0.5, 0]);

  const ended = () => page.evaluate(() => window.voices.map((voice) => voice.ended));
  await machine.getByRole('combobox').click();
  await machine.getByRole('option', { name: 'Random Acid Song' }).click();
  await expect.poll(ended).toEqual([true, true, false, false]);
  const map = machine.getByRole('slider', { name: 'Position in the song' });
  await map.press('PageUp');
  await map.press('PageUp');
  await expect.poll(ended).toEqual([true, true, true, true, true, true, false, false]);
  const tempo = machine.getByRole('slider', { name: 'Tempo' });
  await tempo.fill('150');
  await tempo.fill('100');
  await expect.poll(async () => page.evaluate(() => window.voices[6].notes.length)).toBeGreaterThan(3);
  await play.click();
  await expect.poll(ended).toEqual(Array(8).fill(true));
  expect(
    await page.evaluate(() =>
      window.voices.every(({ notes }) => notes.every(({ start }, i) => !i || start > notes[i - 1].start))
    )
  ).toBe(true);
});

test('the production worklet carries the complete Open303 notice', async ({ page, request }) => {
  await page.addInitScript(() => {
    const add = Worklet.prototype.addModule;
    Worklet.prototype.addModule = function (url, options) {
      if (String(url).includes('tb303-worklet')) document.documentElement.dataset.module = String(url);
      return add.call(this, url, options);
    };
  });
  await page.goto('/');
  await page.locator('.machine .play').click();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-module', /tb303-worklet/);
  const module = await request.get((await root.getAttribute('data-module'))!);
  const notice = readFileSync('src/scripts/tb303.ts', 'utf8').split('*/')[0] + '*/';
  const compact = (s: string) => s.replace(/\s+/g, ' ');
  expect(compact(await module.text())).toContain(compact(notice));
});

test('a refused TB-303 module leaves the original synth audible', async ({ page }) => {
  await page.addInitScript(() => {
    const add = Worklet.prototype.addModule;
    Worklet.prototype.addModule = function (url, options) {
      if (String(url).includes('tb303-worklet')) {
        document.documentElement.dataset.refused = '';
        return Promise.reject(new Error('Worklet refused'));
      }
      return add.call(this, url, options);
    };
  });
  await page.goto('/');
  const machine = page.locator('.machine');
  await machine.locator('[data-show="mixers"]').click();
  await machine.locator('.play').click();
  await expect(page.locator('html')).toHaveAttribute('data-refused', '');
  await expect(machine).toHaveAttribute('data-playing', '');
  await expect(machine.locator('[data-deck="electrostatic"] [data-meter="bass"]')).toHaveAttribute(
    'style',
    /--l: (0\.[1-9]|1)/
  );
});
