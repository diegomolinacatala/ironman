import { useNotifications } from '@/data/queries';
import { BellButton } from '@/features/today/BellButton';

import { unreadCount } from './notificationModel';

/** The bell of Juntos: same button as on Hoy, with its own query. */
export function NotificationsBell() {
  return <BellButton unread={unreadCount(useNotifications().data)} />;
}
