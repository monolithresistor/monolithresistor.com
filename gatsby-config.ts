import type { GatsbyConfig } from 'gatsby';
import site from './src/site';

const config: GatsbyConfig = {
  siteMetadata: site,
  jsxRuntime: 'automatic',
  // Keep page paths exactly as created, as before Gatsby 5
  trailingSlash: 'ignore',
  plugins: [
    'gatsby-plugin-styled-components',
    {
      resolve: 'gatsby-plugin-manifest',
      options: {
        name: site.title,
        short_name: site.title,
        start_url: '/',
        background_color: '#3b28cc',
        theme_color: '#3b28cc',
        display: 'standalone',
        icon: 'src/favicon.png',
      },
    },
  ],
};

export default config;
