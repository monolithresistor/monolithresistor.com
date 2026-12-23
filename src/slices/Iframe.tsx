import styled from 'styled-components';
import { down, only, up } from '../breakpoints';
import Wrapper from '../components/Wrapper';
import type { IframeSlice } from '../prismic';

const Title = styled.h3`
  margin: 0;
  color: ${props => props.theme.colors.background};
  background-color: ${props => props.theme.colors.accentDark};
  padding: 5px 10px;
`;

const TitleContent = styled.div`
  width: 100%;
  max-width: ${props => props.theme.maxWidth};
  margin: 0 auto;

  ${down('xs')} {
    padding: 0 ${props => props.theme.padding.xs}px;
  }

  ${only('sm')} {
    padding: 0 ${props => props.theme.padding.sm}px;
  }

  ${only('md')} {
    padding: 0 ${props => props.theme.padding.md}px;
  }

  ${only('lg')} {
    padding: 0 ${props => props.theme.padding.lg}px;
  }

  ${up('lg')} {
    padding: 0 ${props => props.theme.padding.xl}px;
  }
`;

const FixedHeightIframe = styled.iframe<{ $height: number }>`
  width: 100%;
  height: ${props => props.$height}px;
  border: 0;
`;

// 16:9, but never taller than the window
const FullWidthIframe = styled.iframe`
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: 100vh;
  border: 0;
`;

// YouTube refuses to play (error 153) without a referrer, and Gatsby's default headers on Netlify remove it
const referrerPolicy = 'strict-origin-when-cross-origin';

const Iframe = ({
  iframe_title: heading,
  iframe_link: link,
  iframe_full_width: fullWidth,
  iframe_height: height,
}: IframeSlice['primary']) => {
  const url = 'url' in link ? link.url : undefined;
  const title = heading ?? undefined;

  if (!url) {
    throw new Error('No link');
  }

  if (fullWidth) {
    return (
      <>
        <Title>
          <TitleContent>{title}</TitleContent>
        </Title>
        <FullWidthIframe src={url} title={title} referrerPolicy={referrerPolicy} />
      </>
    );
  }

  return (
    <Wrapper>
      <Title>{title}</Title>
      <FixedHeightIframe src={url} title={title} referrerPolicy={referrerPolicy} $height={height ?? 250} />
    </Wrapper>
  );
};

export default Iframe;
