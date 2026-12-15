import { StyleSheet, View } from 'react-native';

import { useRepository } from '@/data/context';
import { COACH_VOICE_OPTIONS, setCoachVoice, useCoachVoice, type CoachVoice } from '@/integrations/speech/coachVoice';
import { useSpeaker } from '@/integrations/speech/useSpeaker';
import { Icon, List, ListRow, Text, haptics, iconSize, space, useTheme } from '@/ui';

/** What each voice says when you pick it (cached after the first time, so it costs nothing). */
export const VOICE_SAMPLE =
  'Hola, soy tu coach. Hoy toca rodaje suave de cuarenta y cinco minutos: sin mirar el reloj, disfrutando. Mañana apretamos.';

/**
 * Tú › Voz: pick the voice of the briefing and the voice coach. Tapping a voice selects
 * it and plays a short sample; tapping it again while it talks stops it.
 */
export function CoachVoicePicker() {
  const { colors } = useTheme();
  const repository = useRepository();
  const selected = useCoachVoice();
  const speaker = useSpeaker();
  const naturalAvailable = Boolean(repository.synthesizeSpeech);

  const choose = (value: CoachVoice) => {
    haptics.tap();
    if (value === selected && speaker.speaking) {
      speaker.stop();
      return;
    }
    void setCoachVoice(value).then(() => speaker.speak(VOICE_SAMPLE));
  };

  return (
    <View style={styles.wrap}>
      <List>
        {COACH_VOICE_OPTIONS.map((option) => {
          const checked = option.value === selected;
          const talking = checked && speaker.speaking;
          return (
            <ListRow
              key={option.value}
              title={option.name}
              subtitle={talking ? 'Escuchando' : option.description}
              showChevron={false}
              right={checked ? <Icon name={talking ? 'waveform' : 'check'} size={iconSize.md} color={colors.text} /> : undefined}
              onPress={() => choose(option.value)}
            />
          );
        })}
      </List>
      <Text variant="caption" color="textMuted">
        {naturalAvailable
          ? 'Las voces naturales se generan con la IA del coach y se guardan en el iPhone. Sin conexión o sin cuota, habla una voz más sencilla.'
          : 'Sin cuenta conectada (demo) o con la IA desactivada, el coach habla con la voz del iPhone.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
});
