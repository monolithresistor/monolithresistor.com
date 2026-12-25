import { satteri } from '@astrojs/markdown-satteri';
import { defineConfig } from 'astro/config';

// The preview of a pull request is in a folder of its own, such as /pr-12/
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  site: 'https://www.monolithresistor.com',
  base,
  // Show text exactly as written, without changing "..." or quotes
  markdown: {
    processor: satteri({
      features: { smartPunctuation: false },
      mdastPlugins: [
        {
          // Astro adds the base to the addresses of its own files, but not to the links in the text
          name: 'links-to-base',
          link(node) {
            if (/^\/(?!\/)/.test(node.url)) return { ...node, url: base + node.url.slice(1) };
          },
        },
      ],
    }),
  },
  // Everything is needed for the first view, so avoid an extra request
  build: { inlineStylesheets: 'always' },
});
