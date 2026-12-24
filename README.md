# monolithresistor.com

The website of Monolith Resistor, built with [Astro](https://astro.build) and hosted on Netlify.

## Editing content

Every page is a Markdown file in `src/content/pages`. Changes go live when they are merged to `master`.

- **Front page:** `index.md`. The text is below the second `---`. The settings above it hold the title and the large image.
- **Albums and videos:** `albums.md` and `videos.md`. Add new ones to `players`.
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
players: # shown after the text
  - title: A video
    youtube: D946A6pNFP4 # the part after "v=" in the video's address
  - title: An album
    soundcloud: 1649567314 # playlist number from SoundCloud's embed code
    height: 646 # in pixels
gallery: # photos shown after the text
  - image: ./gallery/stage.jpg
    alt: What the photo shows
    large: true # takes four times the space; leave out for a small one
contactForm: true
hidden: true # asks search engines not to list the page
---
```

In the text, a line with only `---` draws a line across the page. Leave an empty line above it, or the text above becomes a heading.

A mistake in the settings stops the build with a message that names the file and the setting.

## Look

The site is black and white, except for the menu, which has its own dark colour on every page. The front page image is shown in black and white. Photos in the gallery are faded, turn into EGA graphics (`src/scripts/ega.ts`) under the mouse and open in their original colours, so add them as they are. Page titles are drawn as ANSI graphics (`src/components/AnsiTitle.astro`) in the colour of the page, or shown as text if they have letters that are not in the font, such as ä. The font is Acidscape1, made for TheDraw and copied from the [Text to ASCII Art Generator](https://patorjk.com/software/taag/). Colours, fonts and sizes are in `src/styles/global.css`, and the bad television signal and ASCII graphics on the front page image in `src/scripts/bad-signal.ts`.

## Contact form

Netlify receives the messages. Form detection and the address that gets notified are set in Netlify under **Forms**.

## Development

Use the Node version in `.node-version` (`fnm use`).

| Command             | What it does                                                             |
| ------------------- | ------------------------------------------------------------------------ |
| `npm install`       | Installs packages and the pre-commit hook                                |
| `npm run dev`       | Starts the site at http://localhost:4321                                 |
| `npm run build`     | Builds the site to `dist`                                                |
| `npm test`          | Tests the built site. Set `BASE_URL` to test a preview or the live site. |
| `npm run lint`      | ESLint                                                                   |
| `npm run typecheck` | Checks types and content                                                 |
| `npm run format`    | Formats the code                                                         |

## Player

The front page has a player that plays our tracks in the browser with drum machines and synthesizers. A menu chooses the track. The drums can be switched off one by one, and every instrument has its own knobs.

- **Tracks:** each track is one file in `src/data`, such as `src/data/europa.json`. It lists the machines of the track, and for every bar the drum hits, the notes or chords of each instrument, and how far its filter is open. The notes were worked out from the multitrack recordings by a program, so some of them can differ from the original.
- **Samples:** `public/<track>` has one sample of each drum, cut from the drum track. A sampler plays a loop from there too: the piano of Europa is eight bars of the piano track. A drum machine can have more kits, each in a folder of its own, such as `public/trustmeiamdoctor/tr808`. Every track has the kits of a TR-909, a TR-808 and a TR-606, with the one of the recording first. The maracas of the TR-808 play the shaker, and the snare or a tom of the TR-606 the sounds that it does not have. The kits of Trust Me I Am Doctor are single hits of a TR-909 and a TR-808, and its patterns were worked out from the drum track.
- **Sound:** `src/scripts/player.ts` builds the machines with the Web Audio API of the browser. It has eleven kinds of instrument: `tb303`, `bass`, `lead`, `strings`, `organ`, `sampler`, `vox`, a sampler for speech, `arp`, which plays the notes of a chord one after another, `guitar`, a sampler for a loop that comes in and rings out as its knobs say, `sid`, the sound chip of the Commodore 64, which plays the notes of a chord one at a time so fast that they are heard as a chord, and `piano`, a synthesizer whose notes are struck and fade. Each machine in a track file names its kind, and sets its loudness, its filter and where its knobs are at first. Some kinds have a switch between sounds, such as the sawtooth and square wave of the TB-303. Every track plays through the same master bus, which has a compressor, a tape saturation and the noise reduction of a cassette deck that the listener can switch on.
- **Mixer:** every machine plays through a channel of its own before the master bus. A channel has a fader, a level meter, a mute, a solo, a pan and an equalizer of three bands, and the master bus has a fader. Three mixers are there to be tried, until we choose one: a console of faders, a desk that has the knobs of the pan and the equalizer as well, and a fader in the panel of each machine. The links above the player change between them, as does `?mixer=console`, `?mixer=desk` or `?mixer=inline` in the address.
- **Looks:** `src/components/Machine.astro` draws the panels from the track files.

To add a track, add its file to `src/data` and its samples to `public`, and list it in `songs` in `src/scripts/player.ts`.

The multitrack recordings themselves are not part of the site. They are kept in the `work` folder, which Git ignores.
