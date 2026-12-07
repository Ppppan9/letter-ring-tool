import { W, R, jet, degrees, wrap } from './board.js';
import { GAP, LOCK_TWIST, NETWORK_FORMAT, add, sub, times, rotate, clamp, jointsFor, linearMotion, rimMotion } from './joints.js';

const ease = t => 1 - (1 - t) ** 3;
const lerp = (a, b, t) => a + (b - a) * t;
const bearing = (x, y, cx, cy) => degrees(Math.atan2(y - cy, x - cx));
const REBOUND_MS = 180;
export const slotStep = n => Math.min(90, Math.floor((W - 100) / n));
export const slot = (i, n) => [W / 2 + (i - (n - 1) / 2) * slotStep(n), 253];

export class Game {
  constructor(level, settings, onEvent = () => {}) {
    this.level = level;
    this.settings = settings;
    this.onEvent = onEvent;
    this.network = level.format === NETWORK_FORMAT;
    this.angle = level.angle ?? 0;
    this.pieces = Array.from(level.word, (letter, i) => {
      const [x, y] = this.network ? level.pieces[i] : i ? [level.links[i - 1].x, level.links[i - 1].y] : level.center;
      return { i, letter, x, y, ring: !this.network && !i, phase: 'linked' };
    });
    this.joints = jointsFor(level);
    if (this.network) this.incoming = new Map(this.joints.map(j => [j.target, j]));
    this.drag = null;
    this.wonAt = null;
  }

  hit(x, y) {
    if (this.network) {
      let closest = null, best = Infinity;
      for (const p of this.pieces) {
        const dx = x - p.x, dy = y - p.y;
        const d = dx ** 2 + dy ** 2;
        if (p.phase === 'linked' && Math.abs(dx) < 69 && Math.abs(dy) < 98 && d < best) {
          closest = p.i;
          best = d;
        }
      }
      return closest;
    }
    const ring = this.pieces[0];
    if (ring.phase === 'linked') {
      const distance = Math.hypot(x - ring.x, y - ring.y);
      if (Math.abs(distance - R) < 27 && Math.abs(wrap(bearing(x, y, ring.x, ring.y) - this.angle)) > 24) return 0;
    }
    return this.pieces.find(p => p.i && p.phase === 'linked' && Math.abs(x - p.x) < 66 && Math.abs(y - p.y) < 96)?.i ??
      (ring.phase === 'linked' && Math.hypot(x - ring.x, y - ring.y) < 96 ? 0 : null);
  }

  begin(x, y, t) {
    const i = this.hit(x, y);
    if (i == null || this.drag || this.wonAt != null) return false;
    const [cx, cy] = this.level.center ?? this.level.pieces[i];
    this.drag = { i, x0: x, y0: y, x, y, t, initial: this.angle, last: bearing(x, y, cx, cy), turn: 0 };
    this.rebound = null;
    this.onEvent('click', t);
    return true;
  }

  move(x, y) {
    const g = this.drag;
    if (!g) return;
    g.x = x; g.y = y;
    if (!this.pieces[g.i].ring) return;
    const [cx, cy] = this.level.center;
    if (Math.hypot(x - cx, y - cy) < 24) return;
    const a = bearing(x, y, cx, cy);
    g.turn += wrap(a - g.last);
    g.last = a;
    const angle = g.initial + g.turn;
    this.angle = this.directPending() ? this.level.angle + clamp(angle - this.level.angle, -LOCK_TWIST, LOCK_TWIST) : angle;
  }

  displacement(i, t) {
    const g = this.drag ?? this.rebound;
    if (!g || g.i !== i) return [0, 0];
    const f = g === this.drag ? 1 : Math.max(0, 1 - (t - g.end) / REBOUND_MS) ** 2;
    return times([g.x - g.x0, g.y - g.y0], f);
  }

  offset(t) {
    const g = this.drag ?? this.rebound;
    if (!g?.i) return [0, 0];
    const p = this.pieces[g.i], pose = this.stationary(p, t);
    return [pose.x - p.x, pose.y - p.y];
  }

  stationary(p, t, displacement = this.displacement(p.i, t)) {
    if (this.network) {
      const joint = this.incoming.get(p.i);
      const [dx, dy] = joint && this.canPull(joint) ? linearMotion(joint, displacement).offset : [0, 0];
      return { x: p.x + dx, y: p.y + dy, scale: 1, rot: 0 };
    }
    if (!p.i) return { x: p.x, y: p.y, scale: 1, rot: this.angle };
    const joint = this.joints[p.i - 1];
    if (joint.kind === 'slide') {
      const rot = this.angle - this.level.angle;
      const eye = add([this.pieces[0].x, this.pieces[0].y], rotate(joint.eye, this.angle));
      const offset = linearMotion(joint, rotate(displacement, -rot)).offset;
      const [x, y] = add(eye, rotate(sub(offset, joint.seat), rot));
      return { x, y, scale: 1, rot };
    }
    const m = rimMotion(joint, this.level.center, displacement);
    return { x: m.center[0], y: m.center[1], scale: 1, rot: m.rot };
  }

  connections(t) {
    return this.joints.map(j => {
      const owner = this.pieces[j.owner], p = this.pose(owner, t);
      const at = local => add([p.x, p.y], times(rotate(local, p.rot), p.scale));
      return { ...j, anchor: at(j.root), eye: at(j.eye), axis: j.eyeAxis + p.rot,
        scale: p.scale, visible: owner.phase !== 'slotted',
        attached: owner.phase === 'linked' && this.pieces[j.target].phase === 'linked' };
    });
  }

  release(t, cancelled = false) {
    const g = this.drag;
    if (!g) return false;
    const p = this.pieces[g.i], start = this.pose(p, t);
    const displacement = this.displacement(g.i, t);
    this.drag = null;
    if (cancelled) {
      if (p.ring) this.angle = g.initial;
      return false;
    }
    if (this.network) {
      const joint = this.incoming.get(p.i);
      if (!joint || !this.canPull(joint) || !linearMotion(joint, displacement).exits) {
        this.rebound = { ...g, end: t };
        return false;
      }
      this.fly(p.i, t, start);
      for (const root of this.pieces) {
        if (!this.incoming.has(root.i) && root.phase === 'linked' && !this.hasAttachedChildren(root.i)) {
          this.fly(root.i, t + 125 / this.speed(), this.pose(root, t));
        }
      }
      return true;
    }
    const direct = this.directPending();
    let freed = false;
    if (g.i) {
      const j = this.joints[g.i - 1];
      const exits = j.kind === 'slide' ? linearMotion(j, rotate(displacement, -start.rot)).exits :
        !direct && Math.hypot(...displacement) >= 10 &&
          Math.abs(wrap(rimMotion(j, this.level.center, displacement).bearing - this.angle)) <= GAP;
      if (exits) {
        this.fly(g.i, t, start);
        freed = true;
      } else this.rebound = { ...g, end: t };
    } else if (Math.abs(g.turn) >= 8 && !direct) {
      this.joints.forEach(j => {
        const p = this.pieces[j.i];
        if (j.kind === 'rim' && p.phase === 'linked' && Math.abs(wrap(j.bearing - this.angle)) <= GAP) {
          this.fly(p.i, t, this.pose(p, t));
          freed = true;
        }
      });
    }
    if (freed && this.pieces.slice(1).every(p => p.phase !== 'linked')) this.fly(0, t + 125 / this.speed(), this.pose(this.pieces[0], t));
    return freed;
  }

  speed() { return this.automated ? Math.max(.25, this.settings.autoSpeed || 1) : 1; }
  hasAttachedChildren(i) { return this.joints.some(j => j.owner === i && this.pieces[j.target].phase === 'linked'); }
  canPull(j) { return this.pieces[j.target].phase === 'linked' && !this.hasAttachedChildren(j.target); }
  directPending() { return this.joints.some(j => j.kind === 'slide' && this.pieces[j.target].phase === 'linked'); }
  fly(i, t, start) {
    const p = this.pieces[i];
    p.phase = 'flying';
    const duration = (this.settings.flightMs || 550) / this.speed();
    p.flight = { ...start, t, duration };
    this.onEvent('pick', t, { index: i });
  }

  tick(t) {
    const end = p => p.flight.t + p.flight.duration;
    const arrivals = this.pieces.filter(p => p.phase === 'flying' && t >= end(p)).sort((a, b) => end(a) - end(b));
    for (const p of arrivals) {
      p.phase = 'slotted';
      this.onEvent('land', end(p), { index: p.i });
    }
    if (this.wonAt == null && this.pieces.every(p => p.phase === 'slotted')) {
      this.wonAt = t;
      this.onEvent('win', t);
    }
  }

  isMoving(t) {
    return !!(this.drag || (this.rebound && t < this.rebound.end + REBOUND_MS)) ||
      this.pieces.some(p => p.phase === 'flying');
  }

  pose(p, t) {
    const [sx, sy] = slot(p.i, this.pieces.length);
    const scale = .43 * (slotStep(this.pieces.length) / 90);
    const rotation = p.ring && p.flight ? p.flight.rot + wrap(-3 - p.flight.rot) : 0;
    if (p.phase === 'slotted') return { x: sx, y: sy, scale, rot: rotation };
    if (p.phase === 'flying' && t >= p.flight.t) {
      const f = p.flight;
      const u = clamp((t - f.t) / f.duration, 0, 1), q = ease(u);
      return { x: lerp(f.x, sx, q) + Math.sin(Math.PI * u) * (p.i % 2 ? 22 : -22),
        y: lerp(f.y, sy, q), scale: lerp(f.scale, scale, q), rot: lerp(f.rot, rotation, q) };
    }
    return this.stationary(p, t);
  }

  gesture(jitter = 0) {
    if (this.network) {
      const joint = this.joints.find(j => this.canPull(j));
      if (!joint) return null;
      const p = this.pieces[joint.target], [dx, dy] = jet(joint.pull, joint.exit + 22);
      return u => [p.x + clamp(jitter, -30, 30) + dx * u, p.y + dy * u];
    }
    const direct = this.joints.find(j => j.kind === 'slide' && this.pieces[j.target].phase === 'linked');
    if (direct) {
      const p = this.stationary(this.pieces[direct.target], 0, [0, 0]);
      const [dx, dy] = jet(direct.pull + p.rot, Math.max(120, direct.exit + 12));
      return u => [p.x + jitter + dx * u, p.y + dy * u];
    }
    const link = this.level.links.find((_, i) => this.pieces[i + 1].phase === 'linked');
    if (!link) return null;
    const angle = this.angle, start = angle + 180, gap = wrap(link.bearing - angle);
    const delta = Math.abs(gap) >= 8 ? gap : gap + (gap < 0 ? -14 : 14);
    const [cx, cy] = this.level.center;
    return u => {
      const [dx, dy] = jet(start + delta * u, R + clamp(jitter, -10, 10));
      return [cx + dx, cy + dy];
    };
  }
}
