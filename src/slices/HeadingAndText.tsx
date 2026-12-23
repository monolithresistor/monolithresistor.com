import { PrismicRichText } from '@prismicio/react';
import Wrapper from '../components/Wrapper';
import { linkResolver } from '../linkResolver';
import type { HeadingAndTextSlice } from '../prismic';

const HeadingAndText = ({ heading, text }: HeadingAndTextSlice['primary']) => {
  if (!heading) {
    throw new Error('No heading');
  }

  if (!text) {
    throw new Error('No text');
  }

  return (
    <Wrapper>
      <h2>{heading}</h2>
      <div>
        <PrismicRichText field={text} linkResolver={linkResolver} />
      </div>
    </Wrapper>
  );
};

export default HeadingAndText;
