import { W, H } from './levels.js';
import { blend, box, enamel, grad, label, perforations, type } from './art.js';

export const CTA = [74, 1284, 572, 124];
export const END_READY_MS = 960;
export const END_SETTLED_MS = 1110;
export const END_TITLE = 'Word unlocked';
const INK = '#12372e', CREAM = '#fff1d4';
const ramp = (t, start, length) => Math.min(1, Math.max(0, (t - start) / length));
const ease = x => 1 - (1 - x) ** 3;
const pressIn = x => ease(x) + Math.sin(Math.PI * x) * (1 - x) * .21;

function headline(c, value, color) {
  const words = value.split(/\s+/);
  let lines = [value];
  let size = 88;
  c.font = type(size, 700);
  if (c.measureText(value).width > 620 && value.length > 16) {
    let score = Infinity;
    const chars = [...value];
    const options = words.length > 1 ? words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]) :
      chars.slice(1).map((_, i) => [chars.slice(0, i + 1).join(''), chars.slice(i + 1).join('')]);
    for (const candidate of options) {
      const widths = candidate.map(line => c.measureText(line).width);
      const width = Math.max(...widths) + Math.abs(widths[0] - widths[1]) * .08;
      if (width < score) { score = width; lines = candidate; }
    }
    size = 64;
  }
  c.font = type(size, 700);
  const width = Math.max(...lines.map(line => c.measureText(line).width), 1);
  size = Math.min(size, Math.floor(size * 620 / width));
  lines.forEach((line, i) => label(c, line, 320, 81 + (i - (lines.length - 1) / 2) * (size + 2), size, color, 700));
}

function ribbon(c, color) {
  c.shadowColor = '#071a2255'; c.shadowBlur = 5; c.shadowOffsetY = 5;
  c.fillStyle = grad(c, [0, 0, 180, 48], [blend(color, 255, .15), color, blend(color, 0, .24)]);
  c.beginPath(); c.moveTo(9, 12); c.lineTo(175, 12); c.lineTo(193, 62);
  c.lineTo(9, 62); c.lineTo(27, 37); c.closePath(); c.fill();
  c.shadowColor = 'transparent'; c.strokeStyle = '#fff9da65'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(14, 14); c.lineTo(173, 14); c.stroke();
}

export function drawFinish({ elapsed, reduced, theme, level, settings, plate, coin, medallion, ring, put, colors, ids }) {
  const t = reduced ? END_SETTLED_MS : elapsed;
  const show = (a, b) => ease(ramp(t, a, b));
  const win = theme.win, ink = win?.ink ?? INK, cream = win?.cream ?? CREAM;
  plate('end_card', W, H, W / 2, H / 2, 65, c => {
    c.fillStyle = grad(c, [92, 0, 550, H], theme.finish); c.fillRect(0, 0, W, H);
    perforations(c, '#091e2282', '#b5dfcb23');
  }, { opacity: show(0, 240) });

  const title = settings.endTitle.trim() || END_TITLE;
  const titleIn = show(65, 325);
  plate('end_title', 640, 162, 360, 208 + 20 * (1 - titleIn), 72, c => headline(c, title, cream),
    { opacity: titleIn, variant: title });
  const code = `LEVEL ${String(level.number).padStart(2, '0')}`;
  plate('end_level', 242, 54, 360, 324, 73, c => {
    box(c, 2, 2, 238, 50, 20, win?.badge ?? '#ebdfbc');
    label(c, code, 121, 27, 31, ink, 700);
  }, { opacity: show(120, 250), variant: code });

  const sealIn = pressIn(ramp(t, 115, 470)), sealScale = .75 + .25 * sealIn;
  const sealY = 570 - 48 * (1 - sealIn), sealAngle = -9 * (1 - sealIn);
  for (const [i, [x, y, a, color]] of [[215, 487, 26, '#d9783b'], [513, 499, 160, '#477cc3'],
    [218, 647, -25, '#68b699'], [507, 650, 206, '#d5bb7e']].entries()) {
    const fan = pressIn(ramp(t, 245 + i * 24, 410));
    plate(`end_ribbon_${i}`, 200, 74, 360 + (x - 360) * fan, sealY + (y - 570) * fan, 73,
      c => ribbon(c, win?.ribbons[i] ?? color), { opacity: show(245 + i * 24, 185), scale: .45 + fan * .55, angle: a + 30 * (1 - fan) });
  }
  if (medallion) {
    const s = 607 / medallion.w * sealScale;
    put('end_medallion', ids.seal, medallion, 360, sealY, s, s, sealAngle, 74, show(115, 320));
  }
  const stamp = ramp(t, 165, 540), energy = pressIn(stamp);
  const ringScale = 1.18 + .38 * energy;
  put('end_ring', ids.ring, ring, 368, 568 - 37 * (1 - energy), ringScale, ringScale, -108 * (1 - ease(stamp)),
    75, show(165, 320));

  const letters = [...level.word];
  const width = Math.min(152, Math.floor(576 / letters.length));
  letters.forEach((glyph, i) => {
    const delay = 360 + i * Math.min(58, 300 / Math.max(1, letters.length - 1));
    const u = pressIn(ramp(t, delay, 340)), x = 360 + (i - (letters.length - 1) / 2) * width;
    const y = 993 + 74 * (1 - u);
    const accent = colors[i];
    plate(`end_tile_${i}`, width, 140, x, y, 76, c => {
      enamel(c, width, 140, win?.tile ?? ['#fffae1', '#e8d4a9'], win?.cream ?? '#fff9de',
        { pad: 5, radius: 20, foot: win?.tileFoot ?? '#958361', shadow: '#010e19a0' });
      box(c, 12, 112, width - 24, 10, 4, accent);
    }, { opacity: show(delay, 185), scale: .82 + .18 * u, variant: `${width}:${accent}` });
    plate(`end_glyph_${i}`, width, 98, x, y - 4, 77, c => label(c, glyph, width / 2, 49, Math.min(73, width * .64), ink, 700),
      { opacity: show(delay, 185), scale: .82 + .18 * u, variant: `${width}:${glyph}` });
  });

  const reward = pressIn(ramp(t, 625, 360));
  const coinScale = .89 + .47 * reward;
  put('end_coin', ids.coin, coin, 300, 1162 - 22 * (1 - reward), coinScale, coinScale, -36 * (1 - reward), 77, show(625, 250));
  plate('end_reward', 124, 76, 393, 1162 - 22 * (1 - reward), 77, c => label(c, '+20', 61, 38, 55, cream, 700),
    { opacity: show(625, 250), scale: .94 + reward * .06 });

  const [cx, cy, cw, ch] = CTA, button = (settings.playable ? settings.h5CtaText : 'Next level').trim() || 'Next level';
  const buttonIn = show(660, 330);
  const by = cy + ch / 2 + 38 * (1 - buttonIn);
  plate('end_button', cw, ch, cx + cw / 2, by, 78, c => {
    enamel(c, cw, ch, win?.button ?? ['#ffe67c', '#efb831'], '#ffea9d',
      { pad: 5, radius: 24, foot: win?.buttonFoot ?? '#b77317', shadow: '#071819a8' });
    box(c, cw - 83, 25, 62, 62, 22, '#173c2e19');
    c.strokeStyle = ink; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(cw - 59, 45); c.lineTo(cw - 46, 56); c.lineTo(cw - 59, 67); c.stroke();
  }, { opacity: buttonIn });
  plate('end_cta_label', 438, 76, cx + 54 + 219, by - 5, 79, c => {
    c.font = type(48, 700);
    const size = Math.min(48, Math.floor(446 * 48 / Math.max(1, c.measureText(button).width)));
    label(c, button, 219, 38, Math.max(16, size), ink, 700, 'center', 430);
  }, { opacity: buttonIn, variant: button });
}
