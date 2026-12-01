import {
  DirectionalLight, HemisphereLight, Mesh, OrthographicCamera, Scene, WebGLRenderer,
} from 'three';
import { geometryFor, materialTexture, meshMaterial } from './mesh-geometry.js';
import { W, H } from './levels.js';
import { jadeEnvironment } from './jade-studio.js';

export const LIGHT = {
  sky: '#fff6ea', ground: '#7f9ec5', ambient: 1.55,
  key: '#fff8ef', intensity: 2.35, position: [-3, 5, 11],
};

export function stageLights() {
  const fill = new HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.ambient);
  fill.name = 'Ambient_Fill';
  const sun = new DirectionalLight(LIGHT.key, LIGHT.intensity);
  sun.position.set(...LIGHT.position);
  sun.name = 'Sun_Key';
  return [fill, sun];
}

export class MeshStage {
  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) return;
    this.volume = new WebGLRenderer({ canvas: this.canvas, context: gl, alpha: true });
    this.volume.setClearColor(0x000000, 0);
    this.canvas.addEventListener('webglcontextrestored', () => { this.signature = null; });
    this.scene = new Scene().add(...stageLights());
    this.sprites = new Scene().add(...stageLights());
    this.camera = new OrthographicCamera(0, W, H, 0, 0.1, 2000);
    this.camera.position.z = 1000;
    this.library = new Map();
    this.active = new Map();
    this.textures = new Map();
    this.builtins = new Map();
  }
  get ready() {
    return this.volume && !this.volume.getContext().isContextLost();
  }
  meshSet(spec) {
    const key = JSON.stringify(spec);
    if (!this.library.has(key)) {
      const env = spec.finish === 'jade' || spec.finish === 'gold' ? this.jadeEnv ??= jadeEnvironment() : null;
      this.library.set(key, [geometryFor(spec),
        meshMaterial(spec, '', this.builtins.get(spec.texture) ?? this.textures.get(spec.texture), env)]);
    }
    return this.library.get(key);
  }
  setTextures(sprites) {
    if (!this.volume) return;
    const previous = new Set(this.textures.values());
    for (const [key, [geo, material]] of this.library) {
      if (!previous.has(material.map)) continue;
      geo.dispose(); material.dispose();
      this.library.delete(key);
    }
    for (const tex of this.textures.values()) tex.dispose();
    this.textures = new Map(Object.values(sprites ?? {}).map(p => [p.url, materialTexture(p.canvas)]));
    this.signature = null;
  }
  setBuiltins(sprites) {
    if (!this.volume) return;
    this.builtins = new Map(Object.values(sprites).filter(p => p.url).map(p => [p.url, materialTexture(p.canvas)]));
  }
  render(scene, w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) this.volume.setSize(w, h, false);
    if (this.camera.right !== w || this.camera.top !== h || !this.oblique) {
      this.camera.right = w; this.camera.top = h; this.camera.updateProjectionMatrix();
      // Offset the view of raised geometry without moving its authored anchors on the board.
      const m = this.camera.projectionMatrix.elements;
      m[8] = -.37 * 2 / w; m[9] = .55 * 2 / h;
      m[12] += m[8] * this.camera.position.z; m[13] += m[9] * this.camera.position.z;
      this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
      this.oblique = true;
    }
    this.volume.render(scene, this.camera);
  }
  sprite(c, spec, w, h, ax, ay) {
    if (!this.ready) return false;
    const mesh = new Mesh(...this.meshSet(spec));
    mesh.position.set(ax, h - ay, 0);
    this.sprites.add(mesh);
    this.render(this.sprites, w, h);
    c.drawImage(this.canvas, 0, 0);
    this.sprites.remove(mesh);
    this.signature = null;
    return true;
  }
  draw(c, items) {
    if (!this.ready) return false;
    const signature = items.map(({ id, asset, x, y, sx, sy, rot }) => [id, asset, x, y, sx, sy, rot].join(',')).join('|');
    if (this.signature !== signature) {
      const previous = new Set(this.active.keys());
      for (const it of items) {
        previous.delete(it.id);
        let entry = this.active.get(it.id);
        if (!entry || entry.asset !== it.asset) {
          if (entry) this.scene.remove(entry.mesh);
          entry = { asset: it.asset, mesh: new Mesh(...this.meshSet(it.a.native)) };
          this.active.set(it.id, entry);
          this.scene.add(entry.mesh);
        }
        const { mesh } = entry;
        mesh.position.set(it.x, H - it.y, 0);
        mesh.scale.set(it.sx, it.sy, it.sy);
        mesh.rotation.z = -it.rot;
      }
      for (const id of previous) {
        this.scene.remove(this.active.get(id).mesh);
        this.active.delete(id);
      }
      this.render(this.scene, W, H);
      this.signature = signature;
    }
    c.drawImage(this.canvas, 0, 0);
    return true;
  }
}
