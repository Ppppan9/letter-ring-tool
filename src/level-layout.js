import { W, H, R, jet, wrap } from './board.js';
import { Game } from './game.js';
import { segments, strokes } from './glyphs.js';
import { EYE_HALF_LENGTH, GAP, add, clamp, dot, rimMotion, rotate, sleeveWeld, sub, times } from './joints.js';

export const VALID_WORD = /^C[A-Z]{1,5}$/;
const SLIDE = {
  E: { bearing: 90, pull: 180, anchor: [-4, -78], back: 25, exit: 69 },
  F: { bearing: 90, pull: 180, anchor: [-4, -78], back: 25, exit: 69 },
  T: { bearing: 0, pull: -90, anchor: [0, 40], back: 96, exit: 56 },
  Y: { bearing: 0, pull: -90, anchor: [0, 48], back: 30, exit: 48 },
};
export const canSlide = glyph => Object.hasOwn(SLIDE, glyph);
export const slideBearing = glyph => SLIDE[glyph]?.bearing;

function snapAngle(bearings) {
  const sorted = [...bearings].sort((a, b) => a - b);
  let max = 0, start = 0;
  for (const [i, a] of sorted.entries()) {
    const gap = (sorted[i + 1] ?? sorted[0] + 360) - a;
    if (gap > max) { max = gap; start = a + gap / 2; }
  }
  return wrap(start);
}

export function constructLevel({ word, slide = 0, spin = 0, spread = 208, bearings = [], offsets = [], center = [360, 845] }) {
  if (!VALID_WORD.test(word ?? '')) throw new Error('单词须以 C 开头，共 2–6 个英文字母。');
  const count = word.length - 1;
  const recipe = slide ? SLIDE[word[slide]] : null;
  if (slide && !recipe) throw new Error('滑扣仅能装在 E、F、T、Y 的开放笔画上。');
  const links = Array.from(word.slice(1), (glyph, i) => {
    const spacing = spread + (offsets[i] ?? 0);
    if (i + 1 === slide) {
      const [x, y] = sub(add(center, jet(recipe.bearing, spacing - 42)), recipe.anchor);
      return { ...recipe, anchor: [...recipe.anchor], x, y };
    }
    const base = recipe ? recipe.bearing + (i + 1 - slide) * 360 / count : spin + i * 360 / count;
    const bearing = wrap(bearings[i] ?? base), outward = jet(bearing, 1);
    const anchor = strokes(glyph).flat().reduce((p, q) => dot(q, outward) < dot(p, outward) ? q : p);
    const [x, y] = sub(add(center, jet(bearing, spacing - 55)), anchor);
    return { x, y, bearing, anchor: [...anchor] };
  });
  return { word, center, angle: snapAngle(links.map(l => l.bearing)), links };
}

const length = v => Math.hypot(...v);
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const inBoard = ([x, y]) => x >= 38 && x <= W - 38 && y >= 410 && y <= H - 180;
export const transform = (part, center, angle) => part.map(seg => seg.map(p => add(center, rotate(p, angle))));
export function pointDist(p, [a, b]) {
  const u = sub(b, a), v = sub(p, a);
  return length(sub(v, times(u, clamp(dot(v, u) / (dot(u, u) || 1), 0, 1))));
}
export function segmentDist([a, b], [c, d]) {
  const u = sub(b, a), v = sub(d, c), w = sub(c, a), det = cross(u, v);
  if (Math.abs(det) > 1e-7) {
    const s = cross(w, v) / det, t = cross(w, u) / det;
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return 0;
  }
  return Math.min(pointDist(a, [c, d]), pointDist(b, [c, d]), pointDist(c, [a, b]), pointDist(d, [a, b]));
}

function slideFits(j, paths) {
  const dir = jet(j.pull, 1), margin = EYE_HALF_LENGTH + 10.5;
  return paths.some(seg => {
    if (pointDist(j.seat, seg) > 1.25) return false;
    const endpoints = seg.map(p => dot(sub(p, j.seat), dir)).sort((a, b) => a - b);
    const [open, stop] = endpoints, openEnd = dot(sub(seg[0], j.seat), dir) < 0 ? seg[0] : seg[1];
    return Math.abs(cross(sub(seg[0], seg[1]), dir)) < 1.5 && open < -10 && stop > 10 &&
      j.exit >= -open + margin - .01 && j.back <= stop - margin + .01 &&
      !paths.some(other => other !== seg && pointDist(openEnd, other) < 1);
  });
}

export function verifyPath(level, jitter) {
  const game = new Game(level, {});
  let time = 0;
  const steps = [];
  for (let i = 0; i < level.links.length && game.wonAt == null; i++) {
    const path = game.gesture(jitter);
    if (!path || !game.begin(...path(0), time)) break;
    for (let j = 1; j <= 12; j++) game.move(...path(j / 12));
    const before = game.pieces.map(p => p.phase);
    if (!game.release(time += 50)) break;
    const freed = game.pieces.filter((p, idx) => before[idx] === 'linked' && p.phase !== 'linked').map(p => p.letter);
    steps.push(freed.join(' + '));
    game.tick(time += 1100);
  }
  if (game.wonAt == null) throw new Error('这套布局无法用合法拖动稳定通关。');
  return steps;
}

export function verifyAssembly(level) {
  const game = new Game(level, {}), labels = game.pieces.map(p => p.letter);
  const paths = game.pieces.map(p => segments(p.letter, !p.i));
  const world = game.pieces.map((p, i) => transform(paths[i], [p.x, p.y], p.i ? 0 : level.angle));
  if (game.joints.filter(j => j.kind === 'slide').length > 1) throw new Error('每局最多一组滑扣。');
  for (const j of game.connections(0)) {
    const name = labels[j.i];
    if (j.kind === 'rim' && !paths[j.owner].some(seg => pointDist(j.root, seg) <= 6)) {
      throw new Error(`${name} 的杆根没有落在笔画上。`);
    }
    if (j.kind === 'slide' && !slideFits(j, paths[j.target])) throw new Error(`${name} 的滑扣须与可拔出的笔画同轴，且限位正确。`);
    if (!sleeveWeld(j.anchor, j.eye, j.axis).contact) throw new Error(`${name} 的杆没有接到套筒侧壁。`);
    if (Math.abs(wrap(level.angle - j.bearing)) < GAP + 9) throw new Error(`${name} 的扣太靠近 C 的初始缺口。`);
    const shaft = [j.anchor, j.eye];
    if (world.some((part, i) => i !== j.owner && i !== j.target && part.some(seg => segmentDist(seg, shaft) < 16))) {
      throw new Error(`${name} 的杆穿过其他字母。`);
    }
    const slides = j.kind === 'slide';
    const p = game.pieces[j.i];
    const samples = slides ? [-j.back, -j.back / 2, j.exit / 2, j.exit + 13] : [-44, -22, 22, 44];
    for (const distance of samples) {
      const pose = slides ? { center: add([p.x, p.y], jet(j.pull, distance)), rot: 0 } :
        rimMotion(game.joints[j.i - 1], level.center, jet(j.bearing + 90, distance));
      const moving = transform(paths[j.i], pose.center, pose.rot);
      if (!moving.flat().every(inBoard)) throw new Error(`${name} 的活动范围超出舞台。`);
      if (world.some((part, i) => i && i !== j.i && moving.some(a => part.some(b => segmentDist(a, b) < 20)))) {
        throw new Error(`${name} 的活动范围被其他字母挡住。`);
      }
    }
  }
  for (const [i, part] of world.entries()) {
    if (!part.flat().every(inBoard)) throw new Error(`${labels[i]} 超出可操作区域。`);
    for (let k = i + 1; k < world.length; k++) {
      if (part.some(a => world[k].some(b => segmentDist(a, b) < 21))) throw new Error(`${labels[i]} 与 ${labels[k]} 的笔画重叠。`);
    }
  }
  const steps = verifyPath(level, 0);
  verifyPath(level, -30);
  verifyPath(level, 30);
  return steps;
}
