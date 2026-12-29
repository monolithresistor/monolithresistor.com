// The band's tracks as drum machines and synthesizers that play in the browser.
// A song is data: src/data/<song>.json holds its machines and their notes, and
// public/<song> the drum samples. Both were taken from the band's own multitrack recordings.
import aluminium from '../data/aluminium.json';
import bringhere from '../data/bringhere.json';
import dials from '../data/dials.json';
import electrostatic from '../data/electrostatic.json';
import europa from '../data/europa.json';
import insider from '../data/insider.json';
import lastbarrel from '../data/lastbarrel.json';
import ocean from '../data/ocean.json';
import trustmeiamdoctor from '../data/trustmeiamdoctor.json';
import {
  DEFAULT_TB303,
  TB303_MAX_CUTOFF,
  TB303_MIN_CUTOFF,
  tb303CutoffPosition,
} from '../shared/tb303-settings';
import { createRat } from './rat';
import { createTb303, loadTb303 } from './tb303-node';
import { randomAcid } from './random-acid';

export const STEPS = 16;
/** The sounds that an instrument can be switched between, and the name of the switch */
export const SOUNDS = {
  tb303: { label: 'Wave', group: 'Waveform', options: { sawtooth: 'Saw', square: 'Square' } },
  bass: {
    label: 'Sound',
    group: 'Sound',
    options: { perc: 'Perc', fm: 'FM', saw: 'Saw', sqr: 'Square', reso: 'Reso' },
  },
  lead: {
    label: 'Sound',
    group: 'Sound',
    options: {
      saw: 'Saw',
      octave: 'Octave',
      pluck: 'Pluck',
      square: 'Square',
      supersaw: 'Supersaw',
      soft: 'Soft',
      sine: 'Sine',
      hollow: 'Hollow',
    },
  },
  strings: { label: 'Sound', group: 'Sound', options: { analog: 'Analog', pulse: 'Pulse', choir: 'Choir' } },
  sampler: { label: 'Sound', group: 'Sound', options: { house: 'House' } },
  organ: {
    label: 'Sound',
    group: 'Sound',
    options: { drawbar: 'Drawbar', houseorgan: 'House', percorgan: 'Perc' },
  },
  // What the sampler plays: speech, a modem, or the drums of a Commodore 64
  vox: { label: 'Sound', group: 'Sound', options: { speech: 'Speech', modem: 'Modem', chip: 'Drums' } },
  // The one loop of the guitar, named as the sounds of the other samplers are
  guitar: { label: 'Sound', group: 'Sound', options: { riff: 'Riff' } },
  arp: {
    label: 'Sound',
    group: 'Sound',
    options: { supersaw: 'Supersaw', pulse: 'Pulse', octave: 'Octave', square: 'Square', fifth: 'Fifth' },
  },
  // The three waveforms of the sound chip of the Commodore 64
  sid: { label: 'Wave', group: 'Waveform', options: { pulse: 'Pulse', saw: 'Saw', tri: 'Triangle' } },
  piano: {
    label: 'Sound',
    group: 'Sound',
    options: { digital: 'Digital', electric: 'Electric', house: 'House' },
  },
  // The three waveforms of the oscillators of the Waldorf Pulse
  pulse: { label: 'Wave', group: 'Waveform', options: { pulse: 'Pulse', saw: 'Saw', tri: 'Triangle' } },
  drums: {
    label: 'Kit',
    group: 'Kit',
    options: { tr909: 'TR-909', tr808: 'TR-808', tr606: 'TR-606', tr707: 'TR-707' },
  },
} as const;
type Options<Voice extends keyof typeof SOUNDS> = keyof (typeof SOUNDS)[Voice]['options'];
export type Wave =
  | Options<'tb303'>
  | Options<'bass'>
  | Options<'lead'>
  | Options<'strings'>
  | Options<'sampler'>
  | Options<'organ'>
  | Options<'vox'>
  | Options<'guitar'>
  | Options<'arp'>
  | Options<'sid'>
  | Options<'piano'>
  | Options<'pulse'>
  | Options<'drums'>;

export const KNOB_NAMES = {
  cutoff: 'Cutoff',
  resonance: 'Reso',
  env: 'Env',
  accent: 'Accent',
  tuning: 'Tuning',
  drive: 'Drive',
  delay: 'Delay',
  decay: 'Decay',
  attack: 'Atk',
  release: 'Rel',
  chorus: 'Chorus',
  duck: 'Duck',
  bright: 'Bright',
  enhance: 'Enh',
  comp: 'Comp',
  sub: 'Sub',
  bit: 'Bit',
  pulse: 'PW',
  rate: 'Arp',
  sens: 'Env1',
  mod: 'Mod',
  noise: 'Noise',
  curve: 'Curve',
} as const;
export type Knob = keyof typeof KNOB_NAMES;

/** Knobs of each kind of instrument, in the order of its panel */
export const VOICES = {
  tb303: ['cutoff', 'resonance', 'env', 'drive', 'delay'],
  bass: ['cutoff', 'resonance', 'env', 'sub', 'delay'],
  lead: ['cutoff', 'resonance', 'env', 'decay', 'delay'],
  sampler: ['bright', 'enhance', 'chorus', 'bit', 'delay'],
  organ: ['bright', 'enhance', 'attack', 'release', 'delay'],
  // A sampler for speech or noise: its filter is the one of a DJ mixer
  vox: ['cutoff', 'resonance', 'drive', 'bit', 'delay'],
  strings: ['bright', 'enhance', 'attack', 'release', 'duck'],
  // A synthesizer that plays the notes of a chord one after another
  arp: ['cutoff', 'resonance', 'attack', 'release', 'delay'],
  // A sampler for a loop of a guitar, with the filter of a DJ mixer
  guitar: ['cutoff', 'attack', 'release', 'enhance', 'delay'],
  // The sound chip of the Commodore 64: it plays the notes of a chord one at a time, so fast
  // that they are heard as a chord. PW is the width of its pulse wave.
  sid: ['cutoff', 'resonance', 'pulse', 'rate', 'delay'],
  // A synthesizer that plays a piano: every note is struck and fades
  piano: ['bright', 'decay', 'release', 'chorus', 'delay'],
  // The Waldorf Pulse: the knobs of the filter on the bottom row of its panel, and a delay as the
  // other machines have. Env1 is how far the envelope moves the filter and Mod how far its slow
  // wave does. Both are at zero in the middle, and turned down they move the filter the other way.
  pulse: ['cutoff', 'sens', 'mod', 'resonance', 'delay'],
} as const satisfies Record<string, readonly Knob[]>;

/** What a knob that an instrument does not have is set to */
const FIXED: Record<Knob, number> = {
  cutoff: 0.5,
  resonance: 0.15,
  env: 0,
  accent: DEFAULT_TB303.accent,
  tuning: 0.5,
  drive: 0.12,
  delay: 0,
  decay: 0.5,
  attack: 0.4,
  release: 0.5,
  chorus: 0.7,
  duck: 0,
  sub: 0,
  bright: 0.5,
  enhance: 0,
  comp: 0,
  bit: 0,
  pulse: 0,
  rate: 0.57,
  sens: 0.5,
  mod: 0.5,
  noise: 0,
  curve: 0.15,
};

interface Base {
  id: string;
  /** Name of the machine and what it plays, as "TB-303" and "Bass" */
  title: string;
  name: string;
  /** Pattern of each bar */
  order: number[];
}

export interface DrumTrack extends Base {
  kind: 'drums';
  sounds: { id: string; label: string }[];
  /**
   * The kits that the machine can be switched between, the one that is on at first as the first. The
   * samples of the others are in a folder of their own: public/<song>/<kit>/<sound>.wav.
   */
  kits?: Wave[];
  /** Loudness of each sound on each step, as a string of 0 to 9 */
  patterns: Record<string, string>[];
}

interface Instrument extends Base {
  /** Cutoff of the filter when the knob is in the middle, and loudness */
  cutoff: number;
  gain: number;
  /** Where the knobs are at first, between 0 and 1 */
  knobs: Partial<Record<Knob, number>>;
  /** How far the filter is opened in each bar of the recording, in cents */
  cut: number[];
  /** The sounds that the switch of this machine offers, all of those of its kind when left out */
  choices?: Wave[];
  /** Loudness of each bar of the recording, 1 when left out */
  level?: number[];
  /** The sound in the recording, of an instrument that has a switch for its sound */
  wave?: Wave;
  /** How many cents the cutoff knob moves the filter from end to end, 4800 when left out */
  sweep?: number;
  /** The knobs of the panel of this machine, those of its kind when left out */
  panel?: Knob[];
}

export interface MonoTrack extends Instrument {
  kind: 'mono';
  voice: 'tb303' | 'bass' | 'lead' | 'pulse';
  /**
   * The oscillators of the Pulse, as semitones above the note: it has three, and a patch can
   * tune them apart. One at the note itself when left out.
   */
  stack?: number[];
  /** MIDI note of each step with 0 for a rest, and accents and slides as strings of 0 and 1 */
  patterns: { n: number[]; a: string; s: string }[];
}

export interface PolyTrack extends Instrument {
  kind: 'poly';
  voice: 'sampler' | 'strings' | 'organ' | 'vox' | 'arp' | 'guitar' | 'sid' | 'piano';
  /** The notes of a chord are played one after another within its length, as an arpeggio */
  spread?: boolean;
  /**
   * The sound chip plays the notes of a chord together, one on each of its three voices, while
   * its Arp knob is at zero. Turned up, or without this, it plays them one at a time.
   */
  together?: boolean;
  /** How late the odd steps are played, as a part of a step: 0.5 is halfway to the next one */
  swing?: number;
  /**
   * A loop that the sampler plays from public/<song>/<file>.flac. The chords are then only shown,
   * and open the filter. A sampler that has several loops plays in each bar the one numbered by
   * the chord struck on its first step.
   */
  sample?: Loop | Loop[];
  /** MIDI notes of the chords */
  chords: number[][];
  /**
   * Number of the chord struck on each step with 0 for none, its length in steps, and how
   * hard it is struck as a string of 0 to 9
   */
  patterns: { c: number[]; l: number[]; v?: string }[];
}

/** A loop of a sampler */
export interface Loop {
  file: string;
  /** How many bars long the loop is, and the bar of the song that its first bar is */
  bars: number;
  from: number;
  /** The bar of the file that the loop starts at, when the file holds several loops: 0 when left out */
  at?: number;
}

export type Track = DrumTrack | MonoTrack | PolyTrack;

/** The loops of a sampler */
const loopsOf = (track: PolyTrack) =>
  Array.isArray(track.sample) ? track.sample : track.sample ? [track.sample] : [];

/**
 * The knobs of the panel of an instrument, in their order. Those of a TB-303 are in the order of
 * the original machine, and the effects that it does not have come last.
 */
export function panelOf(track: MonoTrack | PolyTrack): readonly Knob[] {
  const panel = track.panel ?? VOICES[track.voice];
  if (track.voice !== 'tb303') return panel;
  const own: readonly Knob[] = ['tuning', 'cutoff', 'resonance', 'env', 'decay', 'accent'];
  return [...own, ...panel.filter((knob) => !own.includes(knob))];
}

export interface Song {
  id: string;
  title: string;
  bpm: number;
  /** Loudness of the whole track against the others, 1 when left out */
  gain?: number;
  bars: number;
  tracks: Track[];
  /** The slowest and the fastest tempo that the song can be set to, when its tempo can be changed */
  tempo?: [number, number];
  /** The song whose samples this one plays, its own when left out */
  samples?: string;
  /** Makes the song anew, when it is made up and not taken from a recording: its patterns and its length */
  generate?: () => void;
}

const recorded = [
  electrostatic,
  europa,
  trustmeiamdoctor,
  bringhere,
  dials,
  ocean,
  insider,
  aluminium,
  lastbarrel,
] as unknown as Song[];
// The last one is not a track of the band: the machines of Electrostatic play notes made up on the spot
export const songs = [...recorded, randomAcid(recorded[0])];

/** Length of a sixteenth note in seconds */
export const stepLength = (song: Song) => 60 / song.bpm / 4;

/** Where the knobs of the channel of a machine are on the mixer, between 0 and 1 */
export interface Mix {
  /** Four fifths of the way up is the loudness of the recording */
  level: number;
  /** How hard the compressor of the channel presses, not at all at zero */
  comp: number;
  /** The three bands of the equalizer, which change nothing in the middle */
  low: number;
  mid: number;
  high: number;
  /** From the left side to the right one, with the middle at a half */
  pan: number;
}
export const MIX: Mix = { level: 0.8, comp: 0, low: 0.5, mid: 0.5, high: 0.5, pan: 0.5 };
/** The knobs of the mixer in the panel of a machine, in their order */
export const MIX_KNOBS = {
  level: 'Vol',
  comp: 'Comp',
  low: 'Bass',
  mid: 'Mid',
  high: 'Hi',
  pan: 'Pan',
} as const satisfies Record<keyof Mix, string>;

export interface TrackSettings {
  on: boolean;
  mix: Mix;
  wave?: Wave;
  knobs: Partial<Record<Knob, number>>;
  /** Drum sounds that are not muted */
  sounds: Record<string, boolean>;
  /** Where the volume knob of each drum sound is: a drum machine has one for each, and no other mixer */
  levels: Record<string, number>;
}

export type Settings = Record<string, TrackSettings>;

export const defaults = (song: Song): Settings =>
  Object.fromEntries(
    song.tracks.map((track) => [
      track.id,
      {
        on: true,
        mix: { ...MIX },
        wave: track.kind === 'drums' ? track.kits?.[0] : track.wave,
        knobs:
          track.kind === 'drums'
            ? {}
            : track.voice === 'tb303'
              ? { decay: DEFAULT_TB303.decay, accent: DEFAULT_TB303.accent, tuning: 0.5, ...track.knobs }
              : { ...track.knobs },
        sounds: track.kind === 'drums' ? Object.fromEntries(track.sounds.map(({ id }) => [id, true])) : {},
        levels:
          track.kind === 'drums' ? Object.fromEntries(track.sounds.map(({ id }) => [id, MIX.level])) : {},
      },
    ])
  );

/** Number of the pattern that a machine plays in a bar, and how many patterns it has */
export function patternName(track: Track, bar: number) {
  const digits = String(track.patterns.length).length;
  return `PTN ${String(track.order[bar] + 1).padStart(digits, '0')}/${track.patterns.length}`;
}

/**
 * The map of a song: every stretch of bars where a machine repeats one pattern, with the number
 * of the pattern
 */
export function stretchesOf(song: Song) {
  const bars = Array.from({ length: song.bars }, (_, index) => index);
  return song.tracks.flatMap(({ order }, row) =>
    bars
      .filter((bar) => order[bar] !== order[bar - 1])
      .map((start) => {
        const end = bars.find((bar) => bar > start && order[bar] !== order[start]) ?? song.bars;
        const name = String(order[start] + 1);
        // The number is shown where it fits: the bars are narrow on a phone
        const room = ((end - start) / name.length) * (99 / song.bars);
        return {
          row,
          start,
          length: end - start,
          name,
          active: plays(song.tracks[row], start),
          fits: room >= 3 ? 3 : room >= 2 ? 2 : room >= 1 ? 1 : 0,
        };
      })
  );
}

/** Whether a machine plays anything in a bar */
export function plays(track: Track, bar: number) {
  if (track.kind === 'drums')
    return Object.values(track.patterns[track.order[bar]]).some((row) => /[1-9]/.test(row));
  if (track.kind === 'mono') return track.patterns[track.order[bar]].n.some(Boolean);
  return track.patterns[track.order[bar]].c.some(Boolean);
}

export interface Cell {
  notes: number[];
  /** The notes start on this step, and are not held from the step before */
  struck: boolean;
  accent: boolean;
}

/** What an instrument sounds on each step of a bar, for the piano roll */
export function cells(track: MonoTrack | PolyTrack, bar: number): Cell[] {
  if (track.kind === 'mono') {
    const { n, a, s } = track.patterns[track.order[bar]];
    return n.map((note, step) => ({
      notes: note ? [note] : [],
      struck: s[step] !== '1',
      accent: a[step] === '1',
    }));
  }
  const { c, l } = track.patterns[track.order[bar]];
  const row: Cell[] = Array.from({ length: STEPS }, () => ({ notes: [], struck: false, accent: false }));
  c.forEach((chord, step) => {
    if (!chord) return;
    for (let held = step; held < Math.min(STEPS, step + l[step]); held += 1) {
      row[held] = { notes: track.chords[chord - 1], struck: held === step, accent: held === step };
    }
  });
  return row;
}

/** Lowest note of an instrument and how many semitones above it the highest one is */
export function range(track: MonoTrack | PolyTrack) {
  const notes =
    track.kind === 'mono'
      ? track.patterns.flatMap((pattern) => pattern.n).filter(Boolean)
      : track.chords.flat();
  const low = Math.min(...notes);
  return { low, span: Math.max(1, Math.max(...notes) - low) };
}

export type Samples = Record<string, AudioBuffer>;

/**
 * The bitcrusher of the samplers, which runs on the audio thread: it keeps fewer levels of
 * loudness and holds each sample for longer, like an early sampler with little memory.
 */
const CRUSHER = `
registerProcessor('crusher', class extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'ended', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.phase = 1;
    this.held = [0, 0];
  }
  process([input], [output], { amount: [amount], ended: [ended] }) {
    // The browser keeps a processor that returns true, and all that is connected to it, for as
    // long as the page is open
    if (ended) return false;
    if (amount < 0.005) {
      input.forEach((channel, index) => output[index].set(channel));
      return true;
    }
    // From sixteen bits to less than five, and from every sample to every thirtieth
    const levels = 2 ** (15 - amount * 10.4);
    const rate = 1 / (1 + amount * amount * 30);
    for (let frame = 0; frame < output[0].length; frame += 1) {
      this.phase += rate;
      const take = this.phase >= 1;
      if (take) this.phase -= 1;
      for (let index = 0; index < input.length; index += 1) {
        if (take) this.held[index] = Math.round(input[index][frame] * levels) / levels;
        output[index][frame] = this.held[index];
      }
    }
    return true;
  }
});
`;
const crushers = new WeakSet<BaseAudioContext>();
/** Ends a bitcrusher at a time, as the sources of a machine end */
const endCrusher = (crusher: AudioWorkletNode | undefined, time: number) =>
  crusher?.parameters.get('ended')?.setValueAtTime(1, time);

/**
 * The analysers that no engine uses at the moment. WebKit never frees one, and the more there are,
 * the slower its audio thread gets, so each start takes those of an earlier one again.
 */
const analysers = new WeakMap<BaseAudioContext, AnalyserNode[]>();

function takeAnalyser(context: BaseAudioContext, fftSize: number) {
  const analyser = analysers.get(context)?.pop() ?? new AnalyserNode(context);
  analyser.fftSize = fftSize;
  return analyser;
}

/** Leaves an analyser to the next start. What played into it has to be disconnected before this. */
function leaveAnalyser(analyser: AnalyserNode) {
  analyser.disconnect();
  const idle = analysers.get(analyser.context);
  if (idle) idle.push(analyser);
  else analysers.set(analyser.context, [analyser]);
}

/** Without the bitcrusher the samplers play clean, so a browser that refuses it still plays */
async function loadCrusher(context: BaseAudioContext) {
  if (crushers.has(context) || !context.audioWorklet) return;
  const url = URL.createObjectURL(new Blob([CRUSHER], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
    crushers.add(context);
  } catch {
    // Plays clean
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadSamples(context: BaseAudioContext, song: Song): Promise<Samples> {
  await Promise.all([
    loadCrusher(context),
    song.tracks.some((track) => track.kind === 'mono' && track.voice === 'tb303') && loadTb303(context),
  ]);
  // The hits of the drum machines, and the loops of the samplers
  const files = song.tracks.flatMap((track) =>
    track.kind === 'drums'
      ? [
          ...track.sounds.map(({ id }) => [id, `${id}.wav`]),
          ...(track.kits ?? [])
            .slice(1)
            .flatMap((kit) => track.sounds.map(({ id }) => [`${kit}/${id}`, `${kit}/${id}.wav`])),
        ]
      : track.kind === 'poly'
        ? [...new Set(loopsOf(track).map(({ file }) => file))].map((file) => [file, `${file}.flac`])
        : []
  );
  const buffers = await Promise.all(
    files.map(async ([id, file]) => {
      const response = await fetch(`${import.meta.env.BASE_URL}${song.samples ?? song.id}/${file}`);
      if (!response.ok) throw new Error(`No sample for ${id}`);
      return context.decodeAudioData(await response.arrayBuffer());
    })
  );
  return Object.fromEntries(files.map(([id], index) => [id, buffers[index]]));
}

interface Machine {
  set(key: Knob | 'on', value: number | boolean): void;
  setWave?(wave: Wave): void;
  setSound?(sound: string, on: boolean): void;
  /** Turns the volume knob of a drum sound */
  setLevel?(sound: string, level: number): void;
  /** Plays one sixteenth note of the song at the given time of the context */
  schedule(step: number, time: number): void;
  /** Follows a change of the tempo of the song */
  retime?(): void;
  stop(time: number): void;
  /** Lets go of what the browser would not free by itself, once the machine has stopped */
  free?(): void;
}

/** Waveform of the oscillators of each sound that is a plain waveform */
const SHAPES: Partial<Record<Wave, OscillatorType>> = {
  sawtooth: 'sawtooth',
  square: 'square',
  fm: 'sine',
  sine: 'sine',
  sqr: 'square',
  reso: 'sawtooth',
  saw: 'sawtooth',
  pluck: 'sawtooth',
  supersaw: 'sawtooth',
};
/** Loudness of the sounds of the bass, the lead and the strings, measured to be as loud as each other */
const LEVELS: Partial<Record<Wave, number>> = {
  fm: 0.91,
  saw: 1.07,
  square: 0.71,
  supersaw: 0.45,
  hollow: 0.97,
  sqr: 0.84,
  reso: 0.96,
  pulse: 1.64,
  choir: 1.91,
  octave: 0.5,
};

/** Loudness of the sub of the bass when its knob is fully open */
const SUB = 1.6;
/** Loudness of the noise of the Pulse when its knob is fully open */
const NOISE = 1.2;

/** Sounds of the lead that are held and glide slowly from note to note, where the others are plucked */
const SMOOTH: Wave[] = ['soft', 'sine', 'hollow'];
/** Sounds of the lead that are struck like the plucked ones, and then stay as loud as the smooth ones */
const HELD: Wave[] = ['saw', 'octave'];
/**
 * How many times quieter those two go into the drive. Their bright, thin waves are not the
 * same above and below the middle, and the drive would turn that into a thump on every note.
 */
const CLEAN = 3.5;

const frequencyOf = (note: number) => 440 * 2 ** ((note - 69) / 12);
const softClip = new Float32Array(1025).map((_, index) => Math.tanh((index / 512 - 1) * 2.5));

const waves = new WeakMap<BaseAudioContext, WeakMap<number[], PeriodicWave>>();
/**
 * A waveform made of the given loudness of each harmonic. The browser takes several milliseconds
 * to make one, so each list of harmonics is made into a wave once, when it is first played.
 */
function waveOf(context: BaseAudioContext, harmonics: number[]) {
  const made = waves.get(context) ?? new WeakMap<number[], PeriodicWave>();
  waves.set(context, made);
  let wave = made.get(harmonics);
  if (!wave) {
    wave = context.createPeriodicWave(
      new Float32Array(harmonics.length + 1),
      new Float32Array([0, ...harmonics])
    );
    made.set(harmonics, wave);
  }
  return wave;
}

const pulses = new WeakMap<BaseAudioContext, Map<number, PeriodicWave>>();
/** The pulse wave of the sound chip, by how much of each cycle it is high. Half is a square wave. */
function pulseOf(context: BaseAudioContext, duty: number) {
  const made = pulses.get(context) ?? new Map<number, PeriodicWave>();
  pulses.set(context, made);
  const key = Math.round(duty * 100);
  let wave = made.get(key);
  if (!wave) {
    const real = new Float32Array(65).map((_, index) =>
      index ? Math.sin((index * Math.PI * key) / 100) / index : 0
    );
    wave = context.createPeriodicWave(real, new Float32Array(65));
    made.set(key, wave);
  }
  return wave;
}

// An organ-like bass: the note itself and a bright harmonic two octaves and a fifth above it
const BASS_WAVE = [1, 0.04, 0.02, 0.01, 0, 0.5, 0, 0.03, 0, 0, 0, 0.06];
// Sounds of the lead that are neither a plain waveform nor made by FM. The soft one is the lead of
// Trust Me I Am Doctor as it was measured from the recording.
const LEAD_WAVES: Partial<Record<Wave, number[]>> = {
  soft: [1, 0.28, 0.14, 0.056, 0.035, 0.022, 0.013],
  hollow: [1, 0, 0.45, 0, 0.25, 0, 0.12, 0, 0.06],
};
// The singers of the choir: softer than a sawtooth wave, like a voice before the mouth shapes it
const GLOTTIS = Array.from({ length: 48 }, (_, index) => 1 / (index + 1) ** 1.35);
const PULSE_WAVE = Array.from(
  { length: 40 },
  (_, index) => Math.sin((index + 1) * Math.PI * 0.22) / (index + 1)
);
// The organs: the drawbars of each as the loudness of the overtones
const ORGANS: Partial<Record<Wave, number[]>> = {
  drawbar: [1, 0.8, 0.5, 0.35, 0, 0.25, 0, 0.2],
  houseorgan: [1, 0.55, 0.08, 0.3, 0, 0, 0, 0.06],
  percorgan: [1, 0.25, 0.6, 0.1],
};
// The pianos, as the loudness of the overtones of the body of a note and of its strike.
// The digital one is the piano of Ocean as it was measured from the recording.
const PIANOS: Partial<Record<Wave, { body: number[]; strike: number[]; hard: number }>> = {
  digital: {
    body: [1, 0.4, 0.15, 0.08, 0.1, 0.04, 0.02],
    strike: [0, 0, 0.3, 0.2, 0.35, 0.25, 0.25, 0.2, 0.15, 0.1, 0.08, 0.06, 0.1, 0.05, 0.08],
    hard: 0.4,
  },
  // An electric piano: a soft note, and a bell high above it when it is struck
  electric: {
    body: [1, 0.14, 0.05, 0.02],
    strike: [0, 0, 0, 0, 0, 0, 0.35, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0.15],
    hard: 0.45,
  },
  // The bright, hard piano of house music
  house: {
    body: [1, 0.75, 0.55, 0.42, 0.34, 0.26, 0.2, 0.16, 0.12, 0.1, 0.08, 0.06],
    strike: Array.from({ length: 24 }, (_, index) => (index < 3 ? 0 : 0.5 / (1 + index * 0.15))),
    hard: 0.9,
  },
};

/** The part of every channel after the instrument's filter and amplifier. */
function createEffects(
  context: BaseAudioContext,
  output: AudioNode,
  track: MonoTrack | PolyTrack,
  settings: TrackSettings,
  step: number
) {
  // The TB-303s have a distortion pedal of their own, and the others a soft drive
  const rat =
    track.kind === 'mono' && track.voice === 'tb303' ? createRat(context, track.id === 'bass') : undefined;
  const drive = rat?.input ?? new GainNode(context);
  const shaper = rat?.output ?? new WaveShaperNode(context, { curve: softClip, oversample: '2x' });
  const volume = new GainNode(context);
  const fader = new GainNode(context);
  const power = new GainNode(context);
  const send = new GainNode(context);
  const delay = new DelayNode(context, { delayTime: step * 3, maxDelayTime: 1 });
  const feedback = new GainNode(context, { gain: 0.42 });
  const damping = new BiquadFilterNode(context, { type: 'lowpass', frequency: 2600 });

  // A machine that plays one note at a time and has the Bit knob gets the bitcrusher after its drive
  const crusher =
    track.kind === 'mono' && panelOf(track).includes('bit') && crushers.has(context)
      ? new AudioWorkletNode(context, 'crusher')
      : undefined;
  const crush = crusher?.parameters.get('amount');
  if (!rat) drive.connect(shaper);
  if (crusher) shaper.connect(crusher).connect(volume);
  else shaper.connect(volume);
  volume.connect(fader).connect(power).connect(output);
  power.connect(send).connect(delay).connect(damping).connect(output);
  damping.connect(feedback).connect(delay);

  /** Where the knobs are. The ones that move no part of the strip are read when a note starts. */
  const values = { ...FIXED, ...settings.knobs };

  /** How much louder a sound is made after the drive, which it enters that much quieter */
  let makeup = 1;

  function targets(key: Knob | 'on', amount: number): [AudioParam, number][] {
    if (key === 'on') return [[power.gain, amount]];
    if (key === 'delay') return [[send.gain, amount * 0.8]];
    if (key === 'bit') return crush ? [[crush, amount]] : [];
    if (key === 'drive') {
      const gain = 0.35 + amount * 5;
      const after = 1.5 / Math.tanh(Math.min(3, gain * 1.2));
      return [
        // Both kinds are as loud here, as the bitcrusher is rougher on a quiet sound
        ...(rat ? rat.targets(amount, after) : [[drive.gain, gain] as [AudioParam, number]]),
        [volume.gain, makeup * track.gain * after],
      ];
    }
    return [];
  }

  function set(key: Knob | 'on', value: number | boolean) {
    if (key !== 'on') values[key] = Number(value);
    for (const [parameter, target] of targets(key, Number(value))) {
      parameter.setTargetAtTime(target, context.currentTime, 0.015);
    }
  }

  for (const key of Object.keys(FIXED) as Knob[]) {
    for (const [parameter, target] of targets(key, values[key])) parameter.value = target;
  }
  power.gain.value = Number(settings.on);

  function follow(bar: number, time: number) {
    if (track.level) fader.gain.setTargetAtTime(track.level[bar], time, 0.08);
  }

  /** Makes up for a sound that goes into the drive quieter than the others, to stay clean */
  function boost(times: number) {
    makeup = times;
    set('drive', values.drive);
  }

  /** The delay repeats in time with the song, also when its tempo changes */
  function retime(to: number) {
    delay.delayTime.setTargetAtTime(to * 3, context.currentTime, 0.05);
  }

  const end = (time: number) => endCrusher(crusher, time);
  function free() {
    crusher?.disconnect();
    // The echo goes round in a loop, which Firefox would keep running
    delay.disconnect();
    feedback.disconnect();
  }

  return { input: drive, values, set, follow, boost, retime, end, free };
}

/** The original Web Audio instruments have their filter and amplifier before the effects. */
function createStrip(
  context: BaseAudioContext,
  output: AudioNode,
  track: MonoTrack | PolyTrack,
  settings: TrackSettings,
  step: number
) {
  const effects = createEffects(context, output, track, settings, step);
  const { values } = effects;
  const pulse = track.kind === 'mono' && track.voice === 'pulse';
  // Two filters in a row make the steep filter of the original machines
  const filters = [0, 1].map(
    () => new BiquadFilterNode(context, { type: 'lowpass', frequency: track.cutoff, Q: 0 })
  );
  const amplifier = new GainNode(context);
  filters[0].connect(filters[1]).connect(amplifier).connect(effects.input);

  // The cutoff is the sum of the knob, the movement in the recording and the envelope of
  // each note. They are in cents, so that they multiply the frequency.
  const knob = new ConstantSourceNode(context, { offset: 0 });
  const automation = new ConstantSourceNode(context, { offset: track.cut[0] });
  const envelope = new ConstantSourceNode(context, { offset: 0 });
  const depth = new GainNode(context);
  envelope.connect(depth);
  for (const filter of filters) {
    knob.connect(filter.detune);
    automation.connect(filter.detune);
    depth.connect(filter.detune);
  }
  const sources: AudioScheduledSourceNode[] = [knob, automation, envelope];
  // The slow wave of the Pulse that its Mod knob sends to the filter: once up and down in a bar
  const sway = new GainNode(context, { gain: 0 });
  if (pulse) {
    const lfo = new OscillatorNode(context, { type: 'triangle', frequency: 1 / (step * STEPS) });
    lfo.connect(sway);
    for (const filter of filters) sway.connect(filter.detune);
    sources.push(lfo);
  }
  for (const source of sources) source.start();

  /** Cents that a sound adds to the cutoff */
  let bias = 0;

  function targets(key: Knob | 'on', amount: number): [AudioParam, number][] {
    if (key === 'cutoff') return [[knob.offset, (amount - 0.5) * (track.sweep ?? 4800) + bias]];
    if (key === 'env') return pulse ? [] : [[depth.gain, amount * 5200]];
    if (key === 'sens') return pulse ? [[depth.gain, (amount - 0.5) * 12000]] : [];
    if (key === 'mod') return pulse ? [[sway.gain, (amount - 0.5) * 4800]] : [];
    // The Q of these filters is the height of the peak in decibels
    if (key === 'resonance') {
      return [
        [filters[0].Q, amount * 5 - 2],
        [filters[1].Q, amount * 24],
      ];
    }
    return [];
  }

  function set(key: Knob | 'on', value: number | boolean) {
    effects.set(key, value);
    for (const [parameter, target] of targets(key, Number(value))) {
      parameter.setTargetAtTime(target, context.currentTime, 0.015);
    }
  }

  for (const key of Object.keys(FIXED) as Knob[]) {
    for (const [parameter, target] of targets(key, values[key])) parameter.value = target;
  }

  /** Follows the filter and the loudness of the recording from the start of a bar on */
  function follow(bar: number, time: number) {
    automation.offset.setTargetAtTime(track.cut[bar], time, 0.12);
    effects.follow(bar, time);
  }

  /** Moves the filter of a sound that is brighter or darker than the others */
  function tilt(cents: number) {
    bias = cents;
    set('cutoff', values.cutoff);
  }

  return { ...effects, input: filters[0], amplifier, envelope, sources, set, follow, tilt };
}

/** Slide belongs to the destination step. Hold its predecessor across a bar line too. */
function monoNote(song: Song, track: MonoTrack, at: number) {
  const patternAt = (step: number) => track.patterns[track.order[Math.floor(step / STEPS)]];
  const index = at % STEPS;
  const pattern = patternAt(at);
  const note = pattern.n[index];
  if (!note) return;

  const accent = pattern.a[index] === '1';
  const slide = pattern.s[index] === '1';
  const next = at + 1 < song.bars * STEPS ? patternAt(at + 1) : undefined;
  const held = next?.n[(index + 1) % STEPS] && next.s[(index + 1) % STEPS] === '1';

  return { pitch: note, accent, slide, held };
}

/** Fold the sub oscillator down by octaves, as on the original bass machine. */
const below = (frequency: number) => {
  let low = frequency;
  while (low > 62) low /= 2;
  return low;
};

/** The original automation can span six octaves. Preserve cents where they fit and
 * compress only the side of a sweep that would otherwise stick at the limit. */
function acidCutoffs(track: MonoTrack) {
  // The old bass filters start at 190 or 260 Hz, below the model's minimum.
  // Leave room on both sides without adding the old envelope to the model's sweep.
  const base = Math.max(440, track.cutoff);
  const down = Math.min(1, (1200 * Math.log2(base / TB303_MIN_CUTOFF)) / -Math.min(-1, ...track.cut));
  const up = Math.min(1, (1200 * Math.log2(TB303_MAX_CUTOFF / base)) / Math.max(1, ...track.cut));
  return track.cut.map((cents) =>
    tb303CutoffPosition(base * 2 ** ((cents * (cents < 0 ? down : up)) / 1200))
  );
}

/** A single voice per track, including the oscillator, diode ladder and both envelopes. */
function createAcid(
  context: BaseAudioContext,
  output: AudioNode,
  song: Song,
  track: MonoTrack,
  settings: TrackSettings
): Machine | undefined {
  const knobs = { ...FIXED, ...settings.knobs };
  const positions = acidCutoffs(track);
  const voice = createTb303(context, {
    wave: settings.wave === 'square' ? 'square' : 'saw',
    cutoff: knobs.cutoff,
    barCutoff: positions[0],
    resonance: knobs.resonance,
    envMod: knobs.env,
    decay: knobs.decay,
    accent: knobs.accent,
    tuning: knobs.tuning * 2 - 1,
  });
  if (!voice) return;
  const effects = createEffects(context, output, track, settings, stepLength(song));
  voice.node.connect(effects.input);

  // Match the old channel levels before the drive. The square has a stronger fundamental.
  const level = track.wave === 'square' ? 3 : 4;

  // Random Acid has an optional sine sub. Only that extra signal needs an external gate.
  const sub = panelOf(track).includes('sub') ? new OscillatorNode(context) : undefined;
  const gate = sub && new GainNode(context, { gain: 0 });
  const under = sub && new GainNode(context, { gain: knobs.sub * SUB });
  if (sub && gate && under) {
    sub.connect(gate).connect(under).connect(effects.input);
    sub.detune.value = (knobs.tuning - 0.5) * 1000;
    sub.start();
  }

  return {
    set(key, value) {
      const amount = Number(value);
      const now = context.currentTime;
      if (key === 'tuning') {
        voice.param(key).setValueAtTime(amount * 2 - 1, now);
        sub?.detune.setValueAtTime((amount - 0.5) * 1000, now);
      } else if (
        key === 'cutoff' ||
        key === 'resonance' ||
        key === 'env' ||
        key === 'decay' ||
        key === 'accent'
      ) {
        voice.param(key === 'env' ? 'envMod' : key).setValueAtTime(amount, now);
      } else if (key === 'sub') under?.gain.setTargetAtTime(amount * SUB, now, 0.015);
      else effects.set(key, value);
    },
    setWave(wave) {
      voice.param('wave').setValueAtTime(Number(wave === 'square'), context.currentTime);
    },
    schedule(at, time) {
      if (at % STEPS === 0) {
        const bar = at / STEPS;
        voice.param('barCutoff').setTargetAtTime(positions[bar], time, 0.12);
        effects.follow(bar, time);
      }
      const note = monoNote(song, track, at);
      if (!note) return;
      const { pitch, accent, slide, held } = note;
      const end = time + stepLength(song) * (held ? 1 : 0.55);
      voice.add({ start: time, end, pitch, accent, slide, level });
      if (sub && gate) {
        const hz = below(frequencyOf(pitch));
        sub.frequency.setTargetAtTime(hz, time, slide ? 0.022 : 0.001);
        gate.gain.setTargetAtTime(accent ? 1 : 0.6, time, 0.002);
        if (!held) gate.gain.setTargetAtTime(0, end, 0.012);
      }
    },
    retime() {
      effects.retime(stepLength(song));
    },
    stop(time) {
      voice.stop();
      sub?.stop(time);
      effects.end(time);
    },
    free() {
      voice.free();
      effects.free();
    },
  };
}

/** A synthesizer that plays one note at a time: the bass machines and the leads */
function createMono(
  context: BaseAudioContext,
  output: AudioNode,
  song: Song,
  track: MonoTrack,
  settings: TrackSettings
): Machine {
  if (track.voice === 'tb303') {
    const acid = createAcid(context, output, song, track, settings);
    if (acid) return acid;
  }
  const step = stepLength(song);
  const strip = createStrip(context, output, track, settings, step);
  const { amplifier, envelope, values } = strip;
  amplifier.gain.value = 0;

  // The lead is two oscillators a little apart, the others are one
  const pulse = track.voice === 'pulse';
  const tunings = pulse
    ? (track.stack ?? [0]).map((semitones) => semitones * 100)
    : track.voice === 'lead'
      ? [-9, 9]
      : [0];
  const oscillators = tunings.map((detune) => new OscillatorNode(context, { frequency: 82, detune }));
  const recorded = track.wave ?? 'sawtooth';
  let sound = settings.wave ?? recorded;

  // The FM sound of the bass: a second oscillator moves the pitch of the first one very fast.
  // How far it moves it falls after the note is struck, which makes the pluck.
  const modulator = new OscillatorNode(context, { frequency: 82 });
  const modulation = new GainNode(context, { gain: 0 });
  modulator.connect(modulation);
  for (const oscillator of oscillators) modulation.connect(oscillator.frequency);

  // The sub of the bass: a sine wave octaves below the note, as low as can still be heard.
  // Under the lowest notes it is at the note itself and makes it heavier.
  const under = new GainNode(context, { gain: values.sub * SUB });
  const subs =
    track.voice === 'bass' || panelOf(track).includes('sub')
      ? [new OscillatorNode(context, { frequency: 41 })]
      : [];
  for (const oscillator of subs) oscillator.connect(under).connect(strip.input);

  // The noise of the Pulse, which its mixer adds to the oscillators before the filter
  const hiss = new GainNode(context, { gain: values.noise * NOISE });
  const noises: AudioBufferSourceNode[] = [];
  if (pulse && values.noise > 0) {
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    const noise = new AudioBufferSourceNode(context, { buffer, loop: true });
    noise.connect(hiss).connect(strip.input);
    noises.push(noise);
  }

  // The supersaw of the lead: five more sawtooth waves spread around the two
  const wide = new GainNode(context, { gain: 0 });
  const extras =
    track.voice === 'lead'
      ? [-37, -23, 0, 23, 37].map(
          (detune) => new OscillatorNode(context, { type: 'sawtooth', frequency: 82, detune })
        )
      : [];
  for (const oscillator of extras) oscillator.connect(wide);
  wide.connect(strip.input);

  // The octave sound of the lead: one more sawtooth wave, an octave below the two
  const deep = new GainNode(context, { gain: 0 });
  const lows =
    track.voice === 'lead'
      ? [new OscillatorNode(context, { type: 'sawtooth', frequency: 82, detune: -1200 })]
      : [];
  for (const oscillator of lows) oscillator.connect(deep);
  // The saw and the octave sound are thin: the lowest part of their notes is taken away, as in
  // the recordings they were measured from
  const thin = new BiquadFilterNode(context, { type: 'highpass', frequency: 10, Q: 0.7 });
  // The octave sound is also brighter than a sawtooth wave
  const air = new BiquadFilterNode(context, { type: 'highshelf', frequency: 1500, gain: 0 });
  deep.connect(thin).connect(air).connect(strip.input);
  /** Every oscillator that follows the pitch of the note */
  const pitched = () => [...oscillators, modulator, ...extras, ...lows];

  const vibrato = new OscillatorNode(context, { frequency: 5.4 });
  const waver = new GainNode(context, { gain: 0 });
  vibrato.connect(waver);
  for (const oscillator of oscillators) waver.connect(oscillator.detune);
  vibrato.start();

  function voice(wave: Wave) {
    sound = wave;
    wide.gain.setTargetAtTime(
      wave === 'supersaw' ? (LEVELS.supersaw ?? 1) / 2 : 0,
      context.currentTime,
      0.015
    );
    deep.gain.setTargetAtTime(
      wave === 'octave' ? ((LEVELS.octave ?? 1) * 1.3) / CLEAN : 0,
      context.currentTime,
      0.015
    );
    if (track.voice === 'lead') strip.boost(HELD.includes(wave) ? CLEAN : 1);
    thin.frequency.setTargetAtTime(
      wave === 'octave' ? 380 : wave === 'saw' && track.voice === 'lead' ? 280 : 10,
      context.currentTime,
      0.015
    );
    air.gain.setTargetAtTime(wave === 'octave' ? 8 : 0, context.currentTime, 0.015);
    for (const oscillator of oscillators) {
      const table = wave === 'perc' ? BASS_WAVE : LEAD_WAVES[wave];
      if (pulse) oscillator.type = wave === 'saw' ? 'sawtooth' : wave === 'tri' ? 'triangle' : 'square';
      else if (table) oscillator.setPeriodicWave(waveOf(context, table));
      else oscillator.type = SHAPES[wave] ?? 'sawtooth';
    }
    // The sine wavers like a voice, the soft sound only a little
    waver.gain.setTargetAtTime(wave === 'sine' ? 14 : wave === 'soft' ? 4 : 0, context.currentTime, 0.015);
    // The Reso bass has its filter closed further, where its resonance sings
    if (track.voice === 'bass') strip.tilt(wave === 'reso' ? -700 : 0);
  }
  voice(sound);

  // The sounds are evened out: a square wave is louder than a sawtooth wave, for example
  const shape = new GainNode(context);
  const evened = (wave: Wave) =>
    pulse
      ? (wave === 'tri' ? 1.9 : wave === 'saw' ? 1.2 : 0.8) / tunings.length ** 0.5
      : track.voice === 'tb303'
        ? wave === recorded
          ? 1
          : wave === 'square'
            ? 0.7
            : 1.4
        : (LEVELS[wave] ?? 1) / tunings.length / (track.voice === 'lead' && HELD.includes(wave) ? CLEAN : 1);
  shape.gain.value = evened(sound);
  for (const oscillator of oscillators) oscillator.connect(shape);
  shape.connect(track.voice === 'lead' ? thin : strip.input);
  for (const oscillator of [...pitched(), ...subs, ...noises]) oscillator.start();

  return {
    set(key, value) {
      strip.set(key, value);
      if (key === 'sub') under.gain.setTargetAtTime(Number(value) * SUB, context.currentTime, 0.015);
      if (key === 'noise') hiss.gain.setTargetAtTime(Number(value) * NOISE, context.currentTime, 0.015);
    },

    setWave(wave) {
      voice(wave);
      if (wave !== 'fm') modulation.gain.setTargetAtTime(0, context.currentTime, 0.01);
      shape.gain.setTargetAtTime(evened(wave), context.currentTime, 0.015);
    },

    retime() {
      strip.retime(stepLength(song));
    },

    schedule(at, time) {
      const index = at % STEPS;
      if (index === 0) strip.follow(Math.floor(at / STEPS), time);

      const note = monoNote(song, track, at);
      if (!note) return;
      const { accent, slide, held } = note;
      const frequency = frequencyOf(note.pitch);

      if (slide) {
        // The pitch glides and the note is not struck again
        for (const oscillator of pitched()) {
          oscillator.frequency.setTargetAtTime(frequency, time, SMOOTH.includes(sound) ? 0.035 : 0.02);
        }
        for (const oscillator of subs) oscillator.frequency.setTargetAtTime(below(frequency), time, 0.02);
      } else {
        for (const oscillator of pitched()) oscillator.frequency.setValueAtTime(frequency, time);
        for (const oscillator of subs) oscillator.frequency.setValueAtTime(below(frequency), time);
        if (sound === 'fm') {
          modulation.gain.setValueAtTime(frequency * (accent ? 4.5 : 3.2), time);
          modulation.gain.setTargetAtTime(frequency * 0.8, time, 0.09);
        }
        if (track.voice === 'lead') {
          // Struck and then fading, however long the note is held
          envelope.offset.setValueAtTime(1, time);
          // The filter of the held saw closes slowly, over the whole of a long note
          envelope.offset.setTargetAtTime(0, time, (0.1 + values.decay * 0.5) * (sound === 'saw' ? 2.5 : 1));
          // The supersaw and the square wave stay louder after the strike than the pluck
          amplifier.gain.setTargetAtTime(1, time, 0.003);
          amplifier.gain.setTargetAtTime(
            SMOOTH.includes(sound)
              ? 0.85
              : HELD.includes(sound)
                ? 0.8
                : sound === 'supersaw'
                  ? 0.5
                  : sound === 'square'
                    ? 0.3
                    : 0.1,
            time + 0.015,
            0.12 + values.decay * 1.1
          );
        } else if (pulse) {
          // The Curve knob is how steep the note is: how fast it rises, falls and closes its filter
          const slope = values.curve ** 2;
          envelope.offset.setTargetAtTime(accent ? 1 : 0.75, time, 0.001 + slope * 0.25);
          envelope.offset.setTargetAtTime(0, time + 0.004 + slope * 0.5, 0.08 + values.curve * 0.6);
          amplifier.gain.setTargetAtTime(accent ? 1 : 0.7, time, 0.002 + slope * 0.4);
        } else {
          envelope.offset.setValueAtTime(accent ? 1 : 0.65, time);
          envelope.offset.setTargetAtTime(0, time, accent ? 0.08 : 0.16);
          amplifier.gain.setTargetAtTime(accent ? 1 : 0.6, time, 0.002);
        }
      }
      if (!held)
        amplifier.gain.setTargetAtTime(
          0,
          time + stepLength(song) * 0.55,
          pulse ? 0.012 + values.curve ** 2 * 1.2 : track.voice === 'lead' ? 0.05 : 0.012
        );
    },

    stop(time) {
      for (const source of [...pitched(), ...subs, ...noises, vibrato, ...strip.sources]) source.stop(time);
      strip.end(time);
    },

    free: strip.free,
  };
}

/**
 * An instrument that plays chords. The strings are made by oscillators. The sampler plays a
 * loop cut from the recording, and its chords are only shown.
 */
function createPoly(
  context: BaseAudioContext,
  output: AudioNode,
  song: Song,
  track: PolyTrack,
  samples: Samples,
  settings: TrackSettings
): Machine {
  const step = stepLength(song);
  // After everything else comes the tone: a tilt of the brightness, and an enhancer that lifts
  // the upper middle and adds overtones there
  const synthesized = !track.sample;
  const arp = track.voice === 'arp';
  const sid = track.voice === 'sid';
  const piano = track.voice === 'piano';
  // Instruments whose filter has a cutoff knob of its own, where the others have a brightness knob
  const filtered = arp || sid;
  const shelf = new BiquadFilterNode(context, { type: 'highshelf', frequency: 2500 });
  const presence = new BiquadFilterNode(context, { type: 'peaking', frequency: 3600, Q: 0.7 });
  const exciter = new GainNode(context, { gain: 0 });
  shelf.connect(presence).connect(output);
  shelf
    // A synthesizer is darker than a recording, so its overtones are made from lower down
    .connect(new BiquadFilterNode(context, { type: 'highpass', frequency: synthesized ? 500 : 1200 }))
    .connect(new GainNode(context, { gain: 8 }))
    .connect(new WaveShaperNode(context, { curve: softClip, oversample: '2x' }))
    .connect(new BiquadFilterNode(context, { type: 'highpass', frequency: 3500 }))
    .connect(exciter)
    .connect(output);
  const strip = createStrip(context, shelf, track, settings, step);
  const { envelope, values } = strip;
  const ringing = new Set<AudioScheduledSourceNode>();
  const ring = (source: AudioScheduledSourceNode) => {
    ringing.add(source);
    source.addEventListener('ended', () => ringing.delete(source));
  };

  // The chorus of the string machine: two copies of the sound, whose delays move slowly
  const mix = new GainNode(context);
  const wet = new GainNode(context, { gain: 0 });
  const lfos = [0.51, 0.83].map((rate, index) => {
    const lfo = new OscillatorNode(context, { frequency: rate });
    const amount = new GainNode(context, { gain: 0.0022 });
    const line = new DelayNode(context, { delayTime: 0.011 + index * 0.006, maxDelayTime: 0.05 });
    lfo.connect(amount).connect(line.delayTime);
    mix.connect(line).connect(wet);
    lfo.start();
    return lfo;
  });
  const chorus = (amount: number) => amount * 0.85;
  // The sound chip of the Commodore 64 has one channel and no effects
  wet.gain.value = sid ? 0 : chorus(values.chorus);

  // The choir: the sound goes through narrow filters where a voice that sings "aah" is loudest,
  // and a soft one that keeps the body of the notes
  const voices = new GainNode(context, { gain: 0 });
  const formants = [
    new BiquadFilterNode(context, { type: 'lowpass', frequency: 420, Q: 0 }),
    ...[700, 1150, 2700, 3400].map(
      (frequency, index) => new BiquadFilterNode(context, { type: 'bandpass', frequency, Q: 6 + index * 2 })
    ),
  ];
  formants.forEach((formant, index) => {
    const level = new GainNode(context, { gain: [0.3, 1, 0.55, 0.3, 0.15][index] });
    mix.connect(formant).connect(level).connect(voices);
    wet.connect(formant);
  });
  // The singers waver a little, each row at its own speed
  const vibratos = [5.3, 4.6, 5.9].map((rate) => {
    const lfo = new OscillatorNode(context, { frequency: rate });
    const depth = new GainNode(context, { gain: 8 });
    lfo.connect(depth);
    lfo.start();
    return { lfo, depth };
  });
  // The sidechain: every kick of the drum machine pushes the sound down, and it swells back up
  const duck = new GainNode(context);
  duck.connect(strip.input);
  const kicks = song.tracks.find((other): other is DrumTrack => other.kind === 'drums');
  voices.connect(duck);
  const plain = new GainNode(context);
  mix.connect(plain);
  wet.connect(plain);
  plain.connect(duck);

  const organ = track.voice === 'organ';
  let sound = settings.wave ?? track.wave ?? 'analog';

  function voice(wave: Wave, time: number) {
    sound = wave;
    const choir = wave === 'choir';
    plain.gain.setTargetAtTime(choir ? 0 : 1, time, 0.015);
    voices.gain.setTargetAtTime(choir ? (LEVELS.choir ?? 1) : 0, time, 0.015);
    // The filter is opened for the choir, which would be too dark behind it
    strip.tilt(choir ? 3600 : 0);
  }
  voice(sound, 0);

  /** Plays one bar of the loop. Bars that follow each other are joined just before the bar line. */
  // The loop of the sampler goes through a compressor. It has no knob: the mixer has one for the
  // compressor of the channel, and the track file says how hard this one presses.
  const loops = new DynamicsCompressorNode(context, { knee: 8, ratio: 5, attack: 0.005, release: 0.15 });
  // After it comes the bitcrusher, in the machines that have its knob
  const crusher =
    panelOf(track).includes('bit') && crushers.has(context)
      ? new AudioWorkletNode(context, 'crusher')
      : undefined;
  if (crusher) loops.connect(crusher).connect(mix);
  else loops.connect(mix);
  const crush = crusher?.parameters.get('amount');
  const tone = (key: Knob | 'on', amount: number): [AudioParam, number][] =>
    key === 'bright' && !synthesized
      ? [[shelf.gain, (amount - 0.5) * 30]]
      : key === 'enhance'
        ? [
            [presence.gain, amount * 9],
            [exciter.gain, amount * (synthesized ? 0.3 : 0.12)],
          ]
        : key === 'comp'
          ? [[loops.threshold, -12 - amount * 36]]
          : key === 'bit' && crush
            ? [[crush, amount]]
            : [];
  for (const key of ['bright', 'enhance', 'comp', 'bit'] as const) {
    for (const [parameter, target] of tone(key, values[key])) parameter.value = target;
  }
  if (synthesized && !filtered) strip.set('cutoff', values.bright);

  /**
   * A chord of the sound chip: one oscillator that jumps from note to note of the chord, as
   * fast as the Arp knob says. The original changes note on every frame of the television.
   */
  function playChip(notes: number[], time: number, last: number, velocity: number) {
    const tick = 1 / (12.5 * 2 ** (values.rate * 3));
    const oscillator = new OscillatorNode(context, { frequency: frequencyOf(notes[0]) });
    if (sound === 'saw') oscillator.type = 'sawtooth';
    else if (sound === 'tri') oscillator.type = 'triangle';
    else oscillator.setPeriodicWave(pulseOf(context, 0.5 - values.pulse * 0.42));
    const end = last + 0.2;
    for (let count = 1; time + count * tick < end; count += 1) {
      oscillator.frequency.setValueAtTime(frequencyOf(notes[count % notes.length]), time + count * tick);
    }
    // A triangle wave is much quieter than the other two
    const level = 0.07 * velocity * (sound === 'tri' ? 1.9 : sound === 'saw' ? 1.15 : 1);
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.008);
    gain.gain.setTargetAtTime(0, last, 0.022);
    oscillator.connect(gain).connect(mix);
    oscillator.start(time);
    oscillator.stop(end);
    ring(oscillator);
  }

  /** A note of the piano: struck, then fading for as long as it is held, the high notes faster */
  function playKey(note: number, time: number, last: number, velocity: number) {
    const { body, strike, hard } = PIANOS[sound] ?? PIANOS.digital!;
    const quick = 2 ** ((60 - note) / 24);
    const fade = (0.12 + values.decay * 1.3) * quick;
    const release = 0.03 + values.release * 0.5;
    const level = 0.11 * velocity;
    const end = Math.max(last, time + 0.03);
    const layers: [number[], number, number, number[]][] = [
      [body, level, fade, [-2.5, 2.5]],
      [strike, level * hard, (0.05 + values.decay * 0.16) * quick, [0]],
    ];
    for (const [wave, loudness, falls, tunings] of layers) {
      const gain = new GainNode(context, { gain: 0 });
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(loudness / tunings.length, time + 0.004);
      gain.gain.setTargetAtTime(0, time + 0.004, falls);
      gain.gain.setTargetAtTime(0, end, release);
      gain.connect(mix);
      for (const detune of tunings) {
        const oscillator = new OscillatorNode(context, { frequency: frequencyOf(note), detune });
        oscillator.setPeriodicWave(waveOf(context, wave));
        oscillator.connect(gain);
        oscillator.start(time);
        oscillator.stop(end + release * 6);
        ring(oscillator);
      }
    }
  }

  function playLoop(bar: number, time: number) {
    const all = loopsOf(track);
    const { file, bars, from, at = 0 } = all[track.patterns[track.order[bar]].c[0] - 1] ?? all[0];
    const length = STEPS * step;
    const join = 0.02;
    const first = time < join;
    // The loop goes round within its own part of the file
    const source = new AudioBufferSourceNode(context, {
      buffer: samples[file],
      loop: true,
      loopStart: at * length,
      loopEnd: (at + bars) * length,
    });
    const gain = new GainNode(context, { gain: 0 });
    const offset = ((((bar - from) % bars) + bars) % bars) * length;
    // A guitar comes in where it starts to play and rings out where it stops, as its knobs say
    const plays = (at: number) => Boolean(track.patterns[track.order[at]]?.c.some(Boolean));
    const guitar = track.voice === 'guitar';
    const rise = guitar && !plays(bar - 1) ? values.attack * length * 0.5 : 0;
    const fall = guitar && !plays(bar + 1) ? values.release * length * 0.5 : 0;
    // Quieter than the recording, so that the drive stays clean until its knob is turned up
    gain.gain.setValueAtTime(0, first || rise ? time : time - join);
    gain.gain.linearRampToValueAtTime(0.3, time + rise);
    gain.gain.setValueAtTime(0.3, time + length - join);
    gain.gain.linearRampToValueAtTime(0, time + length + fall);
    source.connect(gain).connect(loops);
    if (first) source.start(time, at * length + offset);
    else source.start(time - join, at * length + ((offset - join + bars * length) % (bars * length)));
    source.stop(time + length + fall);
    ring(source);
  }

  return {
    set(key, value) {
      strip.set(key, value);
      // The brightness of a synthesizer is its filter
      if (key === 'bright' && synthesized && !filtered) strip.set('cutoff', value);
      if (key === 'chorus') wet.gain.setTargetAtTime(chorus(Number(value)), context.currentTime, 0.015);
      for (const [parameter, target] of tone(key, Number(value))) {
        parameter.setTargetAtTime(target, context.currentTime, 0.015);
      }
    },

    setWave(wave) {
      voice(wave, context.currentTime);
    },

    schedule(at, time) {
      const index = at % STEPS;
      const bar = Math.floor(at / STEPS);
      const pattern = track.patterns[track.order[bar]];

      // The first sound of the drum machine is its kick
      const kick = kicks && Number(kicks.patterns[kicks.order[bar]][kicks.sounds[0].id][index]);
      if (kick && values.duck > 0) {
        duck.gain.setTargetAtTime(1 - values.duck * 0.92, time, 0.004);
        duck.gain.setTargetAtTime(1, time + 0.03, step * 1.1);
      }
      if (index === 0) {
        strip.follow(bar, time);
        if (track.sample && pattern.c.some(Boolean)) playLoop(bar, time);
      }
      if (!pattern.c[index]) return;
      // The odd steps of a track that swings come late
      if (index % 2) time += (track.swing ?? 0) * step;

      if (track.sample) {
        // Every chord opens the filter as far as the envelope knob says
        envelope.offset.setValueAtTime(1, time);
        envelope.offset.setTargetAtTime(0, time, 0.2);
        return;
      }

      const last = time + pattern.l[index] * step;
      const velocity = pattern.v ? Number(pattern.v[index]) / 8 : 1;
      const choir = sound === 'choir';
      // A choir comes in more slowly than strings
      const attack = arp
        ? 0.003 + values.attack * 0.12
        : (organ ? 0.004 : 0.02) + values.attack * 0.6 * (choir ? 1.6 : 1) + (choir ? 0.06 : 0);
      const release = arp ? 0.012 + values.release * 0.3 : 0.04 + values.release * 0.6;
      const notes = track.chords[pattern.c[index] - 1];
      if (sid) {
        // One voice that jumps between the notes is quieter than three voices that hold them
        if (!track.together) playChip(notes, time, last, velocity);
        else if (values.rate > 0) playChip(notes, time, last, velocity * 1.7);
        else for (const note of notes) playChip([note], time, last, velocity);
        return;
      }
      if (piano) {
        for (const note of notes) playKey(note, time, last, velocity);
        return;
      }
      // The oscillators of each note: the two of the string machine a little apart, three rows
      // of singers, or the seven saws of a supersaw as five
      const stack = choir
        ? [-11, 0, 9]
        : organ
          ? [-3, 3]
          : arp && sound === 'supersaw'
            ? [-27, -13, 0, 13, 27]
            : arp && sound === 'octave'
              ? [-6, 1206]
              : arp && sound === 'fifth'
                ? [-6, 6, 702]
                : [-7, 7];
      notes.forEach((written, position) => {
        // An arpeggio shares the length between its notes
        const share = track.spread ? (last - time) / notes.length : 0;
        const from = time + position * share;
        const end = track.spread ? from + share : last;
        // Nobody sings as low as the bass note of the strings
        let note = written;
        while (choir && note < 45) note += 12;
        const gain = new GainNode(context, { gain: 0 });
        gain.gain.setValueAtTime(0, from);
        // Quiet enough for a whole chord to stay clean in the drive
        const level =
          0.05 *
          velocity *
          (sound === 'pulse' || organ ? (LEVELS[sound] ?? 1) : arp && sound === 'square' ? 0.6 : 1) *
          (2 / stack.length) ** 0.5;
        gain.gain.linearRampToValueAtTime(level, from + attack);
        // The percussive organ falls back after its strike
        if (sound === 'percorgan') gain.gain.setTargetAtTime(level * 0.35, from + attack, 0.09);
        gain.gain.setTargetAtTime(0, Math.max(end, from + attack), release);
        gain.connect(mix);

        stack.forEach((detune, row) => {
          const oscillator = new OscillatorNode(context, { frequency: frequencyOf(note), detune });
          if (choir) {
            oscillator.setPeriodicWave(waveOf(context, GLOTTIS));
            vibratos[row].depth.connect(oscillator.detune);
          } else if (organ) oscillator.setPeriodicWave(waveOf(context, ORGANS[sound] ?? ORGANS.drawbar!));
          else if (sound === 'pulse') oscillator.setPeriodicWave(waveOf(context, PULSE_WAVE));
          else oscillator.type = arp && sound === 'square' ? 'square' : 'sawtooth';
          oscillator.connect(gain);
          oscillator.start(from);
          oscillator.stop(Math.max(end, from + attack) + release * 6);
          ring(oscillator);
        });
      });
    },

    stop(time) {
      for (const source of [...ringing, ...lfos, ...vibratos.map(({ lfo }) => lfo), ...strip.sources])
        source.stop(time);
      endCrusher(crusher, time);
    },

    free() {
      crusher?.disconnect();
      strip.free();
    },
  };
}

/** Loudness of a volume knob: four fifths of the way up changes nothing, and the top is four decibels more */
const faded = (level: number) => (level / 0.8) ** 2;
/** Decibels of a band of the equalizer: it takes away more than it adds, as that of a DJ mixer */
const equalized = (amount: number) => (amount - 0.5) * (amount < 0.5 ? 52 : 18);

/** A drum machine that plays samples. Its switches mute the sounds one by one. */
function createDrums(
  context: BaseAudioContext,
  output: AudioNode,
  track: DrumTrack,
  samples: Samples,
  settings: TrackSettings
): Machine {
  const bus = new GainNode(context, { gain: 0.9 });
  bus.connect(output);
  // Every sound has a switch and a volume knob
  const levels = Object.fromEntries(
    track.sounds.map(({ id }) => {
      const level = new GainNode(context, { gain: faded(settings.levels?.[id] ?? MIX.level) });
      level.connect(bus);
      return [id, level];
    })
  );
  const gains = Object.fromEntries(
    track.sounds.map(({ id }) => {
      const gain = new GainNode(context, { gain: settings.sounds[id] ? 1 : 0 });
      gain.connect(levels[id]);
      return [id, gain];
    })
  );

  let kit = settings.wave;

  return {
    set() {},

    setWave(wave) {
      kit = wave;
    },

    setSound(sound, on) {
      gains[sound].gain.setTargetAtTime(on ? 1 : 0, context.currentTime, 0.008);
    },

    setLevel(sound, level) {
      levels[sound].gain.setTargetAtTime(faded(level), context.currentTime, 0.015);
    },

    schedule(at, time) {
      const pattern = track.patterns[track.order[Math.floor(at / STEPS)]];
      for (const { id } of track.sounds) {
        const velocity = Number(pattern[id][at % STEPS]);
        if (!velocity) continue;
        const buffer = (kit && kit !== track.kits?.[0] && samples[`${kit}/${id}`]) || samples[id];
        const source = new AudioBufferSourceNode(context, { buffer });
        const gain = new GainNode(context, { gain: velocity / 8 });
        source.connect(gain).connect(gains[id]);
        source.start(time);
      }
    },

    stop() {},
  };
}

/**
 * The channel of a machine on the mixer: a compressor, an equalizer of three bands, a volume and
 * a pan. The machine plays to `input`.
 */
function createChannel(context: BaseAudioContext, output: AudioNode) {
  // A machine that has one channel is on both sides, as loud as it is without the mixer
  const input = new GainNode(context, { channelCount: 2, channelCountMode: 'explicit' });
  // With its knob at zero the compressor lets the sound through as it is
  const squeeze = new DynamicsCompressorNode(context, {
    threshold: 0,
    knee: 6,
    ratio: 1,
    attack: 0.005,
    release: 0.12,
  });
  const low = new BiquadFilterNode(context, { type: 'lowshelf', frequency: 180 });
  const mid = new BiquadFilterNode(context, { type: 'peaking', frequency: 1000, Q: 0.7 });
  const high = new BiquadFilterNode(context, { type: 'highshelf', frequency: 4500 });
  const volume = new GainNode(context);
  // The level meter of the channel listens after the volume
  const meter = takeAnalyser(context, 1024);
  // The pan turns one side down and leaves the other as it is
  const sides = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
  const joined = new ChannelMergerNode(context, { numberOfInputs: 2 });
  const left = new GainNode(context);
  const right = new GainNode(context);
  input.connect(squeeze).connect(low).connect(mid).connect(high).connect(volume).connect(sides);
  volume.connect(meter);
  sides.connect(left, 0).connect(joined, 0, 0);
  sides.connect(right, 1).connect(joined, 0, 1);
  joined.connect(output);

  /** What each part of the channel is set to */
  const targets = (mix: Mix): [AudioParam, number][] => [
    [squeeze.threshold, mix.comp * -36],
    [squeeze.ratio, 1 + mix.comp * 7],
    [low.gain, equalized(mix.low)],
    [mid.gain, equalized(mix.mid)],
    [high.gain, equalized(mix.high)],
    [volume.gain, faded(mix.level)],
    [left.gain, mix.pan > 0.5 ? Math.cos((mix.pan - 0.5) * Math.PI) : 1],
    [right.gain, mix.pan < 0.5 ? Math.cos((0.5 - mix.pan) * Math.PI) : 1],
  ];

  /** Lets go of the sound. A level meter would keep the channel running although it is not heard. */
  function free() {
    volume.disconnect();
    joined.disconnect();
    leaveAnalyser(meter);
  }

  return { input, meter, targets, free };
}

/** The stages of the master bus, which every track plays through */
export const MASTERING = { comp: 'Comp', tape: 'Tape', dolby: 'Dolby' } as const;
export type Mastering = Record<keyof typeof MASTERING, boolean>;

const TAPE = { push: 1.4, level: 0.9 };
const COMP_LEVEL = 0.88;
const DOLBY = { split: 1800, level: 1, roll: -1.5 };
const tapeCurve = new Float32Array(2049).map((_, index) => Math.tanh((index / 1024 - 1) * 1.6) / 1.6);

export function createEngine(
  context: BaseAudioContext,
  song: Song,
  samples: Samples,
  settings: Settings = defaults(song),
  mastering: Mastering = { comp: false, tape: false, dolby: false }
) {
  // The master bus: every machine plays through its channel of the mixer into the noise reduction,
  // that into the tape, the tape into the compressor and that into the limiter.
  // A stage that is switched off lets the sound past it untouched.
  const bus = new GainNode(context, { gain: song.gain ?? 1 });
  const limiter = new DynamicsCompressorNode(context, {
    threshold: -9,
    knee: 6,
    ratio: 8,
    attack: 0.003,
    release: 0.12,
  });
  const master = new GainNode(context, { gain: 0.85 });
  const analyser = takeAnalyser(context, 2048);
  limiter.connect(master).connect(analyser).connect(context.destination);
  // The level meter listens to the left and the right side. Sound that has one channel is on both.
  const stereo = new GainNode(context, { channelCount: 2, channelCountMode: 'explicit' });
  const sides = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
  master.connect(stereo).connect(sides);
  const meters = [0, 1].map((side) => {
    const meter = takeAnalyser(context, 1024);
    sides.connect(meter, side);
    return meter;
  });

  // Tape: louder into a gentle curve that rounds the peaks, a little more bottom and a little less top
  const tapeIn = new GainNode(context, { gain: TAPE.push });
  const tape = new WaveShaperNode(context, { curve: tapeCurve, oversample: '2x' });
  const bump = new BiquadFilterNode(context, { type: 'lowshelf', frequency: 90, gain: 1.5 });
  const roll = new BiquadFilterNode(context, { type: 'highshelf', frequency: 9000, gain: -2 });
  const tapeOut = new GainNode(context, { gain: TAPE.level });
  tapeIn.connect(tape).connect(bump).connect(roll).connect(tapeOut);

  // Compressor: slow enough to let the kick through, and it brings the quiet parts up to it
  const comp = new DynamicsCompressorNode(context, {
    threshold: -24,
    knee: 12,
    ratio: 3,
    attack: 0.02,
    release: 0.18,
  });
  const compOut = new GainNode(context, { gain: COMP_LEVEL });
  comp.connect(compOut);

  // Noise reduction of a cassette deck: the top of the sound is pressed together on its own, which
  // lifts its quiet parts and holds its loud ones, and the bottom goes past untouched
  const dolbyIn = new GainNode(context);
  const top = new BiquadFilterNode(context, { type: 'highpass', frequency: DOLBY.split, Q: -3.01 });
  const under = new GainNode(context, { gain: -1 });
  const press = new DynamicsCompressorNode(context, {
    threshold: -42,
    knee: 12,
    ratio: 2.5,
    attack: 0.003,
    release: 0.1,
  });
  const pressed = new GainNode(context, { gain: DOLBY.level });
  const hiss = new BiquadFilterNode(context, { type: 'highshelf', frequency: 10000, gain: DOLBY.roll });
  // The bottom is the sound without its top
  dolbyIn.connect(hiss);
  dolbyIn.connect(top).connect(under).connect(hiss);
  top.connect(press).connect(pressed).connect(hiss);

  /** A stage with a way past it, and the switch between the two */
  function stage(input: AudioNode, first: AudioNode, last: AudioNode, output: AudioNode, on: boolean) {
    const wet = new GainNode(context, { gain: on ? 1 : 0 });
    const dry = new GainNode(context, { gain: on ? 0 : 1 });
    input.connect(first);
    last.connect(wet).connect(output);
    input.connect(dry).connect(output);
    return (to: boolean) => {
      wet.gain.setTargetAtTime(to ? 1 : 0, context.currentTime, 0.01);
      dry.gain.setTargetAtTime(to ? 0 : 1, context.currentTime, 0.01);
    };
  }
  const reduced = new GainNode(context);
  const taped = new GainNode(context);
  const switches = {
    dolby: stage(bus, dolbyIn, hiss, reduced, mastering.dolby),
    tape: stage(reduced, tapeIn, tapeOut, taped, mastering.tape),
    comp: stage(taped, comp, compOut, limiter, mastering.comp),
  };

  // The mixer: a channel for each machine
  const channels = Object.fromEntries(song.tracks.map(({ id }) => [id, createChannel(context, bus)]));
  const mixes: Record<string, Mix> = Object.fromEntries(
    song.tracks.map(({ id }) => [id, { ...MIX, ...settings[id].mix }])
  );

  /** Sets every channel, at once or from a time on */
  function remix(at?: number) {
    for (const [id, channel] of Object.entries(channels)) {
      for (const [parameter, target] of channel.targets(mixes[id])) {
        if (at === undefined) parameter.value = target;
        else parameter.setTargetAtTime(target, at, 0.015);
      }
    }
  }
  remix();

  const machines: Record<string, Machine> = Object.fromEntries(
    song.tracks.map((track) => {
      const { input } = channels[track.id];
      return [
        track.id,
        track.kind === 'drums'
          ? createDrums(context, input, track, samples, settings[track.id])
          : track.kind === 'mono'
            ? createMono(context, input, song, track, settings[track.id])
            : createPoly(context, input, song, track, samples, settings[track.id]),
      ];
    })
  );

  return {
    analyser,
    meters,
    machines,
    /** The level meter of the channel of each machine */
    channels: Object.fromEntries(Object.entries(channels).map(([id, { meter }]) => [id, meter])),

    /** Turns a knob of the channel of a machine */
    setMix(track: string, key: keyof Mix, value: number) {
      mixes[track][key] = value;
      remix(context.currentTime);
    },

    /** Switches a stage of the master bus on or off */
    setMaster(key: keyof Mastering, on: boolean) {
      switches[key](on);
    },

    /** Plays one sixteenth note of the song at the given time of the context */
    schedule(step: number, time: number) {
      for (const machine of Object.values(machines)) machine.schedule(step, time);
    },

    /** Follows a change of the tempo of the song */
    retime() {
      for (const machine of Object.values(machines)) machine.retime?.();
    },

    /** Fades out and frees the machines */
    stop() {
      master.gain.setTargetAtTime(0, context.currentTime, 0.01);
      const end = context.currentTime + 0.1;
      for (const machine of Object.values(machines)) machine.stop(end);
      // The bitcrushers have to run once more to end. A silent source that ends after them tells
      // when they have, also when the audio is late.
      const last = new ConstantSourceNode(context, { offset: 0 });
      last.connect(master);
      last.addEventListener('ended', () => {
        // Before the rest: a bitcrusher that is cut off elsewhere stays in memory
        for (const machine of Object.values(machines)) machine.free?.();
        for (const { free } of Object.values(channels)) free();
        sides.disconnect();
        master.disconnect();
        for (const node of [analyser, ...meters]) leaveAnalyser(node);
      });
      last.start();
      last.stop(end + 0.05);
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
