import { W, H, jet, rad } from './levels.js';
import { slot, slotStep } from './game.js';
import { THEMES, background, letter, metalRod, eye, coin, box, label, jadeLabel, grad, dot, enamel } from './art.js';
import { ROD_LENGTH } from './mesh-geometry.js';
import { jadeBore, JADE_TUBE_RADIUS, sleeveWeld, TUBE_RADIUS } from './joints.js';
import { segments } from './glyphs.js';
import { segmentDist, transform } from './level-layout.js';
import { MeshStage } from './mesh-stage.js';
import { CTA, END_READY_MS, drawFinish } from './finish.js';
import { JADE_GOLD, jadeSeal, loadJade, stoneFace } from './jade.js';
import medallionUrl from './assets/enamel-medallion.png';
import fontUrl from './assets/fredoka-latin.woff2';

export const RIPPLE_MS = 350;
const MOON = [524, 81, 80, 80], GEAR = [610, 81, 80, 80];
const tone = { A: 1, E: 3, K: 2, T: 2 };
const colorIndex = (p, level) => p.i ? (level.id === 'cat' || level.id === 'cake' ? tone[p.letter] : p.i) : 0;
export const inside = (x, y, [l, t, w, h]) => x >= l && x <= l + w && y >= t && y <= t + h;

function paintSurface(c, patch, x, y, w, h, mix = 1) {
  if (!patch) return;
  c.save();
  c.globalCompositeOperation = 'source-atop';
  c.globalAlpha = mix;
  c.drawImage(patch.canvas, x, y, w, h);
  c.restore();
}

function raisedIcon(c, jade, theme, fill) {
  if (jade) {
    c.shadowColor = '#3154427a'; c.shadowBlur = 6; c.shadowOffsetX = 3; c.shadowOffsetY = 5;
    c.fillStyle = grad(c, [16, 20, 64, 65], ['#fffff4', '#cfddcb', '#ecf2dd']);
  } else c.fillStyle = theme.ink;
  c.fill(fill);
}

function fitJadeTube({ pieces, level }) {
  const outlines = pieces.map(p => transform(segments(p.letter, p.ring), [p.x, p.y], p.ring ? level.angle : 0));
  let room = JADE_TUBE_RADIUS;
  // Older handmade levels may have less room between strokes than the campaign.
  for (let i = 0; i < outlines.length; i++) for (let j = i + 1; j < outlines.length; j++) {
    for (const a of outlines[i]) for (const b of outlines[j]) room = Math.min(room, segmentDist(a, b) / 2 - .45);
  }
  return Math.max(TUBE_RADIUS, Math.floor(room * 10 + .0001) / 10);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.meshStage = new MeshStage();
    this.cache = new Map();
    this.images = {};
    this.revision = 0;
    this.atlasRevision = 0;
    this.jadeTubes = new WeakMap();
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
  }
  setTextures(sprites) {
    this.atlas = sprites;
    this.atlasRevision++;
    this.meshStage.setTextures(sprites);
  }
  colorFor(p, level, S) {
    const i = colorIndex(p, level);
    return (S.atlasActive && this.atlas?.[`tube${i}`]?.color) || THEMES[S.theme].tubes[i];
  }
  paintMark(canvas) {
    const [w, h] = [canvas.width, canvas.height], c = canvas.getContext('2d');
    const ring = this.sprite('brand_c', 220, 220, g => letter(g, 'C', '#f17037', true), 110, 110,
      { kind: 'letter', glyph: 'C', ring: true, color: '#f17037' });
    const collar = this.sprite('brand_sleeve', 48, 48, g => eye(g), 24, 24, { kind: 'eye' });
    c.clearRect(0, 0, w, h);
    c.save();
    c.translate(w * .46, h * .5); c.rotate(-.53);
    c.drawImage(ring.c, -h * .51, -h * .51, h * 1.02, h * 1.02);
    c.translate(h * .32, h * .13); c.rotate(-1.18);
    c.drawImage(collar.c, -h * .105, -h * .105, h * .21, h * .21);
    c.restore();
  }
  async load() {
    const image = new Image();
    image.src = medallionUrl;
    const font = new FontFace('Fredoka', `url(${fontUrl})`, { weight: '500 700' });
    await Promise.allSettled([
      font.load().then(face => document.fonts.add(face)),
      loadJade().then(sprites => {
        this.jade = sprites;
        this.meshStage.setBuiltins(sprites);
      }),
      image.decode().then(() => {
        const w = image.naturalWidth, h = image.naturalHeight;
        this.medallion = this.sprite('end_medallion', w, h, c => c.drawImage(image, 0, 0), w * .483, h * .397);
      }),
    ]);
  }
  sprite(key, w, h, draw, ax = w / 2, ay = h / 2, native) {
    const cached = this.cache.get(key);
    if (cached) return cached;
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = c.getContext('2d');
    if (!native || !this.meshStage.sprite(ctx, native, w, h, ax, ay)) draw(ctx);
    if (this.cache.size >= 180) this.cache.delete(this.cache.keys().next().value);
    const result = { c, w, h, ax, ay, native };
    this.cache.set(key, result);
    return result;
  }
  async prepareImage(kind, url) {
    const id = `${kind}_${++this.revision}`;
    if (!url) return null;
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('图片无法解码');
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(k * img.naturalWidth)), h = Math.max(1, Math.round(k * img.naturalHeight));
    return { id, image: this.sprite(id, w, h, c => c.drawImage(img, 0, 0, w, h)) };
  }
  action(x, y, frame) {
    if (frame?.end) return frame.endReady && inside(x, y, CTA) ? 'cta' : null;
    if (inside(x, y, MOON)) return 'theme';
    if (inside(x, y, GEAR)) return 'settings';
    return null;
  }
  activeAtlas(S) {
    return (S.atlasActive && this.atlas) || (S.theme === 'jade' && this.jade) || null;
  }
  compose(game, t, S, hand, hints = true) {
    const theme = THEMES[S.theme], { pieces, level } = game;
    const jade = theme === THEMES.jade, custom = S.atlasActive && this.atlas;
    if (jade && !this.jadeTubes.has(level)) this.jadeTubes.set(level, fitJadeTube(game));
    const tubeRadius = jade ? this.jadeTubes.get(level) : TUBE_RADIUS;
    const surfaces = this.activeAtlas(S);
    const variant = custom ? `_atlas_${this.atlasRevision}` : '';
    const colors = pieces.map(p => this.colorFor(p, level, S));
    const items = [], assets = {};
    const put = (id, asset, a, x, y, sx = 1, sy = sx, angle = 0, z = 0, op = 1, joint) => {
      if (!a) return;
      items.push({ id, asset, a, x, y, sx, sy, rot: rad(angle), z, op, joint });
      assets[asset] = a;
    };
    const d = (name, w, h, x, y, z, draw, { scale = 1, opacity = 1, angle = 0, variant = '' } = {}) => {
      if (opacity <= 0) return;
      const tail = [...variant].reduce((h, ch) => Math.imul(h ^ ch.codePointAt(0), 16777619), 2166136261) >>> 0;
      const key = `${name}_${S.theme}${variant ? `_${tail.toString(36)}` : ''}`;
      put(name, key, this.sprite(key, w, h, draw), x, y, scale, scale, angle, z, opacity);
    };
    const coinId = jade ? 'coin_jade' : 'coin';
    const coinAsset = this.sprite(coinId, 54, 54, c => coin(c, jade));
    d('background', W, H, W / 2, H / 2, 0, c => background(c, theme));
    if (this.images.background) {
      const { id, image } = this.images.background;
      put('background_image', id, image, W / 2 + S.bgX, H / 2 + S.bgY,
        W / image.w * S.bgScaleX / 100, H / image.h * S.bgScaleY / 100, 0, 1);
    }
    const light = S.theme !== 'night';
    d('hud_rail', 660, 86, 360, 122, 8, c => {
      c.fillStyle = jade ? '#f3f7e3ad' : theme.line;
      c.fillRect(172, 19, 2, 48); c.fillRect(477, 19, 2, 48);
    });
    put('hud_coin', coinId, coinAsset, 59, 122, .96, .96, 0, 9);
    const score = (level.number - 1) * 20 + (game.wonAt == null ? 0 : 20);
    const hudText = (c, text, x, y, size) => jade ? jadeLabel(c, text, x, y, size) : label(c, text, x, y, size, theme.ink, 700);
    d(`text_score_${score}`, 88, 58, 126, 122, 9, c => hudText(c, score, 44, 29, 43));
    d(`text_level_${level.number}`, 300, 64, 354, 122, 9,
      c => hudText(c, `LEVEL ${String(level.number).padStart(2, '0')}`, 150, 32, 46));
    d('button_moon', 80, 80, 564, 121, 9, c => {
      if (light) {
        c.beginPath(); c.moveTo(47, 20); c.bezierCurveTo(24, 12, 13, 44, 29, 57);
        c.bezierCurveTo(43, 67, 58, 58, 61, 46); c.bezierCurveTo(38, 53, 35, 33, 47, 20);
        raisedIcon(c, jade, theme);
      } else {
        dot(c, 40, 40, 12, theme.ink);
        for (let i = 0; i < 8; i++) { const [x, y] = jet(i * 45, 20); dot(c, 40 + x, 40 + y, 2.7, theme.ink); }
      }
    });
    d('button_gear', 80, 80, 650, 121, 9, c => {
      c.beginPath();
      for (let i = 0; i < 32; i++) {
        const [x, y] = jet(i * 11.25, i % 4 < 2 ? 24 : 18);
        if (!i) c.moveTo(40 + x, 40 + y); else c.lineTo(40 + x, 40 + y);
      }
      c.closePath(); c.roundRect(31, 31, 18, 18, 9);
      raisedIcon(c, jade, theme, 'evenodd');
    });
    const step = slotStep(pieces.length), tw = pieces.length * step + 45, sw = step - 9;
    d(`hud_tray_${pieces.length}`, tw, 148, 360, 253, 6, c => {
      enamel(c, tw, 148, theme.tray, theme.edge, { foot: theme.foot, pad: 11, ...(jade ? { radius: 23, shadow: '#264e3a70' } : {}) });
      if (jade && !custom) { stoneFace(c, surfaces?.tray, 14, 14, tw - 28, 118, 19, .69, '#f8ffeebd'); return; }
      if (!surfaces) return;
      c.save(); c.beginPath(); c.roundRect(13, 13, tw - 26, 119, 16); c.clip();
      c.globalAlpha = .88; c.drawImage(surfaces.tray.canvas, 13, 13, tw - 26, 119); c.restore();
    }, { variant });
    for (const p of pieces) {
      d(`slot_${p.i}`, sw, 100, slot(p.i, pieces.length)[0], 253, 7, c => {
        box(c, 1, 1, sw - 2, 98, 13, theme.recess);
        box(c, 3, 4, sw - 6, 93, 11, grad(c, [0, 0, 0, 100], theme.slot), theme.line, 1.5);
        if (jade && !custom) { stoneFace(c, surfaces?.slot, 5, 6, sw - 10, 89, 9, .6, '#e1ecd7c4'); return; }
        if (!surfaces) return;
        c.save(); c.beginPath(); c.roundRect(4, 5, sw - 8, 90, 10); c.clip();
        c.globalAlpha = .9; c.drawImage(surfaces.slot.canvas, 4, 5, sw - 8, 90); c.restore();
      }, { variant: `${sw}${variant}` });
    }
    const jointFinish = jade ? `_jade_${Math.round(tubeRadius * 10)}` : '';
    const rKey = `metal_rod${jointFinish}${variant}`, eKey = `metal_eye${jointFinish}${variant}`;
    const loopSize = jade ? 54 : 48;
    const loop = this.sprite(eKey, loopSize, loopSize, c => {
      if (jade) c.translate(3, 3);
      c.save(); c.translate(0, 24); c.scale(1, jade ? .84 : .52); c.translate(0, -24);
      eye(c, jade, tubeRadius - TUBE_RADIUS); c.restore();
      paintSurface(c, custom?.eye, 6, 15, 36, 22, .7);
    }, loopSize / 2, loopSize / 2, { kind: 'eye', ...(jade ? { finish: 'gold', color: JADE_GOLD.eye, tubeRadius } : {}),
      ...(custom ? { texture: custom.eye.url } : {}) });
    for (const j of game.connections(t)) {
      if (!j.visible) continue;
      const [x, y] = j.anchor, [ex, ey] = j.eye;
      const weld = sleeveWeld(j.anchor, j.eye, j.axis, j.scale, jade ? jadeBore(tubeRadius) : undefined);
      // Each jade rod keeps a fixed-size collar, even across short and long link spans.
      const length = jade ? Math.max(1, Math.round(weld.length / Math.max(.0001, j.scale) * 16) / 16) : ROD_LENGTH;
      const rodKey = jade ? `${rKey}_${Math.round(length * 16)}` : rKey;
      const rod = this.sprite(rodKey, Math.ceil(length) + 8, 20, c => {
        c.save(); c.translate(4, 3); metalRod(c, jade, length); c.restore();
        paintSurface(c, custom?.rod, 4, 4, length, 12, .8);
      }, 4, 10, { kind: 'rod', ...(jade ? { finish: 'gold', color: JADE_GOLD.rod, length } : {}),
        ...(custom ? { texture: custom.rod.url } : {}) });
      const joint = { owner: j.owner, target: j.target, ownerGlyph: pieces[j.owner].letter,
        targetGlyph: pieces[j.target].letter, kind: j.kind };
      put(`link_rod_${j.i}`, rodKey, rod, x, y, weld.length / length, j.scale, weld.heading, 15, 1, joint);
      put(`link_eye_${j.i}`, eKey, loop, ex, ey, j.scale, j.scale, j.axis - 90, 23, 1, joint);
    }
    for (const p of pieces) {
      const pose = game.pose(p, t);
      const index = colorIndex(p, level);
      const key = `letter_${p.letter.toLowerCase()}_${index}_${S.theme}_${p.ring ? 'ring' : 'tube'}${jade ? `_${Math.round(tubeRadius * 10)}` : ''}${variant}`;
      const patch = surfaces?.[`tube${index}`];
      const spec = { kind: 'letter', glyph: p.letter, ring: p.ring, color: colors[p.i],
        ...(jade ? { finish: 'jade', tubeRadius } : {}), ...(patch ? { texture: patch.url } : {}) };
      const model = this.sprite(key, 220, 220, c => {
        c.save(); letter(c, p.letter, spec.color, spec.ring, 2 * (tubeRadius - TUBE_RADIUS)); c.restore();
        paintSurface(c, patch, 10, 10, 200, 200, .58);
      }, 110, 110, spec);
      if (jade) {
        const shadowKey = `shadow_${key}`;
        const shade = this.sprite(shadowKey, 270, 270, c => {
          c.globalAlpha = .67; c.filter = 'blur(12px)'; c.drawImage(model.c, 27, 28);
          c.globalAlpha = .56; c.filter = 'blur(6px)'; c.drawImage(model.c, 19, 16);
          c.globalAlpha = 1; c.filter = 'none'; c.globalCompositeOperation = 'source-in';
          c.fillStyle = '#365b46'; c.fillRect(0, 0, 270, 270);
        });
        put(`shadow_glyph_${p.i}`, shadowKey, shade, pose.x + 13 * pose.scale, pose.y + 21 * pose.scale,
          pose.scale, pose.scale, pose.rot, 12, .45);
      }
      put(`letter_${p.i}_${p.letter}`, key, model, pose.x, pose.y, pose.scale, pose.scale, pose.rot, 20 + p.i * .15);
    }
    if (hints && S.tutorial && level.tutorial && game.wonAt == null && pieces.some(p => p.phase === 'linked')) {
      const pull = game.directPending();
      d('hint_plate', 558, 146, 360, 1211, 30, c => {
        enamel(c, 558, 146, theme.tray, theme.edge, { radius: 23, pad: 9, foot: theme.foot });
        if (jade) stoneFace(c, surfaces?.tray, 11, 11, 536, 115, 20, .48, '#edf5e6a0');
        c.fillStyle = theme.line; c.fillRect(144, 28, 2, 80);
      }, { variant });
      d(`hint_icon_${pull ? 'pull' : 'turn'}`, 112, 112, 160, 1205, 31, c => {
        label(c, pull ? 'T' : 'C', 43, 54, 72, theme.ink, 700);
        c.strokeStyle = theme.ink; c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
        if (pull) { c.moveTo(83, 70); c.lineTo(83, 45); c.moveTo(74, 54); c.lineTo(83, 45); c.lineTo(92, 54); }
        else { c.arc(85, 55, 12, -.55, 4.25); c.lineTo(79, 34); c.moveTo(79, 44); c.lineTo(69, 47); }
        c.stroke();
      });
      d(`hint_text_${pull ? 'pull' : 'turn'}`, 358, 105, 415, 1206, 31, c => {
        label(c, pull ? 'Slide T up' : 'Turn the C ring', 6, 34, 41, theme.ink, 700, 'left');
        label(c, pull ? 'Let go to release' : 'Line up the opening', 6, 75, 28, theme.muted, 500, 'left');
      });
    }
    const elapsed = t - (game.wonAt ?? Infinity) - S.endDelay;
    const end = S.endCard && elapsed >= 0, reduced = this.motion.matches;
    if (end) {
      const medallionId = jade ? 'end_medallion_jade' : 'end_medallion';
      const medallion = jade ? this.sprite(medallionId, 440, 440, c => jadeSeal(c, this.jade?.tray)) : this.medallion;
      const ringId = jade ? 'end_ring_gold_jade' : 'end_ring_gold';
      const ringColor = jade ? '#e8c37a' : '#efb93e';
      const ring = this.sprite(ringId, 226, 226, c => {
        if (!this.meshStage.sprite(c, { kind: 'stamp', ring: true, color: ringColor, ...(jade ? { finish: 'gold' } : {}) }, 226, 226, 113, 113)) {
          c.translate(3, 3); letter(c, 'C', ringColor, true);
        }
      });
      drawFinish({ elapsed, reduced, theme, level, settings: S, plate: d, coin: coinAsset, medallion, ring, put, colors,
        ids: { coin: coinId, seal: medallionId, ring: ringId } });
    }
    const pointer = this.images.hand?.image;
    const handVisible = !!(hand && pointer && (!end || S.endCardHand));
    if (handVisible) {
      const s = W * S.handSize * (hand.down && S.pressEnabled ? 1 - S.pressDepth : 1) / pointer.w;
      put('hand', this.images.hand.id, { ...pointer, ax: pointer.w * S.handAnchorX, ay: pointer.h * S.handAnchorY },
        hand.x, hand.y, S.handFlip ? -s : s, s, S.handRotation, 500);
    }
    const pulse = game.pulse;
    if (S.tapRipple && pulse && t - pulse.t < RIPPLE_MS) {
      const a = this.sprite('fx_ripple', 150, 150, c => {
        c.beginPath(); c.arc(75, 75, 57, 0, Math.PI * 2); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke();
      });
      const u = (t - pulse.t) / RIPPLE_MS;
      put('fx_ripple', 'fx_ripple', a, pulse.x, pulse.y, .25 + u, .25 + u, 0, 32, 1 - u);
    }
    items.sort((a, b) => a.z - b.z);
    return { items, assets, handVisible, end, endReady: end && (reduced || elapsed >= END_READY_MS) };
  }
  draw(frame, c = this.ctx) {
    const models = frame.items.filter(it => it.a.native);
    let native = false, tried = false;
    for (const { a, x, y, sx, sy, op, rot } of frame.items) {
      if (a.native && !tried) {
        native = this.meshStage.draw(c, models);
        tried = true;
      }
      if (a.native && native) continue;
      c.save(); c.globalAlpha = op; c.translate(x, y); c.rotate(rot); c.scale(sx, sy); c.drawImage(a.c, -a.ax, -a.ay); c.restore();
    }
  }
}
