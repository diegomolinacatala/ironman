import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useUpdateProfile } from '@/data/queries';
import type { Profile } from '@/domain/types';
import { showNotice } from '@/features/social/confirm';
import { useActionSheet } from '@/features/workouts/actionSheet';
import { pickProfilePhoto } from '@/integrations/camera/profilePhoto';
import { errorMessage, logger } from '@/lib/logger';
import { Avatar, Text, haptics, space } from '@/ui';

const SIZE = 64;

/** The athlete's photo (their friends see it in Juntos): tap to choose, change or remove it. */
export function ProfilePhoto({ profile }: { profile: Pick<Profile, 'displayName' | 'username' | 'avatarUrl'> }) {
  const update = useUpdateProfile();
  const sheet = useActionSheet();
  const [busy, setBusy] = useState(false);
  const save = async (next: () => Promise<string | null | undefined>) => {
    setBusy(true);
    try {
      const avatarUrl = await next();
      if (avatarUrl !== undefined) await update.mutateAsync({ avatarUrl });
    } catch (error) {
      logger.warn('profile photo not saved', error);
      showNotice('No se ha guardado la foto', errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  // Cancelling the picker leaves the photo as it was.
  const choose = () => void save(async () => (await pickProfilePhoto()) ?? undefined);
  const open = () => {
    haptics.tap();
    if (!profile.avatarUrl) return choose();
    return sheet.open({
      title: 'Foto de perfil',
      actions: [
        { label: 'Cambiar foto', onPress: choose },
        { label: 'Quitar foto', destructive: true, onPress: () => void save(async () => null) },
      ],
    });
  };
  const label = profile.avatarUrl ? 'Cambiar foto de perfil' : 'Poner foto de perfil';
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy }} disabled={busy} onPress={open} style={({ pressed }) => [styles.photo, (pressed || busy) && styles.dim]}>
        <Avatar name={profile.displayName} photo={profile.avatarUrl} size={SIZE} />
        <View>
          <Text variant="body" color="textMuted">
            @{profile.username}
          </Text>
          <Text variant="callout" color="accentInk">
            {profile.avatarUrl ? 'Cambiar foto' : 'Poner foto'}
          </Text>
        </View>
      </Pressable>
      {sheet.element}
    </>
  );
}

const styles = StyleSheet.create({
  photo: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.md },
  dim: { opacity: 0.6 },
});
