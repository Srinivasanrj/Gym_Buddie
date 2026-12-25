import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { Theme } from '../db/types';

export const INK = '#161618';
export const LIME = '#DDF35B', PINK = '#F0C4FA', LILAC = '#B3A1FF', GREY = '#E9E9EC';

const dark = {
  bg: '#1C1C1F', card: '#2B2B2F', rings: '#2A2A2E', text: '#FFFFFF', dim: '#C9C9CF', bad: '#FF9C9C',
  chip: '#323236', chipOn: '#FFFFFF', chipOnInk: INK, bar: '#FFFFFF', barItem: '#EDEDF0', barInk: INK, dark: true,
};
export type Colors = typeof dark;
const light: Colors = {
  bg: '#F4F4F6', card: '#FFFFFF', rings: '#E8E8ED', text: INK, dim: '#45454B', bad: '#B3261E',
  chip: '#E3E3E8', chipOn: INK, chipOnInk: '#FFFFFF', bar: INK, barItem: '#3A3A3F', barInk: '#FFFFFF', dark: false,
};
// Anything on a white panel or a bright card, in both themes.
const paper: Colors = { ...light, chip: '#EDEDF0' };
const bright: Colors = { ...light, chip: '#FFFFFF' };

const Context = createContext<Colors>(dark);
export const useColors = () => useContext(Context);

export function ThemeProvider({ theme, children }: { theme: Theme; children: ReactNode }) {
  const system = useColorScheme();
  const isDark = theme === 'system' ? system !== 'light' : theme === 'dark';
  return <Context.Provider value={useMemo(() => (isDark ? dark : light), [isDark])}>{children}</Context.Provider>;
}
export const OnPaper = ({ children }: { children: ReactNode }) => <Context.Provider value={paper}>{children}</Context.Provider>;
export const OnBright = ({ children }: { children: ReactNode }) => <Context.Provider value={bright}>{children}</Context.Provider>;
