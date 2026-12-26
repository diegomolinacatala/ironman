import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatDistance, formatDuration } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { Race } from '@/domain/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { CoachFigure } from '@/features/buddy/CoachFigure';
import { BreathCircle } from '@/features/stress/BreathingSession';
import { PHASE_LABEL, breathAt, clockText } from '@/features/stress/breathingModel';
import { Button, Chip, List, ListRow, Metric, ProgressBar, Screen, Text, haptics, space, sportIcon, useTheme } from '@/ui';

import {
  MINDSET_STEPS,
  PHRASES,
  WALL_PLANS,
  WALL_SAFETY,
  visionLines,
  wallLine,
  type MindsetStepId,
  type Preparation,
} from './mindsetModel';
import { raceShortName } from './raceModel';

const TICK_MS = 1000;
const FIGURE = 72;

export interface MindsetSessionProps {
  race: Race;
  preparation: Preparation;
  onDone: (phrase: string) => void;
  onPostpone: () => void;
}

/**
 * The coach's five minutes before an important race, one thing per screen. «Seguir» waits for the time of each step
 * (a vibration tells, for the ones with the eyes closed); «Ahora no» only puts it off to the next entry.
 */
export function MindsetSession({ race, preparation, onDone, onPostpone }: MindsetSessionProps) {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const look = useBuddyLook();
  const [index, setIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [phrase, setPhrase] = useState<string>(PHRASES[0]);
  const step = MINDSET_STEPS[index] ?? MINDSET_STEPS[0]!;
  const left = Math.max(0, step.sec - elapsed);
  const ready = left === 0;
  const last = index === MINDSET_STEPS.length - 1;

  useEffect(() => {
    if (ready) {
      haptics.success();
      return undefined;
    }
    const timer = setInterval(() => setElapsed((s) => s + 1), TICK_MS);
    return () => clearInterval(timer);
  }, [ready, index]);

  const next = () => {
    if (last) {
      onDone(phrase);
      return;
    }
    setIndex(index + 1);
    setElapsed(0);
  };
  const label = last ? 'Listo' : 'Seguir';

  return (
    <Screen
      key={step.id}
      title={step.title}
      headerRight={<CoachFigure sport={race.distance.startsWith('run_') ? 'run' : 'brick'} look={look} size={FIGURE} waving={last} />}
      footer={
        <View style={styles.footer}>
          <Button label={ready ? label : `${label} en ${clockText(left)}`} size="lg" fullWidth disabled={!ready} onPress={next} />
          <Button label="Ahora no" variant="ghost" fullWidth onPress={onPostpone} />
        </View>
      }>
      <ProgressBar value={(index + 1) / MINDSET_STEPS.length} height={4} accessibilityLabel={`Paso ${index + 1} de ${MINDSET_STEPS.length}`} />
      <StepBody id={step.id} race={race} preparation={preparation} elapsed={elapsed} ready={ready} phrase={phrase} onPhrase={setPhrase} />
    </Screen>
  );
}

interface StepBodyProps {
  id: MindsetStepId;
  race: Race;
  preparation: Preparation;
  elapsed: number;
  ready: boolean;
  phrase: string;
  onPhrase: (phrase: string) => void;
}

function StepBody({ id, race, preparation, elapsed, ready, phrase, onPhrase }: StepBodyProps) {
  const theme = useTheme();
  switch (id) {
    case 'breathe': {
      const breath = breathAt(elapsed);
      return (
        <View style={styles.center}>
          <BreathCircle phase={breath.phase} phaseLeft={breath.phaseLeft} active={!ready} />
          <Text variant="display">{ready ? 'Bien' : PHASE_LABEL[breath.phase]}</Text>
          <Text variant="body" color="textMuted" align="center">
            {`Cinco minutos para ${raceShortName(race.name)}.`}
          </Text>
        </View>
      );
    }
    case 'work':
      return preparation.sessions === 0 ? (
        <Text variant="title">Has llegado hasta la salida. Eso ya cuenta.</Text>
      ) : (
        <>
          <View style={styles.metrics}>
            <Metric value={preparation.sessions} label={preparation.sessions === 1 ? 'sesión' : 'sesiones'} />
            <Metric value={Math.round(preparation.minutes / 60)} unit="h" label="entrenando" />
            <Metric value={preparation.weeks} label={preparation.weeks === 1 ? 'semana' : 'semanas'} />
          </View>
          <List>
            {preparation.bySport.map((s) => (
              <ListRow
                key={s.sport}
                icon={sportIcon(s.sport)}
                iconColor={theme.sport(s.sport).base}
                title={sportLabel(s.sport)}
                value={s.distanceM > 0 ? formatDistance(s.distanceM, s.sport) : formatDuration(s.minutes)}
              />
            ))}
          </List>
          <Text variant="body">Todo esto sale contigo a competir.</Text>
        </>
      );
    case 'best':
      return preparation.best.length === 0 ? (
        <Text variant="title">Piensa en un día en que dudaste y saliste igualmente. Eso es lo que llevas a la carrera.</Text>
      ) : (
        <>
          <List>
            {preparation.best.map((b) => (
              <ListRow key={b.label} title={b.label} value={b.value} />
            ))}
          </List>
          <Text variant="body">Elige una y recuerda cómo te sentiste al acabar.</Text>
        </>
      );
    case 'wall':
      return (
        <>
          <Text variant="body">{wallLine(race.distance)}</Text>
          <View style={styles.lines}>
            {WALL_PLANS.map((p) => (
              <View key={p.when} style={styles.plan}>
                <Text variant="heading">{p.when},</Text>
                <Text variant="body">{p.then}</Text>
              </View>
            ))}
          </View>
          {preparation.toughest ? (
            <View style={styles.plan}>
              <Text variant="heading">Ya has podido con algo así</Text>
              <Text variant="body">{preparation.toughest.title}</Text>
              <Text variant="callout" color="textMuted">
                {preparation.toughest.detail}
              </Text>
            </View>
          ) : null}
          <Text variant="caption" color="textMuted">
            {WALL_SAFETY}
          </Text>
        </>
      );
    case 'see':
      return (
        <>
          <Text variant="body" color="textMuted">
            Léelo, cierra los ojos y recórrela. El móvil vibra al acabar.
          </Text>
          <View style={styles.lines}>
            {visionLines(race.distance, race.goal).map((line) => (
              <Text key={line} variant="title">
                {line}
              </Text>
            ))}
          </View>
        </>
      );
    case 'phrase':
      return (
        <>
          <Text variant="body">Para repetirla cuando pese.</Text>
          <View style={styles.chips}>
            {PHRASES.map((p) => (
              <Chip key={p} label={p} selected={p === phrase} onPress={() => onPhrase(p)} />
            ))}
          </View>
          <Text variant="title">El trabajo ya está hecho. Tú puedes con todo.</Text>
        </>
      );
  }
}

const styles = StyleSheet.create({
  footer: { gap: space.xs },
  center: { alignItems: 'center', gap: space.lg },
  metrics: { flexDirection: 'row', justifyContent: 'space-between' },
  lines: { gap: space.lg },
  plan: { gap: space.xxs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
