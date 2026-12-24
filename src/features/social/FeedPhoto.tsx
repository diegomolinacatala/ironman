import { Image, StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';

import { useFeedPhoto } from '@/data/queries';
import { STICKER_EMOJI } from '@/domain/stickers';
import type { FeedReaction, Sticker, UUID } from '@/domain/types';
import { Icon, Text, useTheme } from '@/ui';

const JPEG = 'data:image/jpeg;base64,';

/** A photo of the feed by its id; a plain block while it loads or once it is gone. */
export function FeedPhoto({ photoId, label, style }: { photoId: UUID; label: string; style: StyleProp<ImageStyle> }) {
  const { colors } = useTheme();
  const { data } = useFeedPhoto(photoId);
  const box = [{ backgroundColor: colors.surfaceAlt }, style];
  // Only bytes from our own server, never an address.
  return data?.startsWith(JPEG) ? (
    <Image source={{ uri: data }} accessibilityLabel={label} accessibilityRole="image" style={box} />
  ) : (
    <View style={box as StyleProp<ViewStyle>} />
  );
}

/** A round face with its sticker on the corner (a bolt when it was taken for this post), or the sticker alone. */
export function ReactionFace({ sticker, photoId, image, instant = false, size }: Partial<Pick<FeedReaction, 'photoId' | 'instant'>> & { sticker: Sticker; image?: string; size: number }) {
  const { colors } = useTheme();
  const round = { width: size, height: size, borderRadius: size / 2 };
  const badge = Math.round(size * 0.44);
  if (!photoId && !image) {
    return (
      <View style={[styles.center, round, { backgroundColor: colors.surfaceAlt }]}>
        <Text maxFontSizeMultiplier={1} style={{ fontSize: size * 0.5, lineHeight: size * 0.64 }}>
          {STICKER_EMOJI[sticker]}
        </Text>
      </View>
    );
  }
  return (
    <View style={round}>
      {image ? <Image source={{ uri: image }} style={round} /> : <FeedPhoto photoId={photoId as UUID} label="" style={round} />}
      <View style={[styles.center, styles.badge, { width: badge, height: badge, borderRadius: badge / 2, backgroundColor: colors.surface }]}>
        {instant ? (
          <Icon name="bolt" size={badge * 0.6} color={colors.text} />
        ) : (
          <Text maxFontSizeMultiplier={1} style={{ fontSize: badge * 0.66, lineHeight: badge * 0.9 }}>
            {STICKER_EMOJI[sticker]}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: -3, bottom: -3 },
});
