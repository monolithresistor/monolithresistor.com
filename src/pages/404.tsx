import Layout from '../components/Layout';
import Seo from '../components/Seo';

const NotFound = () => (
  <Layout>
    <h1>You are here!</h1>
    <h2>But nothing found for you #404</h2>
  </Layout>
);

export default NotFound;

export const Head = () => <Seo />;
