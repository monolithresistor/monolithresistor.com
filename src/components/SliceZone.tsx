import type { PageSlice } from '../prismic';
import HeadingAndText from '../slices/HeadingAndText';
import Iframe from '../slices/Iframe';

const renderSlice = (slice: PageSlice, index: number) => {
  const key = `slice-${slice.slice_type}-${index}`;
  switch (slice.slice_type) {
    case 'heading_and_text':
      return <HeadingAndText key={key} {...slice.primary} />;
    case 'iframe':
      return <Iframe key={key} {...slice.primary} />;
    default:
      throw new Error(`Cannot handle slice type: "${(slice as PageSlice).slice_type}"`);
  }
};

const SliceZone = ({ slices }: { slices: readonly PageSlice[] }) => <>{slices.map(renderSlice)}</>;

export default SliceZone;
