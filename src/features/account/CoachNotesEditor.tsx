import { StyleSheet, View } from 'react-native';

import { Button, ErrorNotice, IconButton, List, Section, Text, TextField, space } from '@/ui';

import { COACH_NOTE_MAX } from './coachNotesModel';
import { useCoachNotes } from './useCoachNotes';

/** What the coach knows about you: one fact per line, edit or delete each, add one at the bottom. */
export function CoachNotesEditor({ notes: stored }: { notes: string | null }) {
  const notes = useCoachNotes(stored);
  const { lines, editing, setEditing, draft, setDraft, error, saving } = notes;
  return (
    <>
      {lines.length > 0 ? (
        <List>
          {lines.map((line, index) =>
            editing?.index === index ? (
              <EditLine
                key={`${index}-edit`}
                text={editing.text}
                saving={saving}
                onChange={(text) => setEditing({ index, text })}
                onSave={() => void notes.onEdit()}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <NoteLine key={`${index}-${line}`} text={line} onEdit={() => notes.startEdit(index)} onRemove={() => void notes.onRemove(index)} />
            ),
          )}
        </List>
      ) : (
        <Text variant="callout" color="textMuted">
          Aún no hay notas.
        </Text>
      )}
      <Section>
        <View style={styles.add}>
          <View style={styles.flex}>
            <TextField
              value={draft}
              onChangeText={setDraft}
              placeholder="Los lunes no puedo nadar"
              accessibilityLabel="Algo que tu coach deba saber"
              maxLength={COACH_NOTE_MAX}
              returnKeyType="done"
              onSubmitEditing={() => void notes.onAdd()}
            />
          </View>
          <Button label="Añadir" variant="secondary" disabled={!draft.trim()} loading={saving && !editing} onPress={() => void notes.onAdd()} />
        </View>
        {error ? <ErrorNotice message={error} /> : null}
      </Section>
    </>
  );
}

function NoteLine({ text, onEdit, onRemove }: { text: string; onEdit: () => void; onRemove: () => void }) {
  return (
    <View style={styles.line}>
      <Text variant="body" style={styles.flex}>
        {text}
      </Text>
      <IconButton icon="edit" size={40} accessibilityLabel={`Editar: ${text}`} onPress={onEdit} />
      <IconButton icon="trash" size={40} accessibilityLabel={`Borrar: ${text}`} onPress={onRemove} />
    </View>
  );
}

interface EditLineProps {
  text: string;
  saving: boolean;
  onChange: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

function EditLine({ text, saving, onChange, onSave, onCancel }: EditLineProps) {
  return (
    <View style={styles.editing}>
      <TextField value={text} onChangeText={onChange} autoFocus maxLength={COACH_NOTE_MAX} accessibilityLabel="Editar nota" multiline />
      <View style={styles.editActions}>
        <Button label="Cancelar" variant="ghost" size="sm" onPress={onCancel} />
        <Button label="Guardar" size="sm" loading={saving} disabled={!text.trim()} onPress={onSave} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 52, paddingVertical: space.md, paddingLeft: space.lg, paddingRight: space.sm },
  editing: { gap: space.sm, padding: space.lg },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
  add: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
});
