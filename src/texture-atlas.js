export const SHEET_SIZE = 1024, ATLAS_LIMIT = 480_000;
export const ATLAS_SLOTS = [
  ...Array.from({ length: 8 }, (_, i) => [`tube${i}`, `TUBE ${i + 1}`, ['#f17037', '#237abe', '#6a55cf', '#d89b20', '#d64e76', '#1e9b89', '#668c28', '#ad4eab'][i]]),
  ['rod', 'CONNECTOR ROD', '#63594c'], ['eye', 'SLEEVE', '#f1cf91'],
  ['tray', 'TRAY FACE', '#e9edf4'], ['slot', 'SLOT LINING', '#adbed9'],
  ...Array.from({ length: 4 }, () => ['', 'RESERVED', '']),
].map(([id, label, color], i) => ({ id, label, color, col: i % 4, row: Math.floor(i / 4) }));

export const isAtlasData = data => typeof data === 'string' && data.length <= ATLAS_LIMIT &&
  /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data);
export const createCanvas = (width, height = width) => Object.assign(document.createElement('canvas'), { width, height });
const cell = (s, size) => [s.col * size / 4, s.row * size / 4];
const patch = (s, size) => [...cell(s, size).map((v, i) => v + (i ? 50 : 40) * size / SHEET_SIZE), 176 * size / SHEET_SIZE];
const keyed = (d, i) => d[i] >= 238 && d[i + 1] <= 25 && d[i + 2] >= 238;
const empty = (d, i) => d[i + 3] < 250 || keyed(d, i);

export function makeAtlas(sprites = null, size = SHEET_SIZE, { guide = true, keyColor = guide } = {}) {
  const c = createCanvas(size), g = c.getContext('2d');
  const k = size / SHEET_SIZE;
  for (const s of ATLAS_SLOTS) {
    const [cx, cy] = cell(s, size), [x, y, dim] = patch(s, size);
    if (guide) {
      g.fillStyle = '#173c46';
      g.fillRect(cx, cy, size / 4, 34 * k);
      g.fillStyle = '#f5f3df';
      g.font = `700 ${16 * k}px system-ui`;
      g.fillText(`R${s.row + 1}C${s.col + 1}  ${s.label}`, cx + 12 * k, cy + 22 * k);
      if (keyColor) {
        g.fillStyle = '#ff00ff';
        g.fillRect(cx, cy + 34 * k, size / 4, size / 4 - 34 * k);
      }
    }
    if (!s.id) continue;
    if (sprites) {
      g.drawImage(sprites[s.id].canvas, x, y, dim, dim);
    } else {
      g.fillStyle = s.color;
      g.fillRect(x, y, dim, dim);
    }
  }
  return c;
}

export function sliceAtlas(image) {
  const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
  if (w !== h || w < 512 || w > 2048) throw new Error('请选择 512–2048 像素的正方形 PNG 或 WebP 图集，不能直接导入整张游戏截图。');
  const size = Math.min(w, SHEET_SIZE), c = createCanvas(size), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0, size, size);
  const result = {};
  for (const s of ATLAS_SLOTS) {
    const [rawX, rawY, rawDim] = patch(s, size);
    const inset = Math.round(4 * size / SHEET_SIZE), dim = Math.round(rawDim) - 2 * inset;
    const bitmap = g.getImageData(Math.round(rawX) + inset, Math.round(rawY) + inset, dim, dim);
    const d = bitmap.data, rgb = [0, 0, 0];
    let count = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (empty(d, i)) continue;
      count++;
      for (let k = 0; k < 3; k++) rgb[k] += d[i + k];
    }
    const ratio = count / (dim * dim), label = `R${s.row + 1}C${s.col + 1} ${s.label}`;
    if (!s.id) {
      if (ratio > .018) throw new Error(`${label} 须留空，填透明或纯品红。`);
      continue;
    }
    if (ratio < .995) throw new Error(`${label} 的材质不完整，请填满样块内部并保持原位。`);
    const color = '#' + rgb.map(v => Math.round(v / count).toString(16).padStart(2, '0')).join('');
    for (let i = 0; i < d.length; i += 4) {
      if (!empty(d, i)) continue;
      for (let k = 0; k < 3; k++) d[i + k] = Math.round(rgb[k] / count);
      d[i + 3] = 255;
    }
    const raw = createCanvas(dim), surface = createCanvas(128);
    raw.getContext('2d').putImageData(bitmap, 0, 0);
    surface.getContext('2d').drawImage(raw, 0, 0, 128, 128);
    result[s.id] = { canvas: surface, color, url: surface.toDataURL('image/png') };
  }
  return result;
}

export function encodeAtlas(sprites) {
  for (const [size, quality] of [[768, .93], [640, .86], [512, .77]]) {
    const data = makeAtlas(sprites, size, { guide: false }).toDataURL('image/webp', quality);
    if (isAtlasData(data)) return data;
  }
  throw new Error('贴图太复杂，精简纹理后再试。');
}

export async function readAtlasImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return sliceAtlas(img);
}

const directions = {
  enamel: '主题：海盐搪瓷玩具。第 1、2 行是八种明快的搪瓷色。第三行的杆为枪灰钢，套筒为拉丝黄铜，托盘面和槽内衬为浅色搪瓷。',
  jade: '主题：青玉鎏金。第 1、2 行使用从浅豆青到深翡翠的八种青玉，保留层叠的乳白矿物云纹、细微晶点和深浅过渡；不要均匀颗粒或浓重的大理石条纹。第 3 行从左到右为暖金杆、微暖的黄金扣套、浅青白玉托盘面、略深的青玉槽内衬。只画底色和内部纹理，勿绘制高光或阴影，程序会用环境反射表现抛光表面。',
  reference: '图 1 是 UV 定位模板，只用于格位。图 2 是风格参考，只提取物件材质、纹理和色彩。不要复制原图字形、连接方式、布局、分数、按钮、场景光影或背景。按图 2 的材质质感为下列格位配色；相近字母色也保留少量深浅差异。',
};
export const atlasPrompt = direction => `重绘图 1 的 3D 字母机械益智游戏材质图集。${directions[direction]}

只画材质样块，不画物体、字母、孔、槽、按钮、背景、文字、阴影、反光热点或游戏截图。背景不进入图集。

输出一张 1024 × 1024 的正方形 PNG。保留 4 列 × 4 行布局：每格 256 × 256；每个 176 × 176 的样块从格内左 40、上 50 像素开始。不要移位、换格或跨格。用不透明的色彩或连续纹理填满每个样块；样块外保持真实透明或纯品红 #FF00FF，去掉模板文字和线条。样块内不要使用纯品红，也不要画假透明棋盘格。

第 1、2 行：八块颜色彼此可区分的字母材质，按行对应色位 1–8。第 3 行：从左到右是杆、套筒、字槽托盘面、槽内衬。第 4 行四格必须留空。

材质会贴到程序保留的真实 3D 字母、杆和套筒上。数字与文案始终由程序绘制。`;
