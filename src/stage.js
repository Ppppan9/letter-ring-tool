import { Game } from './game.js';
import { W, H, R, jet } from './levels.js';
import { END_SETTLED_MS } from './finish.js';
import { Renderer, RIPPLE_MS } from './scene.js';

const until = (fn, active) => new Promise(resolve => {
  const tick = now => {
    if (!active()) resolve(false);
    else if (fn(now)) resolve(true);
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const wait = (ms, active) => {
  const end = performance.now() + ms;
  return until(t => t >= end, active);
};
const rand = (a, b) => Math.min(a, b) + Math.random() * Math.abs(a - b);

export function mountStage(canvas, S, level, callbacks = {}) {
  const painter = new Renderer(canvas);
  let game, frame, auto = false, turn = 0, manual = null, demo = null, down = null, hover = null, focus = 1;
  let signature = '', dirty = true, wasAnimated = false;
  let lastPointer, lastBackground, lastHand, lastAtlas;
  function invalidate() { dirty = true; }
  painter.motion.addEventListener('change', invalidate);
  painter.meshStage.canvas.addEventListener('webglcontextlost', invalidate);
  painter.meshStage.canvas.addEventListener('webglcontextrestored', invalidate);
  const api = {
    canvas, painter,
    get game() { return game; },
    get frame() { return frame; },
    get auto() { return auto; },
    settings(next) { S = next; game.settings = S; invalidate(); },
    reset(next = game.level) {
      api.stop();
      manual = null; demo = null; down = null; focus = 1; signature = '';
      game = new Game(next, S, (name, t, options) => callbacks.event?.(name, t, options));
      invalidate();
    },
    stop() {
      turn++;
      if (!auto) return;
      auto = false;
      game.automated = false;
      game.release(performance.now(), true);
      if (game.wonAt == null) demo = null;
      invalidate();
      callbacks.auto?.(false);
    },
    async run() {
      if (auto || game.wonAt != null || game.drag) return false;
      const token = ++turn;
      const active = () => token === turn;
      auto = true;
      game.automated = true;
      invalidate();
      callbacks.auto?.(true);
      try {
        const rate = () => S.autoSpeed;
        const max = game.level.links.length + 1;
        for (let i = 0; i < max && active(); i++) {
          const path = game.gesture(rand(-S.jitter, S.jitter));
          if (!path) break;
          const from = demo ? [demo.x, demo.y] : [Math.min(660, path(0)[0] + 130), Math.min(1480, path(0)[1] + 150)];
          const to = path(0), duration = rand(S.moveMin, S.moveMax) / rate();
          let start = performance.now();
          if (!await until(t => {
            const u = Math.min(1, (t - start) / duration), k = u * u * (3 - 2 * u);
            demo = { x: from[0] + (to[0] - from[0]) * k, y: from[1] + (to[1] - from[1]) * k };
            return u >= 1;
          }, active)) return false;
          const pause = Math.random() < S.thinkChance ? rand(0, S.thinkMax) : 0;
          if (!await wait((rand(S.delayMin, S.delayMax) + pause) / rate(), active)) return false;
          start = performance.now();
          if (!begin(...to, start)) return false;
          const dragFor = Math.max(60, 430 / rate());
          if (!await until(t => {
            const u = Math.min(1, (t - start) / dragFor);
            const [x, y] = path(u);
            game.move(x, y);
            demo = { x, y, down: true };
            return u >= 1;
          }, active)) return false;
          if (!game.release(performance.now())) return false;
          demo.down = false;
          if (!await wait(Math.min(260, S.flightMs * .8) / rate(), active)) return false;
        }
        if (!await until(() => game.wonAt != null || game.pieces.every(p => p.phase !== 'flying'), active)) return false;
        return game.wonAt != null;
      } finally {
        if (active()) api.stop();
      }
    },
  };
  function begin(x, y, t) {
    if (!game.begin(x, y, t)) return false;
    game.pulse = { x, y, t };
    return true;
  }
  const coords = e => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
  };
  canvas.addEventListener('pointermove', e => {
    hover = coords(e);
    manual = { x: hover[0], y: hover[1], down: down?.id === e.pointerId };
    if (!auto && down?.id === e.pointerId && !down.action) game.move(...hover);
  });
  canvas.addEventListener('pointerleave', () => { if (!down) { manual = null; hover = null; } });
  canvas.addEventListener('pointerdown', e => {
    if (down || auto || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const xy = coords(e), action = painter.action(...xy, frame);
    callbacks.resume?.();
    if (!action && (!begin(...xy, performance.now()) || frame?.end)) return;
    if (e.pointerType !== 'touch') canvas.focus({ preventScroll: true });
    down = { id: e.pointerId, action };
    manual = { x: xy[0], y: xy[1], down: true };
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  const release = (e, cancel) => {
    if (down?.id !== e.pointerId) return;
    const xy = coords(e);
    if (down.action) {
      if (!cancel && painter.action(...xy, frame) === down.action) callbacks.action?.(down.action);
    } else {
      if (!cancel) game.move(...xy);
      game.release(performance.now(), cancel);
    }
    down = null;
    manual = e.pointerType === 'mouse' && !cancel ? { x: xy[0], y: xy[1] } : null;
    invalidate();
  };
  canvas.addEventListener('pointerup', e => release(e, false));
  canvas.addEventListener('pointercancel', e => release(e, true));
  canvas.addEventListener('lostpointercapture', e => release(e, true));
  canvas.addEventListener('keydown', e => {
    if (auto || game.drag) return;
    if (frame?.end && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (frame.endReady) callbacks.action?.('cta');
      return;
    }
    if (/^[1-8]$/.test(e.key) && game.pieces[Number(e.key) - 1]?.phase === 'linked') {
      focus = Number(e.key) - 1;
      canvas.setAttribute('aria-label', `字母解环，已选择 ${game.pieces[focus].letter}`);
      return;
    }
    if (e.key === 'Escape') { game.release(performance.now(), true); return; }
    const delta = { ArrowLeft: [-115, 0], ArrowRight: [115, 0], ArrowUp: [0, -115], ArrowDown: [0, 115] }[e.key];
    const p = game.pieces[focus];
    if (!delta || !p || p.phase !== 'linked') return;
    e.preventDefault();
    callbacks.resume?.();
    const now = performance.now();
    if (p.ring) {
      const a = game.angle + 180, dir = delta[0] || delta[1];
      const point = theta => jet(theta, R).map((v, i) => v + game.level.center[i]);
      if (begin(...point(a), now)) game.move(...point(a + Math.sign(dir) * 18));
    } else if (begin(p.x, p.y, now)) game.move(p.x + delta[0], p.y + delta[1]);
    game.release(now);
    invalidate();
    if (p.phase !== 'linked') focus = game.pieces.find(q => q.phase === 'linked')?.i ?? 0;
  });
  function render(t) {
    game.tick(t);
    const pointer = S.playable ? null : (auto || game.wonAt != null) && S.handShow && demo ? demo : S.manualHand ? manual : null;
    const finishAt = S.endCard && game.wonAt != null ? game.wonAt + S.endDelay : Infinity;
    const finishing = t >= finishAt && (!frame?.end || (!painter.motion.matches && t < finishAt + END_SETTLED_MS));
    const rippling = S.tapRipple && game.pulse && t < game.pulse.t + RIPPLE_MS;
    const animated = auto || game.isMoving(t) || finishing || !!rippling;
    const { background, hand } = painter.images;
    if (dirty || animated || wasAnimated || pointer !== lastPointer || background !== lastBackground ||
      hand !== lastHand || painter.atlasRevision !== lastAtlas) {
      dirty = false;
      lastPointer = pointer; lastBackground = background; lastHand = hand; lastAtlas = painter.atlasRevision;
      frame = painter.compose(game, t, S, pointer);
      painter.draw(frame);
      const status = `${game.level.id}:${game.pieces.map(p => p.phase[0]).join('')}:${game.wonAt}:${frame.end}:${frame.endReady}:${auto}:${S.theme}:${S.atlasActive}:${painter.atlasRevision}`;
      if (signature !== status) {
        signature = status;
        callbacks.update?.(game, frame, auto);
      }
    } else if (callbacks.captureVideo?.()) {
      // Canvas video capture needs fresh paints even during a still shot.
      painter.draw(frame);
    }
    wasAnimated = animated;
    const hide = S.hideCursor && frame.handVisible;
    canvas.classList.toggle('hide-pointer', hide);
    canvas.classList.toggle('stage-action', !hide && !!(hover && painter.action(...hover, frame)));
    callbacks.frame?.(t, frame);
    requestAnimationFrame(render);
  }
  api.reset(level);
  painter.load().then(() => requestAnimationFrame(render));
  return api;
}
