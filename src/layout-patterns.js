import { wrap } from './board.js';

export const LAYOUT_PATTERNS = [
  { id: 'radial', name: '均衡环绕',
    angles: [[0], [0, 180], [-90, 30, 150], [0, 90, 180, -90], [-90, -18, 54, 126, -162]] },
  { id: 'arc', name: '弧列排布',
    angles: [[-90], [-132, -48], [-152, -90, -28], [-171, -117, -63, -9], [154, -148, -90, -32, 26]] },
  { id: 'stagger', name: '远近错层',
    angles: [[65], [-153, 52], [-126, -46, 91], [-137, -60, 31, 137], [-145, -79, -12, 66, 144]],
    offsets: [13, -9, 17, -10, 7] },
  { id: 'wings', name: '左右两翼',
    angles: [[180], [-12, 150], [-38, 37, 176], [-34, 34, 146, -146], [-62, 0, 62, 141, -141]],
    offsets: [-9, 7, -9, 7, 10] },
];

export function layoutPattern(id, count, { shift = 0, mirror = 1, turn = 0, pin = null } = {}) {
  const profile = LAYOUT_PATTERNS.find(p => p.id === id);
  const angles = profile?.angles[count - 1];
  if (!angles) throw new Error('排布模板或字母数量无效。');
  const order = angles.map((_, i) => (i + shift) % count);
  const rotation = pin ? pin.bearing - angles[order[pin.index]] * mirror : turn;
  return {
    bearings: order.map(i => wrap(angles[i] * mirror + rotation)),
    offsets: order.map(i => profile.offsets?.[i] ?? (id === 'arc' && count === 1 ? -10 : 0)),
  };
}
