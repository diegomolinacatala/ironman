import { StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import type { Figure, Muscle } from '@/domain/gym/types';
import { space, Text, useTheme } from '@/ui';

import { BODY, HALF_WIDTH, HEIGHT, type Side } from './bodyShapes';
import { musclesSentence } from './muscleModel';

const GAP = 8;
/** Greys of the theme, a step apart so that body and muscles read on every background, and the teal of the coach's shirt: green, orange and red are kept for the compliance states. */
const PALETTE = {
  light: { body: '#E2E2E7', muscle: '#C7C7CE', primary: '#0F857F', secondary: '#86CBC6' },
  dark: { body: '#34373E', muscle: '#50545D', primary: '#34D3CA', secondary: '#27817C' },
  night: { body: '#2C3850', muscle: '#48566F', primary: '#34D3CA', secondary: '#278A84' },
};

export interface MuscleMapProps {
  figure: Figure;
  primary: readonly Muscle[];
  secondary: readonly Muscle[];
  width: number;
  view?: Side | 'both';
  /** On the night blue of the coach mode, whatever the theme. */
  night?: boolean;
  /** «Principales» and «Secundarios» under the drawing. */
  legend?: boolean;
}

/** A man's or a woman's body with the worked muscles highlighted. */
export function MuscleMap({ figure, primary, secondary, width, view = 'both', night = false, legend = false }: MuscleMapProps) {
  const { colors, isDark } = useTheme();
  const paint = PALETTE[night ? 'night' : isDark ? 'dark' : 'light'];
  const ink = night ? '#FFFFFF' : colors.textMuted;
  const sides: Side[] = view === 'both' ? ['front', 'back'] : [view];
  const boxWidth = sides.length * (HALF_WIDTH * 2 + GAP) - GAP;
  const colorOf = (m: Muscle) => (primary.includes(m) ? paint.primary : secondary.includes(m) ? paint.secondary : paint.muscle);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={musclesSentence(primary, secondary)} style={{ width }}>
      <Svg width={width} height={(width * HEIGHT) / boxWidth} viewBox={`0 0 ${boxWidth} ${HEIGHT}`}>
        {sides.map((side, i) => {
          const { body, relief, muscles } = BODY[figure][side];
          return (
            <G key={side} transform={`translate(${HALF_WIDTH + i * (HALF_WIDTH * 2 + GAP)} 0)`}>
              {body.map((d) => (
                <Path key={d} d={d} fill={paint.body} />
              ))}
              <Path d={relief} fill={paint.muscle} fillOpacity={0.6} />
              {muscles.map(([muscle, d]) => (
                <Path key={muscle} d={d} fill={colorOf(muscle)} testID={`${side}-${muscle}`} />
              ))}
            </G>
          );
        })}
      </Svg>
      {legend ? (
        <View style={styles.legend}>
          {primary.length > 0 ? <Key color={paint.primary} label="Principales" text={ink} /> : null}
          {secondary.length > 0 ? <Key color={paint.secondary} label="Secundarios" text={ink} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function Key({ color, label, text }: { color: string; label: string; text: string }) {
  return (
    <View style={styles.key}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text variant="caption" style={{ color: text }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.lg, rowGap: space.xs, marginTop: space.md },
  key: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
