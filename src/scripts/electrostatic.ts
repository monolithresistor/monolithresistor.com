// Electrostatic as a drum machine and two bass synthesizers that play in the browser.
// The notes in src/data/electrostatic.json and the drum samples in public/electrostatic
// were taken from the band's own multitrack recording.
import data from '../data/electrostatic.json';

export const DRUMS = ['bd', 'sd', 'rs', 'ch', 'cp'] as const;
export const SYNTHS = ['bass', 'lead'] as const;
export const KNOBS = ['cutoff', 'resonance', 'env', 'drive', 'delay'] as const;

export type Drum = (typeof DRUMS)[number];
export type Synth = (typeof SYNTHS)[number];
export type Knob = (typeof KNOBS)[number];

interface SynthPattern {
  /** MIDI note of each step, 0 for a rest */
  n: number[];
  /** Accents and slides as a string of 0 and 1 */
  a: string;
  s: string;
}

interface SynthTrack {
  wave: string;
  patterns: SynthPattern[];
  /** Pattern of each bar */
  order: number[];
  /** How far the filter is opened in each bar of the recording, in cents */
  cut: number[];
}

export interface Song {
  bpm: number;
  bars: number;
  drums: { patterns: Record<Drum, string>[]; order: number[] };
  bass: SynthTrack;
  lead: SynthTrack;
}

export const song: Song = data;
export const STEPS = 16;
/** Length of a sixteenth note in seconds */
export const STEP = 60 / song.bpm / 4;

/** Knobs are between 0 and 1 */
export const WAVES = ['sawtooth', 'square'] as const;
export type Wave = (typeof WAVES)[number];

export type SynthSettings = Record<Knob, number> & { on: boolean; wave: Wave };

export interface Settings {
  drums: Record<Drum, boolean>;
  bass: SynthSettings;
  lead: SynthSettings;
}

export const defaults = (): Settings => ({
  drums: { bd: true, sd: true, rs: true, ch: true, cp: true },
  bass: {
    on: true,
    wave: song.bass.wave as Wave,
    cutoff: 0.5,
    resonance: 0.5,
    env: 0.45,
    drive: 0.3,
    delay: 0,
  },
  lead: {
    on: true,
    wave: song.lead.wave as Wave,
    cutoff: 0.5,
    resonance: 0.7,
    env: 0.3,
    drive: 0.45,
    delay: 0.35,
  },
});

/** Cutoff of the filter when the knob is in the middle, and loudness */
const VOICING: Record<Synth, { cutoff: number; level: number }> = {
  bass: { cutoff: 190, level: 0.075 },
  lead: { cutoff: 1100, level: 0.075 },
};

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const noteName = (midi: number) => `${NOTES[midi % 12]}${Math.floor(midi / 12) - 1}`;

export type Track = 'drums' | Synth;

/** Number of the pattern that a machine plays in a bar, and how many patterns it has */
export function patternName(track: Track, bar: number) {
  const { order, patterns } = song[track];
  const digits = String(patterns.length).length;
  return `PTN ${String(order[bar] + 1).padStart(digits, '0')}/${patterns.length}`;
}

export const drumPattern = (bar: number) => song.drums.patterns[song.drums.order[bar]];
export const synthPattern = (synth: Synth, bar: number) => song[synth].patterns[song[synth].order[bar]];

export async function loadSamples(context: BaseAudioContext) {
  const buffers = await Promise.all(
    DRUMS.map(async (drum) => {
      const response = await fetch(`/electrostatic/${drum}.wav`);
      if (!response.ok) throw new Error(`No sample for ${drum}`);
      return context.decodeAudioData(await response.arrayBuffer());
    })
  );
  return Object.fromEntries(DRUMS.map((drum, index) => [drum, buffers[index]])) as Record<Drum, AudioBuffer>;
}

const softClip = new Float32Array(1025).map((_, index) => Math.tanh((index / 512 - 1) * 2.5));

function createSynth(context: BaseAudioContext, output: AudioNode, name: Synth, settings: SynthSettings) {
  const track = song[name];
  const { cutoff, level } = VOICING[name];

  const oscillator = new OscillatorNode(context, { type: settings.wave, frequency: 82 });
  // A square wave is louder than a sawtooth wave, so the other one than in the recording is evened out
  const shape = new GainNode(context);
  const evened = (wave: Wave) => (wave === track.wave ? 1 : wave === 'square' ? 0.7 : 1.4);
  shape.gain.value = evened(settings.wave);
  // Two filters in a row make the steep filter of the original machine
  const filters = [0, 1].map(
    () => new BiquadFilterNode(context, { type: 'lowpass', frequency: cutoff, Q: 0 })
  );
  const amplifier = new GainNode(context, { gain: 0 });
  const drive = new GainNode(context);
  const shaper = new WaveShaperNode(context, { curve: softClip, oversample: '2x' });
  const volume = new GainNode(context);
  const power = new GainNode(context);
  const send = new GainNode(context);
  const delay = new DelayNode(context, { delayTime: STEP * 3, maxDelayTime: 1 });
  const feedback = new GainNode(context, { gain: 0.42 });
  const damping = new BiquadFilterNode(context, { type: 'lowpass', frequency: 2600 });

  oscillator.connect(shape).connect(filters[0]).connect(filters[1]).connect(amplifier).connect(drive);
  drive.connect(shaper).connect(volume).connect(power).connect(output);
  power.connect(send).connect(delay).connect(damping).connect(output);
  damping.connect(feedback).connect(delay);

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
  const sources = [oscillator, knob, automation, envelope];
  for (const source of sources) source.start();

  /** What a knob or switch does to the machine */
  function targets(key: Knob | 'on', amount: number): [AudioParam, number][] {
    if (key === 'on') return [[power.gain, amount]];
    if (key === 'cutoff') return [[knob.offset, (amount - 0.5) * 4800]];
    if (key === 'env') return [[depth.gain, amount * 5200]];
    if (key === 'delay') return [[send.gain, amount * 0.8]];
    // The Q of these filters is the height of the peak in decibels
    if (key === 'resonance') {
      return [
        [filters[0].Q, amount * 5 - 2],
        [filters[1].Q, amount * 24],
      ];
    }
    const gain = 0.35 + amount * 5;
    return [
      [drive.gain, gain],
      [volume.gain, (level * 1.5) / Math.tanh(Math.min(3, gain * 1.2))],
    ];
  }

  function set(key: Knob | 'on', value: number | boolean) {
    for (const [parameter, target] of targets(key, Number(value))) {
      parameter.setTargetAtTime(target, context.currentTime, 0.015);
    }
  }

  for (const key of [...KNOBS, 'on'] as const) {
    for (const [parameter, target] of targets(key, Number(settings[key]))) parameter.value = target;
  }

  function schedule(step: number, time: number) {
    const bar = Math.floor(step / STEPS);
    const index = step % STEPS;
    if (index === 0) automation.offset.setTargetAtTime(track.cut[bar], time, 0.12);

    const pattern = synthPattern(name, bar);
    const note = pattern.n[index];
    if (!note) return;

    const frequency = 440 * 2 ** ((note - 69) / 12);
    const accent = pattern.a[index] === '1';
    const slide = pattern.s[index] === '1';
    const next =
      step + 1 < song.bars * STEPS ? synthPattern(name, Math.floor((step + 1) / STEPS)) : undefined;
    const held = next?.n[(index + 1) % STEPS] && next.s[(index + 1) % STEPS] === '1';

    if (slide) {
      // The pitch glides and the note is not struck again
      oscillator.frequency.setTargetAtTime(frequency, time, 0.02);
    } else {
      oscillator.frequency.setValueAtTime(frequency, time);
      envelope.offset.setValueAtTime(accent ? 1 : 0.65, time);
      envelope.offset.setTargetAtTime(0, time, accent ? 0.08 : 0.16);
      amplifier.gain.setTargetAtTime(accent ? 1 : 0.6, time, 0.002);
    }
    if (!held) amplifier.gain.setTargetAtTime(0, time + STEP * 0.55, 0.012);
  }

  function setWave(wave: Wave) {
    oscillator.type = wave;
    shape.gain.setTargetAtTime(evened(wave), context.currentTime, 0.015);
  }

  return { set, setWave, schedule, sources };
}

/** Builds the machines into an audio context. They play the steps given to schedule(). */
export function createEngine(
  context: BaseAudioContext,
  samples: Record<Drum, AudioBuffer>,
  settings: Settings = defaults()
) {
  const limiter = new DynamicsCompressorNode(context, {
    threshold: -9,
    knee: 6,
    ratio: 8,
    attack: 0.003,
    release: 0.12,
  });
  const master = new GainNode(context, { gain: 0.85 });
  const analyser = new AnalyserNode(context, { fftSize: 1024 });
  limiter.connect(master).connect(analyser).connect(context.destination);

  const drumBus = new GainNode(context, { gain: 0.9 });
  drumBus.connect(limiter);
  const drumGains = Object.fromEntries(
    DRUMS.map((drum) => {
      const gain = new GainNode(context, { gain: settings.drums[drum] ? 1 : 0 });
      gain.connect(drumBus);
      return [drum, gain];
    })
  ) as Record<Drum, GainNode>;

  const synths = {
    bass: createSynth(context, limiter, 'bass', settings.bass),
    lead: createSynth(context, limiter, 'lead', settings.lead),
  };

  return {
    analyser,
    synths,

    setDrum(drum: Drum, on: boolean) {
      drumGains[drum].gain.setTargetAtTime(on ? 1 : 0, context.currentTime, 0.008);
    },

    /** Plays one sixteenth note of the song at the given time of the context */
    schedule(step: number, time: number) {
      const pattern = drumPattern(Math.floor(step / STEPS));
      for (const drum of DRUMS) {
        const velocity = Number(pattern[drum][step % STEPS]);
        if (!velocity) continue;
        const source = new AudioBufferSourceNode(context, { buffer: samples[drum] });
        const gain = new GainNode(context, { gain: velocity / 8 });
        source.connect(gain).connect(drumGains[drum]);
        source.start(time);
      }
      synths.bass.schedule(step, time);
      synths.lead.schedule(step, time);
    },

    /** Fades out and frees the machines */
    stop() {
      master.gain.setTargetAtTime(0, context.currentTime, 0.01);
      for (const source of [...synths.bass.sources, ...synths.lead.sources])
        source.stop(context.currentTime + 0.1);
      setTimeout(() => master.disconnect(), 150);
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
