import headingFont from '@fontsource/francois-one/files/francois-one-latin-400-normal.woff2';
import textFont from '@fontsource/ubuntu-condensed/files/ubuntu-condensed-latin-400-normal.woff2';
import logo from '../images/logo.png';
import site from '../site';
import theme from '../theme';

interface SeoProps {
  title?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  pathname?: string;
}

// Fits the whole image in the 1200x630 that social media expects, as JPEG since not all of them read AVIF or WebP
const shareImage = (imageUrl: string) => {
  const url = new URL(imageUrl);
  url.search = new URLSearchParams({
    auto: 'compress',
    fm: 'jpg',
    w: '1200',
    h: '630',
    fit: 'fill',
    fill: 'solid',
    'fill-color': theme.colors.main.slice(1),
  }).toString();
  return url.href;
};

// Rendered through Gatsby's Head API
const Seo = ({ title, description, imageUrl, pathname = '/' }: SeoProps) => {
  const pageTitle = title || site.title;
  const pageDescription = description || site.description;
  const image = imageUrl ? shareImage(imageUrl) : `${site.url}${logo}`;

  return (
    <>
      <html lang="en" />
      <title>{pageTitle}</title>
      {[headingFont, textFont].map((font) => (
        <link key={font} rel="preload" href={font} as="font" type="font/woff2" crossOrigin="anonymous" />
      ))}
      <meta name="description" content={pageDescription} />
      <meta name="image" content={image} />
      <meta property="og:title" content={pageTitle} />
      <meta property="og:description" content={pageDescription} />
      <meta property="og:url" content={`${site.url}${pathname}`} />
      <meta property="og:image" content={image} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={pageTitle} />
      <meta name="twitter:description" content={pageDescription} />
      <meta name="twitter:image" content={image} />
    </>
  );
};

export default Seo;
