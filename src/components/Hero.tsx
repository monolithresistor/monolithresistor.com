import styled from 'styled-components';
import { down, only, up } from '../breakpoints';
import type { PageData } from '../prismic';

const Image = styled.div<{ $url?: string | null }>`
  position: relative;
  background-image: url(${(props) => props.$url});
  background-size: cover;

  ${down('sm')} {
    background-image: url(${(props) => props.$url}&w=1280);
  }

  background-position: center center;
  height: 120px;

  ${only('sm')} {
    height: 200px;
  }

  ${only('md')} {
    height: 320px;
  }

  ${only('lg')} {
    height: 400px;
  }

  ${up('lg')} {
    height: 34vw;
  }
`;

const Title = styled.h1`
  margin: 0;
  font-family: ${(props) => props.theme.fontFamilies.text};
  font-weight: normal;
  position: absolute;
  display: inline-block;
  text-align: right;

  ${down('xs')} {
    font-size: 32px;
    right: 10px;
    bottom: 10px;
  }

  ${only('sm')} {
    font-size: 48px;
    right: 16px;
    bottom: 16px;
  }

  ${only('md')} {
    font-size: 64px;
    right: 24px;
    bottom: 24px;
  }

  ${up('lg')} {
    font-size: 8vw;
    right: 1vw;
    bottom: 1vw;
  }
`;

const LightTitle = styled(Title)`
  color: ${(props) => props.theme.colors.accentLight};
  text-shadow: 0.1vw 0.2vw 0.2vw ${(props) => props.theme.colors.shadow};
`;

const DarkTitle = styled(Title)`
  color: ${(props) => props.theme.colors.accentDark};

  ${down('md')} {
    text-shadow:
      -1px -1px 0 ${(props) => props.theme.colors.background},
      1px -1px 0 ${(props) => props.theme.colors.background},
      -1px 1px 0 ${(props) => props.theme.colors.background},
      1px 1px 0 ${(props) => props.theme.colors.background},
      2px 3px 2px ${(props) => props.theme.colors.shadow};
  }

  ${up('md')} {
    text-shadow:
      -0.1vw -0.1vw 0 ${(props) => props.theme.colors.background},
      0.1vw -0.1vw 0 ${(props) => props.theme.colors.background},
      -0.1vw 0.1vw 0 ${(props) => props.theme.colors.background},
      0.1vw 0.1vw 0 ${(props) => props.theme.colors.background},
      0.2vw 0.3vw 0.2vw ${(props) => props.theme.colors.shadow};
  }
`;

interface HeroProps {
  title: PageData['title'];
  titleStyle: PageData['title_style'];
  image: PageData['image'];
}

const Hero = ({ title, titleStyle, image }: HeroProps) => (
  <Image $url={image.url}>
    {title && titleStyle === 'Light' && <LightTitle>{title}</LightTitle>}
    {title && titleStyle === 'Dark' && <DarkTitle>{title}</DarkTitle>}
  </Image>
);

export default Hero;
