// The Monolith Jukebox: two decks and a mixer that play the records of src/components/Jukebox.astro.
// The music plays from ordinary audio elements, which go on when a phone is locked. It goes through
// the Web Audio API only when the compressor is used, or two tracks are mixed on a phone whose
// browser does not let a page change the volume.

type Side = 'A' | 'B';

/** How much the tempo can be changed, in percent */
const RANGE = 16;
const MIX_SECONDS = 8;
// Changing the speed of a media element can restart its audio processing in WebKit.
const PHONE_SYNC_INTERVAL = 500;
const PHONE_GLIDE_INTERVAL = 250;
const LEVELS_PER_SECOND = 20;
const PEAKS_PER_SECOND = 100;
/** How much of the track the moving waveform shows */
const ZOOM_SECONDS = 8;
/** The lowest part of the meters, in decibels under 0 VU, and the highest above it */
const METER_FLOOR = -24;
const METER_TOP = 6;
/** The waveform is drawn with large pixels, two for a column and one between them */
const PIXEL = 2;

const voltages = Array.from({ length: 256 }, (_, level) =>
  level ? 10 ** (((level / 255 - 1) * 60) / 20) : 0
);
const voltage = (level: number) => voltages[level];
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

/** One side of the controller: what it plays, and its own keys and display */
class Deck {
  readonly audio: HTMLAudioElement;
  /** Nothing when the deck is empty */
  track: Track | undefined;
  /** The listener chose the track for this side, and it has not been played yet */
  chosen = false;
  /** Follows the beat of the other side */
  synced = false;
  /** Change of the tempo in percent */
  percent = 0;
  /** Goes back to its own tempo little by little after a mix */
  gliding = false;
  /** Where the cue button takes the track, in seconds */
  cue = 0;
  /** Loudness of the left and the right channel in turn, see scripts/levels.mjs */
  levels: Uint8Array = new Uint8Array();
  /** Peaks of the bass and of the rest in turn */
  private peaks: Uint8Array = new Uint8Array();
  private loudest = 1;
  /** The level that the meters show as 0 VU */
  reference = 1;
  /** When the track was last moved to the beat of the other side */
  aligned = 0;
  rateChanged = 0;
  output: GainNode | undefined;

  readonly seek: HTMLInputElement;
  readonly tempo: HTMLInputElement;
  readonly play: HTMLButtonElement;
  readonly sync: HTMLButtonElement;
  private readonly screen: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly zoom: HTMLCanvasElement;
  private dragging = false;
  /** The moving waveform under a finger */
  private held: { x: number; time: number } | undefined;
  /** Heights of the columns of the waveform, from 0 to 1 */
  private columns: number[] = [];
  /** What the canvas shows now, so that it is drawn only when that changes */
  private drawn = '';
  private zoomDrawn = '';
  private waveColors!: { color: string; borderTopColor: string; outlineColor: string };
  private zoomColors!: typeof this.waveColors;

  constructor(
    root: HTMLElement,
    readonly side: Side
  ) {
    this.panel = root.querySelector(`.deck[data-side="${side}"]`)!;
    this.screen = this.panel.querySelector('.screen')!;
    this.zoom = root.querySelector(`.zoom[data-side="${side}"] canvas`)!;
    this.audio = this.panel.querySelector('audio')!;
    this.canvas = this.screen.querySelector('canvas')!;
    this.seek = this.screen.querySelector('.seek')!;
    this.tempo = this.panel.querySelector('.tempo input')!;
    this.play = this.panel.querySelector('.play')!;
    this.sync = this.panel.querySelector('.sync')!;
    // The pitch changes with the tempo, as on a turntable
    this.audio.preservesPitch = false;
    this.listen();
  }

  get playing() {
    return !this.audio.paused;
  }

  get length() {
    return this.track?.seconds ?? 0;
  }

  get rate() {
    return 1 + this.percent / 100;
  }

  private listen() {
    const { audio, seek, zoom } = this;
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
      if (!this.dragging && !this.held) {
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

    this.tempo.addEventListener('input', () => this.setTempo(Number(this.tempo.value)));
    this.panel.querySelector('.percent')!.addEventListener('click', () => this.setTempo(0));

    // The moving waveform is pulled by hand, as a record is
    const secondsPerPixel = () => (ZOOM_SECONDS * this.rate) / zoom.clientWidth;
    zoom.addEventListener('pointerdown', (event) => {
      zoom.setPointerCapture(event.pointerId);
      this.held = { x: event.clientX, time: audio.currentTime };
    });
    zoom.addEventListener('pointermove', (event) => {
      if (this.held) {
        const time = this.held.time - (event.clientX - this.held.x) * secondsPerPixel();
        this.held = { x: event.clientX, time: Math.max(0, Math.min(time, this.length - 1)) };
        this.showTime(this.held.time);
      }
    });
    zoom.addEventListener('pointerup', () => {
      const time = this.held?.time;
      this.held = undefined;
      if (time !== undefined && time !== audio.currentTime) {
        this.moveTo(time);
      }
    });
    zoom.addEventListener('pointercancel', () => {
      this.held = undefined;
      this.showTime(audio.currentTime);
    });

    const observer = new ResizeObserver(() => {
      this.measureWave();
      this.showTime(audio.currentTime);
    });
    observer.observe(this.canvas);
    observer.observe(zoom);
  }

  /** Leaves the deck empty */
  eject() {
    this.track = undefined;
    this.reset();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.screen.querySelector('.song')!.textContent = 'Empty';
    this.screen.querySelector('.from')!.textContent = '';
    this.screen.querySelector('.total')!.textContent = clock(0);
    this.measureWave();
    this.showRate(0);
    this.showTime(0);
  }

  private reset() {
    this.cue = 0;
    this.chosen = false;
    this.synced = false;
    this.gliding = false;
    this.aligned = 0;
    this.rateChanged = 0;
    this.levels = new Uint8Array();
    this.peaks = new Uint8Array();
  }

  /** Puts a track on the deck without playing it */
  load(track: Track) {
    this.track = track;
    this.reset();
    // Loading the page itself must not fetch music; a chosen standby deck can prebuffer.
    this.audio.preload = 'none';
    this.audio.src = `${track.file}.mp3`;
    this.seek.max = String(track.seconds);
    this.screen.querySelector('.song')!.textContent = track.title;
    this.screen.querySelector('.from')!.textContent = track.album.title;
    this.screen.querySelector('.total')!.textContent = clock(track.seconds);
    this.showRate(0);
    this.loadLevels(track);
    this.showTime(0);
  }

  moveTo(seconds: number) {
    this.audio.currentTime = seconds;
    this.showTime(seconds);
  }

  /** The listener sets the tempo, so it no longer follows the other side */
  private setTempo(percent: number) {
    this.synced = false;
    this.gliding = false;
    this.showRate(percent);
    this.showTime(this.audio.currentTime);
    this.panel.dispatchEvent(new Event('tempo', { bubbles: true }));
  }

  showRate(percent: number) {
    this.percent = percent;
    this.tempo.value = String(percent);
    // Not -0.0%
    const shown = (Math.round(percent * 10) / 10 || 0).toFixed(1);
    const text = `${percent > 0 && shown !== '0.0' ? '+' : ''}${shown}%`;
    this.panel.querySelector('.percent')!.textContent = text;
    this.tempo.setAttribute('aria-valuetext', text);
    const bpm = this.track?.bpm;
    const rate = 1 + percent / 100;
    if (this.audio.defaultPlaybackRate !== rate) this.audio.defaultPlaybackRate = rate;
    if (this.audio.playbackRate !== rate) this.audio.playbackRate = rate;
    this.rateChanged = performance.now();
    const now = bpm && bpm * (1 + percent / 100);
    this.screen.querySelector('.bpm')!.textContent =
      `${now ? now.toFixed(Math.abs(percent) < 0.05 ? 0 : 1) : '---'} BPM`;
  }

  showTime(seconds: number) {
    const { seek, length } = this;
    const at = Math.min(seconds, length);
    seek.value = String(at);
    seek.setAttribute('aria-valuetext', `${clock(at)} of ${clock(length)}`);
    this.screen.querySelector('.elapsed')!.textContent = clock(at);
    this.drawWave(length ? at / length : 0);
    this.drawZoom(seconds);
  }

  showState(status: string) {
    this.panel.toggleAttribute('data-playing', this.playing);
    this.play.setAttribute('aria-label', this.playing ? 'Pause' : 'Play');
    this.panel.toggleAttribute('data-empty', !this.track);
    for (const control of this.panel.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
      'button, input'
    )) {
      control.disabled = !this.track;
    }
    this.sync.setAttribute('aria-pressed', String(this.synced));
    this.screen.querySelector('.status')!.textContent = status;
  }

  /** Moves the waveform to where the music is */
  follow() {
    if (this.playing && !this.held) {
      this.drawZoom(this.audio.currentTime);
    }
  }

  /** How loud a channel is now, where 1 is 0 VU */
  levelOf(channel: number) {
    const moment = Math.floor(this.audio.currentTime * LEVELS_PER_SECOND) * 2;
    return this.playing ? voltage(this.levels[moment + channel] ?? 0) / this.reference : 0;
  }

  /** The meters and the waveform work without the sound itself, which plays on when a phone is locked */
  private async loadLevels(track: Track) {
    this.measureWave();
    try {
      const [levels, peaks] = await Promise.all(
        ['vu', 'wave'].map(async (kind) => {
          const response = await fetch(`${track.file}.${kind}`);
          return response.ok ? new Uint8Array(await response.arrayBuffer()) : new Uint8Array();
        })
      );
      if (track !== this.track) {
        return;
      }
      this.levels = levels;
      this.peaks = peaks;
      this.loudest = voltage(peaks.slice().sort()[Math.floor(peaks.length * 0.995)] ?? 0) || 1;
      // As a DJ sets the gain of each track, so that only its loudest parts reach the red
      this.reference = voltage(levels.slice().sort()[Math.floor(levels.length * 0.9)]) || 1;
      this.measureWave();
      this.showTime(this.audio.currentTime);
    } catch {
      // The track plays without them
    }
  }

  private measureWave() {
    const { canvas, levels } = this;
    const colors = (element: HTMLCanvasElement) => {
      const { color, borderTopColor, outlineColor } = getComputedStyle(element);
      return { color, borderTopColor, outlineColor };
    };
    this.waveColors = colors(canvas);
    this.zoomColors = colors(this.zoom);
    for (const each of [canvas, this.zoom]) {
      each.width = Math.max(1, Math.round(each.clientWidth / PIXEL));
      each.height = Math.max(1, Math.round(each.clientHeight / PIXEL));
    }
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
    this.zoomDrawn = '';
  }

  private drawWave(part: number) {
    const { canvas, cue } = this;
    const { width, height } = canvas;
    const played = Math.round(part * width);
    const mark = Math.round((cue / (this.length || 1)) * width);
    const state = `${played} ${mark}`;
    if (state === this.drawn) {
      return;
    }
    this.drawn = state;
    const context = canvas.getContext('2d')!;
    const { color, borderTopColor, outlineColor } = this.waveColors;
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

  /** The seconds around the playhead, which is in the middle, with a line on every beat */
  private drawZoom(seconds: number) {
    const { zoom, peaks, loudest, cue, track } = this;
    const { width, height } = zoom;
    const context = zoom.getContext('2d')!;
    if (!track) {
      context.clearRect(0, 0, width, height);
      return;
    }
    const { color, borderTopColor, outlineColor } = this.zoomColors;
    // Seconds of the listener and not of the track, so that the beats of two synced tracks are as far apart
    const step = (ZOOM_SECONDS * this.rate) / width;
    const middle = Math.floor(width / 2);
    // The columns stay on the same places of the track, or their heights would flicker
    const first = Math.round(seconds / step) - middle;
    const state = `${first} ${step} ${cue}`;
    if (state === this.zoomDrawn) return;
    this.zoomDrawn = state;
    context.clearRect(0, 0, width, height);

    const bars = (band: number, colour: string) => {
      context.fillStyle = colour;
      for (let x = 0; x < width; x++) {
        const from = Math.floor((first + x) * step * PEAKS_PER_SECOND);
        const to = Math.max(from + 1, Math.floor((first + x + 1) * step * PEAKS_PER_SECOND));
        let level = 0;
        for (let at = Math.max(0, from); at < to; at++) {
          level = Math.max(level, peaks[at * 2 + band] ?? 0);
        }
        const tall = Math.round((Math.min(1, voltage(level) / loudest) * (height - 6)) / 2) * 2;
        context.fillRect(x, (height - tall) / 2, 1, tall);
      }
    };
    bars(1, borderTopColor);
    bars(0, color);

    if (track.bpm && track.beat !== undefined) {
      const beat = 60 / track.bpm;
      context.fillStyle = '#fff';
      const last = Math.min((first + width) * step, track.seconds);
      for (
        let n = Math.max(0, Math.ceil((first * step - track.beat) / beat));
        track.beat + n * beat < last;
        n++
      ) {
        const x = Math.round((track.beat + n * beat) / step) - first;
        context.globalAlpha = 0.45;
        context.fillRect(x, 0, 1, height);
        context.globalAlpha = 1;
        context.fillRect(x - 1, 0, 3, 3);
        context.fillRect(x - 1, height - 3, 3, 3);
      }
    }
    if (cue > 0) {
      context.fillStyle = outlineColor;
      context.fillRect(Math.round(cue / step) - first, 0, 2, height);
    }
    context.fillStyle = '#ff3b30';
    context.fillRect(middle, 0, 1, height);
  }
}

export const jukebox = (root: HTMLElement) => {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const albums = [...root.querySelectorAll<HTMLElement>('.album')].map((element) => new Album(element));
  const tracks = albums.flatMap((album) => album.tracks);
  const records = [...root.querySelectorAll<HTMLButtonElement>('.shelf button')];
  const crossfader = find<HTMLInputElement>('.crossfader input');
  const volume = find<HTMLInputElement>('.volume input');
  const comp = find<HTMLInputElement>('.knob input');
  const mixButton = find<HTMLButtonElement>('.mix');
  const error = find('.error');
  const meters = [...root.querySelectorAll<HTMLElement>('.meter')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const probe = document.createElement('audio');
  // Phones of Apple have only their own buttons for the volume
  probe.volume = 0.5;
  const canSetVolume = probe.volume === 0.5;

  const a = new Deck(root, 'A');
  const b = new Deck(root, 'B');
  const decks = [a, b];
  const other = (deck: Deck) => (deck === a ? b : a);

  /** The side that is heard, or would be. It is never empty. */
  const live = () => {
    if (a.playing !== b.playing) {
      return a.playing ? a : b;
    }
    const side = Number(crossfader.value) <= 50 ? a : b;
    return side.track ? side : other(side);
  };

  // --- Mixer ---

  /** The sound of both sides after the crossfader, once it goes through the Web Audio API */
  let master: { compressor: DynamicsCompressorNode; makeup: GainNode; volume: GainNode } | undefined;
  let context: AudioContext | undefined;
  /** A mix that the MIX button started: the crossfader moves by itself */
  let mixing:
    | {
        to: Deck;
        from: number;
        began: number | undefined;
        /** Time on the audio clock when the automatic fader starts */
        audioStart?: number;
        /** The standby deck has been positioned on the beat while muted */
        aligned: boolean;
      }
    | undefined;

  /** The two sides are together as loud all the way */
  const gainOf = (deck: Deck, value = Number(crossfader.value)) => {
    const place = (value / 100) * (Math.PI / 2);
    return deck === a ? Math.cos(place) : Math.sin(place);
  };

  const applyVolume = () => {
    // The ear hears the square of the place as even steps
    const loudness = (Number(volume.value) / 100) ** 2;
    for (const deck of decks) {
      const gain = Math.max(0, Math.min(1, gainOf(deck)));
      if (deck.output) {
        // The audio thread owns an automatic fade. The volume knob still works during it.
        if (mixing?.audioStart === undefined)
          deck.output.gain.setTargetAtTime(gain, context!.currentTime, 0.01);
      } else {
        deck.audio.volume = gain * loudness;
      }
    }
    master?.volume.gain.setTargetAtTime(loudness, context!.currentTime, 0.01);
  };

  /** From nothing at 0 to a hard squeeze at 100. The peaks of our tracks stay under 0 dB all the way. */
  const applyCompressor = () => {
    const amount = Number(comp.value) / 100;
    comp.style.setProperty('--turn', `${amount * 270 - 135}deg`);
    comp.setAttribute('aria-valuetext', amount ? `${Math.round(amount * 100)}%` : 'Off');
    if (master && context) {
      const now = context.currentTime;
      master.compressor.threshold.setTargetAtTime(-24 * amount, now, 0.01);
      master.compressor.ratio.setTargetAtTime(1 + 7 * amount, now, 0.01);
      master.makeup.gain.setTargetAtTime(10 ** ((4 * amount ** 2) / 20), now, 0.01);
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
    context = new AudioContext({ latencyHint: 'playback' });
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = 0;
    compressor.ratio.value = 1;
    compressor.knee.value = 6;
    compressor.attack.value = 0.001;
    compressor.release.value = 0.08;
    master = { compressor, makeup: context.createGain(), volume: context.createGain() };
    compressor.connect(master.makeup).connect(master.volume).connect(context.destination);
    for (const deck of decks) {
      deck.output = context.createGain();
      deck.output.gain.value = gainOf(deck);
      deck.audio.volume = 1;
      context.createMediaElementSource(deck.audio).connect(deck.output).connect(compressor);
    }
    applyVolume();
    applyCompressor();
    void context.resume().catch(() => {});
  };

  const setCrossfader = (place: number) => {
    crossfader.value = String(place);
    applyVolume();
  };
  const placeOf = (deck: Deck) => (deck === a ? 0 : 100);

  /** The automatic fader follows the audio clock, independent of layout and animation. */
  const beginFade = (now: number) => {
    const fade = mixing!;
    fade.began = now;
    if (!context || !master) return;
    const start = context.currentTime;
    fade.audioStart = start;
    for (const deck of decks) {
      const gain = deck.output!.gain;
      gain.cancelScheduledValues(start);
      const curve = Float32Array.from({ length: 129 }, (_, index) =>
        gainOf(deck, fade.from + ((placeOf(fade.to) - fade.from) * index) / 128)
      );
      gain.setValueCurveAtTime(curve, start, MIX_SECONDS);
    }
  };

  const fadePart = (now: number) => {
    if (!mixing || mixing.began === undefined) return 0;
    const elapsed =
      mixing.audioStart === undefined
        ? (now - mixing.began) / 1000
        : context!.currentTime - mixing.audioStart;
    return Math.max(0, Math.min(1, elapsed / MIX_SECONDS));
  };

  /** Move only the display when the gains are scheduled on the audio thread. */
  const showFade = (now: number) => {
    if (!mixing || mixing.began === undefined) return;
    const value = mixing.from + (placeOf(mixing.to) - mixing.from) * fadePart(now);
    const shown = String(Math.round(value));
    if (crossfader.value !== shown) crossfader.value = shown;
    if (mixing.audioStart === undefined) applyVolume();
  };

  /** Remove a scheduled curve before a manual change, stop or track replacement. */
  const cancelFade = () => {
    if (mixing?.audioStart !== undefined && context) {
      const now = context.currentTime;
      for (const deck of decks) {
        const gain = deck.output!.gain;
        // cancelAndHoldAtTime also truncates a curve already in progress.
        if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(now);
        else {
          gain.cancelScheduledValues(mixing.audioStart!);
          gain.setValueAtTime(gainOf(deck), now);
        }
      }
    }
  };

  // --- State ---

  const showState = () => {
    const on = live();
    const playing = decks.some((deck) => deck.playing);
    root.toggleAttribute('data-playing', playing);
    for (const deck of decks) {
      deck.showState(deck.playing ? 'Playing' : deck.chosen && playing ? 'Next' : '');
      deck.sync.disabled = !canSync(deck);
    }
    mixButton.disabled = !playing || !!mixing || !other(on).track;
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
      const { title, album } = on.track!;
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

  const load = (deck: Deck, track: Track) => {
    error.textContent = '';
    deck.load(track);
    showState();
  };

  const start = (deck: Deck) => {
    const idle = other(deck);
    if (deck.audio.error && deck.track) {
      load(deck, deck.track);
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
    if (context && context.state !== 'running') void context.resume().catch(() => {});
    // Rejects if another track is chosen before this one has loaded. A file that fails gives an error event.
    return deck.audio.play().catch((reason: unknown) => reason);
  };

  // --- Beat ---

  /** The tempo at which this side is as fast as the other one, in percent */
  const matching = (deck: Deck) => {
    const lead = other(deck);
    const own = deck.track?.bpm;
    const wanted = lead.track?.bpm;
    return own && wanted ? ((lead.rate * wanted) / own - 1) * 100 : undefined;
  };
  const canSync = (deck: Deck) => Math.abs(matching(deck) ?? Infinity) <= RANGE;

  const setSync = (deck: Deck, on: boolean) => {
    deck.synced = on && canSync(deck);
    if (deck.synced) {
      other(deck).synced = false;
      deck.gliding = false;
      deck.showRate(matching(deck)!);
    }
    showState();
  };

  /** Keeps the beats of a synced side on those of the other one */
  const followBeat = (deck: Deck, now: number) => {
    const lead = other(deck);
    const percent = matching(deck);
    if (percent === undefined || Math.abs(percent) > RANGE) {
      setSync(deck, false);
      return;
    }
    if (Math.abs(percent - deck.percent) > 0.001) {
      deck.showRate(percent);
    }
    const { audio } = deck;
    const length = 60 / deck.track!.bpm!;
    if (!deck.playing || !lead.playing || audio.seeking || lead.audio.seeking || audio.readyState < 3) {
      return;
    }
    const phase = ({ audio, track }: Deck) =>
      ((audio.currentTime - (track?.beat ?? 0)) * (track?.bpm ?? 0)) / 60;
    const beats = phase(lead) - phase(deck);
    const late = (beats - Math.round(beats)) * length;
    // A hard seek during an audible mix flushes the decoder. On phones, align once
    // while the standby deck is muted and correct larger drift only with small rate changes.
    if (!canSetVolume && now - deck.rateChanged < PHONE_SYNC_INTERVAL) return;
    if (Math.abs(late) > 0.06 && now - deck.aligned > 1000 && (canSetVolume || !mixing)) {
      deck.aligned = now;
      const time = audio.currentTime + late;
      audio.currentTime = time < 0 ? time + length : time;
      return;
    }
    // A little faster or slower than the other side until the beats meet
    const correction = !canSetVolume && Math.abs(late) < 0.025 ? 0 : clamp(late, 0.03);
    const rate = (1 + percent / 100) * (1 + correction);
    if (Math.abs(rate - audio.playbackRate) > (canSetVolume ? 0.0002 : 0.004)) {
      audio.playbackRate = rate;
      deck.rateChanged = now;
    }
  };

  // --- Mixing ---

  const mix = () => {
    const from = live();
    const to = other(from);
    if (!from.playing || !to.track || mixing) {
      return;
    }
    setSync(to, true);
    if (!canSetVolume) {
      route();
    }
    const fade = { to, from: Number(crossfader.value), began: undefined, aligned: false };
    mixing = fade;
    if (!to.playing) {
      void start(to).then((reason) => {
        if (reason && mixing === fade) stopMixing();
      });
    }
    showState();
  };

  const finishMix = () => {
    const { to } = mixing!;
    const from = other(to);
    cancelFade();
    mixing = undefined;
    setCrossfader(placeOf(to));
    to.synced = false;
    // Return from the actual corrected rate, including the last phase correction.
    to.showRate((to.audio.playbackRate - 1) * 100);
    to.gliding = to.percent !== 0;
    from.audio.pause();
    from.eject();
    showState();
  };

  let timer = 0;
  let ticked = 0;
  const tick = () => {
    const now = performance.now();
    const seconds = Math.min((now - ticked) / 1000, 2);
    ticked = now;
    if (mixing) {
      const { to } = mixing;
      const lead = other(to);
      const ready =
        to.playing &&
        to.audio.readyState >= 3 &&
        !to.audio.seeking &&
        !lead.audio.seeking &&
        to.audio.currentTime > 0 &&
        (!context || context.state === 'running');
      if (mixing.began === undefined && ready) {
        // On a phone make the one initial seek before revealing the new deck.
        if (!canSetVolume && to.synced && !mixing.aligned && gainOf(to) < 0.02) {
          mixing.aligned = true;
          const beat = 60 / to.track!.bpm!;
          const phase =
            ((lead.audio.currentTime - (lead.track?.beat ?? 0)) * lead.track!.bpm! -
              (to.audio.currentTime - (to.track?.beat ?? 0)) * to.track!.bpm!) /
            60;
          const late = (phase - Math.round(phase)) * beat;
          if (Math.abs(late) > 0.025) {
            const time = to.audio.currentTime + late;
            to.audio.currentTime = time < 0 ? time + beat : time;
          }
        } else {
          beginFade(now);
        }
      }
      if (mixing.began !== undefined) {
        // The fallback updates gain here too, so background playback can still complete.
        showFade(now);
        if (fadePart(now) === 1) finishMix();
      }
    }
    for (const deck of decks) {
      if (deck.synced) {
        followBeat(deck, now);
      } else if (deck.gliding && deck.playing) {
        if (!canSetVolume && now - deck.rateChanged < PHONE_GLIDE_INTERVAL) continue;
        // One percent in a second. Avoid tiny rate writes on the phone.
        const elapsed = canSetVolume ? seconds : Math.min(2, (now - deck.rateChanged) / 1000);
        const next = deck.percent - clamp(deck.percent, elapsed);
        deck.showRate(next);
        if (next === 0) {
          deck.gliding = false;
        }
      }
    }
    if (!decks.some((deck) => deck.playing)) {
      clearInterval(timer);
      timer = 0;
    }
  };

  // --- Meters and waveforms ---

  /** What the lamps show, in decibels over 0 VU, and the highest of the last moments */
  const lamps = meters.map(() => ({ level: METER_FLOOR, peak: METER_FLOOR, since: 0 }));
  const partOf = (decibels: number) =>
    Math.max(0, Math.min(1, (Math.round(decibels) - METER_FLOOR) / (METER_TOP - METER_FLOOR)));
  let frame = 0;
  let before = 0;
  const animate = (now: number) => {
    const seconds = Math.min(now - before, 100) / 1000;
    before = now;
    if (mixing?.audioStart !== undefined) showFade(now);
    meters.forEach((meter, channel) => {
      const lamp = lamps[channel];
      const loudness = Math.hypot(...decks.map((deck) => deck.levelOf(channel) * gainOf(deck)));
      const level = Math.max(METER_FLOOR, 20 * Math.log10(loudness || 1e-9));
      // Up at once, and down 30 decibels in a second. The highest lamp stays for a second.
      lamp.level = Math.max(level, lamp.level - 30 * seconds);
      if (lamp.level >= lamp.peak || now - lamp.since > 1000) {
        lamp.peak = Math.max(lamp.level, lamp.peak - 30 * seconds);
        if (lamp.level >= lamp.peak) {
          lamp.since = now;
        }
      }
      const levelText = String(partOf(lamp.level));
      const peakText = String(partOf(lamp.peak));
      if (meter.style.getPropertyValue('--level') !== levelText)
        meter.style.setProperty('--level', levelText);
      if (meter.style.getPropertyValue('--peak') !== peakText) meter.style.setProperty('--peak', peakText);
    });
    decks.forEach((deck) => deck.follow());
    const moving = decks.some((deck) => deck.playing) || lamps.some(({ peak }) => peak > METER_FLOOR);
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
      meters.forEach((meter) => meter.removeAttribute('style'));
    } else if (decks.some((deck) => deck.playing)) {
      startAnimation();
    }
  });

  // --- Controls ---

  const skip = (deck: Deck, by: number) => {
    if (!deck.track) {
      return;
    }
    stopMixing();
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
      cancelFade();
      mixing.to.synced = false;
      mixing = undefined;
      applyVolume();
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
      // The next deck has been explicitly selected. Let it buffer before MIX.
      idle.audio.preload = 'auto';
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

  comp.addEventListener('input', () => {
    route();
    applyCompressor();
  });
  // Turned by dragging up and down. The arrow keys work as in any slider.
  const knob = comp.parentElement!;
  let turning: { y: number; value: number } | undefined;
  const turnTo = (value: number) => {
    comp.value = String(value);
    comp.dispatchEvent(new Event('input'));
  };
  knob.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    comp.focus({ preventScroll: true });
    knob.setPointerCapture(event.pointerId);
    turning = { y: event.clientY, value: Number(comp.value) };
  });
  knob.addEventListener('pointermove', (event) => {
    if (turning) {
      turnTo(turning.value + (turning.y - event.clientY));
    }
  });
  for (const type of ['pointerup', 'pointercancel']) {
    knob.addEventListener(type, () => (turning = undefined));
  }
  knob.addEventListener('dblclick', () => turnTo(0));
  find('.volume').hidden = !canSetVolume;

  for (const deck of decks) {
    const { audio, side } = deck;
    deck.play.addEventListener('click', () => (audio.paused ? start(deck) : audio.pause()));
    deck.sync.addEventListener('click', () => setSync(deck, !deck.synced));
    for (const button of root.querySelectorAll<HTMLButtonElement>(`.deck[data-side="${side}"] [data-skip]`)) {
      button.addEventListener('click', () => skip(deck, Number(button.dataset.skip)));
    }

    audio.addEventListener('play', () => {
      showState();
      startAnimation();
      if (!timer) {
        ticked = performance.now();
        timer = window.setInterval(tick, 50);
      }
    });
    audio.addEventListener('waiting', () => {
      // If the incoming deck stalls during a fade, return to the still-playing deck.
      if (
        !canSetVolume &&
        mixing?.to === deck &&
        mixing.began !== undefined &&
        !audio.seeking &&
        other(deck).playing
      ) {
        stopMixing();
        setCrossfader(placeOf(other(deck)));
        audio.pause();
        deck.chosen = true;
        showState();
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
        cancelFade();
        mixing = undefined;
        next.synced = false;
        next.gliding = next.percent !== 0;
        setCrossfader(placeOf(next));
        deck.eject();
        showState();
        return;
      }
      const { track } = deck;
      if (!track) {
        return;
      }
      if (!next.chosen) {
        next.load(following(track));
      }
      // The list turns to the next record with the music, unless another one is looked at
      if (!track.album.element.hidden) {
        showAlbum(next.track!.album);
      }
      const reason = await start(next);
      if (reason instanceof DOMException && reason.name === 'NotAllowedError') {
        // A locked phone may let only the side play that has already been playing
        deck.load(next.track!);
        next.eject();
        start(deck);
      } else if (!deck.playing) {
        deck.eject();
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

  b.eject();
  a.load(tracks[0]);
  applyVolume();
  applyCompressor();
  showState();
};
