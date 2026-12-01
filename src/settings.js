import { CAT, CAKE, CAMPAIGN, W, H, campaignLevel, checkLevel, generated } from './levels.js';
import { END_TITLE } from './finish.js';
import { isAtlasData } from './texture-atlas.js';

export const APP = 'letter-ring-tool', VERSION = 1;
const STORAGE = `${APP}.settings.v${VERSION}`;
export const CHANNELS = { applovin: 'AppLovin', facebook: 'Meta', google: 'Google Ads', mintegral: 'Mintegral',
  moloco: 'Moloco', tiktok: 'TikTok / Pangle', unity: 'Unity Ads', generic: 'Generic' };
const n = (key, label, value, min, max, step = 1) => ({ key, label, value, min, max, step, type: 'number' });
const b = (key, label, value) => ({ key, label, value, type: 'checkbox' });
const t = (key, label, value, max = 64) => ({ key, label, value, max, type: 'text' });
const s = (key, label, value, options) => ({ key, label, value, type: 'select', options: options.map(x => Array.isArray(x) ? x : [x, String(x)]) });
const a = (key, label, icon) => ({ key, label, icon, type: 'command' });
const fps = [24, 25, 30, 60];
export const GROUPS = [
  ['关卡 / 玩法', true, [
    s('level', '当前关卡', 'cat', [['cat', '02 · CAT（参考）'], ['cake', '03 · CAKE（参考）'],
      ...CAMPAIGN.map(p => [p.id, `${String(p.number).padStart(2, '0')} · ${p.name}`]), ['generated', '经典 C 环种子局'], ['custom', '自定义关卡']]),
    n('seed', '关卡种子', 2719, 1, 99999999), n('flightMs', '飞入时间 (ms)', 550, 100, 1200, 10), b('tutorial', 'CAT 操作提示', true),
    a('levelOut', '导出关卡', 'download'), a('levelIn', '导入关卡', 'upload'),
  ]],
  ['舞台 / 背景', false, [
    s('theme', '游戏主题', 'classic', [['classic', '冰瓷工坊'], ['night', '夜班工坊'], ['jade', '青玉鎏金（玉石）']]),
    s('consoleTheme', '控制台主题', 'enamel', [['enamel', '珐琅工作台'], ['graphite', '石墨装配台']]),
    a('bgIn', '导入背景图片', 'image-plus'), a('bgClear', '移除背景图片', 'x'),
    n('bgX', '背景 X (px)', 0, -W, W), n('bgY', '背景 Y (px)', 0, -H, H),
    n('bgScaleX', '缩放 X (%)', 100, 10, 300), n('bgScaleY', '缩放 Y (%)', 100, 10, 300),
    a('bgFit', '重置背景构图', 'rotate-ccw'),
  ]],
  ['音效', false, [b('sfxMute', '静音', false), n('sfxVolume', '总音量', .7, 0, 1.5, .01)]],
  ['手指 / 自动通关', false, [
    n('autoSpeed', '速度倍率', 1, .25, 6, .05), n('moveMin', '最短移动 (ms)', 400, 50, 3000, 10),
    n('moveMax', '最长移动 (ms)', 720, 50, 3000, 10), n('delayMin', '最短间隔 (ms)', 150, 0, 4000, 10),
    n('delayMax', '最长间隔 (ms)', 350, 0, 4000, 10), n('thinkChance', '思考停顿概率', .12, 0, 1, .01),
    n('thinkMax', '最长思考 (ms)', 700, 0, 4000, 50), n('jitter', '落点抖动 (px)', 6, 0, 30),
    b('handShow', '自动手指', true), b('manualHand', '手动跟随手指', false), b('hideCursor', '手指可见时隐藏指针', true),
    n('handSize', '手指宽度比例', .42, .1, .9, .01), n('handAnchorX', '指尖锚点 X', .22039473684210525, 0, 1, .005),
    n('handAnchorY', '指尖锚点 Y', .03667763157894737, 0, 1, .005), n('handRotation', '旋转 (°)', 6, -180, 180),
    b('handFlip', '水平镜像', false), a('handIn', '替换手指 PNG', 'image-plus'), a('handClear', '恢复默认手指', 'rotate-ccw'),
    b('pressEnabled', '按压缩放', true), n('pressDepth', '按压幅度', .08, 0, .3, .01), b('tapRipple', '点击波纹', false),
  ]],
  ['录制', false, [
    s('recFps', '录制帧率', 30, fps), s('recFormat', '格式', 'auto', [['auto', '自动 · 优先 MP4'], ['mp4', 'MP4'], ['webm', 'WebM']]),
    n('recBitrate', '码率 (Mbps)', 8, 1, 30, .5), b('autoRec', '自动通关同时录制', false),
    b('autoStop', '通关后自动下载', true), n('tailSec', '结尾保留 (秒)', 2.5, 0, 15, .1),
  ]],
  ['导出 AE 工程', false, [
    a('_aeToggle', '开始记录时间轴', 'circle'), a('_aeExport', '导出 AE ZIP', 'package'),
    b('aeWithRec', '录像时同步记录并导出', true), s('aeFps', '合成帧率', 30, fps),
    s('aeSize', '合成尺寸', 'canvas', [['canvas', '同画布'], '720x1280', '1080x1920']),
    s('aeSampling', '关键帧', 'reduce', [['reduce', '精简'], ['bake', '逐帧烘焙']]),
    s('aeNames', '图层命名', 'zh', [['zh', '中文'], ['en', 'English']]),
    s('aeAudio', '音频', 'both', [['both', '混音 + 逐事件'], ['mixed', '混音'], ['events', '逐事件'], ['none', '不导出']]),
    b('aeSaveAep', '构建时提示另存 AEP', true),
  ]],
  ['导出 3D 动画（UE5 / C4D / Blender）', false, [
    a('_export3d', '导出 GLB / FBX / Blender', 'box'), s('export3dFps', '动画帧率', 30, fps), b('export3dHand', '包含手指', true),
  ]],
  ['H5 试玩广告', false, [
    a('_exportH5', '导出 H5 ZIP', 'smartphone'), s('h5Format', '渠道', 'all', [['all', '全部 8 个渠道'], ...Object.entries(CHANNELS)]),
    t('h5CtaText', 'CTA 文案', 'Play now'), t('h5StoreUrl', '应用商店 / 落地页 URL', '', 2048),
    b('h5AutoPlay', '打开试玩后自动演示', false),
  ]],
  ['结束页 (End Card)', false, [
    b('endCard', '显示结束页', true), b('endCardHand', '结束页显示手指', false),
    n('endDelay', '结束页延迟 (ms)', 260, 0, 5000, 10), t('endTitle', '标题', END_TITLE),
  ]],
];
const FIELDS = GROUPS.flatMap(x => x[2]).filter(x => x.type !== 'command');
export const DEFAULTS = { ...Object.fromEntries(FIELDS.map(f => [f.key, f.value])), custom: null, bgImage: '', handImage: '',
  atlasData: '', atlasActive: false };
const image = (v, re) => typeof v === 'string' && v.length <= 3_000_000 && re.test(v) ? v : '';

export const documentSettings = settings => ({ app: APP, version: VERSION, settings });
export function migrate(input = {}) {
  const out = { ...DEFAULTS };
  for (const f of FIELDS) {
    const v = input[f.key];
    if (f.type === 'number' && typeof v === 'number' && Number.isFinite(v)) out[f.key] = Math.min(f.max, Math.max(f.min, v));
    if (f.type === 'text' && typeof v === 'string') out[f.key] = v.slice(0, f.max);
    if (f.type === 'checkbox' && typeof v === 'boolean') out[f.key] = v;
    if (f.type === 'select' && f.options.some(([x]) => x === v)) out[f.key] = v;
  }
  if (input.custom != null) out.custom = checkLevel(input.custom);
  if (out.level === 'custom' && !out.custom) out.level = 'cat';
  if (out.endTitle === 'Well done!') out.endTitle = END_TITLE;
  out.seed = Math.round(out.seed);
  out.bgImage = image(input.bgImage, /^data:image\/(?:png|jpeg|webp);base64,/i);
  out.handImage = image(input.handImage, /^data:image\/png;base64,/i);
  out.atlasData = isAtlasData(input.atlasData) ? input.atlasData : '';
  out.atlasActive = !!out.atlasData && input.atlasActive !== false;
  return out;
}
export function importSettings(raw) {
  if (raw?.app !== APP || ![0, VERSION].includes(raw.version) ||
      !raw.settings || typeof raw.settings !== 'object' || Array.isArray(raw.settings)) {
    throw new Error('不是受支持的字母解环设置文件。');
  }
  const input = raw.version === 0 ? { ...raw.settings, bgX: raw.settings.bgOffsetX ?? raw.settings.bgX,
    bgY: raw.settings.bgOffsetY ?? raw.settings.bgY } : raw.settings;
  const out = migrate(input);
  for (const key of ['bgImage', 'handImage', 'atlasData']) if (input[key] && !out[key]) throw new Error('设置内的图片类型或大小不受支持。');
  return out;
}
export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE));
    try { return importSettings(raw); } catch (error) {
      if (!raw?.settings?.custom) throw error;
      return importSettings({ ...raw, settings: { ...raw.settings, custom: null } });
    }
  } catch { return { ...DEFAULTS }; }
}
export function saveSettings(settings) {
  try { localStorage.setItem(STORAGE, JSON.stringify(documentSettings(settings))); return true; } catch { return false; }
}
export const resolvedLevel = S => S.level === 'cake' ? CAKE : S.level === 'generated' ? generated(S.seed) :
  S.level === 'custom' && S.custom ? S.custom : campaignLevel(S.level) ?? CAT;
