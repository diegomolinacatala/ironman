import { Path } from 'react-native-svg';

export interface RingBlock {
  /** Clockwise from 12 o'clock. */
  from: number;
  degrees: number;
  width: number;
  color: string;
}

function point(center: number, radius: number, degrees: number): string {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return `${(center + radius * Math.cos(angle)).toFixed(2)} ${(center + radius * Math.sin(angle)).toFixed(2)}`;
}

/** Arcs along the edge of a round screen, outer sides aligned and one degree of air between them. */
export function FaceRing({ size, blocks }: { size: number; blocks: readonly RingBlock[] }) {
  return blocks.map((b) => {
    const radius = size / 2 - 1 - b.width / 2;
    const end = b.from + b.degrees - 1;
    return (
      <Path
        key={b.from}
        d={`M ${point(size / 2, radius, b.from)} A ${radius} ${radius} 0 ${b.degrees > 181 ? 1 : 0} 1 ${point(size / 2, radius, end)}`}
        stroke={b.color}
        strokeWidth={b.width}
        fill="none"
      />
    );
  });
}
