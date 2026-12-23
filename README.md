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
hero: # large image with the title on it
  image: ./gigs.jpg # next to the Markdown file
  alt: What the image shows
  titleStyle: light # or dark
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

A mistake in the settings stops the build with a message that names the file and the setting.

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
