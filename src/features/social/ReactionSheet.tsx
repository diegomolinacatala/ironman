/** Reacting to a post: a sticker, my saved face for it, or a photo taken now. Also where those faces are kept. */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useReactionPhotos, useReactToPost, useSaveReactionPhoto } from '@/data/queries';
import { STICKER_LABEL } from '@/domain/stickers';
import { STICKERS, type FeedPost, type FeedReactionInput, type ReactionPhoto, type Sticker, type UUID } from '@/domain/types';
import { takeFace } from '@/integrations/camera/feedPhoto';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Divider, IconButton, Sheet, Text, haptics, radius, space, useTheme } from '@/ui';

import { confirmAction, showNotice } from './confirm';
import { ReactionFace } from './FeedPhoto';
import { reactionFor } from './postModel';

export interface ReactionSheetProps {
  post: FeedPost | null;
  myId: UUID | null;
  visible: boolean;
  onClose: () => void;
}

export function ReactionSheet({ post, myId, visible, onClose }: ReactionSheetProps) {
  const [editing, setEditing] = useState(false);
  const close = () => {
    onClose();
    setEditing(false);
  };
  return (
    <Sheet visible={visible} onClose={close} title={editing ? 'Mis caras' : 'Reaccionar'} footer={editing ? <Button label="Listo" onPress={() => setEditing(false)} fullWidth /> : undefined}>
      {editing ? <MyFaces /> : post ? <Choices post={post} myId={myId} onEdit={() => setEditing(true)} onDone={close} /> : null}
    </Sheet>
  );
}

function Choices({ post, myId, onEdit, onDone }: { post: FeedPost; myId: UUID | null; onEdit: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const faces = useReactionPhotos().data ?? [];
  const react = useReactToPost(post.id);
  const [busy, setBusy] = useState(false);
  const mine = post.social.reactions.find((r) => r.userId === myId);

  const send = (reaction: FeedReactionInput | null, sticker?: Sticker) => {
    // A promise, not `mutate` with callbacks: those are dropped once this sheet is gone.
    react.mutateAsync({ reaction, sticker }).catch((error: unknown) => {
      logger.warn('reaction failed', error);
      showNotice('No se ha podido guardar', errorMessage(error));
    });
    onDone();
  };
  const now = async () => {
    setBusy(true);
    try {
      const image = await takeFace();
      if (!image) return;
      // Waits for the server: a photo that is refused must not look sent.
      await react.mutateAsync({ reaction: { image } });
      haptics.success();
      onDone();
    } catch (error) {
      logger.warn('instant reaction failed', error);
      showNotice('No se ha enviado la foto', errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.body}>
      <View style={styles.row}>
        {STICKERS.map((sticker) => {
          const face = faces.find((f) => f.sticker === sticker);
          const selected = mine?.sticker === sticker && !mine.instant;
          return (
            <Pressable
              key={sticker}
              accessibilityRole="button"
              accessibilityLabel={`${selected ? 'Quitar ' : ''}${STICKER_LABEL[sticker]}${face ? ', con tu foto' : ''}`}
              accessibilityState={{ selected }}
              disabled={busy}
              onPress={() => {
                haptics.tap();
                send(reactionFor(sticker, faces, mine), sticker);
              }}
              style={({ pressed }) => [styles.choice, { borderColor: selected ? colors.accent : 'transparent' }, pressed && styles.pressed]}>
              <ReactionFace sticker={sticker} image={face?.image} size={40} />
            </Pressable>
          );
        })}
      </View>
      <Button label="Enviar una foto" icon="camera" onPress={() => void now()} loading={busy} fullWidth />
      <View style={styles.links}>
        <Button label="Mis caras" variant="ghost" onPress={onEdit} disabled={busy} />
        {mine ? <Button label="Quitar reacción" variant="ghost" onPress={() => send(null)} disabled={busy} /> : null}
      </View>
    </View>
  );
}

/** One face per sticker: take it, change it or delete it. */
function MyFaces() {
  const faces = useReactionPhotos().data ?? [];
  const save = useSaveReactionPhoto();
  const [busy, setBusy] = useState<Sticker | null>(null);
  const run = async (sticker: Sticker, job: () => Promise<unknown>) => {
    setBusy(sticker);
    try {
      await job();
    } catch (error) {
      logger.warn('reaction photo not saved', error);
      showNotice('No se ha guardado la foto', errorMessage(error));
    } finally {
      setBusy(null);
    }
  };
  const take = (sticker: Sticker) =>
    run(sticker, async () => {
      const image = await takeFace();
      if (image) await save.mutateAsync({ sticker, image });
    });
  const remove = async (face: ReactionPhoto) => {
    const ok = await confirmAction({
      title: '¿Borrar la foto?',
      message: 'También desaparece de las reacciones donde la usaste.',
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (ok) await run(face.sticker, () => save.mutateAsync({ sticker: face.sticker, image: null, photoId: face.id }));
  };
  return (
      <View>
        {STICKERS.map((sticker, index) => {
          const face = faces.find((f) => f.sticker === sticker);
          return (
            <View key={sticker}>
              {index > 0 ? <Divider /> : null}
              <View style={styles.face}>
                <ReactionFace sticker={sticker} image={face?.image} size={48} />
                <Text variant="body" style={styles.flex}>
                  {STICKER_LABEL[sticker]}
                </Text>
                <Button label={face ? 'Cambiar' : 'Hacer foto'} accessibilityLabel={`${face ? 'Cambiar' : 'Hacer'} foto de ${STICKER_LABEL[sticker]}`} variant="secondary" size="sm" loading={busy === sticker} disabled={busy !== null} onPress={() => void take(sticker)} />
                {face ? <IconButton icon="trash" accessibilityLabel={`Borrar foto de ${STICKER_LABEL[sticker]}`} disabled={busy !== null} onPress={() => void remove(face)} /> : null}
              </View>
            </View>
          );
        })}
      </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.lg },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  choice: { padding: 1, borderWidth: 2, borderRadius: radius.pill },
  links: { flexDirection: 'row', justifyContent: 'center', gap: space.lg },
  face: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 68 },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
});
