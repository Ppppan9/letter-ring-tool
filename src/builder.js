import { Game } from './game.js';
import { CAT, buildPreset, checkLevel, jet } from './levels.js';
import { NETWORK_FORMAT } from './joints.js';
import { NETWORK_PATTERNS, generateNetwork } from './network-layout.js';
import { canSlide, constructLevel, VALID_WORD } from './level-layout.js';
import { layoutPattern, LAYOUT_PATTERNS } from './layout-patterns.js';

function patternSketch(id) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pattern-sketch'; canvas.width = 128; canvas.height = 80;
  canvas.setAttribute('aria-hidden', 'true');
  const c = canvas.getContext('2d'), { bearings, offsets } = layoutPattern(id, 4);
  c.translate(64, 40);
  c.lineCap = 'round'; c.lineWidth = 2; c.strokeStyle = '#7a8e96';
  c.beginPath();
  bearings.forEach((a, i) => {
    c.moveTo(...jet(a, 13));
    c.lineTo(...jet(a, 29 + offsets[i] * .52));
  });
  c.stroke();
  c.strokeStyle = '#eaa646'; c.lineWidth = 5;
  c.beginPath(); c.arc(0, 0, 12, .56, Math.PI * 2 - .56); c.stroke();
  c.fillStyle = '#4caa9c';
  bearings.forEach((a, i) => {
    const [x, y] = jet(a, 29 + offsets[i] * .52);
    c.beginPath(); c.roundRect(x - 5, y - 5, 10, 10, 2); c.fill();
  });
  return canvas;
}

function networkSketch(pattern) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pattern-sketch'; canvas.width = 128; canvas.height = 80;
  canvas.setAttribute('aria-hidden', 'true');
  const c = canvas.getContext('2d'), cells = pattern.denseCells ?? pattern.cells;
  const cols = Math.max(...cells.map(p => p[0])), rows = Math.max(...cells.map(p => p[1]));
  const spacing = Math.min(29, 59 / Math.max(1, rows));
  const at = ([x, y]) => [64 + (x - cols / 2) * spacing, 40 + (y - rows / 2) * spacing];
  c.strokeStyle = '#859ca3'; c.lineWidth = 4; c.lineCap = 'round';
  for (const [x, y, owner] of cells) {
    if (owner === undefined) continue;
    c.beginPath(); c.moveTo(...at(cells[owner])); c.lineTo(...at([x, y])); c.stroke();
  }
  for (const [x, y, owner] of cells) {
    const [px, py] = at([x, y]);
    c.fillStyle = owner === undefined ? '#eca448' : '#4caa9c';
    c.beginPath(); c.roundRect(px - 6, py - 6, 12, 12, 3); c.fill();
  }
  return canvas;
}

export function mountBuilder({ dialog, stage, settings, save, play }) {
  const el = id => dialog.querySelector(`#draft-${id}`);
  const word = el('word'), slide = el('slide'), spread = el('spread'), verdict = el('verdict');
  const canvas = dialog.querySelector('#builder-preview'), ctx = canvas.getContext('2d', { alpha: false });
  const radial = el('joints');
  let bearings = [], offsets = [], center, valid = null, selected = 'radial', variant = 0;
  const count = el('count');
  let mode = 'network', networkType = 'mix', networkDraft = null;
  const networkOptions = [
    { id: 'mix', name: '随机混合', min: 2, cells: [[0, 0], [1, 0, 0], [1, 1, 1], [2, 1, 1], [2, 2, 3]] },
    ...NETWORK_PATTERNS,
  ];
  const networkButtons = networkOptions.map(pattern => {
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.topology = pattern.id;
    button.append(networkSketch(pattern), pattern.name);
    button.title = `${pattern.name} · 至少 ${pattern.min} 个字母`;
    button.addEventListener('click', () => { networkType = pattern.id; randomize(); });
    el('network-patterns').append(button);
    return button;
  });
  const patterns = LAYOUT_PATTERNS.map(({ id, name }) => {
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.pattern = id;
    button.append(patternSketch(id), name);
    button.addEventListener('click', () => { selected = id; variant = 0; arrange(); });
    el('patterns').append(button);
    return button;
  });

  function mark(pattern, caption) {
    for (const button of patterns) button.setAttribute('aria-pressed', String(button.dataset.pattern === pattern));
    el('caption').textContent = caption;
  }

  function draw(level) {
    const S = settings(), game = new Game(level, S);
    stage.painter.draw(stage.painter.compose(game, 0, S, null, false), ctx);
  }

  function show(level, error) {
    try {
      if (error) throw error;
      valid = checkLevel(level);
      verdict.textContent = `${valid.format === NETWORK_FORMAT ? `${valid.word.length} 个字母 · ` : ''}${valid.links.length} 组扣件 · 已验证可解`;
      verdict.dataset.valid = 'true';
    } catch (e) {
      valid = null;
      verdict.textContent = e.message;
      verdict.dataset.valid = 'false';
    }
    if (level) draw(valid ?? level);
    el('play').disabled = el('export').disabled = !valid;
  }

  function syncNetworkOptions() {
    if (count.validity.valid && networkOptions.find(p => p.id === networkType).min > count.valueAsNumber) networkType = 'mix';
    for (const [i, button] of networkButtons.entries()) {
      const { id, min } = networkOptions[i];
      button.setAttribute('aria-pressed', String(id === networkType));
      button.disabled = !count.validity.valid || count.valueAsNumber < min;
    }
    el('generate').disabled = !count.validity.valid;
  }

  function showNetwork(level) {
    networkDraft = level;
    count.value = level.word.length;
    syncNetworkOptions();
    const label = NETWORK_PATTERNS.find(p => p.id === level.topology).name;
    el('caption').textContent = label;
    el('network-name').textContent = label;
    el('network-letters').replaceChildren(...[...level.word].map(glyph => {
      const chip = document.createElement('span');
      chip.textContent = glyph;
      return chip;
    }));
    const moves = { 0: '右', 90: '下', 180: '左', '-180': '左', '-90': '上' };
    el('network-links').replaceChildren(...level.links.map(j => {
      const row = document.createElement('li'), pair = document.createElement('b'), pull = document.createElement('span');
      pair.textContent = `${level.word[j.owner]} → ${level.word[j.target]}`;
      pull.textContent = `向${moves[j.pull]}抽出`;
      row.append(pair, pull);
      return row;
    }));
    show(level);
  }

  function randomize() {
    syncNetworkOptions();
    if (!count.validity.valid) { show(null, new Error('字母数量须为 2–8 的整数。')); return; }
    try {
      const seed = new Uint32Array(1);
      crypto.getRandomValues(seed);
      showNetwork(generateNetwork(count.valueAsNumber, networkType, seed[0], { avoidWord: networkDraft?.word }));
    } catch (e) { show(null, e); }
  }

  function setMode(next) {
    mode = next;
    for (const id of ['network', 'classic']) {
      el(id).hidden = id !== next;
      el(`${id}-tab`).setAttribute('aria-pressed', String(id === next));
    }
  }

  function loadCurrentNetwork() {
    const level = stage.game.level;
    if (stage.game.network) {
      networkType = level.topology;
      showNetwork(level);
    }
  }

  function slideOptions() {
    const selected = slide.value;
    const options = [...word.value.slice(1)].flatMap((glyph, i) => canSlide(glyph) ? [new Option(`${i + 2} · ${glyph}`, i + 1)] : []);
    slide.replaceChildren(new Option('全用转环扣', 0), ...options);
    if ([...slide.options].some(o => o.value === selected)) slide.value = selected;
  }

  function rows(level) {
    radial.replaceChildren(...level.links.map((j, i) => {
      const row = document.createElement('label'), title = document.createElement('span'), angle = document.createElement('input');
      row.className = 'field draft-joint';
      title.textContent = `${level.word[i + 1]} · ${j.pull === undefined ? '转环扣方位' : '滑扣方位'} (°)`;
      angle.type = 'number'; angle.min = -180; angle.max = 180; angle.step = 'any';
      angle.required = true;
      angle.value = String(Number(j.bearing.toFixed(2)));
      angle.disabled = j.pull !== undefined;
      angle.addEventListener('input', () => {
        const value = angle.valueAsNumber;
        if (!Number.isFinite(value) || !angle.validity.valid) { show(null, new Error('扣件方位须为 −180 到 180 度。')); return; }
        bearings[i] = value;
        rebuild();
      });
      row.append(title, angle);
      return row;
    }));
  }

  function load(level, spacing = 220, distances = [], pattern = '') {
    word.value = level.word;
    slideOptions();
    slide.value = String(level.links.findIndex(j => j.pull !== undefined) + 1);
    if (!slide.value) slide.value = '0';
    bearings = level.links.map(j => j.bearing);
    center = level.center;
    offsets = distances;
    spread.value = spacing;
    el('distance').value = spread.value;
    mark(pattern, pattern ? LAYOUT_PATTERNS.find(p => p.id === pattern).name : '当前关卡');
    rows(level);
    show(level);
  }

  function rebuild() {
    if (!VALID_WORD.test(word.value) || radial.querySelector(':invalid')) {
      show(null, new Error('请补全目标单词与扣件方位。')); return;
    }
    try {
      const draft = constructLevel({ word: word.value, slide: Number(slide.value), spread: Number(spread.value), bearings, offsets, center });
      mark('', '手动排布');
      show(draft);
    } catch (e) { show(null, e); }
  }

  function arrange(avoid = null) {
    try {
      const result = buildPreset({ word: word.value, pattern: selected, slide: Number(slide.value), spread: Number(spread.value), variant, avoid });
      load(result.level, result.spread, result.offsets, selected);
    } catch (e) {
      mark('', '保留预览');
      show(null, e);
    }
  }

  word.addEventListener('input', () => {
    word.value = word.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
    slideOptions();
    if (!VALID_WORD.test(word.value)) {
      radial.replaceChildren(); mark('', '保留预览');
      show(null, new Error('单词须以 C 开头，共 2–6 个英文字母。')); return;
    }
    variant = 0;
    arrange();
  });
  slide.addEventListener('change', () => { variant = 0; arrange(); });
  spread.addEventListener('input', () => { el('distance').value = spread.value; rebuild(); });
  const reset = () => { selected = 'radial'; variant = 0; load(stage.game.network ? CAT : stage.game.level); };
  el('reset').addEventListener('click', reset);
  el('arrange').addEventListener('click', () => {
    variant = (variant + 1) % 8;
    arrange(valid);
  });
  el('export').addEventListener('click', () => { if (valid) save(valid); });
  el('generate').addEventListener('click', randomize);
  el('load-network').addEventListener('click', loadCurrentNetwork);
  el('network-tab').addEventListener('click', () => {
    if (mode === 'network') return;
    setMode('network');
    if (networkDraft) showNetwork(networkDraft); else randomize();
  });
  el('classic-tab').addEventListener('click', () => {
    if (mode === 'classic') return;
    setMode('classic'); reset();
  });
  count.addEventListener('input', () => {
    syncNetworkOptions();
    if (count.validity.valid && count.valueAsNumber === networkDraft?.word.length) showNetwork(networkDraft);
    else show(null, new Error(count.validity.valid ? `尚未生成 ${count.value} 字母关卡。` : '字母数量须为 2–8 的整数。'));
  });
  count.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); randomize(); }
  });
  dialog.querySelector('#builder-form').addEventListener('submit', e => {
    e.preventDefault();
    if (!valid) return;
    play(valid);
    dialog.close();
  });
  return () => {
    if (dialog.open) return;
    setMode('network');
    el('load-network').disabled = !stage.game.network;
    if (stage.game.network) loadCurrentNetwork();
    else if (networkDraft) showNetwork(networkDraft);
    else randomize();
    dialog.showModal();
  };
}
