import React from 'react';
import '@fontsource/francois-one/latin-400.css';
import '@fontsource/ubuntu-condensed/latin-400.css';
import '@fontsource/ubuntu-mono/latin-400.css';
import { createGlobalStyle, ThemeProvider } from 'styled-components';
import styledNormalize from 'styled-normalize';
import { only, up } from '../breakpoints';
import theme from '../theme';
import Footer from './Footer';
import Header from './Header';

const GlobalStyle = createGlobalStyle`
  ${styledNormalize}

  html {
    box-sizing: border-box;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    x-ms-format-detection: none;
    font-family: ${theme.fontFamilies.text};
    font-size: 12px;

    ${only('sm')} {
      font-size: 15px;
    }

    ${only('md')} {
      font-size: 18px;
    }

    ${only('lg')} {
      font-size: 22px;
    }

    ${up('lg')} {
      font-size: 24px;
    }
  }

  body {
    padding: 0;
    margin: 0;
    color: ${theme.colors.text};
    background-color: ${theme.colors.background};
  }

  code, pre {
    font-family: ${theme.fontFamilies.code};
  }

  h1, h2, h3, h4, h5, h6 {
    font-family: ${theme.fontFamilies.heading};
    color: ${theme.colors.accentDark};
  }

  a {
    color: ${theme.colors.accentDark};
    opacity: 1;
    transition: opacity .25s ease-in-out;

    &:hover {
      opacity: 0.75;
    }
  }

  div {
    box-sizing: border-box;
  }
`;

const Layout = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme={theme}>
    <GlobalStyle />
    <Header />
    {children}
    <Footer />
  </ThemeProvider>
);

export default Layout;
