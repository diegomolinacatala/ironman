import { createElement } from 'react';

const tag = (name) =>
  function Shape({ children, x, ...props }) {
    const at = name === 'g' && x !== undefined ? { transform: `translate(${x} 0)` } : x !== undefined ? { x } : {};
    return createElement(name, { ...at, ...props }, children);
  };
export const Circle = tag('circle');
export const Ellipse = tag('ellipse');
export const G = tag('g');
export const Line = tag('line');
export const Path = tag('path');
export const Rect = tag('rect');
const Svg = tag('svg');
export default Svg;
export const View = ({ children }) => children;
export const Platform = { OS: 'web', select: (o) => o.web ?? o.default };
export const StyleSheet = { create: (s) => s };
export const useReducedMotion = () => false;
const SPORT = { base: '#5E6B7D', deep: '#47505D', tint: '#ECECEF' };
export const useTheme = () => ({ colors: { text: '#0B0C0E', textMuted: '#5A5E68' }, sport: () => SPORT });
