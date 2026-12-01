import { mountStage } from './stage.js';
import { migrate, resolvedLevel } from './settings.js';
import { Sfx } from './audio.js';
import { readAtlasImage } from './texture-atlas.js';

const data = JSON.parse(document.getElementById('play-data').textContent);
const S = { ...migrate(data.settings), playable: true, handShow: false, manualHand: false,
  hideCursor: false, endCardHand: false, export3dHand: false, handImage: '', endCard: true };
const dayTheme = S.theme === 'jade' ? 'jade' : 'classic';
const sfx = new Sfx(), canvas = document.getElementById('stage'), cta = document.getElementById('play-cta');
const install = () => window.__h5Install?.();
const stage = mountStage(canvas, S, resolvedLevel(S), {
  resume: () => sfx.resume(S),
  event: (name, t, options) => sfx.play(name, S, options),
  action: name => {
    if (name === 'cta') install();
    if (name === 'theme') { S.theme = S.theme === 'night' ? dayTheme : 'night'; stage.settings(S); }
    if (name === 'settings') stage.reset();
  },
  update: (game, frame) => { cta.hidden = !frame.endReady; },
});
cta.addEventListener('click', install);
cta.setAttribute('aria-label', S.h5CtaText.trim() || 'Next level');
if (S.bgImage) stage.painter.prepareImage('background', S.bgImage).then(img => { stage.painter.images.background = img; }).catch(() => {});
const materials = S.atlasActive && S.atlasData
  ? readAtlasImage(S.atlasData).then(sprites => stage.painter.setTextures(sprites)).catch(() => {}) : Promise.resolve();
let started = false;
const start = () => { if (S.h5AutoPlay && !started) { started = true; materials.then(() => stage.run()); } };
window.addEventListener('h5-viewable', start, { once: true });
if (window.__h5Viewable) start();
window.__letterRing = { stage, get settings() { return S; } };
