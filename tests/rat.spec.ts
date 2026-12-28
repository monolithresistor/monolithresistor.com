import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import ts from 'typescript';
import { Tb303 } from '../src/scripts/tb303';
import type * as Rat from '../src/scripts/rat';

const RATE = 48_000;
const module = `data:text/javascript;base64,${Buffer.from(
  ts.transpile(readFileSync('src/scripts/rat.ts', 'utf8'), {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  })
).toString('base64')}`;

test.describe('distortion of the TB-303', () => {
  /** Plays sounds through the real audio nodes of the browser, each with the knob at every amount */
  let play: (sound: Float32Array, amounts: number[], bass?: boolean) => Promise<number[][]>;

  test.beforeEach(({ page }) => {
    play = (sound, amounts, bass = false) =>
      page.evaluate(
        async ({ module, sound, amounts, bass, rate }) => {
          const { createRat } = (await import(module)) as typeof Rat;
          return Promise.all(
            amounts.map(async (amount) => {
              const context = new OfflineAudioContext(1, sound.length, rate);
              const buffer = context.createBuffer(1, sound.length, rate);
              buffer.copyToChannel(Float32Array.from(sound), 0);
              const source = new AudioBufferSourceNode(context, { buffer });
              const rat = createRat(context, bass);
              for (const [parameter, value] of rat.targets(amount)) parameter.value = value;
              source.connect(rat.input);
              rat.output.connect(context.destination);
              source.start();
              return Array.from((await context.startRendering()).getChannelData(0));
            })
          );
        },
        { module, sound: Array.from(sound), amounts, bass, rate: RATE }
      );
  });

  const sine = (hz: number, loudness: number) =>
    new Float32Array(RATE / 2).map((_, i) => loudness * Math.sin((2 * Math.PI * hz * i) / RATE));
  const decibels = (ratio: number) => 20 * Math.log10(ratio);
  const rms = (audio: ArrayLike<number>) =>
    Math.sqrt(Array.from(audio).reduce((sum, value) => sum + value ** 2, 0) / audio.length);
  /** Loudness of one frequency, once the filters have settled. Whole cycles of it have to fit in 0.2 s. */
  function level(audio: number[], hz: number) {
    const late = audio.slice(RATE * 0.2, RATE * 0.4);
    let re = 0;
    let im = 0;
    late.forEach((value, i) => {
      re += value * Math.cos((2 * Math.PI * hz * i) / RATE);
      im += value * Math.sin((2 * Math.PI * hz * i) / RATE);
    });
    return (2 * Math.hypot(re, im)) / late.length;
  }
  /** Loudness of the third harmonic against the note, in decibels */
  const third = (audio: number[], hz: number) => decibels(level(audio, hz * 3) / level(audio, hz));

  test('is clean at zero and gets grittier all the way', async () => {
    const [quiet] = await play(sine(220, 0.5), [0]);
    const [clean, light, medium, hard] = await play(sine(220, 1), [0, 0.1, 0.4, 1]);
    expect(third(clean, 220)).toBeLessThan(-60);
    // Twice as loud in is twice as loud out
    expect(level(clean, 220) / level(quiet, 220)).toBeCloseTo(2, 1);
    expect(third(light, 220)).toBeGreaterThan(third(clean, 220) + 20);
    expect(third(medium, 220)).toBeGreaterThan(third(light, 220));
    // A square wave has its third harmonic at -9.5 dB
    expect(third(hard, 220)).toBeGreaterThan(-13);
  });

  test('is pushed harder by an accent', async () => {
    const [plain] = await play(sine(220, 0.5), [0.1]);
    const [accent] = await play(sine(220, 1.5), [0.1]);
    expect(third(accent, 220)).toBeGreaterThan(third(plain, 220) + 6);
  });

  test('folds little of a high note back into the sound', async () => {
    const hz = 2485;
    const [audio] = await play(sine(hz, 2), [1]);
    // The harmonics from the tenth on are above half of the sample rate, and mirror down from there
    for (const harmonic of [15, 17, 19, 21, 23]) {
      const mirrored = Math.abs(((harmonic * hz + RATE / 2) % RATE) - RATE / 2);
      expect(decibels(level(audio, mirrored) / level(audio, hz))).toBeLessThan(-45);
    }
  });

  for (const { name, root, wave, loudness, cutoff } of [
    { name: 'bass', root: 33, wave: 'square', loudness: 3, cutoff: 0.25 },
    { name: 'lead', root: 57, wave: 'saw', loudness: 4, cutoff: 0.6 },
  ] as const) {
    test(`keeps the loudness of the ${name} and its middle in place`, async () => {
      const synth = new Tb303(RATE);
      Object.assign(synth.knobs, { wave, cutoff, resonance: 0.6, envMod: 0.4 });
      const step = 0.115;
      synth.add(
        [0, 0, 12, 3, 0, 10, 12, 5].map((above, index) => ({
          start: index * step,
          end: (index + (index % 3 === 1 ? 1 : 0.55)) * step,
          pitch: root + above,
          accent: index % 4 > 1,
          slide: index % 3 === 2,
          level: loudness,
        }))
      );
      const line = new Float32Array(RATE);
      for (let i = 0; i < line.length; i += 128) synth.render(line.subarray(i, i + 128), i / RATE);
      const sounds = await play(line, [0, 0.1, 0.3, 0.5, 0.75, 1], name === 'bass');
      const levels = sounds.map((sound) => decibels(rms(sound)));
      expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(4);
      for (const sound of sounds) {
        const middle = sound.reduce((sum, value) => sum + value, 0) / sound.length;
        expect(Math.abs(middle)).toBeLessThan(0.02 * rms(sound));
      }
    });
  }
});
