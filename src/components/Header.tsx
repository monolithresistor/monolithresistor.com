import styled from 'styled-components';
import theme from '../theme';
import Balls from './Balls';
import Logo from './Logo';
import Wrapper from './Wrapper';

const OuterWrapper = styled.div`
  position: sticky;
  background-color: ${(props) => props.theme.colors.main};
`;

const StyledLogo = styled(Logo)`
  display: inline-block;
  width: 240px;
  fill: ${(props) => props.theme.colors.background};
`;

const Header = () => (
  <OuterWrapper>
    <Wrapper>
      <StyledLogo />
    </Wrapper>
    <Balls $color={theme.colors.background} />
  </OuterWrapper>
);

export default Header;
