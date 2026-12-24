import { Circle, Ellipse, Path, Rect } from 'react-native-svg';

import type { HairStyle } from './lookModel';

const FRINGE = 'M12.5 22 V21 A14.5 14.5 0 0 1 27 6.5 H37 A14.5 14.5 0 0 1 51.5 21 V22 Q43 13.5 32 15.5 Q21 13.5 12.5 22 Z';
const PARTED = 'M12.4 25 V21 A14.6 14.6 0 0 1 27 6.4 H37 A14.6 14.6 0 0 1 51.6 21 V25 Q47 14 32 10.5 Q17 14 12.4 25 Z';
const BUZZ = 'M13 20.5 A14 14 0 0 1 27 7 H37 A14 14 0 0 1 51 20.5 Q42 13.5 32 13.5 Q22 13.5 13 20.5 Z';
const TEMPLES = 'M13 19 H16.4 Q16.6 24 14 26 Q13 25.4 13 22 Z M51 19 H47.6 Q47.4 24 50 26 Q51 25.4 51 22 Z';

/** [cx, cy, r] of the curls around the top of the head. */
const CURLS = [[14.5, 18.5, 4.2], [17.5, 12, 5], [24, 7.8, 5.2], [32, 6.3, 5.2], [40, 7.8, 5.2], [46.5, 12, 5], [49.5, 18.5, 4.2]] as const;
const BRAID = [[0, 27, 4], [-0.6, 32, 3.8], [0, 37, 3.6], [-0.4, 41.6, 3.2]] as const;

interface HairProps {
  style: HairStyle;
  color: string;
}

/** Behind the body and the head. `covered` = under a swim cap: only what hangs below it shows. */
export function BackHair({ style, color, covered }: HairProps & { covered: boolean }) {
  switch (style) {
    case 'long':
      return <Rect x={9.5} y={covered ? 24 : 12} width={45} height={covered ? 20 : 32} rx={10} fill={color} />;
    case 'mane':
      return <Rect x={10} y={covered ? 24 : 13} width={44} height={covered ? 14 : 25} rx={9} fill={color} />;
    case 'bob':
      return covered ? null : <Rect x={9} y={11} width={46} height={26.5} rx={11} fill={color} />;
    case 'curls':
      return covered ? null : (
        <>
          <Ellipse cx={32} cy={22} rx={25} ry={19} fill={color} />
          {[[9.5, 30], [54.5, 30], [8.5, 22], [55.5, 22], [12, 36], [52, 36]].map(([x, y]) => (
            <Circle key={`${x}-${y}`} cx={x} cy={y} r={5} fill={color} />
          ))}
        </>
      );
    case 'ponytail':
      return covered ? null : <Path d="M15 15 Q4 14 4.5 33 Q10.5 31 13.5 22 Z" fill={color} />;
    default:
      return null;
  }
}

/** Over the head. With a cap or helmet (`hatted`) only the temples are left. */
export function TopHair({ style, color, hatted }: HairProps & { hatted: boolean }) {
  if (style === 'none') return null;
  if (hatted) {
    return (
      <>
        {style === 'curly' ? (
          [[14, 21.5], [13.6, 26], [50, 21.5], [50.4, 26]].map(([x, y]) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={2.7} fill={color} />)
        ) : (
          <Path d={TEMPLES} fill={color} fillOpacity={style === 'fade' || style === 'buzz' ? 0.5 : 1} />
        )}
        {style === 'braids' ? <Braids color={color} /> : null}
      </>
    );
  }
  switch (style) {
    case 'fade':
      return (
        <>
          <Path d={TEMPLES} fill={color} fillOpacity={0.45} />
          <Path d="M13.2 19 Q12.6 5.4 27 5.4 H37 Q51.4 5.4 50.8 19 Q48 15.5 46 13 H18 Q16 15.5 13.2 19 Z" fill={color} />
        </>
      );
    case 'quiff':
      return (
        <>
          <Path d={TEMPLES} fill={color} />
          <Path d="M12.6 21 Q11.5 8 23 6.5 Q27 0.8 39 1.6 Q53.5 3 51.4 21 Q49.5 15.5 45.5 13 Q34 15.5 25 11.5 Q16 14 12.6 21 Z" fill={color} />
        </>
      );
    case 'side':
      return <Path d="M12.5 23 Q10.8 6.4 27 6.2 H38 Q53 6.6 51.5 23 Q50.4 17.5 47.5 14.5 Q32 17.5 21 9.6 Q19 17 12.5 23 Z" fill={color} />;
    case 'curly':
      return (
        <>
          <Path d="M13 21 Q14 8 32 8 Q50 8 51 21 Q43 13.5 32 14 Q21 13.5 13 21 Z" fill={color} />
          {CURLS.map(([x, y, r]) => (
            <Circle key={x} cx={x} cy={y} r={r} fill={color} />
          ))}
        </>
      );
    case 'buzz':
      return <Path d={BUZZ} fill={color} fillOpacity={0.55} />;
    case 'bob':
      return <Path d="M11.5 27 V21 A15 15 0 0 1 27 6 H37 A15 15 0 0 1 52.5 21 V27 Q50 23 49 18.8 Q32 16 15 18.8 Q14 23 11.5 27 Z" fill={color} />;
    case 'long':
    case 'mane':
      return <Path d={PARTED} fill={color} />;
    case 'braids':
      return (
        <>
          <Path d={PARTED} fill={color} />
          <Braids color={color} />
        </>
      );
    case 'pixie':
      return <Path d="M12.4 27 Q10.5 6.2 28 6 H37 Q53 6.4 51.6 25 Q50 20 47 17.4 Q36 18.5 30 12.5 Q25 19 16.4 19.4 Q15 23 12.4 27 Z" fill={color} />;
    case 'bun':
    case 'topknot':
      return (
        <>
          <Circle cx={32} cy={style === 'bun' ? 5.2 : 4.6} r={style === 'bun' ? 5 : 3.8} fill={color} />
          <Path d={FRINGE} fill={color} />
        </>
      );
    default:
      return <Path d={FRINGE} fill={color} />;
  }
}

function Braids({ color }: { color: string }) {
  return (
    <>
      {([-1, 1] as const).map((side) =>
        BRAID.map(([dx, y, r]) => <Ellipse key={`${side}-${y}`} cx={32 + side * (20.5 + dx)} cy={y} rx={r * 0.85} ry={r * 0.8} fill={color} stroke="#0B0C0E" strokeOpacity={0.15} strokeWidth={0.6} />),
      )}
    </>
  );
}
