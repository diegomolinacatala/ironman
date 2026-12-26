import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useSaveGymSettings, useWorkout } from '@/data/queries';
import { formatDuration } from '@/domain/dates';
import { exerciseById } from '@/domain/gym/catalogue';
import { buildTable, type TableInput } from '@/domain/gym/generator';
import { soloPlan } from '@/domain/gym/pair';
import { planMinutes } from '@/domain/gym/session';
import { tableDraft, tableForWorkout } from '@/domain/gym/steps';
import type { BlockKind, Exercise, Figure, GymSettings, GymTable } from '@/domain/gym/types';
import type { UUID } from '@/domain/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import type { SessionMode } from '@/features/gym/currentSession';
import { useHalfway } from '@/features/gym/hub/useHalfway';
import { ExerciseGuide } from '@/features/gym/library/ExerciseGuide';
import { MuscleMap } from '@/features/gym/muscles/MuscleMap';
import { musclesOf } from '@/features/gym/muscles/muscleModel';
import { readExplained } from '@/features/gym/session/memory';
import { EquipmentSection, FigureSection, PlacePicker } from '@/features/gym/settings/GymFields';
import { useTableInput, type TodayRestriction } from '@/features/gym/useTableInput';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { errorMessage } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, List, Loading, Screen, Section, Sheet, Text, space, useSheetTarget } from '@/ui';

import { RestrictionNote } from './RestrictionNote';
import { NO_EDITS, askedFor, editedTable, type TableEdits, type TableParams } from './tableModel';
import { TableRow } from './TableRow';
import { SwapSheet, WeightSheet } from './TableSheets';
import { useStartTable } from './useStartTable';

/** In place of the table on a day to rest. */
function RestDay({ restriction }: { restriction: TodayRestriction }) {
  const halfway = useHalfway(true);
  return (
    <Screen inSheet>
      {halfway?.map((way, i) => (
        <Button key={i} {...way} variant={i === 0 ? 'primary' : 'secondary'} size="lg" fullWidth />
      ))}
      <RestrictionNote {...restriction} />
      <Button label="Ejercicios" variant="secondary" fullWidth onPress={() => router.push('/gym/exercises')} />
    </Screen>
  );
}

export function TableScreen(params: TableParams) {
  const athlete = useTableInput();
  const save = useSaveGymSettings();
  // Who comes from Hoy has never been asked: it is asked here, and stays while it is being answered.
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<GymSettings | null>(null);
  if (!athlete.isLoading && !athlete.hasSettings && !asking) setAsking(true);
  // The session made for this table: starting again from here is the same one while it is not done.
  const [madeId, setMadeId] = useState<UUID | null>(null);
  const workout = useWorkout(params.workoutId ?? madeId ?? undefined);

  if (athlete.isLoading || (params.workoutId && workout.isLoading)) {
    return (
      <Screen inSheet>
        <Loading label="Cargando tabla" />
      </Screen>
    );
  }
  if (athlete.restriction?.noTraining) return <RestDay restriction={athlete.restriction} />;
  // A link to a run would write exercises over its steps.
  const planned = workout.data?.sport === 'strength' || workout.data?.sport === 'mobility' ? workout.data : null;
  if (params.workoutId && !planned) {
    return (
      <Screen inSheet>
        {workout.error ? (
          <ErrorNotice message={errorMessage(workout.error)} onRetry={() => void workout.refetch()} />
        ) : (
          <EmptyState title="Entreno no encontrado" action={<Button label="Hacer una tabla" variant="secondary" onPress={() => router.replace('/gym')} />} />
        )}
      </Screen>
    );
  }
  // Not read yet, it is the one just made; read as null, it was thrown away.
  const pending = workout.data === undefined ? madeId : planned?.status === 'planned' ? planned.id : null;
  const ofPlan = params.workoutId ? planned : null;
  // Its own table may be a heavy one: on an easy day only its minutes count.
  const source = ofPlan && athlete.input.easy && ofPlan.sport === 'strength' ? { ...ofPlan, steps: [] } : ofPlan;
  const asked = askedFor(params, athlete.input);
  const input = answer ? { ...asked, place: answer.place, equipment: answer.equipment } : asked;
  const mine: GymSettings = { ...(answer ?? athlete.settings), place: input.place };
  const fields = {
    value: mine,
    onChange: (patch: Partial<GymSettings>) => {
      setAnswer({ ...mine, ...patch });
      save.mutate({ ...mine, ...patch });
    },
  };
  return (
    <TableView
      input={input}
      title={ofPlan?.title}
      make={(input) => (source ? tableForWorkout(source, input) : buildTable(input))}
      canRemake={!ofPlan}
      figure={mine.figure}
      canPush={athlete.settings.progress && !athlete.unwell}
      workoutId={pending}
      onCreated={setMadeId}
      // Starting with what was already chosen is an answer too.
      onStart={() => (athlete.hasSettings || answer ? undefined : save.mutate(mine))}
      notice={
        <>
          {athlete.incomplete ? <ErrorNotice message="No se han podido cargar todos tus datos. Esta tabla puede no tener en cuenta tus lesiones ni tus pesos." onRetry={athlete.retry} /> : null}
          {athlete.restriction ? <RestrictionNote {...athlete.restriction} /> : null}
          {asking ? (
            <>
              <Section title="Dónde">
                <PlacePicker {...fields} />
              </Section>
              {mine.place === 'home' ? <EquipmentSection {...fields} /> : null}
              <FigureSection {...fields} />
              {save.error ? <ErrorNotice message={errorMessage(save.error, 'No se pudo guardar. Inténtalo de nuevo.')} /> : null}
            </>
          ) : null}
        </>
      }
    />
  );
}

/** What a table lasts at the slow pace, with the explanations this athlete has not heard yet. */
function useCalmMinutes(items: GymTable['items'], on: boolean): number | null {
  const me = useAuth().session?.userId ?? '';
  const [known, setKnown] = useState<string[]>([]);
  useEffect(() => void readExplained(me).then(setKnown), [me]);
  return on ? planMinutes({ plan: soloPlan(me, items), exercise: exerciseById }, [[me]], { calm: true, known: { [me]: known } }) : null;
}

interface TableViewProps {
  input: TableInput;
  /** Of the session of the plan. */
  title?: string;
  make: (input: TableInput) => GymTable;
  canRemake: boolean;
  figure: Figure;
  canPush: boolean;
  workoutId: UUID | null;
  onCreated: (id: UUID) => void;
  onStart: () => void;
  notice: ReactNode;
}

function TableView({ input: asked, title, make, canRemake, figure, canPush, workoutId, onCreated, onStart, notice }: TableViewProps) {
  const look = useBuddyLook();
  const [seed, setSeed] = useState(0);
  const [strong, setStrong] = useState(false);
  const [relax, setRelax] = useState(false);
  const [edits, setEdits] = useState<TableEdits>(NO_EDITS);
  // What was changed with other equipment may not be possible with this one.
  const kit = [asked.place, ...asked.equipment].join();
  const [editedWith, setEditedWith] = useState(kit);
  if (editedWith !== kit) {
    setEditedWith(kit);
    setEdits(NO_EDITS);
  }
  const { start, starting, goesOn } = useStartTable();
  const info = useSheetTarget<Exercise>();
  const swapping = useSheetTarget<Exercise>();
  const weighing = useSheetTarget<Exercise>();

  const input: TableInput = { ...asked, seed, strong: canPush && strong };
  const table = editedTable(make(input), edits, input);
  const mobility = table.goal === 'mobility';
  const calmMinutes = useCalmMinutes(table.items, mobility && relax);
  const main = table.items.filter((item) => item.block === 'main');
  const muscles = musclesOf(main, exerciseById);
  const weighed = table.items.find((item) => item.exerciseId === weighing.value?.id);

  const go = (mode: SessionMode) => {
    onStart();
    void start({ table, workoutId, today: input.today, mode, relax: mobility && relax, onCreated });
  };
  const kg = Object.keys(edits.kg).length > 0 ? `&kg=${encodeURIComponent(JSON.stringify(edits.kg))}` : '';
  const withSomebody = () => {
    onStart();
    router.push(`/gym/live/new?${workoutId ? `workoutId=${workoutId}&` : ''}goal=${table.goal}&minutes=${table.minutes}&place=${input.place}${kg}`);
  };
  const halfway = goesOn(workoutId);

  if (main.length === 0) {
    return (
      <Screen inSheet>
        {notice}
        <EmptyState title="Hoy no hay ejercicios que puedas hacer con tu material." action={<Button label="Ajustes" variant="secondary" onPress={() => router.push('/settings/gym')} />} />
      </Screen>
    );
  }

  const blocks: { kind: BlockKind; title: string }[] = [
    { kind: 'warmup', title: 'Calentamiento' },
    { kind: 'main', title: mobility ? 'Movilidad' : 'Fuerza' },
    { kind: 'cooldown', title: 'Final' },
  ];
  const rowsOf = (kind: BlockKind) =>
    table.items.flatMap((item) => {
      const exercise = item.block === kind ? exerciseById(item.exerciseId) : undefined;
      return exercise ? (
        <TableRow
          key={exercise.id}
          item={item}
          exercise={exercise}
          look={look}
          onInfo={() => info.open(exercise)}
          onWeight={() => weighing.open(exercise)}
          onSwap={() => swapping.open(exercise)}
        />
      ) : (
        []
      );
    });
  const canFeelStrong = canPush && main.some((item) => item.kg !== null);

  return (
    <>
      <Screen
        inSheet
        footer={
          <View style={styles.footer}>
            <Button label={halfway ? 'Seguir' : 'Con mi coach'} size="lg" fullWidth loading={starting === 'coach'} disabled={starting !== null} onPress={() => go('coach')} />
            {halfway ? null : (
              <View style={styles.ways}>
                <Button label="Como lista" variant="secondary" size="sm" style={styles.way} loading={starting === 'list'} disabled={starting !== null} onPress={() => go('list')} />
                <Button label="Solo escuchar" variant="secondary" size="sm" style={styles.way} loading={starting === 'listen'} disabled={starting !== null} onPress={() => go('listen')} />
                <Button label="Con alguien" variant="secondary" size="sm" style={styles.way} disabled={starting !== null} onPress={withSomebody} />
              </View>
            )}
          </View>
        }>
        {notice}
        <View style={styles.head}>
          <View style={styles.headText}>
            <Text variant="title" accessibilityRole="header">
              {title ?? tableDraft(table, input.today).title}
            </Text>
            <Text variant="callout" color="textMuted">
              {`${formatDuration(calmMinutes ?? table.minutes)} · ${table.items.length} ejercicios`}
            </Text>
            {canRemake ? (
              <Button
                label="Otra tabla"
                variant="secondary"
                size="sm"
                icon="refresh"
                style={styles.remake}
                onPress={() => {
                  setSeed(seed + 1);
                  setEdits(NO_EDITS);
                }}
              />
            ) : null}
          </View>
          <MuscleMap figure={figure} {...muscles} width={104} />
        </View>
        {canFeelStrong || mobility ? (
          <List>
            {canFeelStrong ? <SwitchRow title="Hoy me siento fuerte" value={strong} onChange={setStrong} /> : null}
            {mobility ? <SwitchRow title="Modo relajante" value={relax} onChange={setRelax} /> : null}
          </List>
        ) : null}
        {blocks.map(({ kind, title: name }) => {
          const rows = rowsOf(kind);
          return rows.length > 0 ? (
            <Section key={kind} title={name}>
              <List>{rows}</List>
            </Section>
          ) : null;
        })}
      </Screen>
      {info.value ? (
        <Sheet visible={info.visible} onClose={info.close} title={info.value.name}>
          <ExerciseGuide exercise={info.value} figure={figure} />
        </Sheet>
      ) : null}
      {swapping.value ? (
        <SwapSheet
          key={`swap-${swapping.key}`}
          visible={swapping.visible}
          onClose={swapping.close}
          exercise={swapping.value}
          table={table}
          input={input}
          look={look}
          onPick={(id) => setEdits((now) => ({ ...now, swaps: [...now.swaps, [swapping.value!.id, id]] }))}
        />
      ) : null}
      {weighing.value && weighed ? (
        <WeightSheet
          key={`weight-${weighing.key}`}
          visible={weighing.visible}
          onClose={weighing.close}
          exercise={weighing.value}
          item={weighed}
          input={input}
          onSave={(kg) => setEdits((now) => ({ ...now, kg: { ...now.kg, [weighed.exerciseId]: kg } }))}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  ways: { flexDirection: 'row', gap: space.xs },
  // On a small phone the words go in two lines rather than one button under another.
  way: { flexGrow: 1, minHeight: 44, paddingHorizontal: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  headText: { flex: 1, gap: space.xs },
  remake: { alignSelf: 'flex-start', marginTop: space.sm },
});
