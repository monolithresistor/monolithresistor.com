import type {
  BooleanField,
  ImageField,
  KeyTextField,
  LinkField,
  NumberField,
  PrismicDocumentWithUID,
  RichTextField,
  SelectField,
  Slice,
  SliceZone,
} from '@prismicio/client';

// Mirrors custom-types/Page.json

export type HeadingAndTextSlice = Slice<'heading_and_text', { heading: KeyTextField; text: RichTextField }>;

export type IframeSlice = Slice<
  'iframe',
  {
    iframe_title: KeyTextField;
    iframe_link: LinkField;
    iframe_full_width: BooleanField;
    iframe_height: NumberField;
  }
>;

export type PageSlice = HeadingAndTextSlice | IframeSlice;

export interface PageData {
  title: KeyTextField;
  title_style: SelectField<'Light' | 'Dark'>;
  description: KeyTextField;
  image: ImageField;
  body: SliceZone<PageSlice>;
}

export type PageDocument = PrismicDocumentWithUID<PageData & Record<string, any>, 'page'>;
