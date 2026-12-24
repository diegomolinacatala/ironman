import { router } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions } from 'react-native';
import type Animated from 'react-native-reanimated';

import type { TermId } from '@/domain/glossary';
import type { ActivityDetail, CompletedData, Sport, Thresholds, UUID } from '@/domain/types';
import { LineChart } from '@/features/progress/LineChart';
import type { ActivityStat } from '@/features/social/activityModel';
import { Chip, Disclosure, FadeInView, InfoButton, Metric, Row, Section, Segmented, Text, radius, sectionGap, space, titleGap, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

import { ActivityMap } from './ActivityMap';
import { DataTable } from './DataTable';
import { PowerBands } from './PowerBands';
import { powerBands, powerCurveModel, type PowerCurveModel } from './powerModel';
import { SeriesCard } from './SeriesCard';
import { axisTicks, focusPlace, hasDistance, pointCount, positions, seriesModels, zonesOf, type Axis, type Focus } from './streamModel';
import { bestsTable, climbsTable, highlight, lapsTable, powerTable, routeTable, setsTable, splitsTable, type TableRow } from './tableModel';
import { ZoneRows } from './ZoneRows';

const AXES: { value: Axis; label: string }[] = [
  { value: 'distance', label: 'Distancia' },
  { value: 'time', label: 'Tiempo' },
];
/** With larger text three figures do not fit in a row. */
const THREE_COLUMNS_MAX_SCALE = 1.15;
/** Room left above the map when a table brings it back into view: the compact bar of `Screen` and some air. */
const REVEAL_MARGIN = 56;

export interface ActivityBodyProps {
  sport: Sport;
  completed: CompletedData;
  /** Series of the session; null when no watch file brought them. */
  detail: ActivityDetail | null | undefined;
  polyline: string | null | undefined;
  figures: readonly ActivityStat[];
  /** The athlete's own session: its id, their thresholds and their weight. Absent for a friend's. */
  own?: { workoutId: UUID; thresholds: Thresholds | null; weightKg?: number | null };
  /** Line under the athlete's own heart rate: who else sees it. */
  heartNote?: ReactNode;
  /** The scroll view of the screen: a tap on a split goes back up to the map and the charts. */
  scrollRef: RefObject<Animated.ScrollView | null>;
}

/**
 * A finished session whole, the athlete's or a friend's (docs/ARCHITECTURE.md §37): figures, map, one chart
 * per series read at the same point, splits, laps, best efforts, power and the other times over the route.
 */
export function ActivityBody({ sport, completed, detail, polyline, figures, own, heartNote, scrollRef }: ActivityBodyProps) {
  const theme = useTheme();
  const color = theme.sport(sport).base;
  const columns = useWindowDimensions().fontScale <= THREE_COLUMNS_MAX_SCALE ? 3 : 2;
  const [axis, setAxis] = useState<Axis>('distance');
  const [ranging, setRanging] = useState(false);
  const [focus, setFocus] = useState<Focus | null>(null);
  /** Row of a table the focus came from. */
  const [rowKey, setRowKey] = useState<string | null>(null);
  /** The charts take the place of their skeletons only when they were not there on opening. */
  const [waited] = useState(detail === undefined);
  const top = useRef(0);
  const mapTop = useRef(0);

  const streams = detail?.streams ?? null;
  const models = useMemo(() => (detail ? seriesModels(detail, sport, completed) : []), [detail, sport, completed]);
  const count = detail ? pointCount(detail) : 0;
  const at = useMemo(() => (streams ? positions(streams, count, axis) : []), [streams, count, axis]);
  const xTicks = useMemo(() => (streams ? axisTicks(streams, count, axis, sport) : []), [streams, count, axis, sport]);
  const tables = useMemo(
    () =>
      detail
        ? {
            splits: splitsTable(detail, sport),
            laps: lapsTable(detail, sport),
            climbs: climbsTable(detail.streams, sport),
            sets: setsTable(detail.streams),
            bests: bestsTable(detail.streams, sport),
            power: powerTable(detail.streams, own?.weightKg),
            curve: powerCurveModel(detail.streams),
            bands: powerBands(detail.streams),
          }
        : null,
    [detail, sport, own?.weightKg],
  );
  const notable = streams ? highlight(streams, sport) : null;
  const place = focus && streams ? focusPlace(streams, sport, focus) : null;

  const read = (next: Focus | null) => {
    setFocus(next);
    setRowKey(null);
  };
  const readRow = (row: TableRow) => {
    if (!row.focus || row.key === rowKey) return read(null);
    setFocus(row.focus);
    setRowKey(row.key);
    AccessibilityInfo.announceForAccessibility(row.focus.label ?? '');
    scrollRef.current?.scrollTo({ y: Math.max(0, top.current + mapTop.current - REVEAL_MARGIN), animated: true });
  };

  return (
    <View
      style={styles.body}
      onLayout={(e) => {
        top.current = e.nativeEvent.layout.y;
      }}>
      {figures.length > 0 ? (
        <View style={styles.summary}>
          <View style={styles.grid}>
            {figures.map((f) => (
              <View key={f.label} style={{ width: `${100 / columns}%` }}>
                <Metric value={f.value} unit={f.unit} label={f.label} info={f.info} size="small" />
              </View>
            ))}
          </View>
          {notable ? <Text variant="bodyStrong">{notable}</Text> : null}
        </View>
      ) : null}
      {polyline ? (
        <View
          onLayout={(e) => {
            mapTop.current = e.nativeEvent.layout.y;
          }}>
          <ActivityMap polyline={polyline} sport={sport} cut={!own} streams={streams} models={models} focus={focus} />
        </View>
      ) : null}
      {detail && models.length > 0 ? (
        <View
          onLayout={(e) => {
            if (!polyline) mapTop.current = e.nativeEvent.layout.y;
          }}>
          <FadeInView onMount={waited} style={styles.cards}>
            <View style={styles.controls}>
              {hasDistance(detail.streams) ? (
                <View style={styles.axis}>
                  <Segmented options={AXES} value={axis} onChange={setAxis} accessibilityLabel="Eje de las gráficas" />
                </View>
              ) : null}
              <Chip
                label="Tramo"
                selected={ranging}
                onPress={() => {
                  setRanging((v) => !v);
                  read(null);
                }}
              />
            </View>
            {models.map((model, i) => {
              const zones = zonesOf(model.key, detail, sport, own?.thresholds);
              // The athlete's own has it on its steps; once per screen.
              const explain = !own && models.findIndex((m) => zonesOf(m.key, detail, sport)) === i;
              return (
                <SeriesCard key={model.key} model={model} at={at} xTicks={xTicks} color={color} focus={focus} place={place} ranging={ranging} onFocus={read}>
                  {zones && explain ? <Explained label="Zonas" term="zones" /> : null}
                  {zones ? <ZoneRows zones={zones} series={model.key} sport={sport} /> : null}
                  {model.key === 'heart' ? heartNote : null}
                </SeriesCard>
              );
            })}
          </FadeInView>
        </View>
      ) : null}
      {tables && tables.splits.rows.length > 0 ? (
        <Section title="Parciales">
          <DataTable table={tables.splits} color={color} selectedKey={rowKey} onPress={readRow} />
        </Section>
      ) : null}
      {tables && tables.laps.rows.length > 0 ? (
        <Section title="Vueltas">
          <DataTable table={tables.laps} color={color} selectedKey={rowKey} onPress={readRow} />
        </Section>
      ) : null}
      {tables && tables.sets.rows.length > 0 ? (
        <Section title="Series">
          <DataTable table={tables.sets} selectedKey={rowKey} onPress={readRow} />
        </Section>
      ) : null}
      {tables && tables.climbs.rows.length > 0 ? (
        <Section title="Subidas" info="climbs">
          <DataTable table={tables.climbs} selectedKey={rowKey} onPress={readRow} />
        </Section>
      ) : null}
      {tables && tables.bests.rows.length > 0 ? (
        <Section title="Mejores marcas">
          <DataTable table={tables.bests} selectedKey={rowKey} onPress={readRow} />
        </Section>
      ) : null}
      {tables?.curve ? (
        <View style={styles.cards}>
          <PowerCurveCard {...tables.curve} color={color} />
          <Disclosure variant="plain" title="Por duración">
            {own?.weightKg ? <Explained label="W/kg" term="wattsPerKg" /> : null}
            <DataTable table={tables.power} selectedKey={rowKey} onPress={readRow} />
          </Disclosure>
          {tables.bands.length > 1 ? (
            <Disclosure variant="plain" title="Reparto de vatios">
              <Explained label="Tramos de 25 W" term="powerSplit" />
              <View style={[styles.card, { backgroundColor: theme.colors.surface }]}>
                <PowerBands bands={tables.bands} color={color} />
              </View>
            </Disclosure>
          ) : null}
        </View>
      ) : null}
      {own && detail && detail.sameRoute.length > 1 ? (
        <Section title="Este recorrido">
          {detail.sameRoute.length > 2 ? (
            <View style={[styles.card, { backgroundColor: theme.colors.surface }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {/* Oldest to newest, faster is higher; the table reads them one by one. */}
              <LineChart
                height={64}
                values={[...detail.sameRoute].reverse().map((s) => (s.seconds > 0 ? s.distanceM / s.seconds : null))}
                selected={detail.sameRoute.length - 1 - detail.sameRoute.findIndex((s) => s.workoutId === own.workoutId)}
              />
            </View>
          ) : null}
          <DataTable
            table={routeTable(detail.sameRoute, own.workoutId, sport)}
            onPress={(row) => row.workoutId && router.push({ pathname: '/workout/[id]', params: { id: row.workoutId } })}
          />
        </Section>
      ) : null}
    </View>
  );
}

function Explained({ label, term }: { label: string; term: TermId }) {
  return (
    <Row gap="xs" style={styles.explained}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <InfoButton term={term} />
    </Row>
  );
}

/** The power curve is read on its own: its axis is a duration, not a moment of the ride. */
function PowerCurveCard({ model, at, xTicks, places, color }: PowerCurveModel & { color: string }) {
  const [focus, setFocus] = useState<Focus | null>(null);
  return <SeriesCard model={model} at={at} xTicks={xTicks} color={color} focus={focus} place={focus ? places[focus.from] : null} ranging={false} onFocus={setFocus} />;
}

const styles = StyleSheet.create({
  body: { gap: sectionGap },
  summary: { gap: space.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg },
  cards: { gap: titleGap },
  card: { borderRadius: radius.lg, ...continuous, padding: space.lg },
  explained: { minHeight: 24 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  axis: { flex: 1 },
});
