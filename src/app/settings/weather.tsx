import { Redirect } from 'expo-router';

/** The weather city lives in «Sitios y tiempo»; the old route (Plan hint, links) lands there. */
export default function WeatherPlaceRedirect() {
  return <Redirect href="/settings/places" />;
}
