import theme from './theme';

type Breakpoint = keyof typeof theme.breakpoints;

const names = Object.keys(theme.breakpoints) as Breakpoint[];
const px = (name: Breakpoint) => parseInt(theme.breakpoints[name], 10);
const min = (name: Breakpoint) => `(min-width: ${px(name) / 16}em)`;
// Ends just below where the next breakpoint starts
const max = (name: Breakpoint) => `(max-width: ${(px(names[names.indexOf(name) + 1]) - 0.02) / 16}em)`;

export const up = (name: Breakpoint) => `@media ${min(name)}`;
export const down = (name: Breakpoint) => `@media ${max(name)}`;
export const only = (name: Breakpoint) => `@media ${min(name)} and ${max(name)}`;
