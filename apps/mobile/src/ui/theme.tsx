import { createContext, useContext, type ReactNode } from 'react';
import { Platform } from 'react-native';

export const INK = '#161618';
export const TINT = '#E4DCFF', LILAC = '#B3A1FF';
// The phone's own typeface.
export const FACE = Platform.select({ web: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif', default: undefined });

// One light look for the whole app: frosted glass over soft light.
const airy = { bg: '#F9F8FD', card: '#FFFFFF', text: INK, dim: '#5B5966', bad: '#B3261E', chip: '#EFEBFC', chipOn: '#6B4FE3', chipOnInk: '#FFFFFF' };
export type Colors = typeof airy;
// Anything on a tinted card.
const bright: Colors = { ...airy, chip: '#FFFFFF' };

export const GLASS = {
  fill: '#FFFFFFC2', clear: '#F9F8FD00', edge: '#FFFFFF', line: '#1E143C14', accent: '#765AEE', accentSoft: '#765AEE1F', white: '#FFFFFF', red: '#FFF0EEE6',
  mine: 'linear-gradient(180deg, #765AEE, #5F42DC)', shadow: '0 12px 32px -14px rgba(62, 40, 140, 0.30), 0 2px 6px rgba(62, 40, 140, 0.06)', lift: '0 6px 18px -10px rgba(62, 40, 140, 0.28), 0 1px 2px rgba(62, 40, 140, 0.05)',
  glow: '0 24px 60px -12px rgba(118, 90, 238, 0.50), 0 6px 20px -6px rgba(255, 143, 207, 0.40)', button: '0 6px 16px -6px rgba(95, 66, 220, 0.65)',
};
// On top of the live camera picture, which can be bright or dark.
export const STAGE = { back: '#0E0B18', ink: '#FFFFFF', soft: '#FFFFFFD9', top: 'linear-gradient(to bottom, #0E0B18C7, #0E0B1866 55%, #0E0B1800)', bottom: 'linear-gradient(to top, #0E0B18B8, #0E0B1800)', shadow: '0 2px 24px #0E0B1880', glow: '#B3A1FF', hurt: '#C8322B' };
// The colours of the light behind the chat and inside the buddy's orb.
export const LIGHTS = { violet: '#765AEE', lilac: '#B3A1FF', pink: '#FF9FD8', peach: '#FFC9A3', lime: '#DDF35B', white: '#FFFFFF' };

const Context = createContext<Colors>(airy);
export const useColors = () => useContext(Context);
export const OnBright = ({ children }: { children: ReactNode }) => <Context.Provider value={bright}>{children}</Context.Provider>;
