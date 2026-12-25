// Measures how loud a track is, for the VU meters of the jukebox. Needs FFmpeg.
//   node scripts/levels.mjs 01.wav 01.vu
// The file has 20 measurements a second, each one byte for the left channel and one for the right:
// 0 is silence (-60 dB or less) and 255 is as loud as a square wave can be (0 dB).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const RATE = 44100;
const FRAMES = RATE / 20;

const [source, target] = process.argv.slice(2);
if (!source || !target) {
  throw new Error('Use: node scripts/levels.mjs 01.wav 01.vu');
}

const pcm = execFileSync(
  'ffmpeg',
  ['-nostdin', '-v', 'error', '-i', source, '-f', 's16le', '-ac', '2', '-ar', String(RATE), '-'],
  { maxBuffer: 2 ** 30 }
);
const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
const levels = new Uint8Array(Math.ceil(samples.length / 2 / FRAMES) * 2);

for (let i = 0; i < levels.length; i++) {
  const start = Math.floor(i / 2) * FRAMES * 2 + (i % 2);
  const end = Math.min(start + FRAMES * 2, samples.length);
  let sum = 0;
  let count = 0;
  for (let at = start; at < end; at += 2) {
    sum += (samples[at] / 32768) ** 2;
    count++;
  }
  const decibels = 10 * Math.log10(sum / count || 1e-9);
  levels[i] = Math.round(Math.max(0, 1 + decibels / 60) * 255);
}

writeFileSync(target, levels);
