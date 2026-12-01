import { grad, THEMES } from './art.js';
import { createCanvas } from './texture-atlas.js';
import albedo from './assets/jadeite-albedo.jpg';

export const JADE_GOLD = { rod: '#dfbc72', eye: '#e3bf78' };
const size = 240;
const rgb = color => color.slice(1).match(/../g).map(n => parseInt(n, 16));
const clamp = n => Math.min(1, Math.max(0, n));

export async function loadJade() {
  const image = new Image();
  image.src = albedo;
  await image.decode();
  const sample = createCanvas(size).getContext('2d');
  sample.drawImage(image, 0, 0, size, size);
  const source = sample.getImageData(0, 0, size, size).data;
  sample.filter = 'blur(5px)';
  sample.drawImage(image, 0, 0, size, size);
  const smooth = sample.getImageData(0, 0, size, size).data;
  const stone = (color, index, strength) => {
    const canvas = createCanvas(size), c = canvas.getContext('2d'), bitmap = c.createImageData(size, size);
    const base = rgb(color);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const sx = index % 2 ? size - 1 - x : x, sy = index & 2 ? size - 1 - y : y;
      const p = (index & 4 ? sx * size + sy : sy * size + sx) * 4;
      const broad = smooth[p + 1], grain = source[p + 1];
      // Suspend milky patches in the green body instead of tinting every pixel with the same streaks.
      const flecks = clamp((grain - broad - 2) / 30) * clamp((broad - 149) / 87);
      const milk = clamp((grain - 155) / 96) ** 2 * .45 + clamp((broad - 158) / 92) ** 1.6 * .37 + flecks * .23;
      const green = (broad - 165) * .19 + (grain - broad) * .4;
      for (let k = 0; k < 3; k++) {
        const light = [237, 246, 227][k];
        bitmap.data[i + k] = base[k] + ((light - base[k]) * milk + green) * strength;
      }
      bitmap.data[i + 3] = 255;
    }
    c.putImageData(bitmap, 0, 0);
    return { canvas, color, url: canvas.toDataURL('image/png') };
  };
  const metal = color => {
    const canvas = createCanvas(32), c = canvas.getContext('2d');
    c.fillStyle = color; c.fillRect(0, 0, 32, 32);
    return { canvas, color };
  };
  return Object.fromEntries([
    ...THEMES.jade.tubes.map((color, i) => [`tube${i}`, stone(color, i, 1.95)]),
    ['tray', stone('#c0d7c1', 6, 1.03)], ['slot', stone('#a9c1ae', 3, .9)],
    ...Object.entries(JADE_GOLD).map(([key, color]) => [key, metal(color)]),
  ]);
}

export function stoneFace(c, patch, x, y, w, h, r, alpha, rim) {
  if (!patch) return;
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, r); c.clip();
  const side = Math.max(w, h);
  c.globalAlpha = alpha;
  c.drawImage(patch.canvas, x - (side - w) / 2, y - (side - h) / 2, side, side);
  c.restore();
  if (rim) {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    c.strokeStyle = rim; c.lineWidth = 1.6; c.stroke();
  }
}

export function jadeSeal(c, surface) {
  const rim = (radius, fill, edge) => {
    c.beginPath(); c.arc(220, 220, radius, 0, Math.PI * 2);
    c.fillStyle = fill; c.fill(); c.strokeStyle = edge; c.lineWidth = 3; c.stroke();
  };
  c.shadowColor = '#061d18b0'; c.shadowBlur = 23; c.shadowOffsetY = 20;
  rim(165, '#977441', '#b58f54');
  c.shadowColor = 'transparent';
  rim(160, grad(c, [80, 58, 360, 352], ['#fdf0bf', '#b88e4d', '#f5d889', '#927242']), '#e1bc72');
  rim(144, grad(c, [90, 85, 350, 335], ['#dae8d1', '#a7c4a6', '#5e9178']), '#dceacf');
  stoneFace(c, surface, 78, 78, 284, 284, 142, .54, '#f0f4d88a');
  rim(116, '#29664e45', '#627f6380');
}
