import logo from '../images/logo.png';
import site from '../site';

interface SeoProps {
  title?: string | null;
  description?: string | null;
  pathname?: string;
}

// Rendered through Gatsby's Head API
const Seo = ({ title, description, pathname = '/' }: SeoProps) => {
  const pageTitle = title || site.title;
  const pageDescription = description || site.description;
  const image = `${site.url}${logo}`;

  return (
    <>
      <title>{pageTitle}</title>
      <link
        href="https://fonts.googleapis.com/css?family=Francois+One|Ubuntu+Condensed|Ubuntu+Mono&display=swap"
        rel="stylesheet"
      />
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
