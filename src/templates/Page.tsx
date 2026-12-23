import type { HeadProps, PageProps } from 'gatsby';
import Hero from '../components/Hero';
import Layout from '../components/Layout';
import Seo from '../components/Seo';
import SliceZone from '../components/SliceZone';
import type { PageData } from '../prismic';

interface PageContext {
  page: PageData;
}

const Page = ({ pageContext: { page } }: PageProps<object, PageContext>) => (
  <Layout>
    <Hero image={page.image} title={page.title} titleStyle={page.title_style} />
    <SliceZone slices={page.body} />
  </Layout>
);

export default Page;

export const Head = ({ location, pageContext: { page } }: HeadProps<object, PageContext>) => (
  <Seo
    title={page.title}
    description={page.description}
    imageUrl={page.image.url}
    pathname={location.pathname}
  />
);
