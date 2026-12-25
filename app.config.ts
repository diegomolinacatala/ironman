import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Expo app config. The iOS project is generated from this file (`npx expo prebuild`) on the
 * GitHub Actions Mac that builds and uploads to TestFlight (.github/workflows/ios.yml).
 * Values that differ per account come from env:
 * - APP_BUNDLE_ID: iOS bundle identifier registered in your Apple Developer account.
 * - APPLE_TEAM_ID: Apple Developer team (signing).
 * - IOS_BUILD_NUMBER: CFBundleVersion; CI uses the workflow run number so every upload is unique.
 */
const APP_NAME = 'RoadTo';
const BUNDLE_ID = process.env.APP_BUNDLE_ID ?? 'io.github.diegomolinacatala.ironman';
const APP_GROUP = `group.${BUNDLE_ID}`;
const SCHEME = 'roadtoironman';
/**
 * Shared by expo-speech-recognition and expo-image-picker: both plugins write
 * NSMicrophoneUsageDescription, and `false` in the later one DELETES the key (build 6 was
 * rejected with ITMS-90683). scripts/ios/check-info-plist.mjs guards the final Info.plist.
 */
const MICROPHONE_PERMISSION =
  'RoadTo usa el micrófono para que le cuentes a tu coach una lesión, un cambio de planes o lo que has comido, y para que digas «hecha» al acabar una serie sin tocar el móvil.';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: APP_NAME,
  slug: 'road-to-ironman',
  version: '1.0.0',
  // Every screen is portrait except the guided gym session: the root Stack says so (src/app/_layout.tsx).
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: SCHEME,
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: process.env.IOS_BUILD_NUMBER ?? '1',
    icon: {
      light: './assets/images/icon.png',
      dark: './assets/images/icon-dark.png',
      tinted: './assets/images/icon-tinted.png',
    },
    supportsTablet: false,
    usesAppleSignIn: true,
    appleTeamId: process.env.APPLE_TEAM_ID,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // No 'audio': App Review (2.5.4) rejects it without a persistent-audio feature; the spoken
      // briefing only plays in the foreground (neuralSpeech: shouldPlayInBackground false).
      UIBackgroundModes: ['remote-notification'],
      CFBundleDevelopmentRegion: 'es',
      // «Guardar imagen» in the share sheet (Tú › Esfera del reloj, COROS): iOS closes the app without it.
      NSPhotoLibraryAddUsageDescription: 'RoadTo guarda en tus fotos el fondo para tu reloj cuando tú lo eliges.',
    },
  },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: {
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#F6F5F1',
        dark: { backgroundColor: '#0E1116' },
        image: './assets/images/splash-icon.png',
        imageWidth: 120,
      },
    ],
    'expo-font',
    ['expo-secure-store', { faceIDPermission: false }],
    ['expo-localization', { supportedLocales: ['es'] }],
    'expo-web-browser',
    'expo-apple-authentication',
    '@react-native-community/datetimepicker',
    'expo-sharing',
    // TestFlight/App Store builds talk to the production APNs gateway.
    ['expo-notifications', { color: '#121826', mode: 'production' }],
    [
      'expo-calendar',
      {
        calendarPermission:
          'RoadTo mira cuándo estás ocupado (clases, trabajo…) para poner tus entrenos en huecos libres y los añade a tu calendario con su hora. Tus amigos solo ven “ocupado”, nunca el título.',
        remindersPermission: false,
      },
    ],
    [
      'expo-speech-recognition',
      {
        microphonePermission: MICROPHONE_PERMISSION,
        speechRecognitionPermission:
          'RoadTo convierte tu voz en texto para que tu coach entienda lo que le cuentas y ajuste tu plan, y para oír «hecha» al acabar una serie.',
      },
    ],
    [
      'expo-image-picker',
      {
        cameraPermission: 'RoadTo usa la cámara para la foto de tu comida, la de tus entrenos y las de tu cara que envías como reacción a tus amigos.',
        photosPermission: 'RoadTo abre tus fotos para que elijas la de tu perfil, la de tu comida o la de un entreno.',
        microphonePermission: MICROPHONE_PERMISSION,
      },
    ],
    [
      '@kingstinct/react-native-healthkit',
      {
        NSHealthShareUsageDescription:
          'RoadTo lee tus entrenos y su frecuencia cardiaca, sueño, VFC, pulso en reposo, respiración durante el sueño, VO2máx y pasos (los que tu reloj sincroniza con Salud) para marcar sesiones como hechas, enseñarte su pulso (y a tus amigos, si lo compartes), avisarte si quizá te estás poniendo malo y ajustar tu plan.',
        // Read-only, but the library links HealthKit's write APIs and App Store Connect rejects the
        // upload (ITMS-90683) without this key. iOS never shows it: the app never asks to write.
        NSHealthUpdateUsageDescription:
          'RoadTo solo lee tus datos de Salud; no guarda nada en ella.',
        // HealthKit background delivery (entitlement com.apple.developer.healthkit.background-delivery):
        // in "Tu informe de hoy" wake mode, iOS may wake the app when the watch writes last night's
        // sleep, so the briefing arrives minutes after waking up (src/integrations/health/sleepWatch.ts).
        background: true,
      },
    ],
    [
      'expo-widgets',
      {
        groupIdentifier: APP_GROUP,
        widgets: [
          {
            name: 'TodayWidget',
            displayName: 'Hoy',
            description: 'Tus entrenos de hoy y mañana',
            ios: {
              supportedFamilies: ['systemSmall', 'systemMedium', 'systemLarge'],
              initialLayout: './src/integrations/widgets/TodayWidget.tsx',
            },
          },
          {
            name: 'RaceWidget',
            displayName: 'Cuenta atrás',
            description: 'Días hasta tu próxima carrera y progreso semanal',
            ios: {
              supportedFamilies: ['systemSmall', 'accessoryCircular', 'accessoryInline'],
              initialLayout: './src/integrations/widgets/RaceWidget.tsx',
            },
          },
          {
            name: 'BriefingWidget',
            displayName: 'Informe de hoy',
            description: 'Toca para escuchar cómo has dormido y qué te toca hoy',
            ios: {
              supportedFamilies: ['accessoryRectangular', 'accessoryCircular', 'accessoryInline', 'systemSmall'],
              initialLayout: './src/integrations/widgets/BriefingWidget.tsx',
            },
          },
          {
            name: 'NextWorkoutWidget',
            displayName: 'Próximo entreno',
            description: 'Tu próximo entreno en la pantalla de bloqueo',
            ios: {
              supportedFamilies: ['accessoryRectangular', 'accessoryInline'],
              initialLayout: './src/integrations/widgets/NextWorkoutWidget.tsx',
            },
          },
        ],
      },
    ],
  ],
  experiments: {
    typedRoutes: false,
    reactCompiler: true,
  },
  extra: {
    appGroup: APP_GROUP,
  },
});
