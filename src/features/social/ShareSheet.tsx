/** My session as a picture without background, to put over a photo of my own (Instagram, WhatsApp…). */
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';

import { decodePolyline, routeDrawing } from '@/domain/route';
import type { FeedPost, ISODate } from '@/domain/types';
import { sharePng } from '@/integrations/sharePng';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Sheet, fonts, radius, space, useTheme } from '@/ui';

import { showNotice } from './confirm';
import { sessionOf, sessionStats, type SessionPost } from './postModel';

const WIDTH = 300;
const MAP = 180;
const TITLE_MAX = 28;
/** Wide enough for a story on any phone. */
const SCALE = 4;
const INK = '#FFFFFF';

export function ShareSheet({ post, today, visible, onClose }: { post: FeedPost | null; today: ISODate; visible: boolean; onClose: () => void }) {
  const session = post ? sessionOf(post, today) : null;
  return (
    <Sheet visible={visible} onClose={onClose} title="Compartir imagen">
      {session ? <Picture session={session} onDone={onClose} /> : null}
    </Sheet>
  );
}

function Picture({ session, onDone }: { session: SessionPost; onDone: () => void }) {
  const theme = useTheme();
  const svg = useRef<Svg>(null);
  const [busy, setBusy] = useState(false);
  const drawing = session.route ? routeDrawing(decodePolyline(session.route), WIDTH, MAP, 12) : null;
  const top = drawing ? MAP : 0;
  const height = top + 128;
  const stats = sessionStats(session.sport, session.numbers).filter((s) => s.label !== 'Nota').slice(0, 3);
  const title = session.title.length > TITLE_MAX ? `${session.title.slice(0, TITLE_MAX - 1).trimEnd()}…` : session.title;
  const share = () => {
    setBusy(true);
    svg.current?.toDataURL(
      (base64) => {
        sharePng(base64, 'roadto-entreno.png')
          .then(onDone)
          .catch((error: unknown) => {
            logger.warn('share picture failed', error);
            showNotice('No se ha podido compartir', errorMessage(error));
          })
          .finally(() => setBusy(false));
      },
      { width: WIDTH * SCALE, height: height * SCALE },
    );
  };
  return (
    <View style={styles.body}>
      <View
        style={[styles.preview, { backgroundColor: theme.sport(session.sport).deep }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={[session.title, ...stats.map((s) => `${s.label} ${s.value} ${s.unit ?? ''}`)].join(', ')}>
        <Svg ref={svg} width={WIDTH} height={height} viewBox={`0 0 ${WIDTH} ${height}`}>
          {drawing ? <Path d={drawing.d} stroke={INK} strokeWidth={4} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
          <SvgText x={WIDTH / 2} y={top + 26} fill={INK} fontFamily={fonts.title} fontSize={20} textAnchor="middle">
            {title}
          </SvgText>
          {stats.flatMap((s, i) => {
            const x = (WIDTH / stats.length) * (i + 0.5);
            return [
              <SvgText key={s.label} x={x} y={top + 66} fill={INK} fontFamily={fonts.numeric} fontSize={24} textAnchor="middle">
                {s.unit === 'km' || s.unit === 'm' ? `${s.value} ${s.unit}` : s.value}
              </SvgText>,
              <SvgText key={`${s.label}-label`} x={x} y={top + 84} fill={INK} fontFamily={fonts.body} fontSize={12} textAnchor="middle">
                {s.unit && s.unit !== 'km' && s.unit !== 'm' ? s.unit : s.label}
              </SvgText>,
            ];
          })}
          <SvgText x={WIDTH / 2} y={top + 116} fill={INK} fontFamily={fonts.display} fontSize={15} textAnchor="middle">
            RoadTo
          </SvgText>
        </Svg>
      </View>
      <Button label="Compartir" icon="share" onPress={share} loading={busy} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.lg },
  preview: { alignItems: 'center', borderRadius: radius.lg, borderCurve: 'continuous', padding: space.lg },
});
