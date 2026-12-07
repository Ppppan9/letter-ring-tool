import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { executeAE, compare } from './ae-mock.mjs';
import { CHANNELS } from '../src/settings.js';
import { CAMPAIGN, campaignLevel, checkLevel, jet } from '../src/levels.js';
import { END_SETTLED_MS } from '../src/finish.js';
import { constructLevel } from '../src/level-layout.js';
import { NETWORK_FORMAT } from '../src/joints.js';
import { NETWORK_RECIPES } from '../src/words.js';

const run = promisify(execFile);
const out = process.env.LETTER_RING_OUTPUT || await fs.mkdtemp(path.join(os.tmpdir(), 'letter-ring-qa-'));
await fs.mkdir(out, { recursive: true });
const root = fileURLToPath(new URL('../', import.meta.url));
const mode = process.argv[2] || 'browser';
const on = name => mode === 'all' || mode === name;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BLENDER = process.env.BLENDER_BIN || '/Applications/Blender.app/Contents/MacOS/Blender';
const browser = await chromium.launch({ executablePath: existsSync(CHROME) ? CHROME : undefined,
  args: ['--autoplay-policy=no-user-gesture-required'] });
const entry = pathToFileURL(path.join(root, 'index.html')).href;
const details = (p, text) => p.locator('details').filter({ has: p.locator('summary', { hasText: text }) });
const btn = (p, name) => p.getByRole('button', { name, exact: true });
const set = async (p, key, value) => {
  const control = p.locator(`[data-setting="${key}"]`);
  if (!await control.isVisible()) await control.locator('xpath=ancestor::details').locator('summary').click();
  const { tagName, type } = await control.evaluate(e => ({ tagName: e.tagName, type: e.type }));
  if (tagName === 'SELECT') await control.selectOption(String(value));
  else if (type === 'checkbox') await control.setChecked(value);
  else { await control.fill(String(value)); await control.press('Tab'); }
};
const state = (p, expression) => p.waitForFunction(expression, undefined, { timeout: 12000 });
const won = p => state(p, () => window.__letterRing.stage.frame.end);
const settled = p => state(p, () => {
  const frame = __letterRing.stage.frame;
  return frame.endReady && frame.items.find(it => it.id === 'end_button')?.op === 1;
});
const log = (key, value) => console.log(`${key}: ${JSON.stringify(value)}`);
async function fresh(viewport = { width: 1440, height: 960 }, options = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, offline: true, ...options });
  await context.addInitScript(() => { window.__aeSnapEvery = 9; });
  return context;
}
async function load(context, url = entry) {
  const p = await context.newPage(), errors = [], consoleErrors = [], network = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  p.on('request', r => { if (/^https?:/.test(r.url())) network.push(r.url()); });
  await p.goto(url);
  await state(p, () => window.__letterRing?.stage.frame != null);
  return { p, errors, consoleErrors, network };
}
async function screenshot(p, name) {
  const filename = path.join(out, name);
  await p.screenshot({ path: filename, animations: 'disabled' });
  return filename;
}
async function board(p, name) { return p.locator('#stage').screenshot({ path: path.join(out, name) }); }
async function drag(p, points, touch = false, beforeUp) {
  const canvas = p.locator('#stage');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const pos = ([x, y]) => [box.x + x / 720 * box.width, box.y + y / 1600 * box.height];
  if (touch) {
    const cdp = await p.context().newCDPSession(p);
    try {
      for (const [i, xy] of points.entries()) {
        const [x, y] = pos(xy);
        await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x, y }] });
      }
      await beforeUp?.();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally { await cdp.detach(); }
  } else {
    await p.mouse.move(...pos(points[0])); await p.mouse.down();
    for (const xy of points.slice(1)) await p.mouse.move(...pos(xy));
    await beforeUp?.();
    await p.mouse.up();
  }
}
async function playCat(p, touch = false, wrong = false) {
  if (wrong) {
    await drag(p, [[505, 858], [555, 858], [620, 858]], touch);
    assert.equal(await p.evaluate(() => __letterRing.stage.game.pieces[2].phase), 'linked');
  }
  await drag(p, [[503, 855], [502, 812], [501, 735]], touch);
  await state(p, () => __letterRing.stage.game.pieces[2].phase === 'slotted');
  assert.equal(await p.evaluate(() => __letterRing.stage.game.pieces[0].phase), 'linked');
  const arc = Array.from({ length: 14 }, (_, i) => {
    const a = (106 - i * 124 / 13) * Math.PI / 180;
    return [371 + 77 * Math.cos(a), 897 + 77 * Math.sin(a)];
  });
  await drag(p, arc, touch);
  await won(p);
  assert.equal(await p.evaluate(() => __letterRing.stage.game.pieces.map(v => v.letter).join('')), 'CAT');
}
const arcFrom = ([cx, cy], start, turn) => Array.from({ length: 14 }, (_, i) => {
  const a = (start + i * turn / 13) * Math.PI / 180;
  return [cx + 77 * Math.cos(a), cy + 77 * Math.sin(a)];
});
async function inspectCat(p, prefix = 'cat') {
  const box = await p.locator('#stage').boundingBox();
  const at = (x, y) => p.mouse.move(box.x + x * box.width / 720, box.y + y * box.height / 1600);
  await at(503, 855);
  await p.mouse.down();
  await at(529, 826);
  await state(p, () => __letterRing.stage.frame.items.find(it => it.id === 'letter_2_T').y < 840);
  const observation = await p.evaluate(() => {
    const { stage } = __letterRing, { game } = stage, j = game.connections(performance.now())[1];
    return { owner: game.pieces[j.owner].letter, target: game.pieces[j.target].letter,
      eye: j.eye, attached: j.attached, x: stage.frame.items.find(it => it.id === 'letter_2_T').x };
  });
  assert.deepEqual({ ...observation, x: Math.round(observation.x) }, {
    owner: 'C', target: 'T', eye: [502, 898], attached: true, x: 506,
  });
  await board(p, `${prefix}-t-mid-pull.png`);
  await at(503, 735);
  await p.mouse.up();
  await state(p, () => __letterRing.stage.game.pieces[2].phase === 'slotted');
  await board(p, `${prefix}-t-out.png`);
  const firstEye = await p.evaluate(() => __letterRing.stage.game.connections(performance.now())[0].eye);
  const turn = arcFrom([371, 897], 106, -124);
  await at(...turn[0]);
  await p.mouse.down();
  for (const xy of turn.slice(1, 7)) await at(...xy);
  const during = await p.evaluate(() => __letterRing.stage.game.connections(performance.now()).map(j => ({
    eye: j.eye, visible: j.visible, attached: j.attached,
  })));
  assert.deepEqual(during[0].eye, firstEye);
  assert(during[1].visible && !during[1].attached && during[1].eye[0] < 490);
  await board(p, `${prefix}-c-mid-turn.png`);
  for (const xy of turn.slice(7)) await at(...xy);
  await p.mouse.up();
  await won(p);
}
async function download(p, action) {
  const request = p.waitForEvent('download', { timeout: 30000 });
  await action();
  const item = await request, file = path.join(out, item.suggestedFilename());
  await item.saveAs(file);
  assert((await fs.stat(file)).size > 100);
  return file;
}
async function unpack(file, name) {
  const dir = path.join(out, name);
  await fs.mkdir(dir, { recursive: true });
  await run('unzip', ['-q', '-o', file, '-d', dir]);
  return dir;
}
const json = async file => JSON.parse(await fs.readFile(file, 'utf8'));
async function pickFile(p, when, obj) {
  const choose = p.waitForEvent('filechooser');
  await when();
  await (await choose).setFiles(obj);
}
const viewportOK = p => p.evaluate(() => {
  const canvas = document.querySelector('#stage'), box = canvas.getBoundingClientRect(), ctx = canvas.getContext('2d');
  const data = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].join(',');
  const stage = __letterRing.stage.painter.meshStage;
  return {
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    ratio: box.width / box.height,
    nonblank: data(45, 340) !== data(45, 1480),
    inside: box.left >= -1 && box.right <= innerWidth + 1,
    native: !!stage.ready && stage.active.size >= 7,
    artReady: !!__letterRing.stage.painter.medallion && [...document.fonts].some(face => face.family === 'Fredoka' && face.status === 'loaded'),
    paintedC: (() => { const [r, g, b] = ctx.getImageData(371, 974, 1, 1).data; return r > g * 1.4 && r > b * 1.6; })(),
  };
});

async function checkLinks(p, roles) {
  await p.waitForFunction(expected => {
    const links = __letterRing.stage.frame.items.filter(it => it.id.startsWith('link_'));
    const actual = links.map(it => [it.id.slice(5, -2), it.joint.ownerGlyph, it.joint.targetGlyph]).sort();
    return JSON.stringify(actual) === JSON.stringify(expected);
  }, roles.flatMap(([owner, target]) => [['eye', owner, target], ['rod', owner, target]]).sort(), { timeout: 3000 });
}

async function inspectConsole(p) {
  const panels = p.locator('#panels details');
  const states = () => panels.evaluateAll(nodes => nodes.map(node => node.open));
  const original = await states();
  const filter = p.getByRole('searchbox', { name: '筛选参数' });
  await filter.fill('  总音量  ');
  assert.equal(await p.locator('#panels details:not([hidden])').count(), 1);
  assert(await p.getByLabel('总音量').isVisible());
  await screenshot(p, 'console-filter.png');
  await filter.fill('没有匹配的测试项');
  assert.equal(await p.locator('#panels details:not([hidden])').count(), 0);
  assert(await p.getByText('没有匹配的参数', { exact: true }).isVisible());
  await filter.clear();
  assert.deepEqual(await states(), original);

  await filter.fill('总音量');
  await btn(p, '展开所有参数').click();
  assert.equal(await filter.inputValue(), '');
  assert.equal(await p.locator('#panels details:not([hidden])').count(), original.length);
  assert((await states()).every(Boolean));
  await btn(p, '收起所有参数').click();
  assert((await states()).every(open => !open));
  for (const [i, open] of original.entries()) {
    if (open) await panels.nth(i).locator('summary').click();
  }
  assert.deepEqual(await states(), original);

  await btn(p, '放大舞台').click();
  assert(!await p.locator('.console').isVisible());
  const paint = await viewportOK(p);
  assert(paint.inside && paint.nonblank && !paint.overflow);
  await btn(p, '退出舞台放大').click();
  assert(await p.locator('.console').isVisible());
  log('console', { filter: true, noResults: true, panels: original.length, stageFocus: true });
}

async function gameplay() {
  const context = await fresh();
  try {
    const { p, errors, consoleErrors, network } = await load(context);
    assert.match(await p.title(), /字母解环/);
    assert.match(p.url(), /^file:/);
    const paint = await viewportOK(p);
    assert(paint.nonblank && paint.native && paint.paintedC && paint.artReady && paint.inside && !paint.overflow && Math.abs(paint.ratio - .45) < .003);
    await checkLinks(p, [['A', 'C'], ['C', 'T']]);
    await screenshot(p, 'desktop.png');
    await inspectConsole(p);
    await board(p, 'cat-initial.png');
    await drag(p, [[505, 858], [555, 858], [620, 858]]);
    assert.equal(await p.evaluate(() => __letterRing.stage.game.pieces[2].phase), 'linked');
    await p.waitForTimeout(200);
    await inspectCat(p);
    assert.match(await p.locator('#progress-count').textContent(), /3 \/ 3/);
    assert.equal(await p.evaluate(() => __letterRing.stage.frame.endReady), false);
    await state(p, () => __letterRing.stage.frame.items.some(it => it.id === 'end_ring' && it.op > .25 && it.rot < -.1));
    await board(p, 'cat-win-motion.png');
    await settled(p);
    await board(p, 'cat-win.png');
    await p.evaluate(() => { window.__themeGame = __letterRing.stage.game; });
    await set(p, 'consoleTheme', 'graphite');
    assert(await p.evaluate(() => __themeGame === __letterRing.stage.game && __letterRing.settings.theme === 'classic' &&
      document.documentElement.dataset.consoleTheme === 'graphite'));
    assert.equal(await p.locator('#progress-count').textContent(), '3 / 3');
    await screenshot(p, 'console-graphite.png');
    const image = await download(p, () => btn(p, '截图').click());
    const head = await fs.readFile(image);
    assert.equal(head.readUInt32BE(16), 720);
    assert.equal(head.readUInt32BE(20), 1600);
    await btn(p, '切换游戏主题').click();
    assert.equal(await p.locator('#progress-count').textContent(), '3 / 3');
    await state(p, () => __letterRing.stage.frame.items.some(it => it.asset === 'end_card_night'));
    await board(p, 'cat-night.png');
    await btn(p, '重新开始').click();
    await state(p, () => __letterRing.stage.game.wonAt == null);
    await btn(p, '自动通关').click();
    await state(p, () => __letterRing.stage.game.drag != null);
    await btn(p, '停止通关').click();
    assert.equal(await p.evaluate(() => __letterRing.stage.game.drag), null);
    assert.equal(await p.locator('#progress-count').textContent(), '0 / 3');
    await btn(p, '换一局').click();
    await state(p, () => __letterRing.stage.game.level.word === 'CAKE');
    await checkLinks(p, [['A', 'C'], ['K', 'C'], ['C', 'E']]);
    await board(p, 'cake-initial.png');
    await drag(p, [[282, 1110], [246, 1109], [190, 1110]]);
    await state(p, () => __letterRing.stage.game.pieces[3].phase === 'slotted');
    await drag(p, arcFrom([277, 847], 19, 89));
    await state(p, () => __letterRing.stage.game.pieces[1].phase === 'slotted');
    await drag(p, arcFrom([277, 847], 108, 72));
    await won(p);
    await btn(p, '重新开始').click();
    await set(p, 'autoSpeed', 6);
    await btn(p, '自动通关').click();
    await won(p);
    assert.equal(await p.locator('#progress-count').textContent(), '4 / 4');
    await btn(p, '换一局').click();
    await state(p, () => __letterRing.stage.game.level.id === 'route-4');
    const level = await download(p, () => btn(p, '导出关卡').click());
    await pickFile(p, () => btn(p, '导入关卡').click(), level);
    await state(p, () => __letterRing.stage.game.level.id === 'custom');
    const settings = await download(p, () => btn(p, '导出设置').click());
    const payload = await json(settings);
    assert.equal(payload.app, 'letter-ring-tool');
    assert.equal(payload.settings.consoleTheme, 'graphite');
    await pickFile(p, () => btn(p, '导入设置').click(), { name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await p.getByRole('status').filter({ hasText: '不是受支持' }).waitFor();
    assert.equal(await p.evaluate(() => __letterRing.settings.theme), 'night');
    await pickFile(p, () => btn(p, '导入设置').click(), { name: 'v0.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...payload, version: 0, settings: { ...payload.settings, bgOffsetX: 91 } })) });
    await state(p, () => __letterRing.settings.bgX === 91);
    await details(p, '舞台 / 背景').locator('summary').click();
    await pickFile(p, () => btn(p, '导入背景图片').click(), image);
    await state(p, () => !!__letterRing.stage.frame.items.find(layer => layer.id === 'background_image'));
    await set(p, 'bgScaleX', 120);
    await p.reload(); await state(p, () => __letterRing.settings.bgScaleX === 120 && !!__letterRing.stage.painter.images.background);
    assert.equal(await p.locator('html').getAttribute('data-console-theme'), 'graphite');
    await board(p, 'custom-background.png');
    await btn(p, '恢复默认').click();
    await p.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click();
    assert.equal(await p.locator('html').getAttribute('data-console-theme'), 'graphite');
    assert(await p.evaluate(() => __letterRing.settings.level === 'custom' && !!__letterRing.settings.bgImage));
    await btn(p, '恢复默认').click();
    await p.getByRole('dialog').getByRole('button', { name: '恢复默认', exact: true }).click();
    await state(p, () => __letterRing.settings.level === 'cat' && !__letterRing.settings.bgImage);
    assert.equal(await p.locator('html').getAttribute('data-console-theme'), 'enamel');
    await builderFlow(p);
    assert.deepEqual(errors, []);
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(network, []);
    log('desktop', paint);
  } finally { await context.close(); }
  const mobile = await fresh({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  try {
    const { p, errors, consoleErrors, network } = await load(mobile);
    const paint = await viewportOK(p);
    assert(paint.inside && paint.nonblank && paint.native && paint.paintedC && paint.artReady && !paint.overflow);
    await screenshot(p, 'mobile.png');
    await playCat(p, true);
    await settled(p);
    await screenshot(p, 'mobile-win.png');
    for (const viewport of [{ width: 320, height: 640 }, { width: 768, height: 1024 }]) {
      await p.setViewportSize(viewport);
      assert(!(await viewportOK(p)).overflow);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator('.console').scrollIntoViewIfNeeded();
    await screenshot(p, 'mobile-console.png');
    await btn(p, '关卡搭建').tap();
    const editor = p.getByRole('dialog', { name: '关卡搭建' });
    assert(await editor.isVisible());
    assert(await editor.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    await editor.getByLabel('字母数量').fill('8');
    await editor.getByRole('button', { name: '双簇错层' }).tap();
    await editor.getByRole('status').filter({ hasText: '已验证可解' }).waitFor();
    await screenshot(p, 'mobile-builder.png');
    await editor.getByRole('button', { name: '关闭搭建器' }).tap();
    assert.deepEqual(errors, []);
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(network, []);
    log('mobile', { ...paint, manualTouchWin: true });
  } finally { await mobile.close(); }
  const reduced = await fresh({ width: 390, height: 844 }, { reducedMotion: 'reduce' });
  try {
    const { p, errors } = await load(reduced);
    await set(p, 'endTitle', '恭喜解锁字母工坊的机械谜题挑战恭喜解锁字母工坊的机械谜题挑战');
    await set(p, 'autoSpeed', 6);
    await btn(p, '自动通关').click();
    await won(p);
    assert(await p.evaluate(() => {
      const f = __letterRing.stage.frame;
      const items = f.items.filter(it => /^end_(title|tile|button)/.test(it.id));
      return f.endReady && items.length === 5 && items.every(it => it.op === 1 && it.x - it.a.ax >= 0 &&
        it.x + it.a.w - it.a.ax <= 720);
    }));
    await board(p, 'long-title-reduced.png');
    assert.deepEqual(errors, []);
  } finally { await reduced.close(); }
}

async function builderFlow(p) {
  await btn(p, '展开所有参数').click();
  assert.equal(await p.locator('#panels details:not([open])').count(), 0);
  await btn(p, '收起所有参数').click();
  assert.equal(await p.locator('#panels details[open]').count(), 0);
  const field = p.getByRole('searchbox', { name: '筛选参数' });
  await field.fill('缩放 X');
  assert(await p.getByLabel('缩放 X (%)', { exact: true }).isVisible());
  assert(!(await p.getByLabel('当前关卡', { exact: true }).isVisible()));
  await field.clear();
  await details(p, '关卡 / 玩法').locator('summary').click();
  await set(p, 'level', 'generated');
  await state(p, () => __letterRing.stage.game.level.id === 'seed-2719');
  await checkLinks(p, [['L', 'C'], ['A', 'C'], ['C', 'Y']]);
  await screenshot(p, 'clay-workbench.png');
  await board(p, 'clay-assembled.png');
  const pick = await p.evaluate(() => {
    const path = __letterRing.stage.game.gesture();
    return [path(0), path(.5), path(1)];
  });
  await drag(p, pick);
  await state(p, () => __letterRing.stage.game.pieces[3].phase === 'slotted');
  assert.match(await p.locator('#joint-list .released').innerText(), /已解除/);
  await btn(p, '关卡搭建').click();
  const editor = p.getByRole('dialog', { name: '关卡搭建' });
  const verdict = editor.getByRole('status');
  await editor.getByRole('button', { name: '经典 C 环' }).click();
  await verdict.filter({ hasText: '已验证可解' }).waitFor();
  await editor.getByLabel('目标单词').fill('CART');
  await editor.getByLabel('滑扣字母').selectOption('3');
  await editor.getByLabel('A · 转环扣方位 (°)').fill(await editor.getByLabel('R · 转环扣方位 (°)').inputValue());
  await verdict.filter({ hasText: '两个扣件太近' }).waitFor();
  assert(await editor.getByRole('button', { name: '应用并试玩' }).isDisabled());
  assert(await editor.getByRole('button', { name: '导出草稿' }).isDisabled());
  assert.equal(await p.evaluate(() => __letterRing.stage.game.pieces[3].phase), 'slotted');
  await editor.getByRole('button', { name: '自动排布' }).click();
  await verdict.filter({ hasText: '已验证可解' }).waitFor();
  assert(await editor.locator('#builder-preview').evaluate(c => {
    const ctx = c.getContext('2d');
    return ctx.getImageData(50, 500, 1, 1).data.join(',') !== ctx.getImageData(50, 1400, 1, 1).data.join(',');
  }));
  const geometries = [];
  let file;
  for (const [i, label] of ['均衡环绕', '远近错层', '左右两翼', '弧列排布'].entries()) {
    const option = editor.getByRole('button', { name: label });
    await option.click();
    assert.equal(await option.getAttribute('aria-pressed'), 'true');
    await verdict.filter({ hasText: '已验证可解' }).waitFor();
    file = await download(p, () => editor.getByRole('button', { name: '导出草稿' }).click());
    const example = await json(file);
    assert.deepEqual(checkLevel(example), example);
    geometries.push(JSON.stringify(example.links));
    await screenshot(p, `builder-pattern-${i + 1}.png`);
  }
  assert.equal(new Set(geometries).size, 4);
  await screenshot(p, 'builder.png');
  const draft = await json(file);
  assert.equal(draft.word, 'CART');
  assert.deepEqual(checkLevel(draft), draft);
  await editor.getByRole('button', { name: '应用并试玩' }).click();
  await state(p, () => __letterRing.stage.game.level.id === 'custom' && __letterRing.stage.game.level.word === 'CART');
  await p.evaluate(() => { window.__presetGame = __letterRing.stage.game; });
  for (let i = 0; i < draft.links.length; i++) {
    const points = await p.evaluate(() => {
      const path = __letterRing.stage.game.gesture();
      return path && Array.from({ length: 15 }, (_, i) => path(i / 14));
    });
    if (!points) break;
    await drag(p, points);
    await state(p, () => __letterRing.stage.game.pieces.every(v => v.phase !== 'flying'));
  }
  await won(p);
  assert(await p.evaluate(() => window.__presetGame === __letterRing.stage.game));
  await set(p, 'autoSpeed', 6);
  await btn(p, '自动通关').click();
  await state(p, () => __letterRing.stage.game !== window.__presetGame &&
    __letterRing.stage.game.pieces.every(v => v.phase === 'slotted'));
  await pickFile(p, () => btn(p, '导入关卡').click(), { name: 'invalid-assembly.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...draft, links: [draft.links[0], ...draft.links.slice(0, -1)] })) });
  await p.getByRole('status').filter({ hasText: '两个扣件太近' }).waitFor();
  assert.equal(await p.locator('#progress-count').textContent(), '4 / 4');
  await pickFile(p, () => btn(p, '导入关卡').click(), file);
  await state(p, () => __letterRing.stage.game.wonAt == null && __letterRing.stage.game.level.word === 'CART');
  await p.reload();
  await state(p, () => __letterRing.stage.game.level.id === 'custom' && __letterRing.stage.game.level.word === 'CART');
  assert.deepEqual(await p.evaluate(() => __letterRing.stage.game.level), draft);
  log('builder', { verified: draft.word, distinctTemplates: 4, manualAndAutoWin: true, invalidProtected: true, roundTrip: true, seed2719: 'CLAY Y removed by mouse' });
}

const railPath = ([x, y], joint, travel = joint.exit + 20, side = 0) => {
  const [dx, dy] = jet(joint.pull, travel), [sx, sy] = jet(joint.pull + 90, side);
  return [0, .35, .7, 1].map(t => [x + (dx + sx) * t, y + (dy + sy) * t]);
};

async function inspectRailPull(p) {
  const level = campaignLevel('route-13');
  const children = index => level.links.filter(j => j.owner === index);
  const parent = level.links.find(j => children(j.target).length === 1 && !children(children(j.target)[0].target).length);
  const [child] = children(parent.target), [dx, dy] = jet(parent.pull, 1);
  const letter = `letter_${parent.target}_${level.word[parent.target]}`;
  const ids = [letter, `link_eye_${parent.target + 1}`, `link_eye_${child.target + 1}`];
  const positions = () => p.evaluate(keys => keys.map(id => {
    const { x, y } = __letterRing.stage.frame.items.find(v => v.id === id);
    return [x, y];
  }), ids);
  const [start, fixedEye, carriedEye] = await positions();
  await drag(p, railPath(level.pieces[parent.target], parent, parent.exit + 20, 112), false, async () => {
    assert.equal(await p.evaluate(() => __letterRing.stage.game.drag?.i), parent.target);
    assert.deepEqual((await positions())[0], start);
  });
  assert.equal(await p.evaluate(i => __letterRing.stage.game.pieces[i].phase, parent.target), 'linked');
  await drag(p, railPath(level.pieces[child.target], child));
  await p.waitForFunction(i => __letterRing.stage.game.pieces[i].phase === 'slotted', child.target);
  await drag(p, railPath(level.pieces[parent.target], parent, parent.exit - 8, 112));
  assert.equal(await p.evaluate(i => __letterRing.stage.game.pieces[i].phase, parent.target), 'linked');
  await p.waitForFunction(([id, sx, sy]) => {
    const { x, y } = __letterRing.stage.frame.items.find(v => v.id === id);
    return x === sx && y === sy;
  }, [letter, ...start]);
  await drag(p, railPath(level.pieces[parent.target], parent, parent.exit + 20, 112), false, async () => {
    await p.waitForFunction(([id, sx, sy, ax, ay, exit]) => {
      const { x, y } = __letterRing.stage.frame.items.find(v => v.id === id);
      return (x - sx) * ax + (y - sy) * ay > exit;
    }, [letter, ...start, dx, dy, parent.exit]);
    const [moved, eye, empty] = await positions();
    assert.deepEqual(eye, fixedEye, 'the incoming sleeve stays put');
    assert(empty.every((v, i) => Math.abs(v - carriedEye[i] - (moved[i] - start[i])) < .01),
      'the empty sleeve travels with its owner');
    await board(p, 'jade-rail-cleared-held.png');
  });
  await p.waitForFunction(i => __letterRing.stage.game.pieces[i].phase === 'slotted', parent.target, { timeout: 3000 });
  await board(p, 'jade-rail-cleared-slotted.png');
  await playNetwork(p, level.links.length - 2);
}

async function playNetwork(p, count, touch = false, firstPull = null) {
  for (let k = 0; k < count; k++) {
    const points = (k === 0 && firstPull) || await p.evaluate(() => {
      const trajectory = __letterRing.stage.game.gesture();
      return Array.from({ length: 7 }, (_, i) => trajectory(i / 6));
    });
    await drag(p, points, touch);
    await state(p, () => __letterRing.stage.game.pieces.some(v => v.phase === 'flying'));
    await state(p, () => __letterRing.stage.game.pieces.every(v => v.phase !== 'flying'));
  }
  await won(p);
}

async function networkQA() {
  const context = await fresh();
  try {
    const { p, errors, network } = await load(context);
    const choices = await p.locator('[data-setting="level"] option').evaluateAll(els => els.map(el => el.value));
    assert.deepEqual(choices.filter(v => v.startsWith('route-')), CAMPAIGN.map(l => l.id));
    assert.match(await p.locator('[data-setting="level"] option[value="route-15"]').textContent(), /FRIENDLY/);
    await btn(p, '关卡搭建').click();
    const editor = p.getByRole('dialog', { name: '关卡搭建' }), field = editor.getByLabel('字母数量');
    const apply = editor.getByRole('button', { name: '应用并试玩' });
    const verdict = editor.getByRole('status');
    await verdict.filter({ hasText: '6 个字母' }).waitFor();
    await field.fill('9');
    assert(await apply.isDisabled());
    assert(await editor.getByRole('button', { name: '随机生成' }).isDisabled());
    await field.fill('2');
    assert(await editor.getByRole('button', { name: '双簇错层' }).isDisabled());
    await field.press('Enter');
    await verdict.filter({ hasText: '2 个字母 · 1 组扣件' }).waitFor();
    await field.fill('8');
    assert(await apply.isDisabled());
    const shapes = [];
    let file, draft;
    for (const [index, pattern] of ['折线长链', '阶梯接力', '双簇错层', '梯形分支'].entries()) {
      const option = editor.getByRole('button', { name: pattern });
      await option.click();
      await verdict.filter({ hasText: '8 个字母' }).waitFor();
      assert.equal(await option.getAttribute('aria-pressed'), 'true');
      file = await download(p, () => editor.getByRole('button', { name: '导出草稿' }).click());
      draft = await json(file);
      assert.equal(draft.format, NETWORK_FORMAT);
      assert(NETWORK_RECIPES[draft.topology][8].some(([word]) => word === draft.word));
      assert.equal(await editor.locator('#draft-network-letters').textContent(), draft.word);
      assert.deepEqual(checkLevel(draft), draft);
      assert(draft.links.some(j => j.owner > 0));
      assert(await editor.locator('#builder-preview').evaluate(c => {
        const { data } = c.getContext('2d').getImageData(50, 415, 620, 990);
        let saturated = 0;
        for (let k = 0; k < data.length; k += 32) {
          const channels = [data[k], data[k + 1], data[k + 2]];
          if (Math.max(...channels) - Math.min(...channels) > 75) saturated++;
        }
        return saturated > 700;
      }));
      shapes.push(JSON.stringify(draft.pieces));
      await screenshot(p, `network-template-${index + 1}.png`);
    }
    assert.equal(new Set(shapes).size, 4);
    await apply.click();
    await state(p, () => __letterRing.stage.game.network && __letterRing.stage.frame.items.filter(it => it.id.startsWith('letter_')).length === 8);
    assert(await p.evaluate(() => __letterRing.stage.painter.meshStage.ready &&
      __letterRing.stage.frame.items.filter(it => it.id.startsWith('letter_')).every(it => it.a.native?.kind === 'letter' && !it.a.native.ring)));
    await checkLinks(p, draft.links.map(j => [draft.word[j.owner], draft.word[j.target]]));
    await screenshot(p, 'network-campaign-workbench.png');
    const blocked = draft.links.find(j => draft.links.some(child => child.owner === j.target));
    const [x, y] = draft.pieces[blocked.target], [dx, dy] = jet(blocked.pull, blocked.exit + 25);
    await drag(p, [[x, y], [x + dx, y + dy]]);
    assert.equal(await p.evaluate(i => __letterRing.stage.game.pieces[i].phase, blocked.target), 'linked');
    await playNetwork(p, draft.links.length);
    assert.equal(await p.locator('#progress-count').textContent(), '8 / 8');
    assert.equal(await p.locator('#letter-progress').textContent(), draft.word);
    await settled(p);
    assert(await p.evaluate(() => {
      const tiles = __letterRing.stage.frame.items.filter(it => it.id.startsWith('end_tile_'));
      const stripes = tiles.map(it => it.a.c.getContext('2d').getImageData(36, 115, 1, 1).data.join(','));
      return tiles.length === 8 && new Set(stripes).size === 8;
    }));
    await board(p, 'network-eight-win.png');
    await p.reload();
    await state(p, () => __letterRing.stage.game.network);
    assert.deepEqual(await p.evaluate(() => __letterRing.stage.game.level), draft);
    await btn(p, '关卡搭建').click();
    assert.equal(await field.inputValue(), '8');
    await editor.getByRole('button', { name: '随机生成' }).click();
    const reroll = await json(await download(p, () => editor.getByRole('button', { name: '导出草稿' }).click()));
    assert.notEqual(reroll.word, draft.word);
    await editor.getByRole('button', { name: '载入当前关' }).click();
    assert.equal((await json(await download(p, () => editor.getByRole('button', { name: '导出草稿' }).click()))).seed, draft.seed);
    await editor.getByRole('button', { name: '关闭搭建器' }).click();
    await set(p, 'level', 'route-15');
    await set(p, 'autoSpeed', 6);
    await btn(p, '自动通关').click();
    await won(p);
    await settled(p);
    await board(p, 'network-twin-win.png');
    if (on('3d')) {
      const twin = campaignLevel('route-15');
      await details(p, '导出 3D 动画').locator('summary').click();
      const file = await download(p, () => btn(p, '导出 GLB / FBX / Blender').click());
      const dir = await unpack(file, 'three-network'), doc = await json(path.join(dir, 'scene3d.json'));
      const pairs = twin.links.map(j => `${twin.word[j.owner]}→${twin.word[j.target]}`).sort();
      for (const kind of ['eye', 'rod']) assert.deepEqual(doc.nodes.filter(n => n.geometry === kind)
        .map(n => `${n.joint.ownerGlyph}→${n.joint.targetGlyph}`).sort(), pairs);
      assert.equal(doc.nodes.filter(n => n.geometry === 'letter').length, 8);
      const glb = await fs.readFile(path.join(dir, 'scene.glb')), fbx = await fs.readFile(path.join(dir, 'scene.fbx'));
      assert.equal(glb.subarray(0, 4).toString(), 'glTF');
      assert.equal(fbx.subarray(0, 18).toString(), 'Kaydara FBX Binary');
      log('network3d', { letters: 8, sleeves: pairs.length, rods: pairs.length, glb: glb.length, fbx: fbx.length });
    }
    await set(p, 'theme', 'jade');
    await set(p, 'level', 'route-13');
    await state(p, () => __letterRing.stage.game.level.id === 'route-13' && __letterRing.stage.frame.items.filter(it => it.id.startsWith('letter_')).length === 8);
    await inspectRailPull(p);
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    log('network', { levels: CAMPAIGN.length, variants: shapes.length, manual: draft.word, automatic: campaignLevel('route-15').word,
      jadeDiagonalPullWin: true });
  } finally { await context.close(); }
}

async function glyphQA() {
  const layout = checkLevel(constructLevel({ word: 'CYASQ', slide: 1, bearings: [0, 90, 180, -90] }));
  const playGlyphLevel = async (context, native) => {
    const { p, errors, network } = await load(context);
    await pickFile(p, () => btn(p, '导入关卡').click(), { name: 'cyasq.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(layout)) });
    await state(p, () => __letterRing.stage.game.level.word === 'CYASQ');
    await checkLinks(p, [['C', 'Y'], ['A', 'C'], ['S', 'C'], ['Q', 'C']]);
    assert.equal(await p.evaluate(() => !!__letterRing.stage.painter.meshStage.ready), native);
    await board(p, native ? 's-assembled-3d.png' : 's-assembled-2d.png');
    for (let i = 0; i < layout.links.length; i++) {
      const gesture = await p.evaluate(() => {
        const path = __letterRing.stage.game.gesture();
        return path && Array.from({ length: 17 }, (_, i) => path(i / 16));
      });
      if (!gesture) break;
      await drag(p, gesture);
      await state(p, () => __letterRing.stage.game.pieces.every(v => v.phase !== 'flying'));
    }
    await won(p);
    assert(await p.evaluate(() => __letterRing.stage.game.pieces.every(v => v.phase === 'slotted')));
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    return p;
  };
  const context = await fresh();
  try {
    const p = await playGlyphLevel(context, true);
    const sheet = await p.evaluate(() => {
      const mesh = __letterRing.stage.painter.meshStage;
      const canvas = document.createElement('canvas'), tile = document.createElement('canvas');
      canvas.width = 1120; canvas.height = 760; tile.width = tile.height = 220;
      const c = canvas.getContext('2d'), t = tile.getContext('2d', { willReadFrequently: true });
      c.fillStyle = '#dce7f2'; c.fillRect(0, 0, canvas.width, canvas.height);
      c.fillStyle = '#203454'; c.font = '700 24px system-ui'; c.fillText('A–Z  /  Letter Ring 3D', 24, 35);
      const pixels = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (glyph, i) => {
        const x = 15 + i % 7 * 156, y = 52 + Math.floor(i / 7) * 173;
        t.clearRect(0, 0, 220, 220);
        mesh.sprite(t, { kind: 'letter', glyph, color: '#d89b20' }, 220, 220, 110, 110);
        const data = t.getImageData(0, 0, 220, 220).data;
        let filled = 0;
        for (let j = 3; j < data.length; j += 4) if (data[j] > 127) filled++;
        c.fillStyle = '#ecf3fb'; c.fillRect(x, y, 148, 165);
        c.drawImage(tile, x + 1, y, 146, 146);
        c.fillStyle = '#203454'; c.font = '600 16px system-ui'; c.fillText(glyph, x + 13, y + 151);
        return filled;
      });
      return { pixels, png: canvas.toDataURL().split(',')[1] };
    });
    assert(sheet.pixels.every(n => n > 2800 && n < 14000), sheet.pixels.join(','));
    await fs.writeFile(path.join(out, 'glyphs-3d.png'), Buffer.from(sheet.png, 'base64'));
    if (on('3d')) {
      await btn(p, '重新开始').click();
      await set(p, 'autoSpeed', 6);
      await btn(p, '自动通关').click();
      await settled(p);
      await details(p, '导出 3D 动画').locator('summary').click();
      const file = await download(p, () => btn(p, '导出 GLB / FBX / Blender').click());
      const dir = await unpack(file, 'three-glyphs');
      const meta = await json(path.join(dir, 'scene3d.json'));
      const letter = meta.nodes.find(n => n.geometry === 'letter' && /_S$/.test(n.mesh));
      assert(letter);
      assert(meta.nodes.some(n => n.geometry === 'eye' && n.joint.ownerGlyph === 'S' && n.joint.targetGlyph === 'C'));
      const fileGLB = path.join(dir, 'scene.glb'), glb = await fs.readFile(fileGLB);
      const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
      const node = doc.nodes.find(n => n.name === letter.mesh);
      const shape = doc.accessors[doc.meshes[node.mesh].primitives[0].attributes.POSITION];
      assert(shape.count > 1000 && shape.max[2] - shape.min[2] > .05);
      if (existsSync(BLENDER) && process.env.SKIP_BLENDER !== '1') {
        const script = `import bpy; bpy.ops.import_scene.gltf(filepath=${JSON.stringify(fileGLB)}); obj=bpy.data.objects[${JSON.stringify(letter.mesh)}]; assert obj.type=='MESH' and len(obj.data.vertices)>1000`;
        await run(BLENDER, ['-b', '--python-exit-code', '1', '--python-expr', script], { timeout: 60000, maxBuffer: 4e6 });
        log('glyph export', { mesh: letter.mesh, vertices: shape.count, blenderGlb: true });
      } else log('glyph export', { mesh: letter.mesh, vertices: shape.count, blenderGlb: 'not verified' });
    }
  } finally { await context.close(); }
  const fallback = await fresh({ width: 390, height: 844 });
  try {
    await fallback.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...options) {
        return type === 'webgl2' ? null : getContext.call(this, type, ...options);
      };
    });
    await playGlyphLevel(fallback, false);
  } finally { await fallback.close(); }
  log('glyphs', { nativeRendered: 26, manualWin: 'CYASQ', narrowFallbackWin: 'CYASQ' });
}

async function cursor() {
  const context = await fresh();
  try {
    const { p, errors } = await load(context), canvas = p.locator('#stage');
    const move = async () => {
      await p.evaluate(() => scrollTo(0, 0));
      const box = await canvas.boundingBox();
      await p.mouse.move(box.x + box.width / 2, box.y + box.height * .55);
    };
    await move();
    assert.notEqual(await canvas.evaluate(e => getComputedStyle(e).cursor), 'none');
    await set(p, 'manualHand', true);
    await move();
    await state(p, () => document.querySelector('canvas').classList.contains('hide-pointer'));
    await p.mouse.move(8, 8);
    await state(p, () => !document.querySelector('canvas').classList.contains('hide-pointer'));
    await set(p, 'hideCursor', false);
    await move();
    assert.notEqual(await canvas.evaluate(e => getComputedStyle(e).cursor), 'none');
    await set(p, 'handShow', false); await set(p, 'manualHand', false);
    await set(p, 'autoSpeed', 5);
    await btn(p, '自动通关').click();
    await won(p);
    assert(!await p.evaluate(() => __letterRing.stage.frame.handVisible));
    assert.deepEqual(errors, []);
    log('cursor', { manualVisibility: true, explicitDisable: true, noHandDemo: true });
  } finally { await context.close(); }
}

async function exports() {
  const context = await fresh();
  try {
    const { p, errors } = await load(context);
    await set(p, 'autoSpeed', 2);
    await set(p, 'tailSec', 1.1);
    await details(p, '导出 AE 工程').locator('summary').click();
    await set(p, 'aeSaveAep', false);
    const requests = [];
    p.on('download', d => requests.push(d));
    await btn(p, '开始录制').click();
    await p.waitForTimeout(260);
    await btn(p, '自动通关').click();
    await won(p);
    for (let i = 0; i < 120 && requests.length < 2; i++) await p.waitForTimeout(100);
    const clip = requests.find(d => /\.(mp4|webm)$/.test(d.suggestedFilename()));
    const ae = requests.find(d => /_ae_export_/.test(d.suggestedFilename()));
    assert(clip && ae, `录制和 AE 应同时导出：${requests.map(d => d.suggestedFilename())}`);
    const clipFile = path.join(out, clip.suggestedFilename());
    const aeFile = path.join(out, ae.suggestedFilename());
    await Promise.all([clip.saveAs(clipFile), ae.saveAs(aeFile)]);
    const info = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', clipFile])).stdout);
    const video = info.streams.find(s => s.codec_type === 'video'), audio = info.streams.find(s => s.codec_type === 'audio');
    assert(video && audio);
    assert.deepEqual([video.width, video.height], [720, 1600]);
    if (clipFile.endsWith('.mp4')) assert.match(info.format.format_name, /mp4/);
    else assert.match(info.format.format_name, /webm/);
    assert(+info.format.duration > 1.5);
    const midFile = path.join(out, 'video-frame.png');
    await run('ffmpeg', ['-v', 'error', '-y', '-ss', '0.65', '-i', clipFile, '-frames:v', '1', midFile]);
    log('record', { path: clipFile, duration: info.format.duration, fps: video.avg_frame_rate, codec: video.codec_name, audio: audio.codec_name });
    const aeDir = await unpack(aeFile, 'ae');
    const TL = await json(path.join(aeDir, 'timeline.json')), c = TL.comps.find(c => c.id === TL.mainComp);
    assert.equal(TL.meta.tool, 'letter-ring-tool');
    assert.deepEqual(TL.meta.canvas, [720, 1600]);
    assert(c.layers.some(l => l.name === '结束页'));
    assert(c.layers.some(l => l.name === '结束页_medallion' && l.tr.position.t));
    assert(c.layers.some(l => l.name === '结束页_ring' && l.tr.rotation.t));
    assert.equal(c.layers.filter(l => l.name.startsWith('结束页_tile')).length, 3);
    assert(c.layers.some(l => l.name === '结束页_cta_label' && l.tr.opacity.t));
    assert(c.layers.some(l => l.name === '手指'));
    assert.equal(c.layers.filter(l => l.name.startsWith('字母_')).length, 3);
    assert(c.layers.filter(l => l.name.startsWith('扣件_')).length >= 4);
    assert(TL.meta.stats.keys > 10 && c.markers.length >= 7);
    const assets = new Set(TL.assets.map(a => a.id));
    for (const a of TL.assets) {
      assert(/^[a-zA-Z0-9_]+$/.test(a.id));
      await fs.access(path.join(aeDir, a.file));
    }
    for (const co of TL.comps) for (const layer of co.layers) if (layer.src.asset) assert(assets.has(layer.src.asset));
    assert(TL.assets.some(a => a.file === 'audio/mix.wav'));
    assert(TL.assets.some(a => a.file === 'audio/sfx_land.wav'));
    const mock = executeAE(aeDir);
    assert(mock.stats, JSON.stringify(mock.alerts));
    assert.equal(mock.builds.find(v => v.name === c.name).list.length, c.layers.length);
    const snaps = await p.evaluate(() => window.__letterRing.snapshots());
    assert(snaps.length >= 3);
    const samples = [snaps[0], snaps[Math.floor(snaps.length / 2)], snaps.at(-1)], psnr = [];
    for (const snap of samples) psnr.push(await compare(p, aeDir, TL, snap));
    assert(Math.min(...psnr) > 30, `AE PSNR ${psnr}`);
    log('ae', { layers: c.layers.length, keyframes: TL.meta.stats.keys, markers: c.markers.length, psnr });
    if (!on('3d')) return;
    await details(p, '导出 3D 动画').locator('summary').click();
    const file = await download(p, () => btn(p, '导出 GLB / FBX / Blender').click());
    const dir = await unpack(file, 'three'), meta = await json(path.join(dir, 'scene3d.json'));
    const glb = await fs.readFile(path.join(dir, 'scene.glb')), fbx = await fs.readFile(path.join(dir, 'scene.fbx'));
    assert.equal(glb.subarray(0, 4).toString(), 'glTF');
    assert.equal(fbx.subarray(0, 18).toString(), 'Kaydara FBX Binary');
    const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    assert(doc.animations[0].channels.length > 12 && doc.cameras.length === 1);
    assert(meta.nodes.length >= c.layers.filter(l => l.tr).length && meta.audio.length >= 7);
    assert(meta.nodes.some(n => /Letter_/.test(n.mesh)) && meta.nodes.some(n => /Link_/.test(n.mesh)));
    const native = meta.nodes.filter(n => n.geometry);
    assert.equal(native.length, 7);
    assert.deepEqual(native.filter(n => n.geometry === 'eye').map(n => [n.joint.ownerGlyph, n.joint.targetGlyph]).sort(),
      [['A', 'C'], ['C', 'T']]);
    for (const model of native) {
      const node = doc.nodes.find(n => n.name === model.mesh);
      const accessor = doc.accessors[doc.meshes[node.mesh].primitives[0].attributes.POSITION];
      assert(accessor.max[2] - accessor.min[2] > .05);
    }
    const result = { nodes: meta.nodes.length, native: native.length, channels: doc.animations[0].channels.length, glb: glb.length, fbx: fbx.length };
    if (existsSync(BLENDER) && process.env.SKIP_BLENDER !== '1') {
      const argv = ['--background', '--python-exit-code', '1', '--python', path.join(dir, 'blender_import.py'),
        '--', '--verify', '--engine', 'CYCLES'];
      const snap = samples[0], tag = `${Number(snap.t.toFixed(4))}s`;
      const dest = path.join(out, 'blender');
      const option = { timeout: 200000, maxBuffer: 4e6 };
      const finishTag = `${Number(samples.at(-1).t.toFixed(4))}s`;
      const result3d = await run(BLENDER, [...argv, '--out', dest, '--render', `${tag},${finishTag}`, '--fbx'], option);
      const report = JSON.parse(result3d.stdout.match(/EXPORT3D_REPORT (.+)/)[1]);
      assert(report.meshes >= meta.nodes.length && report.sound_strips > 0 && report.keyframes > 15);
      const sample = await run('ffmpeg', ['-v', 'error', '-i', report.renders[0], '-vf', 'format=rgb24,crop=7:7:368:973,scale=1:1:flags=area',
        '-f', 'rawvideo', '-'], { encoding: 'buffer' });
      const [r, g, b] = sample.stdout;
      assert(r >= 120 && g >= 40 && r > g * 1.35 && r > b * 1.6, `Blender C 材质偏暗或错误: ${r},${g},${b}`);
      result.blenderPsnr = await compare(p, aeDir, TL, snap, report.renders[0]);
      assert(result.blenderPsnr > 21, `Blender PSNR ${result.blenderPsnr}`);
      result.blenderFinishPsnr = await compare(p, aeDir, TL, samples.at(-1), report.renders[1]);
      assert(result.blenderFinishPsnr > 25, `Blender finish PSNR ${result.blenderFinishPsnr}`);
      const rawTest = `import bpy; bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False); bpy.ops.import_scene.fbx(filepath=${JSON.stringify(path.join(dir, 'scene.fbx'))}); print('FBX_OBJECTS', len(bpy.data.objects), len(bpy.data.actions)); assert len(bpy.data.objects)>${meta.nodes.length} and len(bpy.data.actions)>0`;
      const fbxResult = await run(BLENDER, ['-b', '--python-exit-code', '1', '--python-expr', rawTest], option);
      assert.match(fbxResult.stdout, /FBX_OBJECTS/);
      Object.assign(result, { blenderFbx: true, blenderKeyframes: report.keyframes, blenderAudio: report.sound_strips });
    } else result.blender = 'not verified';
    assert.deepEqual(errors, []);
    log('3d', result);
  } finally { await context.close(); }
}

async function h5() {
  const context = await fresh();
  try {
    const { p, errors } = await load(context);
    await details(p, 'H5 试玩广告').locator('summary').click();
    const file = await download(p, () => btn(p, '导出 H5 ZIP').click());
    const folder = await unpack(file, 'h5-offline');
    const generic = pathToFileURL(path.join(folder, 'generic', 'index.html')).href;
    const phone = await fresh({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
    try {
      const { p: play, errors: ep, network } = await load(phone, generic);
      assert.equal(await play.locator('#panels').count(), 0);
      assert(await play.evaluate(() => !__letterRing.stage.auto && !__letterRing.settings.handShow && !__letterRing.settings.hideCursor));
      await playCat(play, true);
      await settled(play);
      assert(!await play.locator('#stage').evaluate(el => el.matches(':focus-visible')));
      await screenshot(play, 'h5-mobile-win.png');
      await btn(play, 'Play again').click();
      await state(play, () => __letterRing.stage.game.wonAt == null);
      await screenshot(play, 'h5-mobile.png');
      for (const viewport of [{ width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
        await play.setViewportSize(viewport);
        const paint = await viewportOK(play);
        assert(paint.inside && !paint.overflow);
      }
      assert.deepEqual(network, []);
      assert.deepEqual(ep, []);
    } finally { await phone.close(); }
    await set(p, 'h5StoreUrl', 'https://example.org/letter-ring');
    const all = await unpack(await download(p, () => btn(p, '导出 H5 ZIP').click()), 'h5-channels');
    for (const name of Object.keys(CHANNELS)) {
      const mock = await fresh({ width: 540, height: 850 });
      try {
        await mock.addInitScript(key => {
          window.__hits = [];
          const hit = (...args) => window.__hits.push(args);
          if (key === 'applovin' || key === 'unity') window.mraid = { getState: () => 'ready', isViewable: () => true, addEventListener() {}, open: hit };
          if (key === 'facebook' || key === 'moloco') window.FbPlayableAd = { onCTAClick: hit };
          if (key === 'google') window.ExitApi = { exit: hit };
          if (key === 'tiktok') window.openAppStore = hit;
          if (key === 'mintegral') window.install = hit;
          if (key === 'generic') window.open = hit;
        }, name);
        const { p: play, errors: ep } = await load(mock, pathToFileURL(path.join(all, name, 'index.html')).href);
        assert.equal(await play.locator('#panels').count(), 0);
        assert(await play.evaluate(() => !__letterRing.stage.auto && !__letterRing.settings.handImage && !__letterRing.settings.endCardHand));
        await playCat(play);
        await btn(play, 'Play now').click();
        assert.equal(await play.evaluate(() => __hits.length), 1, name);
        if (['applovin', 'unity', 'generic'].includes(name)) assert.equal(await play.evaluate(() => __hits[0][0]), 'https://example.org/letter-ring');
        assert.deepEqual(ep, []);
      } finally { await mock.close(); }
    }
    const custom = checkLevel(campaignLevel('route-15'));
    await pickFile(p, () => btn(p, '导入关卡').click(), { name: 'twin.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(custom)) });
    await state(p, () => __letterRing.settings.custom?.topology === 'twin');
    await set(p, 'h5StoreUrl', '');
    await set(p, 'h5Format', 'generic');
    const customZip = await download(p, () => btn(p, '导出 H5 ZIP').click());
    const customDir = await unpack(customZip, 'h5-custom');
    const touch = await fresh({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
    try {
      const { p: play, errors: ep, network } = await load(touch, pathToFileURL(path.join(customDir, 'generic', 'index.html')).href);
      assert.equal(await play.locator('#builder').count(), 0);
      assert.deepEqual(await play.evaluate(() => __letterRing.stage.game.level), checkLevel(custom));
      await screenshot(play, 'h5-network-touch.png');
      const leaf = custom.links.find(j => !custom.links.some(child => child.owner === j.target));
      await playNetwork(play, custom.links.length, true, railPath(custom.pieces[leaf.target], leaf, leaf.exit + 20, 112));
      await settled(play);
      await screenshot(play, 'h5-custom-touch-win.png');
      await btn(play, 'Play again').tap();
      await state(play, () => __letterRing.stage.game.pieces.every(p => p.phase === 'linked'));
      assert.deepEqual(network, []);
      assert.deepEqual(ep, []);
    } finally { await touch.close(); }
    assert.deepEqual(errors, []);
    log('h5', { localSdkMocks: Object.keys(CHANNELS), offlineManual: true, genericCTA: true, customDiagonalTouchWin: custom.word });
  } finally { await context.close(); }
}

async function textures() {
  const context = await fresh();
  const phone = await fresh({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  try {
    const { p, errors, network } = await load(context);
    const png = await board(p, 'atlas-stock.png');
    const open = page => btn(page, '贴图工坊').click();
    const close = page => btn(page, '关闭贴图工坊').click();
    await drag(p, [[503, 855], [502, 812], [501, 735]]);
    await state(p, () => __letterRing.stage.game.pieces[2].phase === 'slotted');
    await p.evaluate(() => { window.__atlasGame = __letterRing.stage.game; });
    await open(p);
    const template = await download(p, () => btn(p, '导出 UV 模板').click());
    const head = await fs.readFile(template);
    assert.deepEqual([head.readUInt32BE(16), head.readUInt32BE(20)], [1024, 1024]);
    await btn(p, '复制提示词').click();
    await state(p, () => /已复制|已选中/.test(document.querySelector('#atlas-status').textContent));
    assert.match(await p.locator('#atlas-prompt').inputValue(), /176 × 176/);
    const sheet = async bad => Buffer.from((await p.evaluate(async ({ guide, bad }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${guide}`;
      await image.decode();
      const c = Object.assign(document.createElement('canvas'), { width: 1024, height: bad === 'size' ? 512 : 1024 });
      const g = c.getContext('2d');
      g.drawImage(image, 0, 0);
      const colors = ['#0d966e', '#2882c0', '#cc5469', '#d79c18', '#ae526a', '#3d958d', '#637d22', '#8553b8',
        '#445f73', '#eabd67', '#8ccec4', '#4a9e8d'];
      for (let i = 0; i < (bad === 'reserved' ? 13 : 12); i++) {
        const x = 40 + (i % 4) * 256, y = 50 + Math.floor(i / 4) * 256;
        g.fillStyle = i === 6 && bad === 'missing' ? '#ff00ff' : colors[i] ?? '#234567';
        g.fillRect(x, y, 176, 176);
        if (i === 6 && bad === 'missing') continue;
        g.fillStyle = '#ffffff30';
        for (let step = 4; step < 176; step += 14) g.fillRect(x + step, y, 4, 176);
      }
      return c.toDataURL().split(',')[1];
    }, { guide: head.toString('base64'), bad })), 'base64');
    const choose = (buffer, page = p) => pickFile(page, () => btn(page, '导入贴图').click(), {
      name: 'rings.png', mimeType: 'image/png', buffer,
    });
    for (const [bad, message] of [['size', '正方形'], ['missing', '材质不完整'], ['reserved', '须留空']]) {
      await choose(await sheet(bad));
      await p.waitForFunction(msg => document.querySelector('#atlas-status').textContent.includes(msg), message);
      assert(!await p.evaluate(() => __letterRing.settings.atlasActive));
    }
    await choose(await sheet('valid'));
    await state(p, () => __letterRing.settings.atlasActive && __letterRing.stage.painter.meshStage.active.size >= 5 &&
      [...__letterRing.stage.painter.meshStage.active.values()].every(({ mesh }) => !!mesh.material.map));
    assert(await p.evaluate(() => __atlasGame === __letterRing.stage.game && __letterRing.stage.game.pieces[2].phase === 'slotted'));
    await screenshot(p, 'texture-workshop.png');
    const materialPath = await download(p, () => btn(p, '导出当前贴图').click());
    await choose(await fs.readFile(materialPath));
    await state(p, () => document.querySelector('#atlas-status').textContent.includes('已应用'));
    await p.locator('#atlas-active').uncheck();
    await state(p, () => !__letterRing.settings.atlasActive && [...__letterRing.stage.painter.meshStage.active.values()].every(({ mesh }) => !mesh.material.map));
    await p.locator('#atlas-active').check();
    await close(p);
    await btn(p, '重新开始').click();
    const tinted = await board(p, 'atlas-applied.png');
    assert.notDeepEqual(tinted, png);
    const pixel = await p.evaluate(() => [...document.querySelector('#stage').getContext('2d').getImageData(371, 974, 1, 1).data]);
    assert(pixel[1] > 1.25 * pixel[0] && pixel[1] > 1.15 * pixel[2], `C 色位未替换: ${pixel}`);
    await screenshot(p, 'console-workshop.png');
    const settingsFile = await download(p, () => btn(p, '导出设置').click());
    await p.reload();
    await state(p, () => __letterRing.stage.painter.atlas?.tube0 && __letterRing.settings.atlasActive);
    const previous = await p.evaluate(() => __letterRing.settings.atlasData);
    await open(p);
    await choose(await sheet('reserved'));
    await state(p, () => document.querySelector('#atlas-status').dataset.error === 'true');
    assert.equal(await p.evaluate(() => __letterRing.settings.atlasData), previous);
    await btn(p, '恢复内置材质').click();
    await state(p, () => !__letterRing.stage.painter.atlas && !__letterRing.settings.atlasActive);
    await close(p);
    await pickFile(p, () => btn(p, '导入设置').click(), settingsFile);
    await state(p, () => __letterRing.settings.atlasActive && __letterRing.stage.painter.atlas?.tube0);

    await set(p, 'autoSpeed', 4);
    await btn(p, '自动通关').click();
    await settled(p);
    await details(p, '导出 3D 动画').locator('summary').click();
    const dir = await unpack(await download(p, () => btn(p, '导出 GLB / FBX / Blender').click()), 'atlas-3d');
    const glb = await fs.readFile(path.join(dir, 'scene.glb'));
    const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    const { nodes } = await json(path.join(dir, 'scene3d.json'));
    const native = nodes.filter(n => n.geometry);
    assert.equal(native.length, 7);
    const names = native.map(n => n.material);
    for (const model of native) {
      const glNode = doc.nodes.find(n => n.name === model.mesh);
      const primitive = doc.meshes[glNode.mesh].primitives[0];
      assert(Number.isInteger(primitive.attributes.TEXCOORD_0));
      assert(Number.isInteger(doc.materials[primitive.material].pbrMetallicRoughness.baseColorTexture.index));
    }
    assert.equal((await fs.readdir(path.join(dir, 'materials'))).length, 5);
    const formatResults = {};
    if (existsSync(BLENDER) && process.env.SKIP_BLENDER !== '1') {
      for (const [format, command] of [['glb', 'import_scene.gltf'], ['fbx', 'import_scene.fbx']]) {
        const input = JSON.stringify(path.join(dir, `scene.${format}`));
        const script = `import bpy; bpy.ops.${command}(filepath=${input}); names=${JSON.stringify(names)}; mats=[bpy.data.materials.get(k) for k in names]; print([(m.name,[(n.type,bool(getattr(n,"image",None))) for n in m.node_tree.nodes]) for m in mats if m and m.use_nodes]); assert all(m and m.use_nodes and any(n.type=="TEX_IMAGE" and n.image and n.image.size[0]>0 for n in m.node_tree.nodes) for m in mats)`;
        await run(BLENDER, ['-b', '--python-exit-code', '1', '--python-expr', script], { timeout: 45000 });
        formatResults[format] = true;
      }
    }
    await set(p, 'h5Format', 'generic');
    const h5Dir = await unpack(await download(p, () => btn(p, '导出 H5 ZIP').click()), 'atlas-h5');
    const playable = await load(phone, pathToFileURL(path.join(h5Dir, 'generic', 'index.html')).href);
    await state(playable.p, () => __letterRing.stage.painter.atlas?.tube0);
    assert.equal(await playable.p.locator('#atlas-dialog').count(), 0);
    await playCat(playable.p, true);
    assert.deepEqual(playable.errors, []);
    assert.deepEqual(playable.network, []);
    const mobile = await load(phone);
    for (const width of [320, 390]) {
      await mobile.p.setViewportSize({ width, height: 844 });
      await open(mobile.p);
      const fits = await mobile.p.locator('#atlas-dialog').evaluate(el => el.scrollWidth <= el.clientWidth &&
        document.documentElement.scrollWidth === window.innerWidth && el.getBoundingClientRect().width < innerWidth);
      assert(fits, `${width}px 贴图工坊溢出`);
      if (width === 390) await screenshot(mobile.p, 'texture-workshop-mobile.png');
      await close(mobile.p);
    }
    assert.deepEqual(mobile.errors, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    log('textures', { slots: 12, rejects: 3, paintedC: pixel, mobile: [320, 390],
      glbMaterials: names.length, blender: formatResults, h5TouchWin: true });
  } finally { await context.close(); await phone.close(); }
}

async function jadeTheme() {
  const desktop = await fresh();
  const phone = await fresh({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  try {
    const { p, errors, network } = await load(desktop);
    assert.match(await p.title(), /字母解环/);
    const open = () => btn(p, '贴图工坊').click();
    const apply = () => btn(p, '应用青玉鎏金').click();
    const ready = page => state(page, () => __letterRing.stage.frame.items.some(it => it.asset === 'background_jade'));
    await drag(p, [[503, 855], [502, 812], [501, 735]]);
    await state(p, () => __letterRing.stage.game.pieces[2].phase === 'slotted');
    await p.evaluate(() => { window.__sameGame = __letterRing.stage.game; });
    const nonAtlas = await p.screenshot();
    await open();
    await p.getByLabel('材质方向').selectOption('reference');
    assert.match(await p.locator('#atlas-prompt').inputValue(), /图 2 是风格参考/);
    await p.getByLabel('材质方向').selectOption('jade');
    assert.match(await p.locator('#atlas-prompt').inputValue(), /青玉鎏金.*图集|青玉鎏金.*云纹/);
    const template = await download(p, () => btn(p, '导出 UV 模板').click());
    assert.equal(path.basename(template), 'letter-ring-uv-jade.png');
    const head = await fs.readFile(template);
    assert.deepEqual([head.readUInt32BE(16), head.readUInt32BE(20)], [1024, 1024]);
    const choose = obj => pickFile(p, () => btn(p, '导入贴图').click(), obj);
    await choose({ name: 'screenshot.png', mimeType: 'image/png', buffer: nonAtlas });
    await state(p, () => document.querySelector('#atlas-status').textContent.includes('游戏截图'));
    await choose(template);
    await state(p, () => __letterRing.settings.atlasActive);
    const saved = await p.evaluate(() => __letterRing.settings.atlasData);
    await apply();
    await ready(p);
    assert.equal(await p.locator('#progress-count').textContent(), '1 / 3');
    assert.deepEqual(await p.evaluate(() => ({
      sameGame: window.__sameGame === __letterRing.stage.game, sameAtlas: __letterRing.settings.atlasActive,
      jadeMaps: [...__letterRing.stage.painter.meshStage.active.values()].filter(v => v.mesh.material.clearcoat > .8 && v.mesh.material.map).length,
      goldLinks: __letterRing.stage.frame.items.filter(it => it.a.native?.finish === 'gold').length,
    })), { sameGame: true, sameAtlas: false, jadeMaps: 3, goldLinks: 4 });
    await open();
    assert.equal(await p.getByLabel('材质方向').inputValue(), 'jade');
    await screenshot(p, 'jade-workshop.png');
    const materials = await download(p, () => btn(p, '导出当前贴图').click());
    assert.equal((await fs.readFile(materials)).readUInt32BE(16), 1024);
    await p.keyboard.press('Escape');
    const settingsFile = await download(p, () => btn(p, '导出设置').click());
    const settings = (await json(settingsFile)).settings;
    assert.equal(settings.theme, 'jade');
    assert.equal(settings.atlasData, saved);
    assert(!settings.atlasActive);
    const six = CAMPAIGN.find(level => level.count === 6);
    await set(p, 'level', six.id);
    await state(p, () => __letterRing.stage.game.pieces.length === 6);
    const fittings = await p.evaluate(() => {
      const { frame, painter } = __letterRing.stage;
      const rods = frame.items.filter(it => it.a.native?.kind === 'rod');
      return {
        rods: rods.length, sleeves: frame.items.filter(it => it.a.native?.kind === 'eye').length,
        spans: new Set(rods.map(it => it.a.native.length)).size,
        turned: rods.every(it => Math.abs(it.sx - it.sy) < .01 &&
          painter.meshStage.active.get(it.id)?.mesh.material.envMap),
      };
    });
    assert(fittings.rods === 5 && fittings.sleeves === 5 && fittings.spans > 1 && fittings.turned);
    const jadeProfile = await p.evaluate(() => {
      const glyph = __letterRing.stage.frame.items.find(it => it.a.native?.glyph === 'E');
      const canvas = glyph.a.c;
      const { width, height } = canvas;
      const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      const opaque = (x, y) => pixels[(y * width + x) * 4 + 3] > 190;
      const rows = Array.from({ length: height }, (_, y) => y).filter(y =>
        Array.from({ length: width }, (_, x) => x).some(x => opaque(x, y)));
      const upright = [136, 143, 150].map(y => {
        const span = Array.from({ length: width }, (_, x) => x).filter(x => opaque(x, y));
        const luma = span.map(x => {
          const i = (y * width + x) * 4;
          return .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
        });
        const peak = luma.indexOf(Math.max(...luma));
        return {
          diameter: span.length,
          highlightAt: peak / span.length,
          contrast: luma[peak] - luma[Math.floor(span.length * .53)],
        };
      });
      return { height: rows.length, upright };
    });
    for (const row of jadeProfile.upright) {
      const ratio = row.diameter / jadeProfile.height;
      assert(ratio > .14 && ratio < .17 && row.highlightAt > .20 && row.highlightAt < .35 &&
        row.contrast > 34 && row.contrast < 90, JSON.stringify(jadeProfile));
    }
    await screenshot(p, 'jade-desktop.png');
    await board(p, 'jade-six-letters.png');
    const still = await download(p, () => btn(p, '截图').click());
    const pixels = await fs.readFile(still);
    assert.deepEqual([pixels.readUInt32BE(16), pixels.readUInt32BE(20)], [720, 1600]);
    await p.reload();
    await ready(p);
    await btn(p, '切换游戏主题').click();
    await state(p, () => __letterRing.stage.frame.items.some(it => it.asset === 'background_night'));
    await btn(p, '切换游戏主题').click();
    await ready(p);
    await set(p, 'theme', 'classic');
    await set(p, 'theme', 'jade');
    await ready(p);
    await pickFile(p, () => btn(p, '导入设置').click(), settingsFile);
    await state(p, () => __letterRing.stage.game.level.id === 'cat');
    await inspectCat(p, 'jade-cat');
    await btn(p, '重新开始').click();
    await set(p, 'autoSpeed', 3);
    await set(p, 'tailSec', 1.1);
    await details(p, '导出 AE 工程').locator('summary').click();
    await set(p, 'aeSaveAep', false);
    await set(p, 'aeWithRec', false);
    const movie = await download(p, async () => {
      await btn(p, '开始录制').click();
      await p.waitForTimeout(250);
      await btn(p, '自动通关').click();
      await settled(p);
      await board(p, 'jade-win.png');
    });
    const movieInfo = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', movie])).stdout);
    const movieVideo = movieInfo.streams.find(s => s.codec_type === 'video');
    const movieAudio = movieInfo.streams.find(s => s.codec_type === 'audio');
    assert(movieAudio && movieVideo && +movieInfo.format.duration > 1.5);
    assert.deepEqual([movieVideo.width, movieVideo.height], [720, 1600]);
    await run('ffmpeg', ['-v', 'error', '-y', '-ss', '0.1', '-i', movie, '-frames:v', '1', path.join(out, 'jade-video-frame.png')]);
    const ae = await unpack(await download(p, () => btn(p, '导出 AE ZIP').click()), 'jade-ae');
    const tl = await json(path.join(ae, 'timeline.json'));
    assert(tl.assets.some(a => /^end_medallion_jade/.test(a.id)));
    assert(tl.assets.some(a => a.native?.finish === 'jade' && a.native.texture));
    assert(executeAE(ae).stats);
    const snaps = await p.evaluate(() => __letterRing.snapshots());
    const psnr = await compare(p, ae, tl, snaps[0]);
    assert(psnr > 30, `jade AE PSNR ${psnr}`);
    await details(p, '导出 3D 动画').locator('summary').click();
    const three = await unpack(await download(p, () => btn(p, '导出 GLB / FBX / Blender').click()), 'jade-3d');
    const glb = await fs.readFile(path.join(three, 'scene.glb'));
    const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    const scene = await json(path.join(three, 'scene3d.json'));
    const native = scene.nodes.filter(n => n.geometry);
    const hdr = await fs.readFile(path.join(three, scene.world.environment));
    assert(hdr.subarray(0, 10).equals(Buffer.from('#?RADIANCE')));
    const jade = native.filter(n => n.geometry === 'letter');
    assert.deepEqual([native.length, jade.length], [7, 3]);
    for (const n of jade) {
      const mat = gltf.materials.find(m => m.name === n.material);
      assert(mat.extensions.KHR_materials_clearcoat.clearcoatFactor > .8);
      assert(Number.isInteger(mat.pbrMetallicRoughness.baseColorTexture.index));
    }
    for (const kind of ['rod', 'eye']) {
      const fittings = native.filter(n => n.geometry === kind);
      assert.deepEqual(fittings.map(n => `${n.joint.ownerGlyph}→${n.joint.targetGlyph}`).sort(), ['A→C', 'C→T']);
      for (const n of fittings) assert(gltf.materials.find(m => m.name === n.material).pbrMetallicRoughness.metallicFactor > .8);
    }
    const blender = {};
    if (existsSync(BLENDER) && process.env.SKIP_BLENDER !== '1') {
      for (const [ext, importer] of [['glb', 'gltf'], ['fbx', 'fbx']]) {
        const source = JSON.stringify(path.join(three, `scene.${ext}`));
        const names = JSON.stringify(jade.map(m => m.material));
        const script = `import bpy; bpy.ops.import_scene.${importer}(filepath=${source}); mats=[bpy.data.materials.get(n) for n in ${names}]; assert all(m and m.use_nodes and any(n.type=="TEX_IMAGE" and n.image and n.image.size[0]>0 for n in m.node_tree.nodes) for m in mats)`;
        await run(BLENDER, ['-b', '--python-exit-code', '1', '--python-expr', script], { timeout: 45000 });
        blender[ext] = true;
      }
      const inspectRig = 'import bpy; env=next(n for n in bpy.context.scene.world.node_tree.nodes if n.type=="TEX_ENVIRONMENT"); assert tuple(env.image.size)==(512,256) and env.image.is_float';
      await run(BLENDER, ['-b', '--python-exit-code', '1', '--python', path.join(three, 'blender_import.py'),
        '--python-expr', inspectRig, '--', '--verify', '--engine', 'CYCLES', '--render', '0s'], { timeout: 60000 });
      blender.studio = true;
    }
    await set(p, 'h5Format', 'generic');
    const h5 = await unpack(await download(p, () => btn(p, '导出 H5 ZIP').click()), 'jade-h5');
    const mobile = await load(phone, pathToFileURL(path.join(h5, 'generic', 'index.html')).href);
    await ready(mobile.p);
    const paint = await viewportOK(mobile.p);
    assert(paint.inside && paint.nonblank && paint.native && !paint.overflow);
    await screenshot(mobile.p, 'jade-h5-mobile.png');
    await playCat(mobile.p, true);
    await settled(mobile.p);
    await btn(mobile.p, 'Play again').tap();
    await state(mobile.p, () => !__letterRing.stage.frame.end);
    assert.deepEqual([...errors, ...mobile.errors, ...network, ...mobile.network], []);
    log('jade', { sameProgress: true, savedCustomAtlas: true, themeAtlasPng: true, jadeProfile, aePsnr: psnr, blender, mobileTouchWin: true,
      video: [movieVideo.codec_name, movieAudio.codec_name, +movieInfo.format.duration] });
  } finally { await desktop.close(); await phone.close(); }
}

async function stagePerformance() {
  const reportOnly = process.argv.includes('--report');
  for (const [name, viewport, touch] of [
    ['desktop', { width: 1440, height: 960 }, false],
    ['mobile', { width: 390, height: 844 }, true],
  ]) {
    const context = await fresh(viewport, { hasTouch: touch, isMobile: touch });
    try {
      const { p, errors, consoleErrors, network } = await load(context);
      if (touch) await set(p, 'theme', 'jade');
      await set(p, 'level', 'route-15');
      await set(p, 'autoSpeed', 6);
      await set(p, 'endDelay', 700);
      const start = await p.evaluate(() => {
        const { stage } = __letterRing, g = stage.game;
        const joint = g.joints.find(j => g.canPull(j)), { x, y } = g.pieces[joint.target];
        return { x, y, pull: joint.pull, exit: joint.exit, target: joint.target };
      });
      await state(p, () => __letterRing.stage.frame.items.filter(it => it.id.startsWith('letter_')).length === 8);
      assert((await viewportOK(p)).nonblank);
      await p.evaluate(() => {
        const { painter } = __letterRing.stage;
        const stats = window.stagePerformance = { compose: 0, draw: 0, cost: 0 };
        for (const name of ['compose', 'draw']) {
          const original = painter[name];
          painter[name] = function (...args) {
            const before = performance.now();
            const result = original.apply(this, args);
            stats[name]++;
            stats.cost += performance.now() - before;
            return result;
          };
        }
      });
      const idle = () => p.evaluate(async () => {
        const stats = window.stagePerformance;
        const samples = [];
        for (let i = 0; i < 3; i++) {
          const before = { ...stats }, start = performance.now();
          await new Promise(resolve => setTimeout(resolve, 650));
          samples.push({
            ms: Math.round(performance.now() - start),
            compose: stats.compose - before.compose, draw: stats.draw - before.draw,
            renderMs: Math.round((stats.cost - before.cost) * 10) / 10,
          });
        }
        return samples;
      });
      const opening = await idle();
      const [dx, dy] = jet(start.pull, start.exit + 25);
      await drag(p, [[start.x, start.y], [start.x + dx * .28, start.y + dy * .28],
        [start.x + dx, start.y + dy]], touch, async () => {
        await state(p, () => !!__letterRing.stage.game.drag);
        assert.equal(await p.evaluate(() => __letterRing.stage.game.drag.i), start.target);
        await p.waitForFunction(({ x, y, target }) => {
          const item = __letterRing.stage.frame.items.find(it => it.id.startsWith(`letter_${target}_`));
          return Math.hypot(item.x - x, item.y - y) > 15;
        }, start);
      });
      await p.waitForFunction(i => __letterRing.stage.game.pieces[i].phase === 'slotted', start.target);
      await btn(p, '自动通关').click();
      await settled(p);
      await p.waitForFunction(ms => {
        const { stage, settings } = __letterRing;
        return performance.now() >= stage.game.wonAt + settings.endDelay + ms;
      }, END_SETTLED_MS + 50);
      assert.equal(await p.locator('#letter-progress').textContent(), 'FRIENDLY');
      await board(p, `performance-${name}-win.png`);
      const finish = await idle();
      log(`performance-${name}`, { opening, finish });
      if (!reportOnly) for (const window of [...opening, ...finish]) {
        assert(window.compose <= 1 && window.draw <= 1, `idle stage repainted: ${JSON.stringify(window)}`);
      }
      await btn(p, '重新开始').click();
      await state(p, () => !__letterRing.stage.frame.end && __letterRing.stage.game.pieces.every(piece => piece.phase === 'linked'));
      await board(p, `performance-${name}-restart.png`);
      assert.deepEqual([...errors, ...consoleErrors, ...network], []);
    } finally { await context.close(); }
  }
}

console.log(`Evidence: ${out}`);
try {
  if (on('browser')) await gameplay();
  if (on('browser') || mode === 'network') await networkQA();
  if (on('browser') || mode === 'glyphs') await glyphQA();
  if (on('cursor')) await cursor();
  if (on('ae') || on('3d')) await exports();
  if (on('h5')) await h5();
  if (on('textures')) await textures();
  if (on('jade')) await jadeTheme();
  if (on('performance')) await stagePerformance();
} finally { await browser.close(); }
