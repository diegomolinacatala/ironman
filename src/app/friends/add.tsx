/**
 * Añadir amigo (modal): my @username to share, username search, and the
 * pending requests in both directions.
 */
import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useFriends, useProfile, useProfileSearch } from '@/data/queries';
import { FriendRequestRow } from '@/features/social/FriendRequestRow';
import { relationTo, splitFriends } from '@/features/social/friendModel';
import { SearchResultRow } from '@/features/social/SearchResultRow';
import { useDebouncedValue } from '@/features/social/useDebouncedValue';
import { UsernameCard } from '@/features/social/UsernameCard';
import { FormScreen } from '@/features/workouts/FormScreen';
import { ModalCancel } from '@/features/workouts/ModalClose';
import { errorMessage } from '@/lib/logger';
import { ErrorNotice, List, Loading, Section, Text, TextField, space } from '@/ui';

const SEARCH_DEBOUNCE_MS = 300;
const MIN_QUERY = 2;

function SearchResults({ query }: { query: string }) {
  const { session } = useAuth();
  const friends = useFriends();
  const search = useProfileSearch(query);
  const trimmed = query.trim().replace(/^@/, '');

  if (trimmed.length < MIN_QUERY) {
    return (
      <Text variant="callout" color="textMuted">
        Mínimo {MIN_QUERY} letras
      </Text>
    );
  }
  if (search.isLoading) return <Loading label="Buscando" />;
  if (search.error) {
    return <ErrorNotice message={errorMessage(search.error, 'No se ha podido buscar.')} onRetry={() => void search.refetch()} />;
  }
  const results = search.data ?? [];
  if (results.length === 0) {
    return (
      <Text variant="callout" color="textMuted">
        Nadie con «{trimmed}»
      </Text>
    );
  }
  return (
    <List inset={68}>
      {results.map((profile) => (
        <SearchResultRow key={profile.id} profile={profile} relation={relationTo(profile.id, friends.data ?? [], session?.userId ?? null)} />
      ))}
    </List>
  );
}

export default function AddFriendScreen() {
  const profile = useProfile();
  const friends = useFriends();
  const [query, setQuery] = useState('');
  const searchTerm = query.trim().replace(/^@/, '');
  const debounced = useDebouncedValue(searchTerm, SEARCH_DEBOUNCE_MS);
  const { incoming, outgoing } = splitFriends(friends.data);

  return (
    <FormScreen inSheet>
      <Stack.Screen options={{ headerLeft: () => <ModalCancel label="Cerrar" /> }} />
      <View style={styles.section}>
        <TextField
          value={query}
          onChangeText={setQuery}
          placeholder="@usuario o nombre"
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="search"
          accessibilityLabel="Buscar amigos por usuario o nombre"
        />
        {debounced === searchTerm ? <SearchResults query={debounced} /> : <Loading label="Buscando" />}
      </View>

      {friends.error ? (
        <ErrorNotice message={errorMessage(friends.error, 'No se han podido cargar tus solicitudes.')} onRetry={() => void friends.refetch()} />
      ) : null}

      {incoming.length > 0 ? (
        <Section title="Solicitudes">
          <List>
            {incoming.map((friend) => (
              <FriendRequestRow key={friend.friendshipId} friend={friend} />
            ))}
          </List>
        </Section>
      ) : null}

      {outgoing.length > 0 ? (
        <Section title="Enviadas">
          <List>
            {outgoing.map((friend) => (
              <FriendRequestRow key={friend.friendshipId} friend={friend} />
            ))}
          </List>
        </Section>
      ) : null}
      {profile.isLoading ? <Loading /> : null}
      {profile.data ? <UsernameCard username={profile.data.username} /> : null}
      {profile.error ? (
        <ErrorNotice message={errorMessage(profile.error, 'No se ha podido cargar tu perfil.')} onRetry={() => void profile.refetch()} />
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
});
