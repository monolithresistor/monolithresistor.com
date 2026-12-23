import styled from 'styled-components';
import theme from '../theme';
import Balls from './Balls';
import Wrapper from './Wrapper';

const Copyright = styled.div`
  margin-bottom: 25px;
`;

const Footer = () => (
  <>
    <Balls $color={theme.colors.main} />
    <Wrapper>
      <Copyright>&copy; Monolith Resistor</Copyright>
    </Wrapper>
  </>
);

export default Footer;
