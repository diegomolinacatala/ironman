/**
 * Privacy policy link (EXPO_PUBLIC_PRIVACY_URL) and the in-app summary of
 * docs/PRIVACY.md. Keep both in sync when the policy changes.
 *
 * The Coach IA (Cloudflare Workers AI) is only mentioned while the in-app AI coach is
 * switched on (EXPO_PUBLIC_AI_COACH); the user's own Claude connector always is.
 */
import * as WebBrowser from 'expo-web-browser';

import { isAiCoachEnabled } from '@/features/coach/aiCoachFlag';
import { logger } from '@/lib/logger';
import type { IconName } from '@/ui';

/** Only https links are opened (the value comes from build-time config). */
export function resolvePolicyUrl(raw: string | undefined): string | null {
  const value = raw?.trim() ?? '';
  return /^https:\/\/[^\s]+$/i.test(value) ? value : null;
}

// Expo inlines EXPO_PUBLIC_* at build time: read it with its literal name.
export const PRIVACY_POLICY_URL = resolvePolicyUrl(process.env.EXPO_PUBLIC_PRIVACY_URL);

/** The terms page lives next to the policy on the same site (…/privacy/ → …/terms/). */
export function termsUrlFrom(privacyUrl: string | null): string | null {
  if (!privacyUrl) return null;
  const terms = privacyUrl.replace(/\/privacy(\/|\.html)?$/i, '/terms/');
  return terms === privacyUrl ? null : terms;
}

export const TERMS_URL = termsUrlFrom(PRIVACY_POLICY_URL);

/** Opens the full policy in the in-app browser; false when there is no URL or it failed. */
export async function openPrivacyPolicy(url: string | null = PRIVACY_POLICY_URL): Promise<boolean> {
  if (!url) return false;
  try {
    await WebBrowser.openBrowserAsync(url);
    return true;
  } catch (error) {
    logger.warn('privacy policy open failed', error);
    return false;
  }
}

/**
 * Titles stay private: friends see 'ocupado' and the plan (or, with the AI coach on, the
 * Coach IA) only uses start/end times.
 */
export function calendarPrivacyNote(aiEnabled: boolean = isAiCoachEnabled()): string {
  return aiEnabled
    ? 'Los títulos de tus eventos son privados: tus amigos solo ven ‘ocupado’ y el Coach IA solo recibe las horas ocupadas, nunca los títulos.'
    : 'Los títulos de tus eventos son privados: tus amigos solo ven ‘ocupado’ y tu plan solo usa las horas ocupadas, nunca los títulos.';
}

export interface PrivacyPoint {
  icon: IconName;
  title: string;
  text: string;
}

export interface PrivacySectionContent {
  title: string;
  points: readonly PrivacyPoint[];
}

const USES: PrivacySectionContent = {
  title: 'Qué usamos y para qué',
  points: [
    { icon: 'profile', title: 'Tu cuenta', text: 'Email y nombre (o tu Apple ID anónimo) para entrar e identificarte ante tus amigos. Y tu foto de perfil, si pones una.' },
    {
      icon: 'week',
      title: 'Tu entreno',
      text: 'Perfil deportivo, entrenos, carreras, imprevistos, check-ins, nutrición y lo que cuentes en «Sobre ti» (objetivo, lesiones, estudios o trabajo y horarios), para planificar tu semana.',
    },
    {
      icon: 'health',
      title: 'Apple Salud, Garmin y COROS',
      text: 'Solo con tu permiso: marcamos entrenos hechos, dibujamos cada sesión (pulso, ritmo, potencia) y estimamos tu recuperación. Nunca para publicidad.',
    },
    {
      icon: 'calendarBadge',
      title: 'Tu calendario',
      text: 'Cuándo estás ocupado, para encontrar huecos. Los títulos de tus eventos se guardan en tu cuenta y solo los ves tú.',
    },
    {
      icon: 'location',
      title: 'Mapas y tiempo',
      text: 'El recorrido de tus entrenos con Garmin o COROS y las ciudades que elijas, para el tiempo, las carreras y las rutas de bici. Nunca pedimos la ubicación del iPhone.',
    },
    {
      icon: 'watch',
      title: 'Esfera del reloj',
      text: 'Si enlazas tu Garmin, tus entrenos de la semana, con su objetivo en pulso, ritmo o vatios, y tu carrera le llegan por Garmin Connect. Quítalo cuando quieras.',
    },
    {
      icon: 'strength',
      title: 'Fuerza y movilidad',
      text: 'Tu objetivo, tu material y los ejercicios que haces, con sus pesos, para tus tablas. Si enciendes el micrófono en una serie, solo se busca la palabra «hecha», en tu iPhone, y no se guarda. Si entrenas con alguien, quienes están en la sesión ven tu nombre, tu coach, tu objetivo, tu nivel, tus pesos y qué ejercicios no puedes hacer, nunca por qué. Esas sesiones se borran a los 30 días.',
    },
    { icon: 'bell', title: 'Notificaciones', text: 'El token de notificaciones de tu iPhone, para enviarte avisos.' },
  ],
};

const FRIENDS_POINT: PrivacyPoint = {
  icon: 'together',
  title: 'Tus amigos',
  text: 'Solo lo que elijas en Tú › Perfil y zonas. El pulso de tus entrenos, solo si dices que sí. Tus fotos de cara y de entrenos, solo tus amigos. Si empiezas una racha con alguien, verá si tu semana está cumplida, pendiente o en pausa, sin el motivo. Nunca tu sueño, tu recuperación, tus lesiones ni los títulos de tu calendario.',
};

const OPERATORS_POINT: PrivacyPoint = {
  icon: 'lock',
  title: 'Quien hace funcionar RoadTo',
  text: 'Supabase (base de datos y acceso, en la UE) y Apple (notificaciones y mapas). Los servicios de tiempo, ciudades y rutas reciben una zona o una búsqueda, nunca quién eres. No vendemos datos ni hay publicidad.',
};

const WATCH_POINT: PrivacyPoint = {
  icon: 'watch',
  title: 'Tu cuenta de COROS',
  text: 'Solo si la conectas: el título, la fecha, los pasos y los objetivos de tus sesiones de carrera y bici de hoy y mañana. Lo apagas en Tú › Reloj.',
};

/** Only listed when the in-app AI coach is switched on. */
const AI_COACH_POINT: PrivacyPoint = {
  icon: 'coach',
  title: 'Cloudflare (Coach IA)',
  text: 'Solo si das tu permiso, que puedes retirar abajo cuando quieras. Workers AI no guarda lo que enviamos ni entrena con ello.',
};

const OWN_CLAUDE_POINT: PrivacyPoint = {
  icon: 'link',
  title: 'Tu propio Claude',
  text:
    'Si conectas tu Claude, lo que lea o escriba en RoadTo queda también sujeto a tu relación con Anthropic. Si le ' +
    'añades el conector de COROS, tus datos de COROS llegan a Anthropic a través de tu Claude, no de RoadTo.',
};

const YOUR_CHOICES: PrivacySectionContent = {
  title: 'Tus datos, tus decisiones',
  points: [
    {
      icon: 'trash',
      title: 'Borrar todo',
      text: 'En Tú › Cuenta › Eliminar cuenta eliminas tu cuenta y tus datos al momento. Las claves de Garmin y COROS se borran al desconectar.',
    },
    {
      icon: 'mail',
      title: 'Tus derechos',
      text: 'Puedes acceder, corregir, exportar u oponerte escribiendo al contacto de la política. También puedes reclamar ante la AEPD.',
    },
  ],
};

/** The three summary sections; "Quién más los ve" names Cloudflare (Coach IA) only with the AI coach on. */
export function privacySummary(aiEnabled: boolean = isAiCoachEnabled()): readonly PrivacySectionContent[] {
  const sharing: PrivacySectionContent = {
    title: 'Quién más los ve',
    points: aiEnabled
      ? [FRIENDS_POINT, OPERATORS_POINT, WATCH_POINT, AI_COACH_POINT, OWN_CLAUDE_POINT]
      : [FRIENDS_POINT, OPERATORS_POINT, WATCH_POINT, OWN_CLAUDE_POINT],
  };
  return [USES, sharing, YOUR_CHOICES];
}
