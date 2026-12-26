import { defineCollection, type SchemaContext } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const youtube = z.strictObject({
  title: z.string(),
  /** The part after "v=" in the video's address */
  youtube: z.string().regex(/^[\w-]{11}$/, 'Use the 11-character id of the video, not the whole address'),
});

const album = (image: SchemaContext['image']) =>
  z.strictObject({
    title: z.string(),
    /** Such as Album or Live EP */
    type: z.string(),
    /** One year, or the first and the last like 2011–2013 */
    year: z.union([z.number(), z.string().regex(/^\d{4}–\d{4}$/, 'Use years like 2011–2013')]),
    /** Square. Without it the sleeve shows the title. */
    cover: image().optional(),
    /** Folder of the tracks in public/music. They are named by their number: 01.mp3, 01.vu and 01.wave. */
    folder: z.string().regex(/^[a-z0-9-]+$/, 'Use only small letters, numbers and hyphens'),
    tracks: z
      .array(
        z.strictObject({
          title: z.string(),
          length: z.string().regex(/^\d+:[0-5]\d$/, "Use minutes and seconds in quotes, like '5:35'"),
          /** Tempo, with decimals so that two tracks stay together when they are mixed */
          bpm: z.number().optional(),
          /** Where the first beat is, in seconds: the place of the beats when tracks are mixed */
          beat: z.number().optional(),
        })
      )
      .min(1),
  });

const pages = defineCollection({
  loader: glob({ base: './src/content/pages', pattern: '**/*.md' }),
  schema: ({ image }) =>
    z.strictObject({
      title: z.string(),
      /** Shown by search engines and in shared links */
      description: z.string().optional(),
      /** Adds the page to the menu; the smallest number comes first */
      menu: z.strictObject({ label: z.string(), order: z.number() }).optional(),
      /** Background of the menu. Dark enough for white text. */
      color: z
        .string()
        .regex(/^#[0-9a-f]{6}$/i, 'Use a colour like #4d0a10')
        .optional(),
      /** Large image at the top, instead of the title. Also used in shared links. */
      hero: z
        .strictObject({
          image: image(),
          alt: z.string(),
          /**
           * Where the faces are in the image, from 0 at its left edge to 1 at its right edge. A
           * narrow screen, where only a part of the image fits, shows them one after another.
           */
          faces: z.array(z.number().min(0).max(1)).default([]),
          /**
           * The band moves a little at random times. Only for the image of the front page: the
           * places of the jaw, the microphone, the smile and the fingers are in bad-signal.ts.
           */
          alive: z.boolean().default(false),
          /** Adds the drum machines and synthesizers that play our tracks */
          player: z.boolean().default(false),
        })
        .optional(),
      /** Records of the Monolith Jukebox, which is after the text */
      albums: z.array(album(image)).default([]),
      /** Videos after the text */
      players: z.array(youtube).default([]),
      /** Photos after the text */
      gallery: z
        .array(z.strictObject({ image: image(), alt: z.string(), large: z.boolean().default(false) }))
        .default([]),
      /** Asks search engines not to list the page */
      hidden: z.boolean().default(false),
    }),
});

export const collections = { pages };
