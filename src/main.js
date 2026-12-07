import { DEFAULT_HAND } from './default_hand.js';
import { DEFAULTS, GROUPS, APP, loadSettings, saveSettings, importSettings, documentSettings, resolvedLevel, migrate } from './settings.js';
import { CAMPAIGN, checkLevel } from './levels.js';
import { NETWORK_PATTERNS } from './network-layout.js';
import { mountStage } from './stage.js';
import { Sfx } from './audio.js';
import { mountExport } from './studio-export.js';
import { mountBuilder } from './builder.js';
import { mountAtlasWorkshop } from './atlas-workshop.js';
import { readAtlasImage } from './texture-atlas.js';

const $ = id => document.getElementById(id);
const icons = __ICONS__;
const symbol = (el, icon, text = '') => {
  el.innerHTML = icons[icon] ?? '';
  if (text) el.append(document.createTextNode(text));
};
for (const el of document.querySelectorAll('[data-icon],[data-tool]')) symbol(el, el.dataset.icon || el.dataset.tool, el.textContent);
const autoBtn = $('auto'), recBtn = $('record'), sfx = new Sfx(), fields = new Map(), buttons = new Map();
let S = loadSettings(), busy = false, launchingAuto = false, exporter;
let dayTheme = S.theme === 'jade' ? 'jade' : 'classic';
function status(text) { $('status').textContent = text; }
const catchError = e => status(e instanceof Error ? e.message : String(e));
const stage = mountStage($('stage'), S, resolvedLevel(S), {
  resume: () => sfx.resume(S),
  event(name, t, options) {
    if (name === 'win') exporter?.win();
    sfx.play(name, S, options);
  },
  action(name) {
    if (name === 'cta') next();
    if (name === 'theme') theme();
    if (name === 'settings') {
      if (document.querySelector('.stage-focus')) $('focus').click();
      if ($('filter').value) {
        $('filter').value = ''; $('filter').dispatchEvent(new Event('input'));
      }
      $('panels').querySelector('details').open = true;
      fields.get('level').focus();
    }
  },
  auto(value) {
    symbol(autoBtn, value ? 'square' : 'play', value ? '停止通关' : '自动通关');
    autoBtn.setAttribute('aria-pressed', String(value));
    $('state-light').classList.toggle('busy', value);
    if (value) status('自动通关中');
    else if (stage.game.wonAt == null) status('已停止自动通关');
  },
  update(game, frame) {
    $('level-name').textContent = game.level.word;
    $('level-word').textContent = `LEVEL ${String(game.level.number).padStart(2, '0')}`;
    $('joint-count').textContent = game.joints.length;
    $('level-code').textContent = game.network ? game.level.name ?? NETWORK_PATTERNS.find(p => p.id === game.level.topology).name :
      game.level.tutorial || game.level.id === 'cake' ? `参考关卡 / ${String(game.level.number).padStart(2, '0')}` :
      game.level.id === 'custom' ? '自定义关卡' : `种子关卡 / ${S.seed}`;
    const count = game.pieces.filter(p => p.phase === 'slotted').length;
    $('progress-count').textContent = `${count} / ${game.pieces.length}`;
    $('letter-progress').replaceChildren(...game.pieces.map(p => {
      const el = document.createElement('span');
      el.textContent = p.letter; el.classList.toggle('done', p.phase === 'slotted');
      el.setAttribute('aria-label', `${p.letter} · ${p.phase === 'slotted' ? '已归位' : '未归位'}`);
      el.style.setProperty('--glyph-tone', stage.painter.colorFor(p, game.level, S));
      return el;
    }));
    $('joint-list').replaceChildren(...game.joints.map(j => {
      const row = document.createElement('div'), from = document.createElement('b'), to = document.createElement('b');
      const icon = document.createElement('span'), method = document.createElement('span'), state = document.createElement('span');
      const released = game.pieces[game.network ? j.target : j.i].phase !== 'linked';
      row.className = 'joint-row'; row.classList.toggle('released', released);
      for (const [part, index] of [[from, j.owner], [to, j.target]]) {
        const piece = game.pieces[index];
        part.textContent = piece.letter;
        part.style.setProperty('--glyph-tone', stage.painter.colorFor(piece, game.level, S));
      }
      icon.className = 'joint-icon'; icon.setAttribute('aria-hidden', 'true');
      const direction = ['向右', '右下', '向下', '左下', '向左', '左上', '向上', '右上'][((Math.round(j.pull / 45) % 8) + 8) % 8];
      method.textContent = j.kind === 'slide' ? `${direction}抽出` : '转环脱扣';
      state.className = 'joint-state';
      state.textContent = released ? '已解除' : game.network ? (game.canPull(j) ? '可抽出' : '待解子扣') : '扣合';
      row.classList.toggle('ready', state.textContent === '可抽出');
      row.setAttribute('aria-label', `${from.textContent} 上的杆扣住 ${to.textContent}，${method.textContent}，${state.textContent}`);
      row.append(from, icon, to, method, state);
      return row;
    }));
    if (game.wonAt != null) status(`通关 · ${game.level.word}`);
  },
  captureVideo: () => exporter?.recording,
  frame: (t, frame) => exporter?.frame(t, frame),
});
stage.painter.paintMark($('brand-mark'));
function fieldControl(f) {
  const row = document.createElement('label'), label = document.createElement('span');
  const el = document.createElement(f.type === 'select' ? 'select' : 'input');
  row.className = 'field'; label.textContent = f.label;
  if (f.type === 'select') for (const [value, title] of f.options) el.append(new Option(title, value));
  else el.type = f.type;
  if (f.type === 'number') Object.assign(el, { min: f.min, max: f.max, step: f.step });
  if (f.type === 'text') el.maxLength = f.max;
  el.dataset.setting = f.key;
  fields.set(f.key, el); row.append(label, el);
  el.addEventListener('change', () => {
    const val = f.type === 'checkbox' ? el.checked : f.type === 'number' ? el.valueAsNumber :
      f.type === 'select' ? f.options.find(([v]) => String(v) === el.value)?.[0] : el.value;
    if (f.key === 'level' && val === 'custom' && !S.custom) { sync(); status('请先导入自定义关卡。'); return; }
    if (f.key === 'theme' && val === 'jade') { update({ theme: val, atlasActive: false }); return; }
    update({ [f.key]: val }, f.key === 'level' || (f.key === 'seed' && S.level === 'generated'));
  });
  return row;
}
const groupIcons = ['gamepad-2', 'palette', 'volume-2', 'hand', 'circle', 'film', 'box', 'smartphone', 'flag'];
const paletteFields = { theme: 'palette-slot', consoleTheme: 'console-palette' };
for (const [index, [name, open, group]] of GROUPS.entries()) {
  const panel = document.createElement('details'), heading = document.createElement('summary');
  const box = document.createElement('div'), actions = document.createElement('div'), groupIcon = document.createElement('span');
  const count = document.createElement('span');
  count.className = 'group-count'; count.textContent = group.filter(f => !paletteFields[f.key]).length;
  count.setAttribute('aria-hidden', 'true');
  panel.open = open; symbol(groupIcon, groupIcons[index]); groupIcon.className = 'group-icon';
  heading.insertAdjacentHTML('beforeend', icons['chevron-down']);
  heading.append(groupIcon, document.createTextNode(name), count);
  box.className = 'fields'; actions.className = 'commands';
  for (const f of group) {
    if (f.type !== 'command') { (paletteFields[f.key] ? $(paletteFields[f.key]) : box).append(fieldControl(f)); continue; }
    const button = document.createElement('button');
    symbol(button, f.icon, f.label); buttons.set(f.key, button); button.type = 'button'; actions.append(button);
  }
  if (actions.childElementCount) box.prepend(actions);
  panel.append(heading, box); $('panels').append(panel);
}
function sync() {
  for (const [key, field] of fields) {
    if (field.type === 'checkbox') field.checked = S[key];
    else field.value = S[key];
  }
  $('theme').setAttribute('aria-pressed', String(S.theme === 'night'));
  $('palette-slot').dataset.swatch = S.theme;
  $('console-palette').dataset.swatch = S.consoleTheme;
  $('atlas-indicator').hidden = !S.atlasActive;
  document.documentElement.dataset.consoleTheme = S.consoleTheme;
}
const parameterPanels = [...$('panels').querySelectorAll('details')];
let priorOpen = null;
$('filter').addEventListener('input', () => {
  const query = $('filter').value.trim().toLowerCase();
  if (query && !priorOpen) priorOpen = parameterPanels.map(panel => panel.open);
  let count = 0;
  parameterPanels.forEach((panel, i) => {
    panel.hidden = !!query && !panel.textContent.toLowerCase().includes(query);
    if (!panel.hidden) count++;
    if (query) panel.open = !panel.hidden;
    else if (priorOpen) panel.open = priorOpen[i];
  });
  if (!query) priorOpen = null;
  $('filter-empty').hidden = count > 0;
});
function apply(next, reset) {
  if (next.theme !== 'night') dayTheme = next.theme;
  S = next; sync(); stage.settings(S);
  if (reset) stage.reset(resolvedLevel(S));
  if (!saveSettings(S)) status('当前浏览器未能持久化设置，可导出 JSON 保留。');
}
function update(part, reset = false) { apply(migrate({ ...S, ...part }), reset); }
class AtlasDecodeError extends Error {}
async function applyImages(next, reset) {
  if (busy) throw new Error('正在处理图片，请稍候。');
  busy = true;
  try {
    const old = S;
    const p = stage.painter;
    const [background, hand, atlas] = await Promise.all([
      next.bgImage === old.bgImage && p.images.background ? p.images.background : p.prepareImage('background', next.bgImage),
      next.handImage === old.handImage && p.images.hand ? p.images.hand : p.prepareImage('hand', next.handImage || DEFAULT_HAND),
      next.atlasData === old.atlasData && p.atlas ? p.atlas : next.atlasData ?
        readAtlasImage(next.atlasData).catch(e => { throw new AtlasDecodeError(e.message, { cause: e }); }) : null,
    ]);
    p.images = { background, hand };
    if ((p.atlas ?? null) !== atlas) p.setTextures(atlas);
    apply(next, reset);
  } finally { busy = false; }
}
function theme() { update({ theme: S.theme === 'night' ? dayTheme : 'night' }); }
function next() {
  const routes = ['cat', 'cake', ...CAMPAIGN.map(p => p.id)];
  const at = routes.indexOf(S.level);
  if (S.level === 'generated') update({ seed: S.seed % 99999999 + 1 }, true);
  else if (S.level === 'custom') update({ level: stage.game.network ? CAMPAIGN[0].id : 'generated' }, true);
  else update({ level: routes[(at + 1) % routes.length] }, true);
  status('新关卡已就绪');
}
function download(blob, name) {
  const href = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = href; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(href), 15000);
}
function json(data, name) { download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), name); }
function upload(accept, fn) {
  const form = $('file-in'); form.value = ''; form.accept = accept;
  form.onchange = () => {
    const file = form.files?.[0];
    if (file) Promise.resolve().then(() => fn(file)).catch(catchError);
  };
  form.click();
}
async function readJson(file) {
  if (file.size > 6_650_000) throw new Error('JSON 文件超过大小上限。');
  return JSON.parse(await file.text());
}
function readImage(file) {
  if (file.size > 2_240_000) return Promise.reject(new Error('图片不能超过 2.24 MB。'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
const uploadImage = (key, accept, valid) => upload(accept, async file => {
  if (!valid.test(file.type)) throw new Error('图片类型不受支持。');
  const value = await readImage(file);
  await applyImages(migrate({ ...S, [key]: value }), false);
  status('已更新舞台图片');
});
function click(id, fn) {
  ($(id) ?? buttons.get(id)).addEventListener('click', () => {
    try { Promise.resolve(fn()).catch(catchError); } catch (e) { catchError(e); }
  });
}
exporter = mountExport({ stage, sfx, getSettings: () => S, download, status, recBtn, buttons, symbol });
click('auto', async () => {
  if (stage.auto) { stage.stop(); return; }
  if (launchingAuto) return;
  if (stage.game.drag) { status('请先释放正在拖动的字母。'); return; }
  launchingAuto = true;
  try {
    if (stage.game.wonAt != null) stage.reset();
    await sfx.resume(S);
    exporter.autoStart();
    const ok = await stage.run();
    exporter.autoEnd(ok);
  } finally { launchingAuto = false; }
});
click('record', () => exporter.toggleRecord());
click('restart', () => { stage.reset(); status('已重新开始'); });
click('next', next);
click('theme', theme);
for (const [id, open] of [['open-groups', true], ['close-groups', false]]) {
  click(id, () => {
    $('filter').value = ''; $('filter').dispatchEvent(new Event('input'));
    parameterPanels.forEach(panel => { panel.open = open; });
  });
}
click('screenshot', () => new Promise((resolve, reject) => stage.canvas.toBlob(blob => {
  if (!blob) { reject(new Error('截图生成失败')); return; }
  download(blob, `letter-ring_${stage.game.level.id}.png`); status('已生成舞台截图'); resolve();
}, 'image/png')));
click('settings-out', () => json(documentSettings(S), 'letter-ring-settings.json'));
click('settings-in', () => upload('.json,application/json', async file => {
  const candidate = importSettings(await readJson(file));
  const changed = JSON.stringify(resolvedLevel(candidate)) !== JSON.stringify(stage.game.level);
  await applyImages(candidate, changed); status('设置已导入');
}));
click('restore', () => $('restore-dialog').showModal());
$('restore-dialog').addEventListener('close', () => {
  if ($('restore-dialog').returnValue === 'restore') applyImages({ ...DEFAULTS }, true).then(() => status('已恢复默认设置'), catchError);
  $('restore-dialog').returnValue = '';
});
click('levelOut', () => json(stage.game.level, 'letter-ring-level.json'));
click('levelIn', () => upload('.json,application/json', async file => {
  const level = checkLevel(await readJson(file));
  update({ level: 'custom', custom: level }, true); status('自定义关卡已载入');
}));
click('build-level', mountBuilder({ dialog: $('builder'), stage, settings: () => S,
  save: level => json(level, 'letter-ring-level.json'),
  play: level => { update({ level: 'custom', custom: level }, true); status('已应用装配关卡'); } }));
click('open-atlas', mountAtlasWorkshop({
  dialog: $('atlas-dialog'), painter: stage.painter, settings: () => S, download,
  change: part => applyImages(migrate({ ...S, ...part }), false),
}));
click('bgIn', () => uploadImage('bgImage', 'image/png,image/jpeg,image/webp', /^image\/(png|jpeg|webp)$/));
click('bgClear', async () => { await applyImages({ ...S, bgImage: '' }, false); status('已恢复主题背景'); });
click('bgFit', () => update({ bgX: 0, bgY: 0, bgScaleX: 100, bgScaleY: 100 }));
click('handIn', () => uploadImage('handImage', 'image/png', /^image\/png$/));
click('handClear', () => applyImages({ ...S, handImage: '' }, false));
click('_aeToggle', () => exporter.toggleTimeline());
click('_aeExport', () => exporter.ae());
click('_export3d', () => exporter.scene3d());
click('_exportH5', () => exporter.h5());
click('focus', () => {
  const full = document.querySelector('.workspace').classList.toggle('stage-focus'), el = $('focus');
  const label = full ? '退出舞台放大' : '放大舞台';
  symbol(el, full ? 'minimize' : 'maximize'); el.title = label; el.setAttribute('aria-label', label);
});
sync();
applyImages(S, false).catch(async e => {
  let recovered = e instanceof AtlasDecodeError ? { ...S, atlasData: '', atlasActive: false } : { ...S, handImage: '', bgImage: '' };
  try { await applyImages(recovered, false); } catch {
    recovered = { ...recovered, handImage: '', bgImage: '', atlasData: '', atlasActive: false };
    await applyImages(recovered, false);
  }
  status('已恢复无法解码的图片设置。');
}).catch(catchError);
window.__letterRing = { stage, get settings() { return S; } };
if (window.__aeSnapEvery) window.__letterRing.snapshots = exporter.snapshots;
