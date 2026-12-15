import { router } from 'expo-router';

import { IMPACT_MIN_ANSWERS, impactSummary, type HabitImpact, type ImpactDirection } from '@/domain/habitImpacts';
import { Button, EmptyState, Icon, List, ListRow, Text, useTheme, type IconName } from '@/ui';

const ICONS: Record<ImpactDirection, IconName> = { better: 'arrowUp', worse: 'arrowDown', neutral: 'checkCircle' };

export interface StatsHabitsProps {
  impacts: readonly HabitImpact[];
  noWatchData: boolean;
}

/** How each morning-journal habit lines up with your recovery, as rows with the effect. */
export function StatsHabits({ impacts, noWatchData }: StatsHabitsProps) {
  const { colors } = useTheme();
  const tone = (direction: ImpactDirection | null) =>
    direction === 'better' ? colors.success : direction === 'worse' ? colors.danger : colors.textMuted;
  const change = <Button label="Cambiar preguntas" variant="ghost" size="sm" onPress={() => router.push('/settings/journal')} />;

  if (noWatchData || impacts.length === 0) {
    return (
      <EmptyState
        title={noWatchData ? 'Sin datos de tu reloj todavía.' : 'Aún no tienes preguntas de la mañana.'}
        action={
          noWatchData ? (
            <Button label="Conexiones" variant="secondary" onPress={() => router.push('/settings/integrations')} />
          ) : (
            change
          )
        }
      />
    );
  }
  return (
    <>
      <List>
        {impacts.map((impact) => (
          <ListRow
            key={impact.habit}
            title={impact.label}
            subtitle={impactSummary(impact)}
            left={<Icon name={impact.direction ? ICONS[impact.direction] : 'clock'} size={20} color={tone(impact.direction)} />}
          />
        ))}
      </List>
      <Text variant="caption" color="textMuted">
        {`Compara los días que respondes «sí» con los «no» en 90 días, con al menos ${IMPACT_MIN_ANSWERS} de cada. Es una relación en tus datos, no una prueba.`}
      </Text>
      {change}
    </>
  );
}
