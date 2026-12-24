/**
 * The cards of the Estadísticas rewind, top to bottom: hero, consistency, disciplines,
 * intensity, timeline, easy runs, records and totals. Each one is a picture with one big figure.
 */
import { StyleSheet, View } from 'react-native';

import { formatDayMedium } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { IntensitySplit, PeriodStats, StatsPeriod } from '@/domain/periodStats';
import type { Intensity } from '@/domain/types';
import { Icon, Metric, ProgressRing, Text, intensityColor, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

import { formatHours } from '../progress/format';
import { DayGrid, PaceLine, ShareBar, TimelineChart } from './charts';
import { StatCard } from './StatCard';
import {
  changeText,
  distanceText,
  efficiencyText,
  heroHours,
  intensitySpoken,
  paceLabel,
  percent,
  polarizationText,
  sportLine,
} from './statsModel';

// ---------------------------------------------------------------------------

export function HeroCard({ stats, previous }: { stats: PeriodStats; previous: StatsPeriod }) {
  const { colors, sport } = useTheme();
  const hours = heroHours(stats.totalMinutes);
  const change = changeText(stats, previous);
  const up = (stats.change ?? 0) >= 0;
  const spoken = `${stats.period.label}: ${hours.value} ${hours.unit === 'h' ? 'horas' : 'minutos'} de entreno en ${stats.sessions} sesiones.${change ? ` ${change}.` : ''}`;
  return (
    <View accessible accessibilityLabel={spoken} style={[styles.hero, { backgroundColor: colors.surface }]}>
      <View style={styles.heroLine}>
        <Text variant="hero">{hours.value}</Text>
        <Text variant="title" color="textMuted">
          {hours.unit}
        </Text>
      </View>
      <Text variant="bodyStrong">{`${stats.sessions} ${stats.sessions === 1 ? 'sesión' : 'sesiones'} · ${stats.trainedDays} ${stats.trainedDays === 1 ? 'día' : 'días'}`}</Text>
      {change ? (
        <View style={styles.changeRow}>
          <Icon name={up ? 'arrowUp' : 'arrowDown'} size={14} color={colors.textMuted} />
          <Text variant="callout" color="textMuted">
            {change}
          </Text>
        </View>
      ) : null}
      <ShareBar
        parts={stats.bySport.map((s) => ({
          key: s.sport,
          share: s.share,
          color: sport(s.sport).base,
        }))}
        height={10}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------

export function ConsistencyCard({ stats }: { stats: PeriodStats }) {
  const { colors } = useTheme();
  const base = Math.max(1, stats.elapsedDays);
  const share = stats.trainedDays / base;
  const spoken = `Días entrenados: ${stats.trainedDays} de ${stats.elapsedDays}. Sesiones dobles: ${stats.doubleDays}. Racha más larga: ${stats.longestStreak} días.`;
  return (
    <StatCard title="Días entrenados" aside={`${stats.trainedDays} de ${stats.elapsedDays}`} accessibilityLabel={spoken}>
      <View style={styles.ringRow}>
        <ProgressRing value={share} size={88} stroke={9} color={colors.accent}>
          <Text variant="metricSmall">{percent(share)}</Text>
        </ProgressRing>
        <View style={styles.ringFigures}>
          <Metric value={String(stats.doubleDays)} label={stats.doubleDays === 1 ? 'día doble' : 'días dobles'} size="small" />
          <Metric value={String(stats.longestStreak)} label="días de racha máxima" size="small" />
        </View>
      </View>
      <DayGrid days={stats.days} scope={stats.period.scope} />
    </StatCard>
  );
}

// ---------------------------------------------------------------------------

export function DisciplinesCard({ stats }: { stats: PeriodStats }) {
  const { sport } = useTheme();
  const spoken = `Tiempo por disciplina: ${stats.bySport.map((s) => `${sportLabel(s.sport)} ${formatHours(s.minutes)}, ${percent(s.share)}`).join('; ')}.`;
  return (
    <StatCard title="Disciplinas" aside={formatHours(stats.totalMinutes)} accessibilityLabel={spoken}>
      <ShareBar
        parts={stats.bySport.map((s) => ({
          key: s.sport,
          share: s.share,
          color: sport(s.sport).base,
        }))}
        height={18}
      />
      <View style={styles.rows}>
        {stats.bySport.map((s) => (
          <View key={s.sport} style={styles.sportRow}>
            <Icon name={s.sport} size={22} color={sport(s.sport).base} />
            <View style={styles.sportText}>
              <Text variant="bodyStrong">{sportLabel(s.sport)}</Text>
              <Text variant="caption" color="textMuted">
                {sportLine(s)}
              </Text>
            </View>
            <Text variant="metricSmall">{percent(s.share)}</Text>
          </View>
        ))}
      </View>
    </StatCard>
  );
}

// ---------------------------------------------------------------------------

const HISTOGRAM_ZONES = ['recovery', 'endurance', 'tempo', 'threshold', 'vo2'] as const;
const ZONE_SHORT: Record<(typeof HISTOGRAM_ZONES)[number], string> = {
  recovery: 'Rec',
  endurance: 'Z2',
  tempo: 'Tempo',
  threshold: 'Umbral',
  vo2: 'VO2',
};

/** One histogram: a column per zone, the share on top, coloured by zone. */
function ZoneHistogram({ split }: { split: IntensitySplit }) {
  const shareOf = (zone: Intensity) => split.parts.find((p) => p.intensity === zone)?.share ?? 0;
  const max = Math.max(0.01, ...HISTOGRAM_ZONES.map(shareOf));
  const room = 88;
  return (
    <View style={styles.histogram}>
      {HISTOGRAM_ZONES.map((zone) => {
        const share = shareOf(zone);
        return (
          <View key={zone} style={styles.histColumn}>
            <Text variant="caption" color={share > 0 ? 'text' : 'textFaint'} style={styles.histValue}>
              {share > 0 ? percent(share) : '–'}
            </Text>
            <View style={[styles.histTrack, { height: room }]}>
              <View
                style={{
                  height: share > 0 ? Math.max(4, (share / max) * room) : 3,
                  borderRadius: radius.sm / 2,
                  backgroundColor: intensityColor[zone],
                  opacity: share > 0 ? 1 : 0.25,
                }}
              />
            </View>
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              {ZONE_SHORT[zone]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function IntensityCard({ stats }: { stats: PeriodStats }) {
  const { sport } = useTheme();
  const all = stats.intensity.find((s) => s.sport === null);
  if (!all) return null;
  const splits = [all, ...stats.intensity.filter((s) => s.sport !== null)];
  const spoken = `Intensidad. ${stats.intensity.map((s) => intensitySpoken(s.sport, s.parts)).join('. ')}.`;
  return (
    <StatCard title="Intensidad" info="intensitySplit" aside={polarizationText(all.easyShare)} accessibilityLabel={spoken}>
      {splits.map((split) => (
        <View key={split.sport ?? 'all'} style={styles.intensityBlock}>
          <View style={styles.intensityHead}>
            {split.sport ? <Icon name={split.sport} size={18} color={sport(split.sport).base} /> : null}
            <Text variant="bodyStrong" style={styles.flex}>
              {split.sport ? sportLabel(split.sport) : 'Todo'}
            </Text>
            <Text variant="caption" color="textMuted">
              {formatHours(split.minutes)}
            </Text>
          </View>
          <ZoneHistogram split={split} />
        </View>
      ))}
    </StatCard>
  );
}

// ---------------------------------------------------------------------------

export function TimelineCard({ stats }: { stats: PeriodStats }) {
  const scope = stats.period.scope;
  const average = scope === 'week' ? null : `${formatHours(stats.weeklyAverageMinutes)} por semana`;
  const busiest = [...stats.timeline].sort((a, b) => b.minutes - a.minutes)[0];
  const spoken = `Evolución${average ? `, media de ${average}` : ''}. ${busiest && busiest.minutes > 0 ? `Máximo: ${busiest.label}, ${formatHours(busiest.minutes)}.` : ''}`;
  return (
    <StatCard title={scope === 'year' ? 'Mes a mes' : 'Día a día'} aside={average ?? undefined} accessibilityLabel={spoken}>
      <TimelineChart buckets={stats.timeline} scope={scope} />
    </StatCard>
  );
}

// ---------------------------------------------------------------------------

export function EasyRunsCard({ stats, previous }: { stats: PeriodStats; previous: StatsPeriod }) {
  const { colors, sport } = useTheme();
  const easy = stats.easyRuns;
  if (!easy) return null;
  const paceDelta = easy.previous ? easy.pace - easy.previous.pace : null;
  const hrDelta = easy.previous?.avgHr != null && easy.avgHr != null ? easy.avgHr - easy.previous.avgHr : null;
  const deltaLine = efficiencyText(paceDelta, hrDelta, previous);
  const spoken = `Rodajes suaves: ${easy.count}, ritmo medio ${paceLabel(easy.pace)}${easy.avgHr != null ? ` a ${Math.round(easy.avgHr)} pulsaciones` : ''}.${deltaLine ? ` ${deltaLine}.` : ''}`;
  return (
    <StatCard title="Rodajes suaves" info="easyRuns" aside={`${easy.count} ${easy.count === 1 ? 'rodaje' : 'rodajes'}`} accessibilityLabel={spoken}>
      <View style={styles.easyFigures}>
        <Metric value={paceLabel(easy.pace)} unit="/km" label="ritmo medio" size="small" />
        {easy.avgHr != null ? <Metric value={String(Math.round(easy.avgHr))} unit="ppm" label="pulso medio" size="small" /> : null}
      </View>
      {deltaLine ? (
        <View style={styles.changeRow}>
          <Icon name={(paceDelta ?? 0) <= 0 ? 'arrowUp' : 'arrowDown'} size={14} color={colors.textMuted} />
          <Text variant="callout" color="textMuted" style={styles.flex}>
            {deltaLine}
          </Text>
        </View>
      ) : null}
      {easy.points.length >= 2 ? <PaceLine points={easy.points} color={sport('run').base} /> : null}
    </StatCard>
  );
}

// ---------------------------------------------------------------------------

export function RecordsCard({ stats }: { stats: PeriodStats }) {
  const { sport, colors } = useTheme();
  if (stats.records.length === 0) return null;
  const spoken = `Récords: ${stats.records.map((r) => `${r.label}, ${r.value}, ${formatDayMedium(r.date)}`).join('; ')}.`;
  return (
    <StatCard title="Récords" accessibilityLabel={spoken}>
      <View style={styles.recordGrid}>
        {stats.records.map((r) => (
          <View key={r.key} style={[styles.record, { backgroundColor: colors.surfaceAlt }]}>
            <Icon name={r.sport} size={18} color={sport(r.sport).base} />
            <Text variant="metricSmall">{r.value}</Text>
            <Text variant="caption" color="textMuted" numberOfLines={2}>
              {`${r.label} · ${formatDayMedium(r.date)}`}
            </Text>
          </View>
        ))}
      </View>
    </StatCard>
  );
}

// ---------------------------------------------------------------------------

export function TotalsCard({ stats }: { stats: PeriodStats }) {
  const { colors } = useTheme();
  const distance = (s: 'run' | 'bike' | 'swim') => stats.bySport.find((x) => x.sport === s)?.distanceM ?? 0;
  const items: { key: string; value: string; label: string }[] = [];
  if (distance('run') > 0)
    items.push({
      key: 'run',
      value: distanceText('run', distance('run')),
      label: 'corriendo',
    });
  if (distance('bike') > 0)
    items.push({
      key: 'bike',
      value: distanceText('bike', distance('bike')),
      label: 'en bici',
    });
  if (distance('swim') > 0)
    items.push({
      key: 'swim',
      value: distanceText('swim', distance('swim')),
      label: 'nadando',
    });
  if (stats.loadTotal > 0)
    items.push({
      key: 'load',
      value: String(Math.round(stats.loadTotal)),
      label: 'de carga',
    });
  if (stats.kcalTotal > 0)
    items.push({
      key: 'kcal',
      value: `${Math.round(stats.kcalTotal).toLocaleString('es-ES')}`,
      label: 'kcal',
    });
  const planShare = stats.plan.due > 0 ? stats.plan.done / stats.plan.due : null;
  const spoken = `${items.map((i) => `${i.value} ${i.label}`).join(', ')}.${planShare != null ? ` Plan cumplido: ${stats.plan.done} de ${stats.plan.due} sesiones.` : ''}`;
  if (items.length === 0 && planShare == null) return null;
  return (
    <StatCard title="En números" info={stats.loadTotal > 0 ? 'load' : undefined} accessibilityLabel={spoken}>
      {planShare != null ? (
        <View style={styles.ringRow}>
          <ProgressRing value={planShare} size={64} stroke={7} color={colors.success}>
            <Text variant="caption">{percent(planShare)}</Text>
          </ProgressRing>
          <View style={styles.flex}>
            <Text variant="bodyStrong">Plan cumplido</Text>
            <Text variant="callout" color="textMuted">{`${stats.plan.done} de ${stats.plan.due} sesiones planificadas`}</Text>
          </View>
        </View>
      ) : null}
      <View style={styles.totals}>
        {items.map((i) => (
          <View key={i.key} style={styles.total}>
            <Metric value={i.value} label={i.label} size="small" />
          </View>
        ))}
      </View>
    </StatCard>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radius.xl,
    ...continuous,
    padding: space.xl,
    gap: space.sm,
  },
  heroLine: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  ringRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  ringFigures: { flex: 1, gap: space.sm },
  rows: { gap: space.md },
  sportRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sportText: { flex: 1 },
  intensityBlock: { gap: space.xs },
  intensityHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  histogram: { flexDirection: 'row', gap: space.sm },
  histColumn: { flex: 1, alignItems: 'stretch', gap: 4 },
  histValue: { textAlign: 'center' },
  histTrack: { justifyContent: 'flex-end' },
  easyFigures: { flexDirection: 'row', gap: space.xl },
  flex: { flex: 1 },
  recordGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  record: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.xxs,
  },
  totals: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  total: { width: '50%' },
});
