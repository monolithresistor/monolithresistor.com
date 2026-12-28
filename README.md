# monolithresistor.com

The website of Monolith Resistor, built with [Astro](https://astro.build) and hosted on GitHub Pages.

## Editing content

Every page is a Markdown file in `src/content/pages`. Changes go live when they are merged to `master`.

- **Front page:** `index.md`. The text is below the second `---`. The settings above it hold the title and the large image.
- **Albums:** `albums.md`. Add new ones to `albums`, and their music as told in [Jukebox](#jukebox).
- **Videos:** `videos.md`. Add new ones to `players`.
- **Gallery:** `gallery.md`. Put the photo in the `gallery` folder and add it to `gallery` in the file.
- **New page:** add a file. For example, `gigs.md` becomes `/gigs/`.

A page can have these settings. Only `title` is required.

```yaml
---
title: Gigs
description: Shown by search engines and in shared links
menu: # adds the page to the menu
  label: Gigs
  order: 6 # the smallest number comes first
color: '#4d0a10' # background of the menu, dark enough for white text
hero: # large image at the top, instead of the title
  image: ./gigs.jpg # next to the Markdown file
  alt: What the image shows
  faces: [0.16, 0.5, 0.82] # where the faces are from left (0) to right (1): a phone shows them in turn
  player: true # adds the player of our tracks below the image
albums: # records of the jukebox, shown after the text
  - title: Exit Autumn
    type: Album
    year: 2011
    cover: ./albums/exit-autumn.jpg # square; without it the sleeve shows the title
    folder: exit-autumn # where the tracks are in public/music
    tracks:
      - title: Electrostatic
        length: '3:48'
        bpm: 131.97 # tempo, as exact as possible for mixing; can be left out
        beat: 0.386 # seconds to the first beat; can be left out
players: # videos shown after the text
  - title: A video
    youtube: D946A6pNFP4 # the part after "v=" in the video's address
gallery: # photos shown after the text
  - image: ./gallery/stage.jpg
    alt: What the photo shows
    large: true # takes four times the space; leave out for a small one
hidden: true # asks search engines not to list the page
---
```

In the text, a line with only `---` draws a line across the page. Leave an empty line above it, or the text above becomes a heading.

A mistake in the settings stops the build with a message that names the file and the setting.

## Look

The site is black and white, except for the menu, which has its own dark colour on every page. The front page image is shown in black and white. Photos in the gallery are faded, turn into EGA graphics (`src/scripts/ega.ts`) under the mouse and open in their original colours, so add them as they are. Page titles are drawn as ANSI graphics (`src/components/AnsiTitle.astro`) in the colour of the page, or shown as text if they have letters that are not in the font, such as ä. The font is Acidscape1, made for TheDraw and copied from the [Text to ASCII Art Generator](https://patorjk.com/software/taag/). Colours, fonts and sizes are in `src/styles/global.css`, and the bad television signal and ASCII graphics on the front page image in `src/scripts/bad-signal.ts`.

## Hosting

GitHub Pages serves the site. It allows 1 GB of files and about 100 GB of traffic a month.

- **The site:** `.github/workflows/deploy.yml` builds `master` and publishes it at https://monolithresistor.com. In the settings of this repository, under **Pages**, the source is GitHub Actions and the custom domain `monolithresistor.com`, to which GitHub redirects `www`.
- **Previews:** `.github/workflows/preview.yml` builds each pull request and pushes it to `pr-<number>` in the repository [previews.monolithresistor.com](https://github.com/monolithresistor/previews.monolithresistor.com), whose own Pages publishes the branch `main` at `https://previews.monolithresistor.com/pr-<number>/`. The preview is removed when the pull request is closed. The secret `PREVIEW_PUBLISH_TOKEN` is a token that may write the contents of that repository.
- **Music in the previews:** a preview with its own copy of the records would take half of the space, so `public/music` goes to a `music` folder that all previews share. Link to it as `/music/`. Links to everything else start with `import.meta.env.BASE_URL`, as a preview is not at the root of its address. Links in Markdown files are changed by the build.

## Development

Use the Node version in `.node-version` (`fnm use`).

| Command             | What it does                                                |
| ------------------- | ----------------------------------------------------------- |
| `npm install`       | Installs packages and the pre-commit hook                   |
| `npm run dev`       | Starts the site at http://localhost:4321                    |
| `npm run build`     | Builds the site to `dist`                                   |
| `npm test`          | Tests the built site. Set `BASE_URL` to test the live site. |
| `npm run lint`      | ESLint                                                      |
| `npm run typecheck` | Checks types and content                                    |
| `npm run format`    | Formats the code                                            |

## Jukebox

The albums page has the Monolith Jukebox (`src/components/Jukebox.astro`), which looks like the controller of a DJ and plays our records. It has two decks and a mixer (`src/scripts/jukebox.ts`). A track that is chosen from the list plays at once if there is silence, and otherwise goes to the free deck. If nothing is chosen, that deck stays empty until the track ends, and then gets the next track, or after the last one of a record the first one of the next record. A second click on the track or the `Mix` button mixes it in: the tempo and the beats are matched and the crossfader moves over. All of this can be done by hand too, with the `Cue` and `Sync` buttons, the tempo faders and the crossfader. At the top the waveforms of both decks move one under the other with a line on every beat, and can be pulled to move a little. The tracks of an album are in `public/music/<folder>`, named by their number. `01.mp3` is the music, in one format that every browser plays, as a site on GitHub Pages may be 1 GB at most. `01.vu` holds the loudness of both channels 20 times a second, and `01.wave` that of the bass and the rest 100 times a second. The VU meters and the waveforms are drawn from them, so the music itself does not go through the Web Audio API, which can stop it when a phone is locked. That API is used only after the `Comp` knob, the compressor of both decks, has been turned, and on iPhones when two tracks are mixed, because there a page cannot change the volume otherwise. The build stops if one is missing. During a mix that goes through Web Audio, the eight-second crossfade is scheduled on the audio clock. On phones where media volume cannot be set directly, the standby deck is aligned before fading in, and drift is corrected with infrequent rate changes. The standby audio is preloaded after its track is chosen.

Make the level files from the 16-bit WAV file with [FFmpeg](https://ffmpeg.org):

```sh
ffmpeg -i 01.wav -map_metadata -1 -c:a libmp3lame -q:a 3 01.mp3
node scripts/levels.mjs 01.wav 01
```

## Player

The front page has a player that plays our tracks in the browser with drum machines and synthesizers. A menu chooses the track. The drums can be switched off one by one, and every instrument has its own knobs.

- **Tracks:** each track is one file in `src/data`, such as `src/data/europa.json`. It lists the machines of the track, and for every bar the drum hits, the notes or chords of each instrument, and how far its filter is open. The notes were worked out from the multitrack recordings by a program, so some of them can differ from the original.
- **Samples:** `public/<track>` has one sample of each drum, cut from the drum track. A sampler plays a loop from there too: the piano of Europa is eight bars of the piano track. A drum machine can have more kits, each in a folder of its own, such as `public/trustmeiamdoctor/tr808`. Every track has the kits of a TR-909, a TR-808, a TR-606 and a TR-707. The first kit in the track file is the one that is on at first, and its samples are in `public/<track>` itself: Bring Here starts with the TR-707. The maracas of the TR-808 play the shaker, and the snare or a tom of the TR-606 the sounds that it does not have. The TR-707 has a short open hat for the shaker, and its high tom tuned down for the middle one. Last Barrel starts with the TR-707 as well, and has the shaker, the congas and the bongos of a TR-727, cut from its drum track and the same in every kit. Its sampler has two loops of one bar in one file, and the track file says which bars play which. The kits of Trust Me I Am Doctor are single hits of a TR-909 and a TR-808, and its patterns were worked out from the drum track.
- **Sound:** `src/scripts/player.ts` builds the machines with the Web Audio API of the browser. It has eleven kinds of instrument: `tb303`, `bass`, `lead`, `strings`, `organ`, `sampler`, `vox`, a sampler for speech, `arp`, which plays the notes of a chord one after another, `guitar`, a sampler for a loop that comes in and rings out as its knobs say, `sid`, the sound chip of the Commodore 64, which plays the notes of a chord one at a time so fast that they are heard as a chord, and `piano`, a synthesizer whose notes are struck and fade. Each machine in a track file names its kind, and sets its loudness, its filter and where its knobs are at first. Some kinds have a switch between sounds, such as the sawtooth and square wave of the TB-303. Every track plays through the same master bus, which has a compressor, a tape saturation and the noise reduction of a cassette deck that the listener can switch on.
- **Mixer:** every machine plays through a channel of its own before the master bus, and has the knobs of the channel in its panel, smaller than those of its sound: volume, a compressor, bass, middle and treble, and a pan. This is the only compressor with a knob: a sampler also presses its loop, as hard as its track file says. Beside them is a level meter of ten lamps. The drum machine has a volume for each of its sounds instead. The mixer is the bottom of the panel, in black on white. The mixers are hidden until the `Mixer` switch beside those of the master bus is pressed, and the browser remembers it. With the knobs where they are at first, a track sounds as it does without the mixer.
- **Looks:** `src/components/Machine.astro` draws the panels from the track files.

### TB-303

Each `tb303` track has one continuous AudioWorklet voice. Its oscillator, diode ladder, envelopes and amplifier feed the distortion, optional bitcrusher, delay and mixer. If the browser cannot load the worklet, the original Web Audio voice plays instead. Decay, Accent and Tuning control the worklet only.

The middle of the cutoff dial follows the recorded sweep. The lowest bass presets start at 440 Hz so the filter can move down as well as up. Sweeps that exceed the model's range are scaled on that side of the dial. A note lasts 55% of a step unless the following step slides into its note, including across a bar line. Tempo changes take effect after the last scheduled step.

The Drive knob of a `tb303` is a distortion after the ProCo RAT (`src/scripts/rat.ts`), also when the original voice plays. It lifts the high notes before two diodes cut the peaks off, and a filter closes as the knob is turned up. At zero the sound is clean. The loudness stays about the same along the whole knob, with a curve of its own for the track whose `id` is `bass`. The other instruments have the soft drive.

The signal model in `src/scripts/tb303.ts`, settings and tests come from [AeonTune 202131b](https://github.com/aeontune/aeontune/tree/202131b6128bda6e1eaf9557f05c1d70a79da787). The worklet and its loader are adapted for this player. See the [upstream licence](https://github.com/aeontune/aeontune/blob/202131b6128bda6e1eaf9557f05c1d70a79da787/LICENSE) and [model notes and estimates](https://github.com/aeontune/aeontune/blob/202131b6128bda6e1eaf9557f05c1d70a79da787/docs/AUDIO_ENGINE.md#tb-303). The Open303 MIT notice at the top of the model must also stay in the built worklet. The browser tests check it.

### Adding a track

To add a track, add its file to `src/data` and its samples to `public`, and list it in `songs` in `src/scripts/player.ts`.

The multitrack recordings themselves are not part of the site. They are kept in the `work` folder, which Git ignores.
