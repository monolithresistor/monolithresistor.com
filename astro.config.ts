import { satteri } from '@astrojs/markdown-satteri';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://www.monolithresistor.com',
  // Show text exactly as written, without changing "..." or quotes
  markdown: { processor: satteri({ features: { smartPunctuation: false } }) },
  // Everything is needed for the first view, so avoid an extra request
  build: { inlineStylesheets: 'always' },
});
