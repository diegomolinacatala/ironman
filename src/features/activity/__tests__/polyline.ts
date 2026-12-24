/** Google's polyline encoding, only to write tracks in the tests (the app only decodes). */
export function encodeForTest(points: readonly (readonly number[])[]): string {
  let previous = [0, 0];
  const chunk = (value: number) => {
    let v = value < 0 ? ~(value << 1) : value << 1;
    let out = '';
    for (; v >= 0x20; v >>= 5) out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    return out + String.fromCharCode(v + 63);
  };
  return points
    .map(([lat, lng]) => {
      const now = [Math.round(lat * 1e5), Math.round(lng * 1e5)];
      const text = chunk(now[0] - previous[0]) + chunk(now[1] - previous[1]);
      previous = now;
      return text;
    })
    .join('');
}
