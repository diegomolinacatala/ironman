import { useLikePost } from '@/data/queries';
import type { FeedPost } from '@/domain/types';
import { errorMessage } from '@/lib/logger';

import { showNotice } from './confirm';
import { NotificationRow, type NotificationRowProps } from './NotificationRow';

/** The news of a like with «Devolver»: likes that friend's newest session without leaving Avisos. */
export function LikeBackRow({ post, ...row }: Omit<NotificationRowProps, 'action'> & { post: FeedPost }) {
  const like = useLikePost(post.id);
  const send = () => like.mutateAsync(true).catch((error: unknown) => showNotice('No se ha podido guardar', errorMessage(error)));
  return <NotificationRow {...row} action={{ label: 'Devolver', onPress: send }} />;
}
