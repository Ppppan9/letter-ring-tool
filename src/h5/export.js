import { CHANNELS } from '../settings.js';
import { CTA } from '../finish.js';
import { W, H } from '../levels.js';
import { makeZip } from './zip.js';

const safe = s => JSON.stringify(s).replace(/</g, '\\u003c');
const mraid = format => format === 'applovin' || format === 'unity';
const limits = { applovin: 5e6, facebook: 2e6, google: 5e6, mintegral: 5e6, moloco: 5e6, tiktok: 5e6, unity: 5e6 };
const channels = {
  applovin: 'if(u && window.mraid?.open){ window.mraid.open(u); return; }',
  unity: 'if(u && window.mraid?.open){ window.mraid.open(u); return; }',
  facebook: 'if(window.FbPlayableAd?.onCTAClick){ window.FbPlayableAd.onCTAClick(); return; }',
  moloco: 'if(window.FbPlayableAd?.onCTAClick){ window.FbPlayableAd.onCTAClick(); return; }',
  google: 'if(window.ExitApi?.exit){ window.ExitApi.exit(); return; }',
  mintegral: 'if(typeof window.install==="function"){ window.install(); return; } if(typeof window.gameEnd==="function"){ window.gameEnd(); return; }',
  tiktok: 'if(typeof window.openAppStore==="function"){ window.openAppStore(); return; }',
  generic: '',
};
const css = `html,body{margin:0;width:100%;height:100%;background:#1e2737;overflow:hidden}
body{box-sizing:border-box;display:grid;place-items:center;height:100dvh;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
main{position:relative;width:min(calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right)),calc((100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom)) * .45));aspect-ratio:9/20}
canvas{width:100%;height:100%;display:block;touch-action:none}canvas.stage-action{cursor:pointer}
button{position:absolute;left:${CTA[0] * 100 / W}%;top:${CTA[1] * 100 / H}%;width:${CTA[2] * 100 / W}%;height:${CTA[3] * 100 / H}%;border:0;background:transparent;cursor:pointer}
button:focus-visible,canvas:focus-visible{outline:2px solid #fff;outline-offset:-3px}`;

function store(value) {
  if (!value.trim()) return '';
  try { const url = new URL(value); if (url.protocol === 'https:' && !url.username && !url.password) return url.href; } catch {}
  throw new Error('CTA 落地页需要有效的 HTTPS URL。');
}
export function buildPlayable(settings, format, bundle) {
  const url = store(settings.h5StoreUrl);
  const S = { ...settings, handShow: false, manualHand: false, hideCursor: false,
    handImage: '', endCard: true, endCardHand: false, export3dHand: false };
  if (S.level !== 'custom') S.custom = null;
  if (!S.atlasActive) S.atlasData = '';
  if (!url && format === 'generic') S.h5CtaText = 'Play again';
  const view = `window.__h5Install=function(){const u=${safe(url)};try{${channels[format]}}catch(e){}if(u)window.open(u,'_blank','noopener');else window.__letterRing?.stage.reset();};
const visible=()=>{if(window.__h5Viewable)return;window.__h5Viewable=true;window.dispatchEvent(new Event('h5-viewable'));};
${mraid(format) ? `const m=window.mraid;const ready=()=>{m?.addEventListener?.('viewableChange',v=>{if(v)visible();});if(!m?.isViewable||m.isViewable())visible();};if(m?.getState?.()==='loading')m.addEventListener('ready',ready);else ready();` : 'visible();'}`;
  const sdk = format === 'applovin' ? '<script src="mraid.js"></script>' : '';
  const size = format === 'google' ? '<meta name="ad.size" content="width=720,height=1600">' : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="ad.orientation" content="portrait">${size}<title>Letter Ring</title><style>${css}</style>${sdk}</head><body><main><canvas id="stage" width="720" height="1600" tabindex="0" aria-label="Letter Ring puzzle"></canvas><button id="play-cta" hidden></button></main><script type="application/json" id="play-data">${safe({ settings: S })}</script><script>${view}</script><script>${bundle}</script></body></html>`;
}
export async function h5Package(settings, bundle) {
  const formats = settings.h5Format === 'all' ? Object.keys(CHANNELS) : [settings.h5Format];
  const files = [];
  const encoder = new TextEncoder();
  for (const key of formats) {
    const html = buildPlayable(settings, key, bundle), data = encoder.encode(html);
    if (data.length > (limits[key] ?? Infinity)) {
      throw new Error(`${CHANNELS[key]} 的本地体积预算已超，请缩小背景图片或停用材质贴图再导出。`);
    }
    files.push({ name: `${key}/index.html`, data });
  }
  files.push({ name: 'README_H5.md', data: encoder.encode(`# 字母解环 · H5 试玩\n\n${formats.map(f => `- ${CHANNELS[f]}: \`${f}/index.html\``).join('\n')}\n\n默认手动试玩，无手指图或工作台。Generic 双击即可离线试玩；未配置落地页时 CTA 重开。渠道入口包含 SDK 回调适配，交付前仍需按目标渠道当前要求逐一验收；本地模拟不代表投放审核通过。`) });
  return makeZip(files);
}
