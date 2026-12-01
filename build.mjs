import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = file => fs.readFile(path.join(root, file), 'utf8');
const safe = source => source.replace(/<\/script/gi, '<\\/script');
const icons = ['circle', 'square', 'play', 'rotate-ccw', 'shuffle', 'moon', 'camera', 'download', 'upload', 'image-plus',
  'x', 'package', 'box', 'smartphone', 'chevron-down', 'chevrons-up', 'chevrons-down', 'maximize', 'minimize', 'link-2', 'scan-line', 'settings-2',
  'layers', 'search', 'move-up', 'move-left', 'volume-2', 'hand', 'film', 'flag', 'palette', 'gamepad-2',
  'grid-3x3', 'wrench', 'chevron-right', 'copy', 'gem'];
const glyphs = Object.fromEntries(await Promise.all(icons.map(async key => [key,
  (await read(`node_modules/lucide/icons/${key}.svg`)).replace('<svg', '<svg aria-hidden="true" focusable="false"')])));
const licenseFiles = ['THIRD_PARTY_LICENSES.txt', 'node_modules/three/LICENSE',
  'node_modules/lucide/LICENSE', 'node_modules/@comfyorg/fbx-exporter-three/LICENSE', 'src/assets/OFL-Fredoka.txt'];
const license = '<!--\n' + (await Promise.all(licenseFiles.map(read))).join('\n\n').replace(/-->/g, '-- >') + '\n-->';
const opts = { absWorkingDir: root, bundle: true, format: 'iife', write: false, minify: true, target: 'es2022',
  legalComments: 'inline', loader: { '.jsx': 'text', '.md': 'text', '.py': 'text', '.png': 'dataurl', '.jpg': 'dataurl', '.woff2': 'dataurl' } };
const playable = await build({ ...opts, entryPoints: ['src/playable.js'] });
const studio = await build({ ...opts, entryPoints: ['src/main.js'], define: {
  __ICONS__: JSON.stringify(glyphs), __PLAY_BUNDLE__: JSON.stringify(safe(
    '/*!\n' + await read('node_modules/three/LICENSE') + '\n\n' + await read('src/assets/OFL-Fredoka.txt') + '\n*/\n' + playable.outputFiles[0].text)),
} });
const [template, css] = await Promise.all([read('src/workbench.html'), read('src/styles.css')]);
const html = template.replace('<!doctype html>', `<!doctype html>\n${license}`)
  .replace('/*__CSS__*/', () => css).replace('/*__BUNDLE__*/', () => safe(studio.outputFiles[0].text));
await fs.writeFile(path.join(root, 'index.html'), html);
console.log(`字母解环 · ${(Buffer.byteLength(html) / 1048576).toFixed(2)} MB · 离线 index.html`);
