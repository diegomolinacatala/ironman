import { Barlow_600SemiBold, Barlow_700Bold } from '@expo-google-fonts/barlow';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RepositoryProvider } from '@/data/RepositoryProvider';
import { loadBuddyLook } from '@/features/buddy/buddyLook';
import { CoachBuddy } from '@/features/buddy/CoachBuddy';
import { AppEffects } from '@/integrations/AppEffects';
import { loadAppearancePreference } from '@/ui/appearance';
import { loadDisclosureState } from '@/ui/disclosureState';
import { fonts, useTheme } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Deep links (widgets, notifications) open on top of the tabs, so there is always a way back. */
export const unstable_settings = { anchor: '(tabs)' };

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const navTheme = isDark ? DarkTheme : DefaultTheme;
  const header = {
    headerShown: true,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.bg },
    headerTintColor: colors.text,
    headerTitleStyle: { fontFamily: fonts.bodySemibold, fontSize: 17 },
    headerBackButtonDisplayMode: 'minimal' as const,
    contentStyle: { backgroundColor: colors.bg },
  };
  // iOS page sheet: slides up over the screen it came from, which stays visible behind, and
  // closes with a swipe down (Apple HIG). Never a hard full-screen cut for a quick task.
  const modal = { ...header, presentation: 'modal' as const, gestureEnabled: true };

  return (
    <ThemeProvider
      value={{ ...navTheme, colors: { ...navTheme.colors, background: colors.bg, card: colors.bg, text: colors.text, border: colors.border, primary: colors.accent } }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, animation: 'default', orientation: 'portrait_up', contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade', title: 'Inicio' }} />
        <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
        <Stack.Screen name="verify" options={{ ...header, title: '' }} />
        <Stack.Screen name="auth/callback" options={{ gestureEnabled: false }} />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />

        <Stack.Screen name="workout/[id]" options={{ ...header, title: 'Entreno' }} />
        <Stack.Screen name="workout/route" options={{ ...header, title: 'Ruta' }} />
        <Stack.Screen name="activity/[id]" options={{ ...header, title: 'Actividad' }} />
        <Stack.Screen name="workout/edit" options={{ ...modal, title: 'Entreno' }} />
        <Stack.Screen name="event/edit" options={{ ...modal, title: 'Imprevisto' }} />
        <Stack.Screen name="checkin" options={{ ...modal, title: '¿Cómo estás hoy?' }} />
        {/* A sheet, not a full-screen takeover: Hoy stays behind it and a swipe down is "Ahora no". */}
        <Stack.Screen name="morning" options={{ presentation: 'modal', gestureEnabled: true }} />

        {/* Monday's podium takes the whole screen: it is a moment, not a task. */}
        <Stack.Screen name="ranking" options={{ presentation: 'fullScreenModal', gestureEnabled: true }} />
        {/* Answered or «Ahora no», never swiped away: that is what puts it off to the next entry. */}
        <Stack.Screen name="about-you" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        {/* A swipe down leaves it unanswered: nothing is shared. */}
        <Stack.Screen name="heart-rate" options={{ ...modal, title: '' }} />
        {/* The five minutes before an important race: finished or «Ahora no», never swiped away. */}
        <Stack.Screen name="mindset" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="talk" options={{ presentation: 'fullScreenModal', gestureEnabled: true }} />
        <Stack.Screen name="meal" options={{ ...modal, title: 'Comida' }} />
        <Stack.Screen name="briefing" options={{ ...modal, title: 'Informe de hoy' }} />
        <Stack.Screen name="breathing" options={{ ...modal, title: '' }} />

        <Stack.Screen name="coach" options={{ ...header, title: 'Coach' }} />
        <Stack.Screen name="proposal/[id]" options={{ ...modal, title: 'Propuesta' }} />
        <Stack.Screen name="races/index" options={{ ...header, title: 'Carreras' }} />
        <Stack.Screen name="races/edit" options={{ ...modal, title: 'Carrera' }} />
        <Stack.Screen name="races/near/index" options={{ ...header, title: 'Cerca de ti' }} />
        <Stack.Screen name="races/near/[id]" options={{ ...header, title: '' }} />
        <Stack.Screen name="nutrition" options={{ ...header, title: 'Nutrición' }} />
        <Stack.Screen name="recipes/index" options={{ ...header, title: 'Recetas' }} />
        <Stack.Screen name="recipes/[id]" options={{ ...header, title: '' }} />
        <Stack.Screen name="shopping" options={{ ...header, title: 'Compra' }} />

        <Stack.Screen name="gym/index" options={{ ...header, title: 'Fuerza y movilidad' }} />
        <Stack.Screen name="gym/table" options={{ ...header, title: 'Tabla' }} />
        <Stack.Screen name="gym/exercises" options={{ ...header, title: 'Ejercicios' }} />
        <Stack.Screen name="gym/exercise/[id]" options={{ ...header, title: '' }} />
        <Stack.Screen name="gym/live/[id]" options={{ ...header, title: 'Entrenar a la vez' }} />
        {/* The only screen that rotates. Left with its own button, so a swipe never cuts a set. */}
        <Stack.Screen name="gym/session" options={{ presentation: 'fullScreenModal', gestureEnabled: false, orientation: 'default' }} />

        <Stack.Screen name="friends/add" options={{ ...modal, title: 'Añadir amigo' }} />
        <Stack.Screen name="friends/[id]" options={{ ...header, title: 'Juntos' }} />
        <Stack.Screen name="joint/new" options={{ ...modal, title: 'Entrenar juntos' }} />
        <Stack.Screen name="joint/[id]" options={{ ...header, title: 'Quedada' }} />
        <Stack.Screen name="post/[id]" options={{ ...header, title: 'Publicación' }} />
        <Stack.Screen name="notifications" options={{ ...header, title: 'Avisos' }} />

        <Stack.Screen name="settings/profile" options={{ ...header, title: 'Perfil y zonas' }} />
        <Stack.Screen name="settings/availability" options={{ ...header, title: 'Horarios' }} />
        <Stack.Screen name="settings/training" options={{ ...header, title: 'Preferencias' }} />
        <Stack.Screen name="settings/context" options={{ ...header, title: 'Sobre ti' }} />
        <Stack.Screen name="settings/gym" options={{ ...header, title: 'Fuerza y movilidad' }} />
        <Stack.Screen name="settings/nutrition" options={{ ...header, title: 'Tu alimentación' }} />
        <Stack.Screen name="settings/notifications" options={{ ...header, title: 'Notificaciones' }} />
        <Stack.Screen name="settings/voice" options={{ ...header, title: 'Voz' }} />
        <Stack.Screen name="settings/coach-look" options={{ ...header, title: 'Aspecto' }} />
        <Stack.Screen name="settings/weather" options={{ ...header, title: 'Sitios y tiempo' }} />
        <Stack.Screen name="settings/races" options={{ ...header, title: 'Ciudades y distancias' }} />
        <Stack.Screen name="settings/places" options={{ ...header, title: 'Sitios y tiempo' }} />
        <Stack.Screen name="settings/journal" options={{ ...header, title: 'Hábitos' }} />
        <Stack.Screen name="settings/integrations" options={{ ...header, title: 'Reloj' }} />
        <Stack.Screen name="settings/watch-face" options={{ ...header, title: 'Esfera del reloj' }} />
        <Stack.Screen name="settings/claude" options={{ ...header, title: 'Claude' }} />
        <Stack.Screen name="settings/coros" options={{ ...header, title: 'COROS' }} />
        <Stack.Screen name="settings/calendar-feed" options={{ ...header, title: 'Suscripción' }} />
        <Stack.Screen name="settings/appearance" options={{ ...header, title: 'Apariencia' }} />
        <Stack.Screen name="settings/morning" options={{ ...header, title: 'Rutina de la mañana' }} />
        <Stack.Screen name="settings/coach-notes" options={{ ...header, title: 'Notas del coach' }} />
        <Stack.Screen name="settings/calendar" options={{ ...header, title: 'Calendario' }} />
        <Stack.Screen name="stats/[section]" options={{ ...header, title: '' }} />
        <Stack.Screen name="privacy" options={{ ...header, title: 'Privacidad' }} />
        <Stack.Screen name="guide" options={{ ...header, title: 'Guía' }} />
        <Stack.Screen name="plan-import" options={{ ...modal, title: 'Importar un plan' }} />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Barlow_600SemiBold,
    Barlow_700Bold,
  });
  // The stored light/dark choice is applied before the first frame (no flash of the other scheme).
  const [appearanceReady, setAppearanceReady] = useState(false);
  useEffect(() => {
    void Promise.all([loadAppearancePreference(), loadDisclosureState(), loadBuddyLook()]).finally(() => setAppearanceReady(true));
  }, []);

  const ready = (loaded || Boolean(error)) && appearanceReady;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <RepositoryProvider>
          <AppEffects />
          <RootNavigator />
          <CoachBuddy />
        </RepositoryProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
