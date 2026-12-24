import type { Sticker } from './types';

/** The reactions of the feed. Emoji are the content here, not copy (DESIGN.md §5 still bans them in texts). */
export const STICKER_EMOJI: Record<Sticker, string> = { clap: '👏', fire: '🔥', strong: '💪', rocket: '🚀', laugh: '😂', crown: '👑' };
export const STICKER_LABEL: Record<Sticker, string> = { clap: 'Aplauso', fire: 'Fuego', strong: 'Fuerza', rocket: 'Cohete', laugh: 'Risa', crown: 'Corona' };
