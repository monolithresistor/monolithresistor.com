// The Monolith Jukebox: two decks and a mixer that play the records of src/components/Jukebox.astro.
// The music plays from ordinary audio elements, which go on when a phone is locked. It goes through
// the Web Audio API only when the equalizer is used, or two tracks are mixed on a phone whose
// browser does not let a page change the volume.

type Side = 'A' | 'B';

/** How much the tempo can be changed, in percent */
const RANGE = 16;
const MIX_SECONDS = 8;
const LEVELS_PER_SECOND = 20;
/** 33⅓ rounds a minute, in degrees a second */
const TURNTABLE = 200;
/** The waveform is drawn with large pixels, two for a column and one between them */
const PIXEL = 2;

const voltage = (level: number) => (level ? 10 ** (((level / 255 - 1) * 60) / 20) : 0);
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

class Track {
  readonly title: string;
  readonly file: string;
  readonly seconds: number;
  readonly bpm: number | undefined;
  /** Where the first beat is, in seconds */
  readonly beat: number | undefined;

  constructor(
    readonly button: HTMLButtonElement,
    readonly album: Album
  ) {
    const { file, seconds, bpm, beat } = button.dataset;
    this.title = button.querySelector('.name')!.textContent!.trim();
    this.file = file!;
    this.seconds = Number(seconds);
    this.bpm = bpm ? Number(bpm) : undefined;
    this.beat = beat ? Number(beat) : undefined;
  }
}

class Album {
  readonly title: string;
  readonly tracks: Track[];

  constructor(readonly element: HTMLElement) {
    this.title = element.dataset.title!;
    this.tracks = [...element.querySelectorAll<HTMLButtonElement>('ol button')].map(
      (button) => new Track(button, this)
    );
  }

  get cover() {
    const image = this.element.querySelector('img');
    return image ? image.currentSrc || image.src : undefined;
  }
}

/** One side of the controller: what it plays, and its own keys, faders and display */
class Deck {
  readonly audio: HTMLAudioElement;
  track!: Track;
  /** The listener chose the track for this side, and it has not been played yet */
  chosen = false;
  /** Follows the beat of the other side */
  synced = false;
  /** Change of the tempo in percent. The fader shows it with one decimal. */
  percent = 0;
  /** The tempo comes from the other side and not from the fader, so it does not stay for the next track */
  borrowed = false;
  /** Goes back to its own tempo little by little after a mix */
  gliding = false;
  /** Where the cue button takes the track, in seconds */
  cue = 0;
  /** Loudness of the left and the right channel in turn, see scripts/levels.mjs */
  levels: Uint8Array = new Uint8Array();
  /** The level that the meters show as 0 VU */
  reference = 1;
  /** When the track was last moved to the beat of the other side */
  aligned = 0;
  filters: BiquadFilterNode[] = [];
  output: GainNode | undefined;

  readonly seek: HTMLInputElement;
  readonly tempo: HTMLInputElement;
  readonly play: HTMLButtonElement;
  readonly sync: HTMLButtonElement;
  readonly jog: HTMLElement;
  readonly knobs: HTMLInputElement[];
  private readonly screen: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly platter: HTMLElement;
  private dragging = false;
  private turning: { angle: number; time: number } | undefined;
  /** Heights of the columns of the waveform, from 0 to 1 */
  private columns: number[] = [];
  /** What the canvas shows now, so that it is drawn only when that changes */
  private drawn = '';

  constructor(
    root: HTMLElement,
    readonly side: Side,
    private readonly format: string
  ) {
    this.screen = root.querySelector(`.screen[data-side="${side}"]`)!;
    this.panel = root.querySelector(`.deck[data-side="${side}"]`)!;
    this.audio = this.panel.querySelector('audio')!;
    this.canvas = this.screen.querySelector('canvas')!;
    this.seek = this.screen.querySelector('.seek')!;
    this.tempo = this.panel.querySelector('.tempo input')!;
    this.play = this.panel.querySelector('.play')!;
    this.sync = this.panel.querySelector('.sync')!;
    this.jog = this.panel.querySelector('.jog')!;
    this.platter = this.panel.querySelector('.platter')!;
    this.knobs = [...root.querySelectorAll<HTMLInputElement>(`.eq[data-side="${side}"] input`)];
    // The pitch changes with the tempo, as on a turntable
    this.audio.preservesPitch = false;
    this.listen();
  }

  get playing() {
    return !this.audio.paused;
  }

  get rate() {
    return 1 + this.percent / 100;
  }

  private listen() {
    const { audio, seek, jog, tempo } = this;
    // The music moves when the handle is let go, not at every pixel on the way
    seek.addEventListener('input', () => {
      this.dragging = true;
      this.showTime(Number(seek.value));
    });
    seek.addEventListener('change', () => {
      this.dragging = false;
      this.moveTo(Number(seek.value));
    });
    audio.addEventListener('timeupdate', () => {
      if (!this.dragging && !this.turning) {
        this.showTime(audio.currentTime);
      }
    });
    audio.addEventListener('waiting', () => this.panel.setAttribute('data-loading', ''));
    for (const type of ['playing', 'pause', 'error', 'emptied']) {
      audio.addEventListener(type, () => this.panel.removeAttribute('data-loading'));
    }

    // As on the players of DJs: it goes back to the cue point when playing, and sets it when not
    this.panel.querySelector('.cue')!.addEventListener('click', () => {
      if (audio.paused) {
        this.cue = audio.currentTime;
      } else {
        audio.pause();
      }
      this.moveTo(this.cue);
    });

    tempo.addEventListener('input', () => this.setTempo(Number(tempo.value)));
    this.panel.querySelector('.percent')!.addEventListener('click', () => this.setTempo(0));

    // The jog wheel is turned by hand
    const angleAt = ({ clientX, clientY }: PointerEvent) => {
      const { left, top, width, height } = jog.getBoundingClientRect();
      return (Math.atan2(clientY - top - height / 2, clientX - left - width / 2) * 180) / Math.PI;
    };
    jog.addEventListener('pointerdown', (event) => {
      jog.setPointerCapture(event.pointerId);
      this.turning = { angle: angleAt(event), time: audio.currentTime };
    });
    jog.addEventListener('pointermove', (event) => {
      if (!this.turning) {
        return;
      }
      const angle = angleAt(event);
      // The shorter way round, also over the place where the angle jumps from 180 to -180
      const moved = ((angle - this.turning.angle + 540) % 360) - 180;
      const time = Math.max(0, Math.min(this.turning.time + moved / TURNTABLE, this.track.seconds - 1));
      this.turning = { angle, time };
      this.showTime(time);
      this.turn(time);
    });
    jog.addEventListener('pointerup', () => {
      const time = this.turning?.time;
      this.turning = undefined;
      if (time !== undefined && time !== audio.currentTime) {
        this.moveTo(time);
      }
    });
    jog.addEventListener('pointercancel', () => {
      this.turning = undefined;
      this.showTime(audio.currentTime);
    });

    new ResizeObserver(() => {
      this.measureWave();
      this.showTime(Number(seek.value));
    }).observe(this.canvas);
  }

  /** Puts a track on the turntable without playing it */
  load(track: Track) {
    this.track = track;
    this.cue = 0;
    this.chosen = false;
    this.synced = false;
    this.gliding = false;
    this.audio.src = `${track.file}.${this.format}`;
    this.seek.max = String(track.seconds);
    this.screen.querySelector('.song')!.textContent = track.title;
    this.screen.querySelector('.from')!.textContent = track.album.title;
    this.screen.querySelector('.total')!.textContent = clock(track.seconds);
    const { cover } = track.album;
    this.panel.querySelector<HTMLElement>('.label')!.style.backgroundImage = cover ? `url("${cover}")` : '';
    this.showRate(this.borrowed ? 0 : this.percent);
    this.borrowed = false;
    this.loadLevels(track);
    this.showTime(0);
    this.turn(0);
  }

  moveTo(seconds: number) {
    this.audio.currentTime = seconds;
    this.showTime(seconds);
    this.turn(seconds);
  }

  /** The listener sets the tempo, so it no longer follows the other side */
  setTempo(percent: number) {
    this.synced = false;
    this.borrowed = false;
    this.gliding = false;
    this.showRate(percent);
    this.panel.dispatchEvent(new Event('tempo', { bubbles: true }));
  }

  showRate(percent: number) {
    this.percent = percent;
    this.tempo.value = String(percent);
    // Not -0.0%
    const shown = (Math.round(percent * 10) / 10 || 0).toFixed(1);
    const text = `${percent > 0 && shown !== '0.0' ? '+' : ''}${shown}%`;
    const { bpm } = this.track;
    this.audio.defaultPlaybackRate = this.audio.playbackRate = 1 + percent / 100;
    this.panel.querySelector('.percent')!.textContent = text;
    this.tempo.setAttribute('aria-valuetext', text);
    const now = bpm && bpm * (1 + percent / 100);
    this.screen.querySelector('.bpm')!.textContent =
      `${now ? now.toFixed(Math.abs(percent) < 0.05 ? 0 : 1) : '---'} BPM`;
  }

  showTime(seconds: number) {
    const { seek, track } = this;
    const at = Math.min(seconds, track.seconds);
    seek.value = String(at);
    seek.setAttribute('aria-valuetext', `${clock(at)} of ${clock(track.seconds)}`);
    this.screen.querySelector('.elapsed')!.textContent = clock(at);
    this.drawWave(at / track.seconds);
  }

  showState(status: string) {
    this.panel.toggleAttribute('data-playing', this.playing);
    this.play.setAttribute('aria-label', this.playing ? 'Pause' : 'Play');
    this.sync.setAttribute('aria-pressed', String(this.synced));
    this.screen.querySelector('.status')!.textContent = status;
  }

  /** Turns the platter to where the music is */
  spin() {
    if (this.playing && !this.turning) {
      this.turn(this.audio.currentTime);
    }
  }

  private turn(seconds: number) {
    this.platter.style.rotate = `${(seconds * TURNTABLE) % 360}deg`;
  }

  /** How loud a channel is now, where 1 is 0 VU */
  levelOf(channel: number) {
    const moment = Math.floor(this.audio.currentTime * LEVELS_PER_SECOND) * 2;
    return this.playing ? voltage(this.levels[moment + channel] ?? 0) / this.reference : 0;
  }

  /** The meters and the waveform work without the sound itself, which plays on when a phone is locked */
  private async loadLevels(track: Track) {
    this.levels = new Uint8Array();
    this.measureWave();
    try {
      const response = await fetch(`${track.file}.vu`);
      const levels = new Uint8Array(await response.arrayBuffer());
      if (!response.ok || track !== this.track) {
        return;
      }
      this.levels = levels;
      // As a DJ sets the gain of each track, so that only its loudest parts reach the red
      this.reference = voltage(levels.slice().sort()[Math.floor(levels.length * 0.9)]) || 1;
      this.measureWave();
      this.showTime(Number(this.seek.value));
    } catch {
      // The track plays without them
    }
  }

  private measureWave() {
    const { canvas, levels } = this;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth / PIXEL));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight / PIXEL));
    const count = Math.floor(canvas.width / 3);
    const moments = levels.length / 2;
    const columns = Array.from({ length: count }, (_, index) => {
      const from = Math.floor((index / count) * moments);
      const to = Math.max(from + 1, Math.floor(((index + 1) / count) * moments));
      const part = levels.subarray(from * 2, to * 2);
      return part.reduce((sum, level) => sum + voltage(level), 0) / (part.length || 1);
    });
    const loudest = Math.max(...columns, 1e-6);
    this.columns = columns.map((height) => height / loudest);
    this.drawn = '';
  }

  private drawWave(part: number) {
    const { canvas, cue } = this;
    const { width, height } = canvas;
    const played = Math.round(part * width);
    const mark = Math.round((cue / this.track.seconds) * width);
    const state = `${played} ${mark}`;
    if (state === this.drawn) {
      return;
    }
    this.drawn = state;
    const context = canvas.getContext('2d')!;
    const { color, borderTopColor, outlineColor } = getComputedStyle(canvas);
    context.clearRect(0, 0, width, height);
    this.columns.forEach((column, index) => {
      const tall = Math.max(1, Math.round((column * height) / 2)) * 2;
      context.fillStyle = index * 3 < played ? color : borderTopColor;
      context.fillRect(index * 3, (height - tall) / 2, 2, tall);
    });
    if (cue > 0) {
      context.fillStyle = outlineColor;
      context.fillRect(mark, 0, 2, height);
    }
    context.fillStyle = '#fff';
    context.fillRect(Math.min(played, width - 2), 0, 2, height);
  }
}

export const jukebox = (root: HTMLElement) => {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const albums = [...root.querySelectorAll<HTMLElement>('.album')].map((element) => new Album(element));
  const tracks = albums.flatMap((album) => album.tracks);
  const records = [...root.querySelectorAll<HTMLButtonElement>('.shelf button')];
  const crossfader = find<HTMLInputElement>('.crossfader input');
  const volume = find<HTMLInputElement>('.volume input');
  const mixButton = find<HTMLButtonElement>('.mix');
  const error = find('.error');
  const needles = [...root.querySelectorAll<SVGLineElement>('.needle')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const probe = document.createElement('audio');
  const format = probe.canPlayType('audio/webm; codecs="opus"') ? 'webm' : 'mp3';
  // Phones of Apple have only their own buttons for the volume
  probe.volume = 0.5;
  const canSetVolume = probe.volume === 0.5;

  const a = new Deck(root, 'A', format);
  const b = new Deck(root, 'B', format);
  const decks = [a, b];
  const other = (deck: Deck) => (deck === a ? b : a);

  /** The side that is heard, or would be */
  const live = () => {
    if (a.playing !== b.playing) {
      return a.playing ? a : b;
    }
    return Number(crossfader.value) <= 50 ? a : b;
  };

  // --- Mixer ---

  let context: AudioContext | undefined;
  /** A mix that the MIX button started: the crossfader moves by itself */
  let mixing: { to: Deck; from: number; began: number | undefined } | undefined;

  /** The two sides are together as loud all the way */
  const gainOf = (deck: Deck) => {
    const place = (Number(crossfader.value) / 100) * (Math.PI / 2);
    return deck === a ? Math.cos(place) : Math.sin(place);
  };

  const applyVolume = () => {
    // The ear hears the square of the place as even steps
    const master = (Number(volume.value) / 100) ** 2;
    for (const deck of decks) {
      const gain = Math.max(0, Math.min(1, gainOf(deck) * master));
      if (deck.output) {
        deck.output.gain.setTargetAtTime(gain, context!.currentTime, 0.01);
      } else {
        deck.audio.volume = gain;
      }
    }
  };

  const applyKnobs = () => {
    for (const { knobs, filters } of decks) {
      knobs.forEach((knob, index) => {
        const value = Number(knob.value);
        // Down it takes the sound away, up it adds a little
        const decibels = (value / 100) * (value < 0 ? 26 : 6);
        knob.style.setProperty('--turn', `${value * 1.35}deg`);
        knob.setAttribute('aria-valuetext', `${decibels > 0 ? '+' : ''}${Math.round(decibels)} dB`);
        filters[index]?.gain.setTargetAtTime(decibels, context!.currentTime, 0.01);
      });
    }
  };

  /** Takes the sound of both sides through the Web Audio API. There is no way back. */
  const route = () => {
    if (context) {
      return;
    }
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) {
      // Otherwise the switch on the side of an iPhone would mute the music
      session.type = 'playback';
    }
    context = new AudioContext();
    for (const deck of decks) {
      const kinds = [
        ['highshelf', 4000],
        ['peaking', 1000],
        ['lowshelf', 220],
      ] as const;
      deck.filters = kinds.map(([type, frequency]) => {
        const filter = context!.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = frequency;
        filter.Q.value = 0.7;
        return filter;
      });
      deck.output = context.createGain();
      deck.output.gain.value = gainOf(deck);
      deck.audio.volume = 1;
      let node: AudioNode = context.createMediaElementSource(deck.audio);
      for (const next of [...deck.filters, deck.output, context.destination]) {
        node = node.connect(next);
      }
    }
    applyVolume();
    applyKnobs();
    context.resume();
  };

  const setCrossfader = (place: number) => {
    crossfader.value = String(place);
    applyVolume();
  };
  const placeOf = (deck: Deck) => (deck === a ? 0 : 100);

  // --- State ---

  const showState = () => {
    const on = live();
    const playing = decks.some((deck) => deck.playing);
    root.toggleAttribute('data-playing', playing);
    for (const deck of decks) {
      deck.showState(deck.playing ? 'Playing' : playing ? 'Next' : '');
      deck.sync.disabled = !canSync(deck);
    }
    mixButton.disabled = !playing || !!mixing;
    mixButton.toggleAttribute('data-on', !!mixing);
    for (const track of tracks) {
      const sides = decks.filter((deck) => deck.track === track).map(({ side }) => side);
      if (track === on.track) {
        track.button.setAttribute('aria-current', 'true');
      } else {
        track.button.removeAttribute('aria-current');
      }
      const badge = track.button.querySelector<HTMLElement>('.number')!;
      if (sides.length) {
        badge.dataset.deck = sides.join('');
      } else {
        delete badge.dataset.deck;
      }
    }
    if ('mediaSession' in navigator) {
      const { title, album } = on.track;
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: 'Monolith Resistor',
        album: album.title,
        artwork: album.cover ? [{ src: album.cover }] : [],
      });
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    }
  };

  /** The next track, on the next record after the last one of a record, and round to the first record */
  const following = (track: Track, by = 1) =>
    tracks[(tracks.indexOf(track) + by + tracks.length) % tracks.length];

  /** Puts what comes after the track of the other side on this one */
  const loadNext = (deck: Deck) => deck.load(following(other(deck).track));

  /** Puts a track on a side, and what comes after it on the other one if nothing was chosen for it */
  const load = (deck: Deck, track: Track) => {
    error.textContent = '';
    deck.load(track);
    const idle = other(deck);
    if (!idle.playing && !idle.chosen) {
      loadNext(idle);
    }
    showState();
  };

  const start = (deck: Deck) => {
    const idle = other(deck);
    if (deck.audio.error) {
      const { track } = deck;
      error.textContent = '';
      deck.load(track);
    }
    deck.chosen = false;
    if (idle.playing) {
      if (!canSetVolume) {
        route();
      }
    } else if (gainOf(deck) < 0.1) {
      // Nobody would hear it
      setCrossfader(placeOf(deck));
    }
    context?.resume();
    // Rejects if another track is chosen before this one has loaded. A file that fails gives an error event.
    return deck.audio.play().catch((reason: unknown) => reason);
  };

  // --- Beat ---

  /** The tempo at which this side is as fast as the other one, in percent */
  const matching = (deck: Deck) => {
    const lead = other(deck);
    return deck.track.bpm && lead.track.bpm
      ? ((lead.rate * lead.track.bpm) / deck.track.bpm - 1) * 100
      : undefined;
  };
  const canSync = (deck: Deck) => Math.abs(matching(deck) ?? Infinity) <= RANGE;

  const setSync = (deck: Deck, on: boolean) => {
    deck.synced = on && canSync(deck);
    if (deck.synced) {
      other(deck).synced = false;
      deck.gliding = false;
      deck.borrowed = true;
      deck.showRate(matching(deck)!);
    }
    showState();
  };

  /** Keeps the beats of a synced side on those of the other one */
  const followBeat = (deck: Deck, now: number) => {
    const lead = other(deck);
    const percent = matching(deck);
    if (percent === undefined || Math.abs(percent) > RANGE) {
      deck.synced = false;
      showState();
      return;
    }
    if (Math.abs(percent - deck.percent) > 0.001) {
      deck.showRate(percent);
    }
    const { audio, track } = deck;
    if (!deck.playing || !lead.playing || audio.seeking || lead.audio.seeking || audio.readyState < 3) {
      return;
    }
    const phase = ({ audio, track }: Deck) => ((audio.currentTime - (track.beat ?? 0)) * track.bpm!) / 60;
    const beats = phase(lead) - phase(deck);
    const late = ((beats - Math.round(beats)) * 60) / track.bpm!;
    if (Math.abs(late) > 0.05 && now - deck.aligned > 1000) {
      deck.aligned = now;
      const time = audio.currentTime + late;
      audio.currentTime = time < 0 ? time + 60 / track.bpm! : time;
      return;
    }
    // A little faster or slower than the other side until the beats meet, too little to be heard
    const rate = (1 + percent / 100) * (1 + clamp(late * 0.5, 0.01));
    if (Math.abs(rate - audio.playbackRate) > 0.0002) {
      audio.playbackRate = rate;
    }
  };

  // --- Mixing ---

  const mix = () => {
    const from = live();
    if (!from.playing || mixing) {
      return;
    }
    const to = other(from);
    setSync(to, true);
    if (!canSetVolume) {
      route();
    }
    mixing = { to, from: Number(crossfader.value), began: undefined };
    if (!to.playing) {
      start(to);
    }
    showState();
  };

  const finishMix = () => {
    const { to } = mixing!;
    const from = other(to);
    mixing = undefined;
    to.synced = false;
    to.gliding = to.borrowed;
    from.audio.pause();
    if (!from.chosen) {
      loadNext(from);
    }
    showState();
  };

  let timer = 0;
  let ticked = 0;
  const tick = () => {
    const now = performance.now();
    const seconds = Math.min((now - ticked) / 1000, 2);
    ticked = now;
    if (mixing) {
      const { to, from } = mixing;
      if (to.playing && to.audio.readyState >= 3 && to.audio.currentTime > 0) {
        mixing.began ??= now;
        const part = Math.min(1, (now - mixing.began) / 1000 / MIX_SECONDS);
        setCrossfader(from + (placeOf(to) - from) * part);
        if (part === 1) {
          finishMix();
        }
      }
    }
    for (const deck of decks) {
      if (deck.synced) {
        followBeat(deck, now);
      } else if (deck.gliding && deck.playing) {
        // One percent in a second
        const next = deck.percent - clamp(deck.percent, seconds);
        deck.showRate(next);
        if (next === 0) {
          deck.gliding = deck.borrowed = false;
        }
      }
    }
    if (!decks.some((deck) => deck.playing)) {
      clearInterval(timer);
      timer = 0;
    }
  };

  // --- Meters and platters ---

  const swing = [0, 0];
  let frame = 0;
  let before = 0;
  const animate = (now: number) => {
    // The needle of a VU meter takes 0.3 seconds to reach its place
    const share = 1 - Math.exp(-Math.min(now - before, 100) / 70);
    before = now;
    needles.forEach((needle, channel) => {
      const level = Math.hypot(...decks.map((deck) => deck.levelOf(channel) * gainOf(deck)));
      swing[channel] += (level - swing[channel]) * share;
      // 0 VU is 3 dB below the end of the scale
      const angle = -45 + 90 * Math.min(1.04, swing[channel] * 10 ** (-3 / 20));
      needle.style.transform = `rotate(${angle.toFixed(1)}deg)`;
    });
    decks.forEach((deck) => deck.spin());
    const moving = decks.some((deck) => deck.playing) || Math.max(...swing) > 0.005;
    frame = moving ? requestAnimationFrame(animate) : 0;
  };
  const startAnimation = () => {
    if (!frame && !still.matches) {
      before = performance.now();
      frame = requestAnimationFrame(animate);
    }
  };
  still.addEventListener('change', () => {
    if (still.matches) {
      cancelAnimationFrame(frame);
      frame = 0;
      needles.forEach((needle) => (needle.style.transform = ''));
    } else if (decks.some((deck) => deck.playing)) {
      startAnimation();
    }
  });

  // --- Controls ---

  const skip = (deck: Deck, by: number) => {
    const wasPlaying = deck.playing;
    // As on a CD player, the first press goes back to the beginning of the track
    const step = by < 0 && deck.audio.currentTime > 3 ? 0 : by;
    load(deck, following(deck.track, step));
    if (wasPlaying) {
      start(deck);
    } else {
      deck.chosen = other(deck).playing;
    }
  };

  const stopMixing = () => {
    if (mixing) {
      mixing = undefined;
      showState();
    }
  };

  /** A track of the list: plays it if there is silence, and otherwise puts it on the free side */
  const select = (track: Track) => {
    const on = live();
    const idle = other(on);
    if (!on.playing) {
      if (on.track !== track) {
        load(on, track);
      }
      start(on);
    } else if (on.track === track) {
      on.audio.pause();
    } else if (idle.track === track) {
      mix();
    } else {
      stopMixing();
      load(idle, track);
      idle.chosen = true;
    }
  };

  const showAlbum = (shown: Album) =>
    albums.forEach((album, index) => {
      album.element.hidden = album !== shown;
      records[index].setAttribute('aria-pressed', String(album === shown));
    });
  records.forEach((record, index) =>
    record.addEventListener('click', () => {
      showAlbum(albums[index]);
      // The play button plays the record that was chosen, unless something is already on
      if (decks.every(({ audio, chosen }) => audio.paused && audio.currentTime === 0 && !chosen)) {
        load(live(), albums[index].tracks[0]);
      }
    })
  );
  tracks.forEach((track) => track.button.addEventListener('click', () => select(track)));
  mixButton.addEventListener('click', mix);
  crossfader.addEventListener('input', () => {
    if (!canSetVolume) {
      route();
    }
    stopMixing();
    applyVolume();
    showState();
  });
  volume.addEventListener('input', applyVolume);
  find('.volume').hidden = !canSetVolume;

  for (const deck of decks) {
    const { audio, side } = deck;
    deck.play.addEventListener('click', () => (audio.paused ? start(deck) : audio.pause()));
    deck.sync.addEventListener('click', () => setSync(deck, !deck.synced));
    for (const button of root.querySelectorAll<HTMLButtonElement>(`.deck[data-side="${side}"] [data-skip]`)) {
      button.addEventListener('click', () => skip(deck, Number(button.dataset.skip)));
    }

    deck.knobs.forEach((knob) => {
      knob.addEventListener('input', () => {
        route();
        applyKnobs();
      });
      // Turned by dragging up and down. The arrow keys work as in any slider.
      const holder = knob.parentElement!;
      let held: { y: number; value: number } | undefined;
      holder.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        knob.focus({ preventScroll: true });
        holder.setPointerCapture(event.pointerId);
        held = { y: event.clientY, value: Number(knob.value) };
      });
      holder.addEventListener('pointermove', (event) => {
        if (held) {
          const value = held.value + (held.y - event.clientY) * 1.5;
          // The middle is easy to find
          knob.value = String(Math.abs(value) < 8 ? 0 : value);
          knob.dispatchEvent(new Event('input'));
        }
      });
      for (const type of ['pointerup', 'pointercancel']) {
        holder.addEventListener(type, () => (held = undefined));
      }
      holder.addEventListener('dblclick', () => {
        knob.value = '0';
        knob.dispatchEvent(new Event('input'));
      });
    });

    audio.addEventListener('play', () => {
      showState();
      startAnimation();
      if (!timer) {
        ticked = performance.now();
        timer = window.setInterval(tick, 50);
      }
    });
    audio.addEventListener('pause', () => {
      if (mixing && !audio.ended && audio.readyState > 0) {
        stopMixing();
      }
      showState();
    });
    audio.addEventListener('error', () => {
      audio.pause();
      stopMixing();
      error.textContent = 'This track could not be loaded. Check your connection and press play.';
      showState();
    });
    audio.addEventListener('ended', async () => {
      const next = other(deck);
      if (next.playing) {
        // The other side has already taken over
        mixing = undefined;
        next.synced = false;
        next.gliding = next.borrowed;
        setCrossfader(placeOf(next));
        loadNext(deck);
        showState();
        return;
      }
      if (!next.chosen) {
        loadNext(next);
      }
      // The list turns to the next record with the music, unless another one is looked at
      if (!deck.track.album.element.hidden) {
        showAlbum(next.track.album);
      }
      const reason = await start(next);
      if (reason instanceof DOMException && reason.name === 'NotAllowedError') {
        // A locked phone may let only the side play that has already been playing
        deck.load(next.track);
        start(deck);
        loadNext(next);
      } else if (!deck.playing) {
        loadNext(deck);
      }
      showState();
    });
  }
  root.addEventListener('tempo', showState);

  if ('mediaSession' in navigator) {
    const { mediaSession } = navigator;
    mediaSession.setActionHandler('play', () => start(live()));
    mediaSession.setActionHandler('pause', () => decks.forEach(({ audio }) => audio.pause()));
    mediaSession.setActionHandler('previoustrack', () => skip(live(), -1));
    mediaSession.setActionHandler('nexttrack', () => skip(live(), 1));
    mediaSession.setActionHandler('seekto', ({ seekTime }) => live().moveTo(seekTime ?? 0));
  }

  b.track = tracks[0];
  a.load(tracks[0]);
  loadNext(b);
  applyVolume();
  applyKnobs();
  showState();
};
