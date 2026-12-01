import { R, jet, rad, degrees } from './board.js';

export const GAP = 24, RIM_PLAY = 7, SWING = 11, SIDE_PLAY = 4, LOCK_TWIST = 4;
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const EYE_BORE_RADIUS = 14.65, EYE_HALF_LENGTH = 6.5;
export const TUBE_RADIUS = 10.5, JADE_TUBE_RADIUS = 13.1;
export const jadeBore = (tube = JADE_TUBE_RADIUS) => EYE_BORE_RADIUS + tube - TUBE_RADIUS;
export const NETWORK_FORMAT = 'letter-rails/1';
export const add = ([x, y], [u, v]) => [x + u, y + v];
export const sub = ([x, y], [u, v]) => [x - u, y - v];
export const times = ([x, y], k) => [x * k, y * k];
export const dot = ([x, y], [u, v]) => x * u + y * v;
export const rotate = ([x, y], degrees) => {
  const a = rad(degrees), c = Math.cos(a), s = Math.sin(a);
  return [c * x - s * y, s * x + c * y];
};

export function sleeveWeld(anchor, eye, axis, scale = 1, bore = EYE_BORE_RADIUS) {
  const [dx, dy] = sub(eye, anchor);
  const span = Math.hypot(dx, dy), heading = degrees(Math.atan2(dy, dx));
  const cross = Math.abs(Math.sin(rad(heading - axis)));
  const trim = (bore + .6) * scale / Math.max(.01, cross);
  return { heading, length: Math.max(0, span - trim),
    contact: span >= trim + 3 * scale && trim * Math.sqrt(1 - cross ** 2) <= (EYE_HALF_LENGTH - .9) * scale };
}

export function jointsFor(level) {
  if (level.format === NETWORK_FORMAT) {
    return level.links.map(l => ({ ...l, i: l.target + 1, kind: 'slide', eyeAxis: l.pull,
      eye: sub(add(level.pieces[l.target], l.seat), level.pieces[l.owner]) }));
  }
  return level.links.map((l, k) => {
    const i = k + 1, slide = l.pull !== undefined;
    const collar = l.anchor ?? jet(l.bearing, -45);
    const radial = jet(l.bearing, R);
    const socket = add([l.x, l.y], collar);
    return {
      i, kind: slide ? 'slide' : 'rim', owner: slide ? 0 : i, target: slide ? i : 0, bearing: l.bearing,
      root: slide ? rotate(radial, -level.angle) : collar,
      eye: slide ? rotate(sub(socket, level.center), -level.angle) : sub(add(level.center, radial), [l.x, l.y]),
      eyeAxis: slide ? l.pull - level.angle : l.bearing + 90,
      ...(slide ? { pull: l.pull, seat: collar, back: l.back ?? 18, exit: l.exit ?? 74 } : {}),
    };
  });
}

export function linearMotion(joint, displacement) {
  const axis = jet(joint.pull, 1), cross = jet(joint.pull + 90, 1);
  const travel = clamp(dot(displacement, axis), -joint.back, joint.exit + 13);
  const sideways = clamp(dot(displacement, cross), -SIDE_PLAY, SIDE_PLAY);
  return {
    offset: add(times(axis, travel), times(cross, sideways)),
    exits: travel >= joint.exit,
  };
}

export function rimMotion(joint, center, displacement) {
  const travel = dot(displacement, jet(joint.bearing + 90, 1));
  const beta = clamp(degrees(travel / R), -RIM_PLAY, RIM_PLAY);
  const rot = clamp(travel * .25, -SWING, SWING);
  const eye = add(center, jet(joint.bearing + beta, R));
  return { center: sub(eye, rotate(joint.eye, rot)), rot, bearing: joint.bearing + beta };
}
