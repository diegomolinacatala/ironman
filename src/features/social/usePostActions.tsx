/** Everything a post opens: its menu, the reactions and the picture to share. Render `element` once per screen. */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';

import { useDeletePost, useMuteFriend, useMutePost, useSetPostPhoto } from '@/data/queries';
import type { FeedPost, ISODate } from '@/domain/types';
import { useActionSheet, type SheetAction } from '@/features/workouts/actionSheet';
import { pickSessionPhoto } from '@/integrations/camera/feedPhoto';
import { errorMessage, logger } from '@/lib/logger';
import { useSheetTarget } from '@/ui';

import { confirmAction, showNotice } from './confirm';
import type { People } from './people';
import { isMyPost, sessionOf } from './postModel';
import { ReactionSheet } from './ReactionSheet';
import { ShareSheet } from './ShareSheet';
import { useModeration } from './useModeration';

export interface PostActions {
  onMenu: (post: FeedPost) => void;
  onReact: (post: FeedPost) => void;
  onShare: (post: FeedPost) => void;
  /** Camera or library, then the photo goes on my post. */
  onPhoto: (post: FeedPost) => void;
  element: ReactNode;
}

/** `onGone`: the post left the feed, or its author was blocked. */
export function usePostActions(people: People, today: ISODate, onGone?: () => void): PostActions {
  const menu = useActionSheet();
  const reacting = useSheetTarget<FeedPost>();
  const sharing = useSheetTarget<FeedPost>();
  const setPhoto = useSetPostPhoto();
  const mutePost = useMutePost();
  const muteFriend = useMuteFriend();
  const deletePost = useDeletePost();
  const moderation = useModeration();
  const client = useQueryClient();
  const { myId } = people;

  const run = async (job: () => Promise<unknown>, failed: string) => {
    try {
      await job();
    } catch (error) {
      logger.warn(failed, error);
      showNotice(failed, errorMessage(error));
    }
  };
  const add = (post: FeedPost, source: 'camera' | 'library') =>
    run(async () => {
      const image = await pickSessionPhoto(source);
      if (image) await setPhoto.mutateAsync({ eventId: post.id, image });
    }, 'No se ha guardado la foto');

  const photo = (post: FeedPost) =>
    menu.open({
      title: 'Foto del entreno',
      actions: [
        { label: 'Hacer foto', onPress: () => void add(post, 'camera') },
        { label: 'Elegir de la galería', onPress: () => void add(post, 'library') },
      ],
    });

  const mineActions = (post: FeedPost): SheetAction[] => {
    const hasPhoto = post.photos.some((p) => p.userId === myId);
    const actions: SheetAction[] = [];
    if (sessionOf(post, today)) {
      actions.push({ label: hasPhoto ? 'Cambiar foto' : 'Añadir foto', onPress: () => photo(post) });
      if (hasPhoto) {
        actions.push({ label: 'Quitar foto', destructive: true, onPress: () => void run(() => setPhoto.mutateAsync({ eventId: post.id, image: null }), 'No se ha podido quitar la foto') });
      }
    }
    if (post.actor.id === myId) {
      actions.push({
        label: 'Quitar de Juntos',
        destructive: true,
        onPress: () =>
          void (async () => {
            const ok = await confirmAction({
              title: '¿Quitar de Juntos?',
              message: 'Se borran sus fotos, reacciones y comentarios. El entreno sigue en tu plan.',
              confirmLabel: 'Quitar',
              destructive: true,
            });
            if (!ok) return;
            await run(async () => {
              await deletePost.mutateAsync(post.id);
              onGone?.();
            }, 'No se ha podido quitar');
          })(),
      });
    }
    return actions;
  };

  const othersActions = (post: FeedPost): SheetAction[] => {
    const target = { userId: post.actor.id, displayName: post.actor.displayName };
    return [
      ...post.photos
        .filter((p) => p.userId !== myId)
        .map((p) => ({
          label: post.photos.length > 1 ? `Denunciar la foto de ${p.displayName}` : 'Denunciar foto',
          onPress: () => moderation.report({ userId: p.userId, displayName: p.displayName }, 'photo', p.id, () => client.removeQueries({ queryKey: ['feed_photo', p.id] })),
        })),
      ...(post.actor.id === myId
        ? []
        : [
            {
              label: `Silenciar a ${target.displayName}`,
              onPress: () =>
                void run(async () => {
                  await muteFriend.mutateAsync({ friendId: target.userId, muted: true });
                  showNotice(`No verás los entrenos de ${target.displayName}`, 'Se cambia en su pantalla, en ⋯.');
                }, 'No se ha podido silenciar'),
            },
            { label: 'Denunciar publicación', onPress: () => moderation.report(target, 'post', post.id) },
            { label: `Bloquear a ${target.displayName}`, destructive: true, onPress: () => void moderation.block(target, onGone) },
          ]),
    ];
  };

  const onMenu = (post: FeedPost) => {
    const { muted } = post.social;
    const all: SheetAction[] = [
        ...(isMyPost(post, myId) ? mineActions(post) : []),
        {
          label: muted ? 'Recibir avisos' : 'No recibir avisos',
          onPress: () => void run(() => mutePost.mutateAsync({ eventId: post.id, muted: !muted }), 'No se ha podido guardar'),
        },
        ...othersActions(post),
    ];
    // What cannot be undone, last.
    menu.open({ title: 'Publicación', actions: [...all.filter((a) => !a.destructive), ...all.filter((a) => a.destructive)] });
  };

  // The cards are memoised: they get handlers that never change and always call the latest ones.
  const latest = useRef({ onMenu, photo });
  useEffect(() => {
    latest.current = { onMenu, photo };
  });
  return {
    onMenu: useCallback((post: FeedPost) => latest.current.onMenu(post), []),
    onPhoto: useCallback((post: FeedPost) => latest.current.photo(post), []),
    onReact: reacting.open,
    onShare: sharing.open,
    element: (
      <>
        <ReactionSheet key={`react-${reacting.key}`} post={reacting.value} myId={myId} visible={reacting.visible} onClose={reacting.close} />
        <ShareSheet post={sharing.value} myId={myId} today={today} visible={sharing.visible} onClose={sharing.close} />
        {menu.element}
      </>
    ),
  };
}
