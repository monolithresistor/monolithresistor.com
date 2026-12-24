// Random Acid Song: a track that nobody wrote. It has the machines and the samples of
// Electrostatic. Its patterns, its length and the order of its parts are made up anew each
// time it starts from its beginning.
import type { DrumTrack, MonoTrack, Song } from './player';

const STEPS = 16;
type Random = () => number;
type Notes = MonoTrack['patterns'][number];

/** The scales an acid line is made of, as semitones above the root */
const SCALES = [
  [0, 3, 5, 7, 10],
  [0, 2, 3, 5, 7, 8, 10],
  [0, 1, 3, 5, 7, 8, 10],
  [0, 1, 4, 5, 7, 8, 10],
];

/** Random numbers that are the same for the same seed, so that the page is built the same each time */
function seeded(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function generator(random: Random) {
  const chance = (odds: number) => random() < odds;
  const between = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));
  const pick = <Item>(items: readonly Item[]) => items[Math.floor(random() * items.length)];
  const flags = (steps: boolean[]) => steps.map((on) => (on ? '1' : '0')).join('');

  /** A line of the TB-303: mostly its root, with jumps of an octave, accents and slides */
  function line(root: number, scale: number[], density: number, octaves: number, sliding: number): Notes {
    const n = Array.from({ length: STEPS }, (_, step) => {
      if (step > 0 && !chance(density)) return 0;
      const degree = chance(0.4) ? 0 : pick(scale);
      return root + degree + 12 * (chance(0.3) ? between(1, octaves) : 0);
    });
    return dressed(n, sliding);
  }

  /** Accents and slides for a row of notes. A slide needs a note before it to glide from. */
  function dressed(n: number[], sliding: number): Notes {
    const top = Math.max(...n);
    return {
      n,
      a: flags(n.map((note) => note > 0 && chance(note === top ? 0.6 : 0.25))),
      s: flags(n.map((note, step) => note > 0 && step > 0 && n[step - 1] > 0 && chance(sliding))),
    };
  }

  /** The same line with a few of its steps changed */
  function varied(base: Notes, root: number, scale: number[], changes: number, sliding: number): Notes {
    const n = [...base.n];
    for (let change = 0; change < changes; change += 1) {
      const step = between(1, STEPS - 1);
      n[step] = chance(0.25) ? 0 : root + pick(scale) + 12 * between(0, 1);
    }
    const next = dressed(n, sliding);
    // The steps that were not changed keep their accents
    return {
      ...next,
      a: flags(n.map((note, step) => (note === base.n[step] ? base.a[step] === '1' : next.a[step] === '1'))),
    };
  }

  /** The same line with only some of its notes left, the first one always */
  function thinned(base: Notes, keep: number): Notes {
    const n = base.n.map((note, step) => (step === 0 || chance(keep) ? note : 0));
    return {
      n,
      a: flags(n.map((note, step) => note > 0 && base.a[step] === '1')),
      s: flags(n.map((note, step) => note > 0 && step > 0 && n[step - 1] > 0 && base.s[step] === '1')),
    };
  }

  /** A run up and down the scale that leads from one part of the song to the next */
  function run(root: number, scale: number[]): Notes {
    const ladder = [0, 12, 24].flatMap((octave) => scale.map((degree) => root + degree + octave));
    const turn = between(7, 11);
    const stride = between(1, 2);
    let rung = 0;
    const n = Array.from({ length: STEPS }, (_, step) => {
      const note = ladder[Math.min(ladder.length - 1, Math.max(0, rung))];
      if (chance(0.7)) rung += step < turn ? stride : -stride;
      return note;
    });
    return {
      n,
      a: flags(n.map((_, step) => step >= 4 && step < 12 && chance(0.8))),
      s: flags(n.map((_, step) => step > 0 && chance(0.5))),
    };
  }

  const digit = (low: number, high: number) => String(between(low, high));

  /** A bar of the drum machine. Every row is random, around a kick on each beat. */
  function beat(busy: number): Record<string, string> {
    const row = (hit: (step: number) => string | false) =>
      Array.from({ length: STEPS }, (_, step) => hit(step) || '.').join('');
    const backbeat = chance(0.6);
    const claps = pick([[], [], [4, 12], [12], [14]]);
    // A few rim shots spread evenly over the bar, as far as they go
    const rims = between(3, 6);
    const turned = between(0, STEPS - 1);
    const rimAt = (step: number) => ((step + turned) * rims) % STEPS < rims;
    return {
      bd: row((step) =>
        step % 4 === 0
          ? digit(step % 8 ? 6 : 8, 9)
          : step > 8 && step % 2 === 0 && chance(0.12) && digit(4, 6)
      ),
      sd: row((step) =>
        step % 8 === 4 ? backbeat && digit(3, 8) : step % 4 > 0 && chance(busy * 0.25) && digit(3, 7)
      ),
      rs: row((step) => rimAt(step) && step % 4 > 0 && digit(3, 8)),
      ch: row((step) =>
        step % 4 === 2 ? chance(0.92) && digit(8, 9) : chance(step % 2 ? busy : busy / 3) && digit(2, 6)
      ),
      cp: row((step) => claps.includes(step) && digit(4, 8)),
    };
  }

  /** The same bar with a roll of the snare at its end */
  function fill(bar: Record<string, string>): Record<string, string> {
    const from = between(11, 13);
    const sd = Array.from(bar.sd, (hit, step) =>
      step >= from && chance(0.8) ? String(Math.min(9, 4 + (step - from) + between(0, 1))) : hit
    ).join('');
    return { ...bar, sd, ch: bar.ch.slice(0, from) + '.'.repeat(STEPS - from) };
  }

  /** A roll of the snare that grows through the bar */
  const roll = () =>
    Array.from({ length: STEPS }, (_, step) =>
      String(Math.min(9, 2 + Math.floor(step / 2) + between(0, 1)))
    ).join('');

  return { chance, between, pick, line, varied, thinned, run, beat, fill, roll };
}

/** Where the silence is among the patterns of each machine: after its ten patterns */
const REST = 10;

/**
 * Writes a new song: ten patterns for each of the three machines, a length of 60 to 90 bars,
 * and the order of the patterns as the parts of a track. An intro, the beat coming in, the main
 * parts, a breakdown, the peaks and an outro.
 */
function write(song: Song, random: Random) {
  const { chance, between, pick, line, varied, thinned, run, beat, fill, roll } = generator(random);
  const [drums, bass, lead] = song.tracks as [DrumTrack, MonoTrack, MonoTrack];
  const scale = pick(SCALES);
  // The bass is at the bottom of the TB-303, from D1 to G1, and the lead two octaves above it
  const low = between(26, 31);
  const high = low + 24;
  const silent: Notes = {
    n: Array.from({ length: STEPS }, () => 0),
    a: '0'.repeat(STEPS),
    s: '0'.repeat(STEPS),
  };
  /** A line and its second version */
  const pair = (root: number, density: number, sliding: number) => {
    const first = line(root, scale, density, 1, sliding);
    return [first, varied(first, root, scale, between(2, 5), sliding)];
  };

  // Bass: 1 thin, 2 to 7 three lines and their second versions, 8 and 9 runs, 10 sparse
  const lines = [
    ...pair(low, between(55, 75) / 100, 0.25),
    ...pair(low, between(50, 70) / 100, 0.3),
    ...pair(low, between(70, 90) / 100, 0.35),
  ];
  bass.patterns = [
    thinned(lines[0], 0.35),
    ...lines,
    run(low, scale),
    run(low, scale),
    thinned(lines[0], 0.2),
    silent,
  ];

  // Lead: 1 thin, 2 to 9 four lines and their second versions from sparse to busy, 10 the peak
  const stabs = pair(high, between(35, 55) / 100, 0.1);
  lead.patterns = [
    thinned(stabs[0], 0.6),
    ...stabs,
    ...pair(high, between(25, 40) / 100, 0.15),
    ...pair(high, between(55, 75) / 100, 0.35),
    ...pair(high, between(60, 80) / 100, 0.45),
    line(high, scale, between(80, 95) / 100, 1, 0.5),
    silent,
  ];

  // Drums: 1 the kick, 2 the kick and the hat, 3 to 8 three beats and their fills, 9 without
  // the kick and the snare, 10 a roll of the snare
  const busy = between(15, 60) / 100;
  const beats = [beat(busy), beat(busy), beat(Math.min(0.7, busy + 0.15))];
  const none = Object.fromEntries(drums.sounds.map(({ id }) => [id, '.'.repeat(STEPS)]));
  drums.patterns = [
    { ...none, bd: beat(0).bd },
    { ...none, bd: beats[0].bd, ch: beats[0].ch },
    ...beats.flatMap((bar) => [bar, fill(bar)]),
    { ...beats[0], bd: none.bd, sd: none.sd },
    { ...none, bd: beats[0].bd, sd: roll() },
    none,
  ];

  // The song is its intro and the beat coming in, parts of eight bars, and an outro that takes
  // what is left of the length
  const total = between(60, 90);
  const ending = 4 + ((total - 20) % 8);
  const parts = (total - 16 - ending) / 8;
  const peaks = parts < 7 ? 2 : 3;
  const mains = parts - 1 - peaks;

  const order = { drums: [] as number[], bass: [] as number[], lead: [] as number[] };
  const cut = { bass: [] as number[], lead: [] as number[] };
  const at = { bass: -300, lead: -4200 };
  const times = (pattern: number, bars: number) => Array.from({ length: bars }, () => pattern);
  /** Eight bars of a pattern, with its second version in between and another bar at the end */
  const eight = (first: number, second: number, last: number) => [
    ...times(first, 3),
    second,
    ...times(first, 3),
    last,
  ];
  /** A part of the song: the patterns of its bars, and where its filters are when it ends */
  function part(rows: typeof order, bassTo: number, leadTo: number) {
    const { length } = rows.drums;
    for (const id of ['drums', 'bass', 'lead'] as const) order[id].push(...rows[id]);
    for (const [id, to] of [
      ['bass', bassTo],
      ['lead', leadTo],
    ] as const) {
      // The filter moves evenly through the part, in steps of half a semitone
      for (let bar = 1; bar <= length; bar += 1) {
        cut[id].push(Math.round((at[id] + ((to - at[id]) * bar) / length) / 50) * 50);
      }
      at[id] = to;
    }
  }

  // Intro: the kick alone, and then the bass under it
  part({ drums: times(0, 8), bass: [...times(REST, 4), ...times(0, 4)], lead: times(REST, 8) }, -100, -4200);
  // The hat and the first line of the bass, and the lead from far away
  part(
    { drums: [...times(1, 7), 3], bass: [...times(1, 7), 7], lead: [...times(REST, 4), ...times(0, 4)] },
    50,
    -3000
  );
  for (let main = 0; main < mains; main += 1) {
    const turn = main % 2;
    const groove = 2 + turn * 2;
    part(
      {
        drums: [...times(groove, 3), chance(0.3) ? groove + 1 : groove, ...times(groove, 3), groove + 1],
        bass: eight(1 + turn * 2, 2 + turn * 2, pick([7, 8])),
        lead: [...eight(1 + turn * 2, 2 + turn * 2, 2 + turn * 2)],
      },
      between(-150, 200),
      main ? between(0, 900) : 200
    );
  }
  // Breakdown: no kick, the filter of the lead closes and opens again while the snare rolls
  at.lead = -3600;
  part(
    {
      drums: [...times(8, 4), ...times(9, 4)],
      bass: [...times(9, 7), 8],
      lead: [...times(3, 4), ...times(4, 4)],
    },
    100,
    1200
  );
  for (let peak = 0; peak < peaks; peak += 1) {
    const groove = [6, pick([2, 4]), 6][peak];
    const busiest = eight(5 + peak * 2, 6 + peak * 2, 6 + peak * 2);
    part(
      {
        drums: eight(groove, groove, groove + 1),
        bass: eight(5, 6, pick([7, 8])),
        // The last peak ends with the busiest line of the lead
        lead: peak === peaks - 1 ? [...eight(peak === 2 ? 9 : 7, 8, 8).slice(0, 4), ...times(9, 4)] : busiest,
      },
      between(50, 300),
      between(800, 1600)
    );
  }
  // Outro: the machines leave one by one
  const half = Math.ceil(ending / 2);
  part(
    {
      drums: [...times(1, half), ...times(0, ending - half)],
      bass: [...times(0, half), ...times(9, ending - half)],
      lead: [...times(0, half), ...times(REST, ending - half)],
    },
    -300,
    -3500
  );

  song.bars = total;
  drums.order = order.drums;
  bass.order = order.bass;
  lead.order = order.lead;
  bass.cut = cut.bass;
  lead.cut = cut.lead;
}

/** Random Acid Song, made of the machines of the given song, which is Electrostatic */
export function randomAcid(base: Song): Song {
  const song: Song = {
    ...(JSON.parse(JSON.stringify(base)) as Song),
    id: 'randomacid',
    title: 'Random Acid Song',
    samples: base.id,
    tempo: [100, 150],
    generate: () => write(song, seeded(Math.floor(Math.random() * 2 ** 32))),
  };
  // Its bass has a sub and a bitcrusher where the bass of Electrostatic has its drive and its
  // delay. It plays clean: both of those are at zero.
  const bass = song.tracks[1] as MonoTrack;
  bass.panel = ['cutoff', 'resonance', 'env', 'sub', 'bit'];
  bass.knobs = { ...bass.knobs, sub: 0.35, bit: 0, drive: 0, delay: 0 };
  // The page is built with the same song each time. A visitor gets one of their own.
  write(song, seeded(303));
  return song;
}
