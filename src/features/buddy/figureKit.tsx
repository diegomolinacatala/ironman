import { Circle, Ellipse, Path, Rect } from 'react-native-svg';

import type { BuddyGear } from './buddyModel';

export const INK = '#0B0C0E';
/** Shell that covers the top of the head: swim cap, caps and beanie. */
const CAP = 'M12.4 20.5 A14.6 14.6 0 0 1 27 6.2 H37 A14.6 14.6 0 0 1 51.6 20.5 Q32 14.5 12.4 20.5 Z';
const HELMET = 'M11.5 22 V21 A15.5 15.5 0 0 1 27 5.5 H37 A15.5 15.5 0 0 1 52.5 21 V22 Q32 16 11.5 22 Z';
const AERO = 'M11.5 24 V20 A15.5 15.5 0 0 1 27 4.6 H38 Q58 5 60.5 20 Q56 19.5 52.5 24 Q50 19 32 17.5 Q15 19 11.5 24 Z';
const HEADBAND = 'M12.6 17.5 Q32 11.5 51.4 17.5 V21.5 Q32 15.5 12.6 21.5 Z';
const SHADES = 'M17 21.5 H47 V25 Q47 30 42 30 H38 Q34 30 32 27 Q30 30 26 30 H22 Q17 30 17 25 Z';
const MIRROR = '#F08A3C';
const LINE = { stroke: '#FFFFFF', strokeLinecap: 'round', fill: 'none' } as const;

/** Caps, helmets and beanies leave only the hair at the temples. */
export function coversHair(gear: BuddyGear, head: string): boolean {
  return gear === 'bike' || head === 'cap' || head === 'beanie';
}

export function HeadGear({ gear, head, color }: { gear: BuddyGear; head: string; color: string }) {
  switch (head) {
    case 'cap':
      if (gear === 'swim') {
        return (
          <>
            <Path d={CAP} fill={color} />
            <Path d="M23 10.5 Q32 7.5 41 10.5" {...LINE} strokeOpacity={0.5} strokeWidth={1.6} />
          </>
        );
      }
      return (
        <>
          <Path d={CAP} fill={color} />
          <Path d="M32 6.4 V16.5" stroke={INK} strokeOpacity={0.18} strokeWidth={0.9} />
          <Circle cx={32} cy={6.2} r={1.4} fill={color} stroke={INK} strokeOpacity={0.25} strokeWidth={0.6} />
          {gear === 'strength' ? (
            // Back to front: the strap instead of the peak.
            <Path d="M24.5 17.4 Q32 11.5 39.5 17.4" stroke={INK} strokeOpacity={0.35} strokeWidth={1.4} fill="none" />
          ) : (
            <>
              <Path d="M17 19.4 Q32 12.6 47 19.4 Q49.4 22.8 45 22.4 Q32 17.6 19 22.4 Q14.6 22.8 17 19.4 Z" fill={color} />
              <Path d="M17 19.4 Q32 12.6 47 19.4 Q49.4 22.8 45 22.4 Q32 17.6 19 22.4 Q14.6 22.8 17 19.4 Z" fill={INK} fillOpacity={0.25} />
            </>
          )}
        </>
      );
    case 'visor':
      return (
        <>
          <Path d={HEADBAND} fill={color} />
          <Path d="M16.5 19.6 Q32 13.4 47.5 19.6 Q49.6 22.8 45 22.6 Q32 18.2 19 22.6 Q14.4 22.8 16.5 19.6 Z" fill={INK} fillOpacity={0.35} />
        </>
      );
    case 'band':
      return (
        <>
          <Path d="M51 18.5 L57.5 15.5 L56 20 Z M51 20 L57 23.5 L53.5 23.8 Z" fill={color} />
          <Path d={HEADBAND} fill={color} />
        </>
      );
    case 'beanie':
      return (
        <>
          <Circle cx={32} cy={4.4} r={3.4} fill="#FFFFFF" stroke={INK} strokeOpacity={0.15} strokeWidth={0.6} />
          <Path d={CAP} fill={color} />
          <Path d="M11.6 16.4 Q32 10 52.4 16.4 V22 Q32 15.8 11.6 22 Z" fill={color} stroke={INK} strokeOpacity={0.2} strokeWidth={0.8} />
        </>
      );
    case 'headphones':
      return (
        <>
          <Path d="M11.8 24 V21 A15.6 15.6 0 0 1 27.4 5.2 H36.6 A15.6 15.6 0 0 1 52.2 21 V24" stroke={color} strokeWidth={2.6} fill="none" />
          <Rect x={8.4} y={19} width={6.4} height={11} rx={3} fill={color} />
          <Rect x={49.2} y={19} width={6.4} height={11} rx={3} fill={color} />
        </>
      );
    case 'road':
      return (
        <>
          <Path d={HELMET} fill={color} />
          <Path d="M24 9 L22.5 16 M32 8 V15.5 M40 9 L41.5 16" stroke={INK} strokeOpacity={0.35} strokeWidth={2.2} strokeLinecap="round" />
        </>
      );
    case 'aero':
      return (
        <>
          <Path d={AERO} fill={color} />
          <Path d="M20 9.5 Q34 5.5 52 14" {...LINE} strokeOpacity={0.55} strokeWidth={1.6} />
        </>
      );
    default:
      return null;
  }
}

export function EyeWear({ gear, eyes }: { gear: BuddyGear; eyes: string }) {
  if (eyes === 'none') return null;
  if (gear === 'swim') {
    const lens = eyes === 'mirror' ? MIRROR : '#BFE3F7';
    const opacity = eyes === 'mirror' ? 1 : 0.7;
    return (
      <>
        <Path d="M13 25 H51" stroke={INK} strokeWidth={2} />
        {eyes === 'mask' ? (
          <Rect x={17.5} y={19.5} width={29} height={11} rx={5.5} fill={lens} fillOpacity={opacity} stroke={INK} strokeWidth={1.8} />
        ) : (
          <>
            <Rect x={19.5} y={21} width={10} height={8} rx={4} fill={lens} fillOpacity={opacity} stroke={INK} strokeWidth={1.6} />
            <Rect x={34.5} y={21} width={10} height={8} rx={4} fill={lens} fillOpacity={opacity} stroke={INK} strokeWidth={1.6} />
          </>
        )}
      </>
    );
  }
  return (
    <>
      <Path d="M13 23.5 H17 M47 23.5 H51" stroke={INK} strokeWidth={1.8} />
      <Path d={SHADES} fill={eyes === 'mirror' ? MIRROR : INK} stroke={INK} strokeWidth={eyes === 'mirror' ? 1.2 : 0} />
      <Path d="M20.5 24 H27" {...LINE} strokeOpacity={0.5} strokeWidth={1.3} />
    </>
  );
}

/** Watch, gloves or wraps; the watch goes on the arm that never waves. */
export function WristWear({ wrist, color }: { wrist: string; color: string }) {
  if (wrist === 'watch') {
    return (
      <>
        <Rect x={18.6} y={45} width={5.6} height={1.8} fill={INK} />
        <Rect x={19.4} y={44.2} width={4} height={3.4} rx={1} fill="#D9DCE2" stroke={INK} strokeWidth={0.8} />
      </>
    );
  }
  if (wrist === 'wraps') return <Rect x={18.6} y={44.4} width={5.6} height={3} rx={0.8} fill={color} stroke={INK} strokeOpacity={0.3} strokeWidth={0.6} />;
  if (wrist === 'gloves') return <Circle cx={21.4} cy={49.2} r={2.6} fill={INK} />;
  return null;
}

/** Held in the hand at the right (the one that waves): `text` is readable on the bubble in both schemes. */
export function RightHand({ hand, text }: { hand: string; text: string }) {
  if (hand === 'dumbbell') {
    return (
      <>
        <Rect x={41} y={48.4} width={13} height={1.8} fill={text} />
        <Rect x={40} y={45.3} width={3} height={8} rx={1} fill={text} />
        <Rect x={52} y={45.3} width={3} height={8} rx={1} fill={text} />
      </>
    );
  }
  if (hand === 'kettlebell') {
    return (
      <>
        <Path d="M44.6 53 V51.4 A3.2 3.2 0 0 1 51 51.4 V53" stroke={text} strokeWidth={1.7} fill="none" />
        <Circle cx={47.8} cy={55.6} r={4} fill={text} />
      </>
    );
  }
  return null;
}

/** Held in the hand at the left. */
export function LeftHand({ hand }: { hand: string }) {
  if (hand === 'mug') {
    return (
      <>
        <Path d="M12.4 47 H11 A2 2 0 0 0 11 51 H12.4" stroke="#FFFFFF" strokeWidth={1.6} fill="none" />
        <Path d="M12 45.2 H20 V50.6 A2 2 0 0 1 18 52.6 H14 A2 2 0 0 1 12 50.6 Z" fill="#FFFFFF" stroke={INK} strokeOpacity={0.35} strokeWidth={0.7} />
        <Ellipse cx={16} cy={45.4} rx={3.4} ry={0.9} fill="#6B4530" />
      </>
    );
  }
  if (hand === 'book') {
    return (
      <>
        <Rect x={10.5} y={42.8} width={10} height={9.6} rx={1} fill="#A8432A" stroke={INK} strokeOpacity={0.3} strokeWidth={0.7} />
        <Path d="M12.4 42.8 V52.4" stroke="#FFFFFF" strokeOpacity={0.7} strokeWidth={1} />
        <Path d="M14.6 45.6 H18.4 M14.6 47.6 H17.4" stroke="#FFFFFF" strokeOpacity={0.8} strokeWidth={0.9} strokeLinecap="round" />
      </>
    );
  }
  return null;
}
