import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import type { Sport } from '@/domain/types';

/**
 * Semantic icon names → SF Symbol (iOS) + Material Symbol (Android/web).
 * Add new icons here instead of using raw symbol names in screens.
 */
const ICONS = {
  swim: { ios: 'figure.pool.swim', md: 'pool' },
  bike: { ios: 'figure.outdoor.cycle', md: 'directions_bike' },
  run: { ios: 'figure.run', md: 'directions_run' },
  brick: { ios: 'arrow.triangle.2.circlepath', md: 'sync_alt' },
  strength: { ios: 'dumbbell.fill', md: 'fitness_center' },
  mobility: { ios: 'figure.flexibility', md: 'self_improvement' },
  other: { ios: 'sportscourt.fill', md: 'sports_tennis' },
  rest: { ios: 'bed.double.fill', md: 'hotel' },
  today: { ios: 'sun.max.fill', md: 'wb_sunny' },
  week: { ios: 'calendar', md: 'calendar_month' },
  together: { ios: 'person.2.fill', md: 'group' },
  progress: { ios: 'chart.xyaxis.line', md: 'monitoring' },
  profile: { ios: 'person.crop.circle', md: 'account_circle' },
  add: { ios: 'plus', md: 'add' },
  close: { ios: 'xmark', md: 'close' },
  check: { ios: 'checkmark', md: 'check' },
  checkCircle: { ios: 'checkmark.circle.fill', md: 'check_circle' },
  skip: { ios: 'forward.end.fill', md: 'skip_next' },
  undo: { ios: 'arrow.uturn.backward', md: 'undo' },
  edit: { ios: 'pencil', md: 'edit' },
  trash: { ios: 'trash', md: 'delete' },
  move: { ios: 'arrow.left.arrow.right', md: 'swap_horiz' },
  chevronRight: { ios: 'chevron.right', md: 'chevron_right' },
  chevronLeft: { ios: 'chevron.left', md: 'chevron_left' },
  chevronDown: { ios: 'chevron.down', md: 'expand_more' },
  sparkles: { ios: 'sparkles', md: 'auto_awesome' },
  coach: { ios: 'brain.head.profile', md: 'psychology' },
  bell: { ios: 'bell.fill', md: 'notifications' },
  settings: { ios: 'gearshape.fill', md: 'settings' },
  heart: { ios: 'heart.fill', md: 'favorite' },
  heartOutline: { ios: 'heart', md: 'favorite_border' },
  flag: { ios: 'flag.checkered', md: 'sports_score' },
  clock: { ios: 'clock', md: 'schedule' },
  location: { ios: 'mappin.and.ellipse', md: 'location_on' },
  bolt: { ios: 'bolt.fill', md: 'bolt' },
  bandage: { ios: 'bandage.fill', md: 'healing' },
  illness: { ios: 'thermometer.medium', md: 'thermostat' },
  briefcase: { ios: 'briefcase.fill', md: 'work' },
  stress: { ios: 'waveform.path.ecg', md: 'monitor_heart' },
  plane: { ios: 'airplane', md: 'flight' },
  party: { ios: 'party.popper.fill', md: 'celebration' },
  book: { ios: 'book.fill', md: 'menu_book' },
  football: { ios: 'figure.soccer', md: 'sports_soccer' },
  padel: { ios: 'figure.tennis', md: 'sports_tennis' },
  food: { ios: 'fork.knife', md: 'restaurant' },
  moon: { ios: 'moon.zzz.fill', md: 'bedtime' },
  link: { ios: 'link', md: 'link' },
  copy: { ios: 'doc.on.doc', md: 'content_copy' },
  share: { ios: 'square.and.arrow.up', md: 'share' },
  info: { ios: 'info.circle', md: 'info' },
  warning: { ios: 'exclamationmark.triangle.fill', md: 'warning' },
  search: { ios: 'magnifyingglass', md: 'search' },
  send: { ios: 'paperplane.fill', md: 'send' },
  calendarBadge: { ios: 'calendar.badge.clock', md: 'event_available' },
  watch: { ios: 'applewatch', md: 'watch' },
  health: { ios: 'heart.text.square.fill', md: 'health_and_safety' },
  key: { ios: 'key.fill', md: 'key' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', md: 'logout' },
  refresh: { ios: 'arrow.clockwise', md: 'refresh' },
  trophy: { ios: 'trophy.fill', md: 'emoji_events' },
  // Plan week calendar (2026-11-30): key session mark and the calendar/list switch.
  star: { ios: 'star.fill', md: 'star' },
  list: { ios: 'list.bullet', md: 'view_list' },
  calendarWeek: { ios: 'calendar', md: 'calendar_view_week' },
  fire: { ios: 'flame.fill', md: 'local_fire_department' },
  drop: { ios: 'drop.fill', md: 'water_drop' },
  battery: { ios: 'battery.75percent', md: 'battery_5_bar' },
  eye: { ios: 'eye', md: 'visibility' },
  lock: { ios: 'lock.fill', md: 'lock' },
  mail: { ios: 'envelope.fill', md: 'mail' },
  apple: { ios: 'apple.logo', md: 'phone_iphone' },
  more: { ios: 'ellipsis.circle', md: 'more_horiz' },
  // v2: voice coach, meal photos, morning briefing, connections
  mic: { ios: 'mic.fill', md: 'mic' },
  micOff: { ios: 'mic.slash.fill', md: 'mic_off' },
  keyboard: { ios: 'keyboard', md: 'keyboard' },
  camera: { ios: 'camera.fill', md: 'photo_camera' },
  photo: { ios: 'photo.on.rectangle', md: 'photo_library' },
  play: { ios: 'play.fill', md: 'play_arrow' },
  pause: { ios: 'pause.fill', md: 'pause' },
  stop: { ios: 'stop.fill', md: 'stop' },
  speaker: { ios: 'speaker.wave.2.fill', md: 'volume_up' },
  phone: { ios: 'iphone', md: 'smartphone' },
  waveform: { ios: 'waveform', md: 'graphic_eq' },
  sunrise: { ios: 'sunrise.fill', md: 'wb_twilight' },
  sleep: { ios: 'bed.double.fill', md: 'bedtime' },
  hrv: { ios: 'waveform.path.ecg.rectangle.fill', md: 'ecg_heart' },
  pulse: { ios: 'heart.circle.fill', md: 'monitor_heart' },
  calendarPlus: { ios: 'calendar.badge.plus', md: 'event' },
  calendarCheck: { ios: 'calendar.badge.checkmark', md: 'event_available' },
  plug: { ios: 'powerplug.fill', md: 'power' },
  expand: { ios: 'arrow.up.left.and.arrow.down.right', md: 'open_in_full' },
  externalLink: { ios: 'arrow.up.right.square', md: 'open_in_new' },
  clipboard: { ios: 'doc.on.clipboard.fill', md: 'content_paste' },
  target: { ios: 'scope', md: 'my_location' },
  lightbulb: { ios: 'lightbulb.fill', md: 'lightbulb' },
  brain: { ios: 'brain', md: 'neurology' },
  arrowRight: { ios: 'arrow.right', md: 'arrow_forward' },
  arrowUp: { ios: 'arrow.up', md: 'arrow_upward' },
  arrowDown: { ios: 'arrow.down', md: 'arrow_downward' },
  // 2026-11 rebrand: appearance + quick actions
  appearance: { ios: 'circle.lefthalf.filled', md: 'contrast' },
  sun: { ios: 'sun.max', md: 'light_mode' },
  moonPlain: { ios: 'moon', md: 'dark_mode' },
  checkin: { ios: 'heart.text.clipboard', md: 'assignment_turned_in' },
  eventAdd: { ios: 'exclamationmark.bubble', md: 'report' },
  // Weather for outdoor sessions (2026-11-26)
  rain: { ios: 'cloud.rain.fill', md: 'rainy' },
  cloudSun: { ios: 'cloud.sun.fill', md: 'partly_cloudy_day' },
  wind: { ios: 'wind', md: 'air' },
  // Social feed (2026-12-24)
  comment: { ios: 'bubble.left', md: 'chat_bubble' },
  react: { ios: 'face.smiling', md: 'add_reaction' },
  filter: { ios: 'line.3.horizontal.decrease', md: 'filter_list' },
} as const;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName;
  size?: number;
  color: ColorValue;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
  style?: SymbolViewProps['style'];
}

export function Icon({ name, size = 20, color, weight = 'semibold', style }: IconProps) {
  const icon = ICONS[name];
  return (
    <SymbolView
      name={{
        ios: icon.ios as never,
        android: icon.md as never,
        web: icon.md as never,
      }}
      size={size}
      tintColor={color}
      weight={weight}
      style={[{ width: size, height: size }, style]}
    />
  );
}

export function sportIcon(sport: Sport): IconName {
  return sport;
}
