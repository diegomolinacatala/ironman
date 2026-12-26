import { Image, StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';

import { useFeedPhoto } from '@/data/queries';
import { STICKER_EMOJI } from '@/domain/stickers';
import type { FeedReaction, Sticker, UUID } from '@/domain/types';
import { Avatar, Button, Icon, Text, space, useTheme } from '@/ui';

const JPEG = 'data:image/jpeg;base64,';

/** A photo of the feed by its id; a plain block while it loads. `retry`: there is room to say that it failed or is gone. */
export function FeedPhoto({ photoId, label, style, retry = false }: { photoId: UUID; label: string; style: StyleProp<ImageStyle>; retry?: boolean }) {
  const { colors } = useTheme();
  const { data, isError, refetch } = useFeedPhoto(photoId);
  const box = [{ backgroundColor: colors.surfaceAlt }, style];
  // Only bytes from our own server, never an address.
  if (data?.startsWith(JPEG)) return <Image source={{ uri: data }} accessible={label !== ''} accessibilityLabel={label} accessibilityRole="image" style={box} />;
  return (
    <View style={[box as StyleProp<ViewStyle>, styles.center, styles.failed]}>
      {retry && isError ? (
        <>
          <Text variant="callout">No se ha cargado la foto</Text>
          <Button label="Reintentar" size="sm" variant="ghost" onPress={() => void refetch()} />
        </>
      ) : retry && data === null ? (
        <Text variant="callout">La foto ya no está</Text>
      ) : null}
    </View>
  );
}

export interface ReactionFaceProps extends Partial<Pick<FeedReaction, 'photoId' | 'instant'>> {
  sticker: Sticker;
  /** A saved face as a data URL. */
  image?: string;
  person?: { name: string; photo: string | null };
  size: number;
}

/**
 * A round face with its sticker on the corner (a bolt when it was taken for this post). Without a photo
 * for that sticker, the profile picture of whoever reacted (`person`); without a person, the sticker alone.
 */
export function ReactionFace({ sticker, photoId, image, person, instant = false, size }: ReactionFaceProps) {
  const { colors } = useTheme();
  const round = { width: size, height: size, borderRadius: size / 2 };
  const badge = Math.round(size * 0.44);
  if (!photoId && !image && !person) {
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
      {image ? <Image source={{ uri: image }} style={round} /> : photoId ? <FeedPhoto photoId={photoId} label="" style={round} /> : person ? <Avatar name={person.name} photo={person.photo} size={size} /> : null}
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
  failed: { gap: space.xs },
});
