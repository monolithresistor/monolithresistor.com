import path from 'path';
import { createClient } from '@prismicio/client';
import type { GatsbyNode } from 'gatsby';
import type { PageDocument } from './src/prismic';
import { linkResolver } from './src/linkResolver';

const { PRISMIC_REPOSITORY_NAME, PRISMIC_DEFAULT_LANG, PRISMIC_ACCESS_TOKEN } = process.env;

export const createPages: GatsbyNode['createPages'] = async ({ actions }) => {
  const client = createClient<PageDocument>(PRISMIC_REPOSITORY_NAME || 'monolithresistor', {
    accessToken: PRISMIC_ACCESS_TOKEN,
  });
  const documents = await client.getAllByType('page', { lang: PRISMIC_DEFAULT_LANG || 'en-gb' });

  if (!documents.some(({ uid }) => uid === 'index')) {
    throw new Error('Prismic returned no front page (uid "index")');
  }

  for (const document of documents) {
    actions.createPage({
      path: linkResolver(document),
      component: path.resolve('src/templates/Page.tsx'),
      context: { page: document.data },
    });
  }
};
