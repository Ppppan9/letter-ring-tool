import {
  CanvasTexture, CubicBezierCurve3, Curve, CurvePath, CylinderGeometry, LatheGeometry, LineCurve3, MeshPhysicalMaterial, MeshStandardMaterial,
  SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glyphPaths, ovalPoint } from './glyphs.js';
import { EYE_BORE_RADIUS, EYE_HALF_LENGTH, jadeBore, JADE_TUBE_RADIUS, TUBE_RADIUS } from './joints.js';
import { lightJade } from './jade-studio.js';
import { R } from './board.js';

export const ROD_LENGTH = 96;

class Oval extends Curve {
  constructor(profile) { super(); this.profile = profile; }
  getPoint(t, out = new Vector3()) {
    const [x, y] = ovalPoint(this.profile, t);
    return out.set(x, -y, 0);
  }
}

const point3 = (x, y) => new Vector3(x, -y, 0);

function ball(p, radius, jade, tangent) {
  const geometry = new SphereGeometry(radius, jade ? 28 : 16, jade ? 18 : 12);
  if (jade && tangent && radius > TUBE_RADIUS) {
    // Leave the axial reach of removable tips unchanged, even on a wider tube.
    geometry.scale(TUBE_RADIUS / radius, 1, 1).rotateZ(Math.atan2(tangent.y, tangent.x));
  }
  return geometry.translate(p.x, p.y, 0);
}

export function geometryFor(spec) {
  if (spec.kind === 'rod') {
    if (spec.finish === 'gold') {
      // The foot and weld are part of the same turned rod, not separate joint parts.
      const length = spec.length ?? ROD_LENGTH;
      const foot = Math.min(1, length / 24);
      const profile = [[0, 0], [3.6, 0], [4.1, 1.2], [4.1, 8], [4.7, 9.3], [5.6, 10.45],
        [5.8, 11.9], [5.3, 13.35], [4.1, 14.3], [3.35, 15.4], [3.15, 16.6]]
        .map(([radius, axis]) => [radius, axis * foot]);
      profile.push([3.15, length - 2.4 * foot], [3.55, length - .85 * foot], [3.55, length], [0, length]);
      const shape = new LatheGeometry(profile.map(p => new Vector2(...p)), 32).rotateZ(-Math.PI / 2);
      shape.normalizeNormals();
      return shape;
    }
    return new CylinderGeometry(4.15, 4.15, ROD_LENGTH, 16)
      .rotateZ(-Math.PI / 2).translate(ROD_LENGTH / 2, 0, 0);
  }
  if (spec.kind === 'eye') {
    const h = EYE_HALF_LENGTH;
    if (spec.finish === 'gold') {
      const b = jadeBore(spec.tubeRadius);
      const profile = [[b, 0], [b, -4.2], [b + .14, -5.35], [b + .55, -6.1],
        [b + 1.25, -h], [b + 2.05, -6.35], [b + 2.75, -5.6], [b + 3.2, -4.4],
        [b + 3.65, -2.05], [b + 3.75, 0], [b + 3.65, 2.05], [b + 3.2, 4.4],
        [b + 2.75, 5.6], [b + 2.05, 6.35], [b + 1.25, h], [b + .55, 6.1],
        [b + .14, 5.35], [b, 4.2], [b, 0]];
      const shape = new LatheGeometry(profile.map(p => new Vector2(...p)), 64);
      shape.normalizeNormals();
      return shape;
    }
    const profile = [[15, -h], [EYE_BORE_RADIUS, -5.3], [EYE_BORE_RADIUS, 5.3], [15, h],
      [16.7, h], [18.3, 4.8], [18.3, -4.8], [16.7, -h], [15, -h]];
    return new LatheGeometry(profile.reverse().map(p => new Vector2(...p)), 40);
  }
  const geo = [];
  const jade = spec.finish === 'jade';
  const radius = jade ? spec.tubeRadius ?? JADE_TUBE_RADIUS : TUBE_RADIUS;
  const sides = jade ? 32 : 16;
  const { oval, lines, curves } = glyphPaths(spec.glyph, spec.ring);
  if (spec.ring) {
    const { start, turn } = oval, tube = spec.kind === 'stamp' ? 16.5 : radius;
    geo.push(new TorusGeometry(R, tube, jade ? 32 : 24, 96, turn).rotateZ(start));
    const x = R * Math.cos(start), y = R * Math.sin(start);
    geo.push(ball({ x, y }, tube, jade, { x: -y, y: x }), ball({ x, y: -y }, tube, jade, { x: y, y: x }));
  } else {
    const used = new Set();
    function cap(p, tangent) {
      const key = `${p.x},${p.y}`;
      if (!used.has(key)) { used.add(key); geo.push(ball(p, radius, jade, tangent)); }
    }
    if (oval) {
      const path = new Oval(oval);
      geo.push(new TubeGeometry(path, 56, radius, sides, oval.closed));
      if (!oval.closed) for (const t of [0, 1]) cap(path.getPoint(t), path.getTangent(t));
    }
    for (const line of lines) {
      let prev;
      for (const [i, point] of line.entries()) {
        const p = point3(...point);
        const neighbor = i === 0 ? line[1] : i === line.length - 1 ? line[i - 1] : null;
        cap(p, neighbor && point3(...neighbor).sub(p));
        if (prev) {
          const dir = new Vector3().subVectors(p, prev);
          const stem = new CylinderGeometry(radius, radius, dir.length(), sides, 1, true);
          stem.rotateZ(Math.atan2(-dir.x, dir.y)).translate((p.x + prev.x) / 2, (p.y + prev.y) / 2, 0);
          geo.push(stem);
        }
        prev = p;
      }
    }
    for (const [first, ...commands] of curves) {
      const path = new CurvePath();
      let prev = point3(...first);
      for (const command of commands) {
        const next = point3(...command.slice(-2));
        path.add(command.length === 2 ? new LineCurve3(prev, next) :
          new CubicBezierCurve3(prev, point3(command[0], command[1]), point3(command[2], command[3]), next));
        prev = next;
      }
      geo.push(new TubeGeometry(path, 64, radius, sides));
      cap(point3(...first), path.getTangent(0));
      cap(prev, path.getTangent(1));
    }
  }
  const result = mergeGeometries(geo);
  geo.forEach(g => g.dispose());
  if (spec.texture && spec.kind === 'letter') {
    const position = result.getAttribute('position'), uv = result.getAttribute('uv');
    // Project the pattern across the whole glyph so adjoining strokes share the same coordinates.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + position.getX(i) / 200, .5 + position.getY(i) / 200);
  }
  return result;
}

export function materialTexture(image) {
  const map = new CanvasTexture(image);
  map.colorSpace = SRGBColorSpace;
  return map;
}

export function meshMaterial(spec, name = '', map = null, envMap = null) {
  const color = spec.color ?? (spec.kind === 'rod' ? '#63594c' : '#f1cf91');
  const props = {
    name, color: map ? '#ffffff' : color, map, roughness: spec.kind === 'stamp' ? .25 : .32,
    metalness: spec.kind === 'letter' ? .02 : .28,
  };
  if (spec.finish === 'jade') {
    const jade = new MeshPhysicalMaterial({ ...props, envMap, envMapIntensity: .76,
      metalness: 0, roughness: .39, ior: 1.58, clearcoat: 1, clearcoatRoughness: .075 });
    if (envMap) lightJade(jade);
    return jade;
  }
  if (spec.finish === 'gold') return new MeshStandardMaterial({ ...props, envMap, envMapIntensity: 1.15,
    metalness: .84, roughness: spec.kind === 'rod' ? .19 : .215 });
  return new MeshStandardMaterial(props);
}
