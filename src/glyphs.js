import { rad, R } from './board.js';

const LINES = {
  A: [[[-51, 78], [0, -78], [52, 78]], [[-31, 19], [32, 19]]],
  B: [[[-43, -78], [-43, 78]]],
  D: [[[-42, -78], [-42, 78]]],
  E: [[[47, -78], [-47, -78], [-47, 78], [47, 78]], [[-47, 0], [33, 0]]],
  F: [[[47, -78], [-47, -78], [-47, 78]], [[-47, 0], [33, 0]]],
  G: [[[53, 47], [53, 6], [11, 6]]],
  H: [[[-48, -78], [-48, 78]], [[48, -78], [48, 78]], [[-48, 0], [48, 0]]],
  I: [[[0, -78], [0, 78]], [[-35, -78], [35, -78]], [[-35, 78], [35, 78]]],
  K: [[[-42, -78], [-42, 78]], [[42, -78], [-42, 5], [42, 78]]],
  L: [[[-46, -78], [-46, 78], [48, 78]]],
  M: [[[-53, 78], [-53, -78], [0, 24], [53, -78], [53, 78]]],
  N: [[[-49, 78], [-49, -78], [49, 78], [49, -78]]],
  P: [[[-45, -78], [-45, 78]]],
  Q: [[[13, 36], [58, 83]]],
  R: [[[-45, -78], [-45, 78]], [[-13, 0], [51, 78]]],
  T: [[[-54, -78], [54, -78]], [[0, -78], [0, 78]]],
  V: [[[-52, -78], [0, 78], [52, -78]]],
  W: [[[-57, -78], [-31, 78], [0, -5], [31, 78], [57, -78]]],
  X: [[[-51, -78], [51, 78]], [[51, -78], [-51, 78]]],
  Y: [[[-52, -78], [0, 0], [52, -78]], [[0, 0], [0, 78]]],
  Z: [[[-49, -78], [49, -78], [-49, 78], [49, 78]]],
};

// Each segment is a line endpoint or two cubic control points followed by its endpoint.
const bowl = [[-45, -78], [13, -78], [37, -78, 49, -61, 49, -39], [49, -17, 37, 0, 13, 0], [-45, 0]];
const CURVES = {
  B: [
    [[-43, -78], [9, -78], [32, -78, 47, -64, 47, -42], [47, -20, 32, -5, 9, -5], [-43, -5]],
    [[-43, -5], [10, -5], [37, -5, 51, 11, 51, 37], [51, 62, 35, 78, 10, 78], [-43, 78]],
  ],
  D: [[[-42, -78], [-8, -78], [34, -78, 55, -45, 55, 0], [55, 45, 34, 78, -8, 78], [-42, 78]]],
  G: [[[50, -59], [38, -72, 21, -79, 1, -79], [-34, -79, -55, -45, -55, 0],
    [-55, 45, -34, 79, 1, 79], [23, 79, 41, 67, 53, 47]]],
  J: [[[43, -78], [43, 32], [43, 63, 25, 78, 0, 78], [-22, 78, -36, 66, -47, 46]]],
  P: [bowl],
  R: [bowl],
  S: [[[43, -61], [27, -79, -8, -85, -31, -73], [-53, -62, -58, -39, -43, -23],
    [-28, -7, 15, -4, 33, 8], [51, 20, 60, 47, 42, 65], [24, 83, -24, 87, -48, 61]]],
  U: [[[-49, -78], [-49, 29], [-49, 62, -31, 78, 0, 78], [31, 78, 49, 62, 49, 29], [49, -78]]],
};

const oval = (rx, ry, start, turn, steps) => ({ rx, ry, start: rad(start), turn: rad(turn), closed: turn === 360, steps });
const O = oval(54, 78, 0, 360, 48);
const OVALS = { C: oval(53, 78, 42, 276, 36), O, Q: O, ring: oval(R, R, 33, 294, 48) };

export function glyphPaths(glyph, ring = false) {
  return ring ? { oval: OVALS.ring, lines: [], curves: [] } : {
    oval: OVALS[glyph], lines: LINES[glyph] ?? [], curves: CURVES[glyph] ?? [],
  };
}

export const ovalPoint = ({ rx, ry, start, turn }, t) => {
  const a = start + turn * t;
  return [rx * Math.cos(a), ry * Math.sin(a)];
};

function sampleCurve([first, ...commands]) {
  const points = [first];
  for (const command of commands) {
    if (command.length === 2) { points.push(command); continue; }
    const [a, b] = points.at(-1), [c, d, e, f, x, y] = command;
    for (let i = 1; i <= 12; i++) {
      const t = i / 12, u = 1 - t;
      points.push([u ** 3 * a + 3 * u * u * t * c + 3 * u * t * t * e + t ** 3 * x,
        u ** 3 * b + 3 * u * u * t * d + 3 * u * t * t * f + t ** 3 * y]);
    }
  }
  return points;
}

const sampled = new Map();
export function strokes(glyph, ring = false) {
  const key = ring ? 'ring' : glyph;
  if (!sampled.has(key)) {
    const { oval, lines, curves } = glyphPaths(glyph, ring);
    const arc = oval ? [Array.from({ length: oval.steps + 1 }, (_, i) => ovalPoint(oval, i / oval.steps))] : [];
    sampled.set(key, [...arc, ...lines, ...curves.map(sampleCurve)]);
  }
  return sampled.get(key);
}

export function segments(glyph, ring = false) {
  return strokes(glyph, ring).flatMap(path => path.slice(1).map((p, i) => [path[i], p]));
}
