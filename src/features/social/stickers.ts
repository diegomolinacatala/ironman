import type { FeedItem, Sticker } from '@/domain/types';
import { STICKERS } from '@/domain/types';

/** The reactions of the feed. Emoji are the content here, not copy (DESIGN.md §voice still bans them in texts). */
export const STICKER_EMOJI: Record<Sticker, string> = { clap: '👏', fire: '🔥', strong: '💪', rocket: '🚀', laugh: '😂', crown: '👑' };
export const STICKER_LABEL: Record<Sticker, string> = { clap: 'Aplauso', fire: 'Fuego', strong: 'Fuerza', rocket: 'Cohete', laugh: 'Risa', crown: 'Corona' };

/** «🔥 2  👏 1», most used first; null without reactions. */
export function reactionSummary(reactions: FeedItem['reactions']): string | null {
  const parts = STICKERS.flatMap((s) => ((reactions[s] ?? 0) > 0 ? [{ s, n: reactions[s] ?? 0 }] : []))
    .sort((a, b) => b.n - a.n)
    .map(({ s, n }) => `${STICKER_EMOJI[s]} ${n}`);
  return parts.length > 0 ? parts.join('  ') : null;
}

/** For screen readers: «2 Fuego, 1 Aplauso». */
export function reactionLabel(reactions: FeedItem['reactions']): string {
  return STICKERS.flatMap((s) => ((reactions[s] ?? 0) > 0 ? [`${reactions[s]} ${STICKER_LABEL[s]}`] : [])).join(', ');
}
