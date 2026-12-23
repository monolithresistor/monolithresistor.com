import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const youtube = z.strictObject({
  title: z.string(),
  /** The part after "v=" in the video's address */
  youtube: z.string().regex(/^[\w-]{11}$/, 'Use the 11-character id of the video, not the whole address'),
});

const soundcloud = z.strictObject({
  title: z.string(),
  /** Playlist number from SoundCloud's embed code */
  soundcloud: z.number(),
  height: z.number().default(450),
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
          /** Adds the drum machine and synthesizers that play Electrostatic */
          electrostatic: z.boolean().default(false),
        })
        .optional(),
      /** Music and video players after the text */
      players: z.array(z.union([youtube, soundcloud])).default([]),
      /** Photos after the text */
      gallery: z
        .array(z.strictObject({ image: image(), alt: z.string(), large: z.boolean().default(false) }))
        .default([]),
      contactForm: z.boolean().default(false),
      /** Asks search engines not to list the page */
      hidden: z.boolean().default(false),
    }),
});

export const collections = { pages };
