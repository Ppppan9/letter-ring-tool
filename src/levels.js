import { wrap } from './board.js';
import { canSlide, constructLevel, slideBearing, VALID_WORD, verifyAssembly } from './level-layout.js';
import { layoutPattern } from './layout-patterns.js';
import { checkNetwork, generateNetwork } from './network-layout.js';
import { NETWORK_FORMAT } from './joints.js';
export { W, H, R, rad, degrees, wrap, jet } from './board.js';

export const CAT = {
  id: 'cat', number: 2, word: 'CAT', center: [371, 897], angle: -74, tutorial: true,
  links: [{ x: 217, y: 897, bearing: 162, anchor: [41, 34] },
    { x: 502, y: 858, bearing: -5, pull: -90, anchor: [0, 40], back: 96, exit: 56 }],
};
export const CAKE = {
  id: 'cake', number: 3, word: 'CAKE', center: [277, 847], angle: -161,
  links: [{ x: 369, y: 650, bearing: -72, anchor: [-52, 76] },
    { x: 472, y: 887, bearing: 0, anchor: [-42, -39] },
    { x: 282, y: 1110, bearing: 90, pull: 180, anchor: [-4, -78], back: 25, exit: 69 }],
};
export const WORDS = ['CART', 'CHIME', 'COLOR', 'CORE', 'CUTE', 'CLOUD', 'COIN', 'CLAY'];
export const CAMPAIGN = [
  ['钥匙入门', 'chain', 'AT', 3107],
  ['拐角接力', 'stairs', 'KEY', 7912],
  ['岔路口', 'branch', 'TREE', 9187],
  ['双簇试拆', 'twin', 'MELT', 14209],
  ['折返回廊', 'chain', 'THEME', 17263],
  ['登高阶梯', 'stairs', 'STEEL', 18521],
  ['交错岔路', 'branch', 'SLEEPY', 21139],
  ['错层双线', 'twin', 'NEEDLE', 26021],
  ['长廊回钩', 'chain', 'LANTERN', 37897],
  ['双臂工坊', 'branch', 'ELEMENTS', 40283],
  ['八字接力', 'stairs', 'FEATHERY', 47693],
  ['并轨终章', 'twin', 'FRIENDLY', 57149],
].map(([name, topology, word, seed], i) => ({ id: `route-${i + 4}`, number: i + 4, name, topology, word, count: word.length, seed }));
const campaignCache = new Map();

export function campaignLevel(id) {
  const recipe = CAMPAIGN.find(p => p.id === id);
  if (!recipe) return null;
  if (!campaignCache.has(id)) {
    campaignCache.set(id, { ...generateNetwork(recipe.count, recipe.topology, recipe.seed, recipe), id });
  }
  return campaignCache.get(id);
}

export function generated(seed) {
  const s = ((Number(seed) >>> 0) || 1);
  return { ...buildLevel(WORDS[s % WORDS.length], s), id: `seed-${s}` };
}

export function buildLevel(word, seed = 1) {
  if (typeof word !== 'string' || !VALID_WORD.test(word)) throw new Error('单词须以 C 开头，共 2–6 个英文字母。');
  const slide = canSlide(word.at(-1)) ? word.length - 1 : 0;
  for (const mode of slide ? [slide, 0] : [0]) {
    for (const spread of [204 + seed % 21, 230, 246]) {
      for (let i = 0; i < 6; i++) {
        const spin = wrap(Math.floor(seed / WORDS.length) * 47 + i * 30);
        try { return checkLevel(constructLevel({ word, slide: mode, spin, spread })); } catch (e) {
          if (i === 5 && spread === 246 && !mode) throw e;
        }
      }
    }
  }
}

export function buildPreset({ word, pattern, slide = 0, spread = 220, variant = 0, avoid = null }) {
  if (!VALID_WORD.test(word ?? '')) throw new Error('单词须以 C 开头，共 2–6 个英文字母。');
  if (slide && !canSlide(word[slide])) throw new Error('此字母不能装滑扣。');
  const count = word.length - 1, pin = slide ? { index: slide - 1, bearing: slideBearing(word[slide]) } : null;
  const base = [0, 180, 90, -90, 18, -18, 36, -36, 178, -178];
  const turns = [...new Set([...base.map(a => wrap(a + variant * 45)), ...base])];
  const orientations = pin ? [0, 1] : [...turns, ...turns];
  for (const spacing of new Set([spread, ...(avoid ? [Math.min(spread + 4, 246), Math.max(spread - 4, 198)] : []),
    Math.min(spread + 14, 246), 246, 232, 208])) {
    for (const [i, turn] of orientations.entries()) {
      for (let j = 0; j < count; j++) {
        const slot = (variant + j + (pin ? i * count : 0)) % (count * 2);
        const recipe = layoutPattern(pattern, count, {
          turn: pin ? 0 : turn,
          mirror: (pin ? slot >= count : (variant + Math.floor(i / turns.length)) % 2) ? -1 : 1,
          shift: pin ? slot % count : j,
          pin,
        });
        const raw = constructLevel({ word, slide, spread: spacing, ...recipe });
        if (avoid?.word === raw.word && raw.links.every((j, i) => avoid.links.some((k, n) =>
          word[i + 1] === word[n + 1] && Math.hypot(j.x - k.x, j.y - k.y) < .1 &&
          (j.pull === undefined ? undefined : wrap(j.pull)) === k.pull))) continue;
        try {
          return { level: checkLevel(raw), spread: spacing, offsets: recipe.offsets };
        } catch { /* Try another orientation of the same layout. */ }
      }
    }
  }
  throw new Error('这个模板无法安全装配当前字母。可换模板、调间距或更换滑扣。');
}

export function checkLevel(raw) {
  if (raw?.format === NETWORK_FORMAT) return checkNetwork(raw);
  if (raw?.format) throw new Error('不支持的关卡格式。');
  const point = (p, xMin, xMax, yMin, yMax) => Array.isArray(p) && p.length === 2 &&
    Number.isFinite(p[0]) && p[0] >= xMin && p[0] <= xMax && Number.isFinite(p[1]) && p[1] >= yMin && p[1] <= yMax;
  const angle = a => Number.isFinite(a) && Math.abs(a) <= 360;
  const word = raw?.word;
  if (typeof word !== 'string' || !VALID_WORD.test(word) ||
      !point(raw.center, 125, 595, 520, 1150) || !angle(raw.angle) ||
      !Array.isArray(raw.links) || raw.links.length !== word.length - 1) {
    throw new Error('关卡需要 C 开头的 2–6 个大写字母，C 圆心、初始角度及每个字母的扣件。');
  }
  const links = raw.links.map(l => {
    if (!l || !point([l.x, l.y], 75, 645, 450, 1220) ||
        !angle(l.bearing) || (l.pull !== undefined && !angle(l.pull)) ||
        Math.hypot(l.x - raw.center[0], l.y - raw.center[1]) < 135) throw new Error('扣件位置或角度无效。');
    const limit = (v, min, max) => v === undefined || (Number.isFinite(v) && v >= min && v <= max);
    if ((l.anchor !== undefined && !point(l.anchor, -72, 72, -92, 92)) ||
        !limit(l.back, 0, 140) || !limit(l.exit, 18, 120)) throw new Error('杆的锚点或滑动限位无效。');
    return { x: l.x, y: l.y, bearing: wrap(l.bearing), ...(l.anchor ? { anchor: [...l.anchor] } : {}),
      ...(l.pull === undefined ? {} : { pull: wrap(l.pull), ...(l.back !== undefined ? { back: l.back } : {}),
        ...(l.exit !== undefined ? { exit: l.exit } : {}) }) };
  });
  for (let i = 0; i < links.length; i++) {
    for (let j = i + 1; j < links.length; j++) {
      if (Math.hypot(links[i].x - links[j].x, links[i].y - links[j].y) < 135 ||
          Math.abs(wrap(links[i].bearing - links[j].bearing)) < 22) throw new Error('两个扣件太近。');
    }
  }
  const number = raw.word === 'CAT' && raw.number === 2 ? 2 : raw.word === 'CAKE' && raw.number === 3 ? 3 : 4;
  const level = { id: 'custom', number, word, center: [...raw.center], angle: wrap(raw.angle), links };
  verifyAssembly(level);
  return level;
}
