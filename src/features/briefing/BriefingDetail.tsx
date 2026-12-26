import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useMetrics } from '@/data/queries';
import type { TermId } from '@/domain/glossary';
import type { Briefing, ISODate } from '@/domain/types';
import { ReadinessRing } from '@/features/checkin/ReadinessRing';
import { useReadiness } from '@/features/checkin/useReadiness';
import { localNight } from '@/features/morning/morningModel';
import { watchName } from '@/features/settings/watchBrand';
import { readinessWord } from '@/features/today/todayModel';
import { Button, ErrorNotice, FadeInView, InfoButton, Metric, Row, Screen, Text, space } from '@/ui';
import { errorMessage } from '@/lib/logger';

import { afterFirstSentence, dataAttribution, firstSentence, hasSleepData, noSleepNote, paragraphsOf, sleepFacts, withoutGreeting, type SleepFact } from './briefingModel';
import { Skeleton } from './Skeleton';
import { useBriefingController, type BriefingController } from './useBriefingController';
import { useBriefingPlayer, type BriefingPlayer } from './useBriefingPlayer';

/** The figures of the night that need explaining, by `sleepFacts` key. */
const FACT_INFO: Readonly<Partial<Record<SleepFact['key'], TermId>>> = { score: 'sleepScore', hrv: 'hrv', battery: 'bodyBattery' };

/** Room for the pinned play button at the bottom. */
const PLAYER_CLEARANCE = 120;

/** The report: first sentence, then «Leer más» with the rest as readable paragraphs. */
function Report({ script: full }: { script: string }) {
  const [open, setOpen] = useState(false);
  const script = useMemo(() => withoutGreeting(full), [full]);
  const rest = useMemo(() => paragraphsOf(afterFirstSentence(script)), [script]);
  return (
    <View style={styles.report}>
      <Text variant="body">{firstSentence(script)}</Text>
      {open ? (
        <FadeInView onMount style={styles.report}>
          {rest.map((paragraph) => (
            <Text key={paragraph} variant="body" selectable>
              {paragraph}
            </Text>
          ))}
        </FadeInView>
      ) : null}
      {rest.length > 0 ? (
        <Button label={open ? 'Leer menos' : 'Leer más'} variant="ghost" size="sm" onPress={() => setOpen((v) => !v)} style={styles.link} />
      ) : null}
    </View>
  );
}

interface ReadyProps {
  briefing: Briefing;
  ctrl: BriefingController;
  player: BriefingPlayer;
  /** "Datos de Garmin" / "Datos de COROS" / "Datos de Apple Salud" (null: nothing to credit). */
  attribution: string | null;
}

function ReadyContent({ briefing, ctrl, player, attribution }: ReadyProps) {
  const sleep = briefing.sleep && hasSleepData(briefing.sleep) ? briefing.sleep : null;
  const facts = sleepFacts(sleep);
  return (
    <>
      <Text variant="title" accessibilityRole="header">
        {briefing.headline}
      </Text>
      {facts.length > 0 ? (
        <View style={styles.night}>
          {facts.map((fact) => (
            <Metric key={fact.key} size="small" value={fact.value} label={fact.label} info={FACT_INFO[fact.key]} />
          ))}
        </View>
      ) : ctrl.watch !== 'connected' ? (
        <Text variant="caption" color="textMuted">
          {noSleepNote(ctrl.brand)}
        </Text>
      ) : null}
      <Report script={briefing.script} />
      {briefing.focus ? <Text variant="bodyStrong">{briefing.focus}</Text> : null}
      <View style={styles.actions}>
        <Button
          label="Actualizar"
          variant="ghost"
          size="sm"
          loading={ctrl.generating}
          onPress={() => {
            player.stop();
            void ctrl.generate(true);
          }}
          accessibilityHint={`Vuelve a leer tu ${watchName(ctrl.brand)} y reescribe el informe`}
        />
        <Button label="Mis respuestas" variant="ghost" size="sm" onPress={() => router.push('/checkin')} />
      </View>
      {ctrl.error ? <ErrorNotice message={errorMessage(ctrl.error, 'No he podido actualizar tu informe.')} onRetry={ctrl.retry} /> : null}
      {briefing.engine === 'rules' || attribution ? (
        <Text variant="caption" color="textFaint">
          {[briefing.engine === 'rules' ? 'Informe automático' : null, attribution].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
    </>
  );
}

/** One play button: play, pause and resume the voice. */
function PlayButton({ script, player }: { script: string; player: BriefingPlayer }) {
  const label = player.mode === 'playing' ? 'Pausar' : player.mode === 'paused' ? 'Seguir' : 'Escuchar';
  return <Button label={label} icon={player.mode === 'playing' ? 'pause' : 'play'} size="lg" fullWidth onPress={() => player.toggle(script)} />;
}

function LoadingSkeleton() {
  return (
    <View style={styles.report}>
      <Skeleton height={28} width="85%" />
      <Skeleton height={28} width="50%" />
      <Skeleton height={16} />
      <Skeleton height={16} width="70%" />
    </View>
  );
}

/** Full report: generates when missing, `autoplay` reads it aloud once ready. */
export function BriefingDetail({ date, autoplay }: { date: ISODate; autoplay: boolean }) {
  const ctrl = useBriefingController(date);
  const player = useBriefingPlayer();
  const metrics = useMetrics({ from: date, to: date });
  const { readiness, metrics: history } = useReadiness(date);
  const generatedRef = useRef(false);
  const autoplayRef = useRef(autoplay);
  const { state, briefing } = ctrl;

  // Opening the briefing (widget, notification, «Informe») prepares it when missing, but only
  // once the session and the first fetch of the briefing + integrations have settled (cold start).
  useEffect(() => {
    if (!ctrl.settled || generatedRef.current || (state !== 'empty' && state !== 'connect-watch')) return;
    generatedRef.current = true;
    void ctrl.generate();
  }, [ctrl.settled, state]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!autoplayRef.current || !briefing) return;
    autoplayRef.current = false;
    player.play(briefing.script);
  }, [briefing]); // eslint-disable-line react-hooks/exhaustive-deps

  const attribution = dataAttribution((metrics.data ?? []).filter((m) => m.date === date), {
    brand: ctrl.brand,
    watchConnected: ctrl.watch === 'connected',
    hasSleep: hasSleepData(briefing?.sleep),
  });
  // Before the report arrives the phone already knows last night.
  const night = useMemo(() => localNight(history, date), [history, date]);
  const shown = briefing && !briefing.sleep && night ? { ...briefing, sleep: night } : briefing;

  return (
    <Screen
      inSheet
      contentStyle={shown ? { paddingBottom: PLAYER_CLEARANCE } : undefined}
      footer={shown ? <PlayButton script={shown.script} player={player} /> : undefined}>
      {readiness ? (
        <View style={styles.head}>
          <ReadinessRing readiness={readiness} size={56} />
          <Row gap="xs">
            <Text variant="heading">{readinessWord(readiness.level)}</Text>
            <InfoButton term="readiness" />
          </Row>
        </View>
      ) : null}
      {shown ? (
        <FadeInView style={styles.body}>
          <ReadyContent briefing={shown} ctrl={ctrl} player={player} attribution={attribution} />
        </FadeInView>
      ) : null}
      {state === 'loading' || state === 'generating' || state === 'empty' || state === 'connect-watch' ? <LoadingSkeleton /> : null}
      {state === 'error' ? <ErrorNotice message={errorMessage(ctrl.error, 'No he podido preparar tu informe.')} onRetry={ctrl.retry} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  body: { gap: space.xl },
  night: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xl, rowGap: space.md },
  report: { gap: space.sm },
  link: { alignSelf: 'flex-start', marginLeft: -space.md },
  actions: { flexDirection: 'row', gap: space.xs, marginLeft: -space.md },
});
