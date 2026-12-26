import { useState } from 'react';

import { alternatives, type TableInput } from '@/domain/gym/generator';
import { recommendLoad } from '@/domain/gym/progression';
import type { Exercise, GymTable, TableItem } from '@/domain/gym/types';
import type { BuddyLook } from '@/features/buddy/lookModel';
import { ExerciseFigure } from '@/features/gym/figure/ExerciseFigure';
import { equipmentText } from '@/features/gym/settings/gymOptions';
import { Button, List, ListRow, Sheet, Text, TextField } from '@/ui';

import { parseKg } from './tableModel';

/** Enough to choose from, the most alike first. */
const MAX_OPTIONS = 8;

interface SheetBase {
  visible: boolean;
  onClose: () => void;
  exercise: Exercise;
}

export interface SwapSheetProps extends SheetBase {
  table: GymTable;
  input: TableInput;
  look: BuddyLook;
  onPick: (id: string) => void;
}

/** Give it a new `key` on every opening: the list stays as it was while the sheet slides out. */
export function SwapSheet({ visible, onClose, exercise, table, input, look, onPick }: SwapSheetProps) {
  const [options] = useState(() => alternatives(table, table.items.findIndex((item) => item.exerciseId === exercise.id), input).slice(0, MAX_OPTIONS));
  return (
    <Sheet visible={visible} onClose={onClose} title={`Cambiar ${exercise.name}`}>
      {options.length > 0 ? (
        <List>
          {options.map((option) => (
            <ListRow
              key={option.id}
              title={option.name}
              subtitle={equipmentText(option.equipment)}
              left={<ExerciseFigure animation={option.animation} look={look} width={64} playing={false} />}
              showChevron={false}
              onPress={() => {
                onPick(option.id);
                onClose();
              }}
            />
          ))}
        </List>
      ) : (
        <Text color="textMuted">No hay otro parecido que puedas hacer hoy.</Text>
      )}
    </Sheet>
  );
}

export interface WeightSheetProps extends SheetBase {
  item: TableItem;
  input: TableInput;
  onSave: (kg: number | null) => void;
}

/** Give it a new `key` on every opening. */
export function WeightSheet({ visible, onClose, exercise, item, input, onSave }: WeightSheetProps) {
  const [text, setText] = useState(item.kg === null ? '' : String(item.kg).replace('.', ','));
  const [wrong, setWrong] = useState(false);
  const { why } = recommendLoad(exercise, input.logs ?? [], { today: input.today, topReps: item.reps?.max ?? null, progress: input.progress ?? true, strong: input.strong });
  const advice = why ?? (item.kg === null ? 'Si es la primera vez, empieza ligero.' : null);
  const save = () => {
    const kg = parseKg(text);
    if (kg === undefined) return setWrong(true);
    onSave(kg);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={exercise.name} footer={<Button label="Guardar" size="lg" fullWidth onPress={save} />}>
      <TextField
        label={exercise.load === 'each' ? 'Peso en cada mano (kg)' : 'Peso (kg)'}
        value={text}
        onChangeText={(next) => {
          setText(next);
          setWrong(false);
        }}
        keyboardType="decimal-pad"
        maxLength={6}
        autoFocus
        onSubmitEditing={save}
        error={wrong ? 'Escribe un peso de hasta 500 kg.' : null}
      />
      {advice ? (
        <Text variant="callout" color="textMuted">
          {advice}
        </Text>
      ) : null}
    </Sheet>
  );
}
