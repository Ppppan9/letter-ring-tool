import { H, W, degrees, jet } from './board.js';
import { segments } from './glyphs.js';
import { add, clamp, dot, EYE_HALF_LENGTH, jointsFor, NETWORK_FORMAT, SIDE_PLAY, sleeveWeld, sub, times } from './joints.js';
import { inBoard, pointDist, segmentDist, transform, verifyPath } from './level-layout.js';
import { NETWORK_RECIPES } from './words.js';

export const MIN_LETTERS = 2, MAX_LETTERS = 8;
export const NETWORK_PATTERNS = [
  { id: 'chain', name: '折线长链', min: 2, cells: [[0, 0], [1, 0, 0], [1, 1, 1], [0, 1, 2], [0, 2, 3]],
    denseCells: [[0, 0], [1, 0, 0], [2, 0, 1], [2, 1, 2], [2, 2, 3], [1, 2, 4], [0, 2, 5], [0, 3, 6]] },
  { id: 'branch', name: '梯形分支', min: 4, cells: [[1, 1], [0, 1, 0], [2, 1, 0], [0, 0, 1], [2, 2, 2], [1, 0, 3], [1, 2, 4], [1, 3, 6]] },
  { id: 'twin', name: '双簇错层', min: 4, cells: [[0, 0], [1, 0, 0], [2, 2], [1, 2, 2], [1, 1, 1], [2, 1, 2], [0, 1, 4], [0, 2, 3]] },
  { id: 'stairs', name: '阶梯接力', min: 3, cells: [[0, 0], [0, 1, 0], [1, 1, 1], [1, 2, 2], [2, 2, 3], [2, 3, 4], [1, 3, 5], [0, 3, 6]] },
];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const square = v => dot(v, v);
const mix = (a, b, t) => add(a, times(sub(b, a), t));
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const local = new Map([...ALPHABET].map(c => [c, segments(c)]));
const seatMargin = EYE_HALF_LENGTH + 10.5;

function seatsFor(paths) {
  const seats = [];
  for (const stroke of paths) {
    for (const [tip, stop] of [stroke, [...stroke].reverse()]) {
      const delta = sub(stop, tip), length = Math.hypot(...delta);
      if (length < 34 || (delta[0] && delta[1])) continue;
      const other = paths.filter(s => s !== stroke);
      if (other.some(s => pointDist(tip, s) < 1)) continue;
      const dir = times(delta, 1 / length);
      const pull = Math.round(degrees(Math.atan2(dir[1], dir[0])));
      const distance = length < 65 ? 17 : 29;
      const seat = add(tip, times(dir, distance));
      const exit = distance + seatMargin, back = Math.min(18, length - exit);
      const sweep = [add(seat, times(dir, back)), add(seat, times(dir, -exit))];
      if (other.some(s => segmentDist(s, sweep) < seatMargin)) continue;
      seats.push({ seat, pull, exit, back });
    }
  }
  return seats;
}
const seats = new Map([...local].map(([glyph, paths]) => [glyph, seatsFor(paths)]));

const point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const distance = (a, b) => Math.hypot(...sub(a, b));
const safe = p => [[-SIDE_PLAY, -SIDE_PLAY], [SIDE_PLAY, SIDE_PLAY]].every(d => inBoard(add(p, d)));
const validIndex = (i, n) => Number.isInteger(i) && i >= 0 && i < n;

// The swept centerline of a translating stroke is a parallelogram.
function sweepHits(seg, from, to, fixed, clearance) {
  const [a, b] = seg.map(p => add(p, from)), [c, d] = seg.map(p => add(p, to));
  const outline = [[a, b], [b, d], [d, c], [c, a]];
  if (Math.min(a[0], b[0], c[0], d[0]) - clearance > Math.max(fixed[0][0], fixed[1][0]) ||
      Math.max(a[0], b[0], c[0], d[0]) + clearance < Math.min(fixed[0][0], fixed[1][0]) ||
      Math.min(a[1], b[1], c[1], d[1]) - clearance > Math.max(fixed[0][1], fixed[1][1]) ||
      Math.max(a[1], b[1], c[1], d[1]) + clearance < Math.min(fixed[0][1], fixed[1][1])) return false;
  if (Math.abs(cross(sub(b, a), sub(c, a))) > 1e-6 && fixed.some(p => {
    const sides = outline.map(([s, e]) => cross(sub(e, s), sub(p, s)));
    return sides.every(v => v >= 0) || sides.every(v => v <= 0);
  })) return true;
  return outline.some(edge => segmentDist(edge, fixed) < clearance);
}

export function checkNetwork(raw) {
  const { word, topology } = raw;
  const profile = NETWORK_PATTERNS.find(p => p.id === topology);
  if (typeof word !== 'string' || !/^[A-Z]{2,8}$/.test(word) || !profile || word.length < profile.min ||
    !Array.isArray(raw.pieces) || raw.pieces.length !== word.length ||
    !Array.isArray(raw.links) || raw.links.length !== word.length - (topology === 'twin' ? 2 : 1)) {
    throw new Error('滑扣关卡的字母、排布或扣件数量不符。');
  }
  const pieces = raw.pieces.map(p => {
    if (!point(p) || !inBoard(p)) throw new Error('字母坐标超出可操作区域。');
    return [...p];
  });
  const paths = [...word].map(c => local.get(c)), incoming = new Set(), connected = new Set();
  const links = raw.links.map(link => {
    if (!link) throw new Error('缺少扣件。');
    const { owner, target, root, seat, pull, back, exit } = link;
    if (!validIndex(owner, pieces.length) || !validIndex(target, pieces.length) || incoming.has(target) ||
      !point(root) || !point(seat) || !paths[owner].some(s => pointDist(root, s) < .5)) {
      throw new Error('扣件归属重复、连成回路或杆根未落在字母上。');
    }
    if (!seats.get(word[target]).some(s => pull === s.pull && Math.abs(s.back - back) < .001 &&
      Math.abs(s.exit - exit) < .001 && distance(s.seat, seat) < .001 &&
      Number.isFinite(back) && Number.isFinite(exit))) throw new Error('套筒未穿过开放笔画，或拖动限位不匹配。');
    connected.add(owner); connected.add(target); incoming.add(target);
    return { owner, target, root: [...root], seat: [...seat], pull, back, exit };
  });
  if (connected.size !== word.length) throw new Error('关卡包含未连接字母。');
  const parents = new Map(links.map(({ target, owner }) => [target, owner]));
  for (const { target } of links) {
    const seen = new Set();
    for (let i = target; parents.has(i); i = parents.get(i)) {
      if (seen.has(i)) throw new Error('扣件不能连成回路。');
      seen.add(i);
    }
  }
  const level = {
    format: NETWORK_FORMAT, id: 'custom',
    number: Number.isInteger(raw.number) ? clamp(raw.number, 4, 99) : 4,
    word, topology, pieces, links,
    ...(typeof raw.name === 'string' ? { name: raw.name.slice(0, 20) } : {}),
    ...(Number.isInteger(raw.seed) && raw.seed > 0 && raw.seed <= 0xffffffff ? { seed: raw.seed } : {}),
  };
  const world = paths.map((path, i) => transform(path, pieces[i], 0));
  for (const [i, path] of world.entries()) {
    if (!path.flat().every(safe)) throw new Error('字母超出可操作区域。');
    if (world.slice(i + 1).some(other => path.some(s => other.some(q => segmentDist(s, q) < 24)))) {
      throw new Error('字母笔画重叠。');
    }
  }
  const hardware = jointsFor(level).map(j => {
    const anchor = add(j.root, pieces[j.owner]), eye = add(j.eye, pieces[j.owner]), span = distance(anchor, eye);
    if (span < 30 || span > 215 || !sleeveWeld(anchor, eye, j.pull).contact || Math.abs(dot(sub(eye, anchor), jet(j.pull, 1))) > .01) {
      throw new Error('杆未垂直接到套筒侧壁。');
    }
    const shaft = [anchor, eye], weldSide = mix(eye, anchor, 20 / span), rootSide = mix(anchor, eye, 22 / span);
    if (world.some((path, i) => path.some(s => segmentDist(s, i === j.owner ? [rootSide, eye] :
      i === j.target ? [anchor, weldSide] : shaft) < (i === j.target ? 14 : 19)))) {
      throw new Error('扣件穿过字母笔画。');
    }
    return { ...j, shaft, eye, weldSide };
  });
  const children = pieces.map((_, i) => links.filter(l => l.owner === i).map(l => l.target));
  const descendants = i => children[i].flatMap(q => [q, ...descendants(q)]);
  for (const [i, j] of hardware.entries()) {
    if (hardware.slice(i + 1).some(k => segmentDist(j.shaft, k.shaft) < 24)) throw new Error('两个扣件距离过近。');
    const from = jet(j.pull, -j.back), to = jet(j.pull, j.exit + 13);
    const moving = world[j.target];
    if (moving.some(s => s.some(p => !safe(add(p, from)) || !safe(add(p, to)))) ||
      world.some((path, q) => q !== j.target && moving.some(s => path.some(f => sweepHits(s, from, to, f, 26))))) {
      throw new Error('字母的抽拉路线被阻挡，或超出舞台。');
    }
    if (hardware.some(k => k !== j && k.owner !== j.target && k.target !== j.target &&
      moving.some(s => sweepHits(s, from, to, k.shaft, 23)))) throw new Error('字母的抽拉路线撞上其他扣件。');
    if (moving.some(s => sweepHits(s, from, to, [j.shaft[0], j.weldSide], 15))) throw new Error('笔画的抽拉路线撞上本组杆件。');
    const removed = new Set(descendants(j.target));
    for (const k of hardware.filter(k => k.owner === j.target)) {
      if (world.some((path, q) => q !== j.target && !removed.has(q) &&
        path.some(s => sweepHits(k.shaft, from, to, s, 25))) ||
        hardware.some(other => other.owner !== j.target && !removed.has(other.owner) &&
          sweepHits(k.shaft, from, to, other.shaft, 25))) {
        throw new Error('随字母移动的空扣撞上其他扣件或笔画。');
      }
    }
  }
  for (const jitter of [0, -30, 30]) verifyPath(level, jitter);
  return level;
}

function seeded(seed) {
  let state = seed;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function fitLink(glyph, origin, other, base, across, sign, rand, prior) {
  const along = 1 - across, best = [];
  const ownerLines = local.get(glyph).map(seg => seg.map(p => add(p, origin)));
  for (const s of seats.get(other)) {
    if (Math.abs(jet(s.pull, 1)[along]) < .99) continue;
    for (const stroke of local.get(glyph)) {
      for (const t of [0, .25, .5, .75, 1]) {
        const root = mix(...stroke, t), anchor = add(origin, root), position = [...base];
        position[along] = anchor[along] - s.seat[along];
        const eye = add(position, s.seat), span = sign * (eye[across] - anchor[across]), shift = position[along] - base[along];
        if (span < 31 || span > 214 || Math.abs(shift) > 56) continue;
        const part = local.get(other).map(seg => seg.map(p => add(p, position)));
        const from = jet(s.pull, -s.back), to = jet(s.pull, s.exit + 13);
        if (part.some(line => line.some(p => !safe(add(p, from)) || !safe(add(p, to))))) continue;
        const stop = mix(eye, anchor, 20 / span), start = mix(anchor, eye, 22 / span);
        if (ownerLines.some(line => segmentDist(line, [start, eye]) < 19) ||
          part.some(line => sweepHits(line, from, to, [anchor, stop], 15))) continue;
        const score = Math.abs(shift) * 1.2 + Math.abs(span - 118) * .38 + rand() * 36;
        best.push({ score, position, root, part, from, to, shaft: [anchor, eye], ...s });
      }
    }
  }
  return best.sort((a, b) => a.score - b.score).find(({ part, from, to, shaft }) =>
    prior.every(p => p.part.every(line => part.every(a => !sweepHits(a, from, to, line, 26) &&
      (!p.from || !sweepHits(line, p.from, p.to, a, 26))))) &&
    prior.every(p => !p.shaft || segmentDist(shaft, p.shaft) >= 24));
}

function wordAssignment(word, axes, rand) {
  const glyphs = [...word], rank = glyphs.map(() => rand());
  const order = new Array(word.length), used = new Set();
  const options = axes.map((axis, cell) => {
    const letters = glyphs.flatMap((glyph, index) =>
      axis == null || seats.get(glyph).some(s => Math.abs(jet(s.pull, 1)[axis]) > .99) ? [index] : []);
    return { cell, letters: letters.sort((a, b) => rank[a] - rank[b]) };
  }).sort((a, b) => a.letters.length - b.letters.length);
  function assign(step) {
    if (step === options.length) return true;
    const { cell, letters } = options[step], tried = new Set();
    for (const index of letters) {
      if (used.has(index) || tried.has(word[index])) continue;
      tried.add(word[index]);
      used.add(index); order[cell] = index;
      if (assign(step + 1)) return true;
      used.delete(index);
    }
    return false;
  }
  return assign(0) ? order : null;
}

function tryAssembly(word, cells, axes, rand, limit, metadata) {
  const extent = [0, 1].map(axis => Math.max(...cells.map(c => c[axis])) + Math.min(...cells.map(c => c[axis])));
  for (let attempt = 0; attempt < limit; attempt++) {
    const order = wordAssignment(word, axes, rand);
    if (!order) return null;
    const mirror = rand() < .5 ? -1 : 1, flip = rand() < .5 ? -1 : 1;
    const wide = extent[0] === 1;
    const dx = (wide ? 253 : 200) + Math.round(rand() * 13), dy = 222 + Math.round(rand() * 15);
    const boardY = H * .572;
    const grid = cells.map(([x, y]) => [W / 2 + (x - extent[0] / 2) * mirror * dx, boardY + (y - extent[1] / 2) * flip * dy]);
    // Positions and links are indexed by spelling, independently of the assembly order.
    const pieces = new Array(word.length), links = [], prior = [];
    for (const [i, [, , parent]] of cells.entries()) {
      const target = order[i];
      if (parent === undefined) {
        pieces[target] = grid[i];
        prior.push({ part: transform(local.get(word[target]), grid[i], 0) });
        continue;
      }
      const owner = order[parent], across = 1 - axes[i];
      const sign = Math.sign(grid[i][across] - grid[parent][across]);
      const fitted = fitLink(word[owner], pieces[owner], word[target], grid[i], across, sign, rand, prior);
      if (!fitted) break;
      const { position, root, seat, pull, back, exit } = fitted;
      pieces[target] = position; links.push({ owner, target, root, seat, pull, back, exit });
      prior.push(fitted);
    }
    if (prior.length !== word.length) continue;
    try {
      return checkNetwork({ ...metadata, word, pieces, links });
    } catch { /* Try another seeded assembly of the selected topology. */ }
  }
  return null;
}

export function generateNetwork(count, topology, seed, { word, avoidWord, name, number } = {}) {
  if (!Number.isInteger(count) || count < MIN_LETTERS || count > MAX_LETTERS) throw new Error('字母数量须为 2–8 的整数。');
  const choices = NETWORK_PATTERNS.filter(p => p.min <= count && (topology === 'mix' || p.id === topology));
  if (!choices.length) throw new Error('当前数量无法使用此排布。');
  const s = (seed >>> 0) || 1, rand = seeded(s);
  const pattern = choices[Math.floor(rand() * choices.length)];
  const cells = (count > pattern.cells.length ? pattern.denseCells : pattern.cells).slice(0, count);
  const axes = cells.map(([x, , parent]) => parent === undefined ? null : Number(x !== cells[parent][0]));
  const pool = NETWORK_RECIPES[pattern.id][count];
  const alternatives = pool.filter(([entry]) => entry !== avoidWord);
  const candidates = alternatives.length ? alternatives : pool;
  const recipe = word === undefined ? candidates[Math.floor(rand() * candidates.length)] : pool.find(([entry]) => entry === word);
  if (!recipe) throw new Error('此排布没有该单词的内置关卡。');
  const [targetWord, fallback] = recipe;
  const options = { name, number, topology: pattern.id, seed: s };
  const level = tryAssembly(targetWord, cells, axes, rand, 4, options) ??
    tryAssembly(targetWord, cells, axes, seeded(Math.imul(fallback, 0x9e3779b9)), 1, options);
  if (level) return level;
  throw new Error('未找到能安全装配的单词，请重新生成。');
}
