// Measures a track for the VU meters and the waveforms of the jukebox. Needs FFmpeg.
//   node scripts/levels.mjs 01.wav 01
// makes two files, in which every byte is a loudness: 0 is silence (-60 dB or less) and 255 is 0 dB.
//   01.vu    20 times a second, the left and the right channel
//   01.wave  100 times a second, the bass (the bass drum) and everything above it
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const RATE = 44100;
const BASS = 150;

const [source, target] = process.argv.slice(2);
if (!source || !target) {
  throw new Error('Use: node scripts/levels.mjs 01.wav 01');
}

const pcm = execFileSync(
  'ffmpeg',
  ['-nostdin', '-v', 'error', '-i', source, '-f', 's16le', '-ac', '2', '-ar', String(RATE), '-'],
  { maxBuffer: 2 ** 30 }
);
const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
const length = samples.length / 2;

const byte = (loudness) => {
  const decibels = 20 * Math.log10(loudness || 1e-9);
  return Math.round(Math.min(1, Math.max(0, 1 + decibels / 60)) * 255);
};

/** Root mean square of both channels */
const channels = () => {
  const frames = RATE / 20;
  const levels = new Uint8Array(Math.ceil(length / frames) * 2);
  for (let i = 0; i < levels.length; i++) {
    const start = Math.floor(i / 2) * frames * 2 + (i % 2);
    const end = Math.min(start + frames * 2, samples.length);
    let sum = 0;
    let count = 0;
    for (let at = start; at < end; at += 2) {
      sum += (samples[at] / 32768) ** 2;
      count++;
    }
    levels[i] = byte(Math.sqrt(sum / count));
  }
  return levels;
};

/** Peaks of the bass and of the rest, divided by two one-pole filters in a row */
const bands = () => {
  const frames = RATE / 100;
  const levels = new Uint8Array(Math.ceil(length / frames) * 2);
  const share = 1 - Math.exp((-2 * Math.PI * BASS) / RATE);
  let first = 0;
  let bass = 0;
  for (let i = 0; i < levels.length; i += 2) {
    const start = (i / 2) * frames;
    const end = Math.min(start + frames, length);
    let low = 0;
    let high = 0;
    for (let at = start; at < end; at++) {
      const sample = (samples[at * 2] + samples[at * 2 + 1]) / 65536;
      first += (sample - first) * share;
      bass += (first - bass) * share;
      low = Math.max(low, Math.abs(bass));
      high = Math.max(high, Math.abs(sample - bass));
    }
    levels[i] = byte(low);
    levels[i + 1] = byte(high);
  }
  return levels;
};

writeFileSync(`${target}.vu`, channels());
writeFileSync(`${target}.wave`, bands());
