import { W, H, rad } from './levels.js';
import { glyphPaths, ovalPoint } from './glyphs.js';

export const THEMES = {
  classic: { sky: ['#edf2fb', '#c6d8ef', '#d4def5'], tray: ['#fffdf5', '#dfe9f5'], slot: ['#aebfd7', '#edf3fc'],
    ink: '#1d3154', muted: '#435c81', edge: '#fffdf5', line: '#375b8b44', recess: '#3c598c35',
    finish: ['#2e4775', '#172b4b', '#101b32'], foot: '#839bb9',
    tubes: ['#f17037', '#237abe', '#6a55cf', '#d89b20', '#d64e76', '#1e9b89', '#668c28', '#ad4eab'] },
  night: { sky: ['#303648', '#232737', '#343344'], tray: ['#555b6f', '#37394a'], slot: ['#282a38', '#464a5a'],
    ink: '#fff1e4', muted: '#d4dcec', edge: '#777d93', line: '#b6bed748', recess: '#11162488',
    finish: ['#492945', '#302542', '#1d2236'], foot: '#1c2233',
    tubes: ['#ff9a60', '#71bfff', '#aa95ff', '#fbc96c', '#ff82a0', '#52d2bd', '#b4d968', '#f097ed'] },
  jade: { sky: ['#e1ebe1', '#c3d5c7', '#b5cfc1'], tray: ['#eff5e6', '#96b8a4'], slot: ['#92b3a1', '#d6e5d7'],
    ink: '#285244', muted: '#3b6153', edge: '#f5faec', line: '#51776668', recess: '#42685780',
    finish: ['#234e40', '#153a32', '#102b28'], foot: '#709884',
    tubes: ['#60997e', '#9bbd98', '#4e8d72', '#7eac90', '#578e73', '#93b5a0', '#6f9c79', '#78ab89'],
    win: { ink: '#173d31', cream: '#f1f6e4', badge: '#c0d7bf', tile: ['#e3ecde', '#afccb5'], tileFoot: '#608a76',
      button: ['#f7df99', '#d8ae60'], buttonFoot: '#94682e',
      ribbons: ['#709881', '#b8cdad', '#3f806b', '#d6b476'] } },
};

export function blend(hex, to, a) {
  const src = Number.parseInt(hex.slice(1), 16);
  return `rgb(${[16, 8, 0].map(shift => Math.round(((src >> shift) & 255) * (1 - a) + to * a)).join(',')})`;
}
export function grad(c, coords, colors) {
  const g = c.createLinearGradient(...coords);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
export function box(c, x, y, w, h, r, fill, stroke, lw = 2) {
  c.beginPath(); c.roundRect(x, y, w, h, r);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}
export const type = (size, weight) => `${weight} ${size}px Fredoka, ui-rounded, system-ui, sans-serif`;
export function label(c, content, x, y, size, color, weight = 600, align = 'center', maxWidth) {
  c.font = type(size, weight);
  c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color;
  if (maxWidth) c.fillText(content, x, y, maxWidth);
  else c.fillText(content, x, y);
}
export function jadeLabel(c, content, x, y, size) {
  c.save();
  c.shadowColor = '#31544b68'; c.shadowBlur = 5; c.shadowOffsetX = 3; c.shadowOffsetY = 5;
  label(c, content, x, y + 2, size, '#527866', 700);
  c.shadowColor = 'transparent';
  label(c, content, x, y, size, '#f7faee', 700);
  c.restore();
}
export function dot(c, x, y, r, fill) {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill();
}

export function background(c, theme) {
  c.fillStyle = grad(c, [0, 0, 150, H], theme.sky); c.fillRect(0, 0, W, H);
  if (theme === THEMES.jade) {
    const light = c.createRadialGradient(104, 285, 32, 104, 285, 960);
    light.addColorStop(0, '#ffffee6e'); light.addColorStop(1, '#ffffee00');
    c.fillStyle = light; c.fillRect(0, 0, W, H);
    return;
  }
  perforations(c, theme.line, '#f5ffeb42');
}

export function perforations(c, color, shine) {
  for (let y = 26; y <= H - 26; y += 33) {
    const xs = y < 55 || y > H - 55 ? Array.from({ length: 21 }, (_, i) => 30 + i * 33) : [30, W - 30];
    for (const x of xs) { dot(c, x, y + 1.4, 3.9, shine); dot(c, x, y, 3.35, color); }
  }
}

export function enamel(c, w, h, face, edge, { radius = 19, pad = 9, foot = '#112f26', shadow = '#14382b45' } = {}) {
  c.shadowColor = shadow; c.shadowBlur = 12; c.shadowOffsetY = 6;
  box(c, pad, pad + 6, w - 2 * pad, h - 2 * pad - 6, radius, foot);
  c.shadowColor = 'transparent';
  box(c, pad, pad, w - 2 * pad, h - 2 * pad - 7, radius,
    grad(c, [0, pad, 0, h - pad], face), edge, 2);
}

export function letter(c, glyph, color, isRing, extraWidth = 0) {
  c.translate(110, 110); c.lineCap = 'round'; c.lineJoin = 'round';
  const { oval, lines, curves } = glyphPaths(glyph, isRing);
  function shape() {
    c.beginPath();
    if (oval) {
      c.moveTo(...ovalPoint(oval, 0));
      c.ellipse(0, 0, oval.rx, oval.ry, 0, oval.start, oval.start + oval.turn);
      if (oval.closed) c.closePath();
    }
    for (const [first, ...commands] of [...lines, ...curves]) {
      c.moveTo(...first);
      for (const command of commands) {
        if (command.length === 2) c.lineTo(...command);
        else c.bezierCurveTo(...command);
      }
    }
  }
  c.shadowColor = '#253b6545'; c.shadowBlur = 8; c.shadowOffsetX = 3; c.shadowOffsetY = 7;
  shape(); c.strokeStyle = blend(color, 0, .23); c.lineWidth = 23 + extraWidth; c.stroke();
  c.shadowColor = 'transparent';
  c.translate(-1, -2); shape(); c.strokeStyle = color; c.lineWidth = 20 + extraWidth; c.stroke();
  c.translate(-1, -2); shape();
  c.strokeStyle = grad(c, [-40, -86, 47, 83], [blend(color, 255, .48), blend(color, 255, .14), blend(color, 255, .04)]);
  c.lineWidth = 14 + extraWidth; c.stroke();
  c.translate(-1.5, -2.2); shape();
  c.strokeStyle = grad(c, [-40, -86, 27, 83], ['#ffffffa8', '#ffffff15', '#ffffff05']); c.lineWidth = 4; c.stroke();
}

export function metalRod(c, gold = false, length = 96) {
  if (gold) {
    box(c, 0, 3.5, length, 7, 2, grad(c, [0, 3.5, 0, 10.5], ['#73552c', '#ffefb8', '#e3bf78', '#806139']));
    const foot = Math.min(14, length * .65);
    box(c, foot - 5, 1, 6, 12, 3, grad(c, [foot - 4, 1, foot, 13], ['#b28a47', '#fff1bb', '#bd9453', '#795a34']));
  } else {
    box(c, 0, 2, 96, 9, 3, grad(c, [0, 2, 0, 11], ['#3b342d', '#80786e', '#342a23', '#c6b7a1']));
  }
}
export function eye(c, gold = false, extraRadius = 0) {
  c.translate(24, 24); c.rotate(-.24);
  if (gold) {
    c.beginPath(); c.ellipse(0, 0, 18.4 + extraRadius, 9.6, 0, 0, Math.PI * 2);
    c.ellipse(.45, -.25, 14 + extraRadius, 4.7, 0, 0, Math.PI * 2);
    c.fillStyle = grad(c, [-14, -10, 14, 9], ['#aa823c', '#ffefc6', '#e2be73', '#91672c', '#d8b971']);
    c.fill('evenodd');
    return;
  }
  c.shadowColor = '#49332b36'; c.shadowOffsetY = 3; c.shadowBlur = 3;
  c.beginPath(); c.ellipse(0, 2, 17, 12, 0, 0, Math.PI * 2);
  c.fillStyle = grad(c, [-12, -5, 15, 12], ['#fff2c6', '#d0a366', '#f8dda1']); c.fill();
  c.shadowColor = 'transparent';
  c.beginPath(); c.ellipse(0, -4, 16.5, 10, 0, 0, Math.PI * 2); c.fillStyle = '#fff1ce'; c.fill();
  c.beginPath(); c.ellipse(0, -4, 9, 5.4, 0, 0, Math.PI * 2); c.fillStyle = '#68513e'; c.fill();
  c.beginPath(); c.ellipse(-1, -6, 6.7, 1.8, 0, 0, Math.PI * 2); c.fillStyle = '#ad916d'; c.fill();
}

export function coin(c, jade = false) {
  const octagon = (r, y, color, stroke) => {
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = rad(i * 45 + 22.5), x = 27 + r * Math.cos(angle), v = y + r * Math.sin(angle);
      if (i) c.lineTo(x, v); else c.moveTo(x, v);
    }
    c.closePath(); c.fillStyle = color; c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1.6; c.stroke(); }
  };
  if (jade) {
    c.shadowColor = '#32584b6b'; c.shadowBlur = 7; c.shadowOffsetX = 3; c.shadowOffsetY = 4;
    octagon(21, 29, '#648e78'); c.shadowColor = 'transparent';
    octagon(22, 24, grad(c, [9, 3, 43, 47], ['#f5fae7', '#9abd9f', '#6c9c88']), '#e5efda');
    octagon(15, 24, grad(c, [11, 8, 36, 46], ['#82aa94', '#b3d1b6', '#d9e9d1']), '#e5efda');
  } else {
    octagon(24, 29, '#a46822');
    octagon(24, 24, grad(c, [9, 3, 43, 47], ['#fff2a1', '#d9972f', '#ffc95c']), '#e2a738');
    octagon(17, 24, grad(c, [11, 8, 36, 46], ['#b87c21', '#f0bf52', '#ffe190']), '#ffec9a');
  }
}

export function mascot(c) {
  const f = (path, tint) => { c.fillStyle = tint; c.fill(new Path2D(path)); };
  f('M155 245C118 287 36 270 29 219c-6-40 41-51 78-66 3 39 49 45 48 92Z', '#e5682e');
  f('M29 219c-6-40 41-51 78-66 2 15 7 24 15 32l-22 0-5 17-20-3-15 17-16-6Z', '#fff0cd');
  f('M104 225c3-59 51-66 82-38 23 20 34 50 13 73H93Z', '#f38442');
  f('M136 189c-3 43 15 65 30 68 16-12 27-35 21-66Z', '#fff0cd');
  f('M80 135C63 99 74 44 98 16c23 12 44 32 56 64l38 3c16-28 43-45 62-46 14 39 5 93-14 119Z', '#ee7134');
  f('M91 115c-9-27-5-58 7-80 16 12 29 28 37 48Z M205 87c13-17 29-30 43-34 6 23 0 51-10 66Z', '#7c3d39');
  f('M78 109c14-28 46-46 89-46 48 0 84 23 91 60 7 42-27 83-81 87-54 2-96-17-107-49-6-17-2-35 8-52Z',
    grad(c, [95, 73, 201, 217], ['#ffab60', '#ef7539', '#e25a2c']));
  f('M72 146c31-15 56-4 96 22 37-26 65-36 91-25-5 39-35 64-81 67-53 3-95-21-106-64Z', '#fff0d6');
  dot(c, 132, 132, 19, '#fff6df'); dot(c, 206, 133, 19, '#fff6df');
  dot(c, 136, 135, 13, '#422622'); dot(c, 202, 136, 13, '#422622');
  dot(c, 140, 130, 4.3, '#fff'); dot(c, 206, 131, 4.3, '#fff');
  f('M155 165c0-10 28-10 28 0 0 5-9 12-14 12-5 0-14-7-14-12Z', '#4c2728');
  f('M151 178c11 4 21 4 36-1-2 16-30 20-36 1Z', '#813f3e');
  f('M76 249c3-14 26-20 38-12 9 6 11 21 6 27H78Z M180 264c-6-8-3-21 7-27 13-8 32-1 34 14l-2 13Z', '#ffdfa8');
}
