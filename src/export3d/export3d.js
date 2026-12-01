// Native letter and joint meshes share the recorded AE transforms. HUD and artwork remain planes.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { FBXExporter } from '@comfyorg/fbx-exporter-three';
import { makeZip } from '../ae/zip.js';
import { geometryFor, materialTexture, meshMaterial } from '../mesh-geometry.js';
import { LIGHT, stageLights } from '../mesh-stage.js';
import { jadeEnvironmentFile } from '../jade-studio.js';
import PY_TEXT from './blender_import.py';
import README_TEXT from './README_3D.md';

const PX = 100;                 // 100 画布像素 = 1 世界单位
const CW = 720, CH = 1600;
const FOV = 30;                 // 垂直视角（与 Blender 脚本 camera.yfov 一致）
const CAM_D = (CH / 2 / PX) / Math.tan(FOV * Math.PI / 360);
const TOOL_ID = 'letter-ring-tool';
const PUZZLE_Z = -1.84;

const r4 = v => Math.round(v * 10000) / 10000;
// 平面在 z 深度处要保持屏幕上与 z=0 一致的大小/位置，需要乘这个系数
const depthK = z => (CAM_D - z) / CAM_D;

// 每类元素的景深（世界单位，0 为 AE 主平面）。数值越大越靠近相机。
function depthOf(asset, name) {
  if (asset === 'background' || /^(grass|background)/.test(asset)) return -2.55;
  if (/^(board|tile)/.test(asset)) return -0.7;
  if (/^(hud|text|button|popup|hint)/.test(asset)) return 0.5;
  if (/^fx/.test(asset)) return 0.72;
  if (/^end/.test(asset)) return 0.92;
  if (/^hand(?:_|$)/.test(asset)) return 2.35;
  return 0.2;
}

function safeName(raw, used) {
  let base = String(raw || 'Layer').replace(/[^\w\u4e00-\u9fa5.-]+/g, '_').replace(/^_+|_+$/g, '');
  if (!base) base = 'Layer';
  if (base.length > 46) base = base.slice(0, 46);
  let name = base, n = 2;
  while (used.has(name)) { name = base + '_' + n; n++; }
  used.add(name);
  return name;
}

function prop(P, fallback) {
  if (P == null) return { t: [0], v: [fallback] };
  if (Array.isArray(P) || typeof P === 'number') return { t: [0], v: [P] };
  if (P.t && P.t.length && P.v && P.v.length) return { t: P.t, v: P.v };
  return { t: [0], v: [fallback] };
}

function valuesAt(prop, i, fallback) {
  const v = prop.v[Math.min(i, prop.v.length - 1)];
  return Array.isArray(v) ? v : (v == null ? fallback : v);
}

function hasMotion(P) {
  if (!P || Array.isArray(P) || typeof P === 'number') return false;
  if (!P.t || P.t.length < 2) return false;
  const first = JSON.stringify(P.v[0]);
  return P.v.some(v => JSON.stringify(v) !== first);
}

function flatPositions(pr, z) {
  const out = [];
  for (let i = 0; i < pr.t.length; i++) {
    const v = valuesAt(pr, i, [0, 0]);
    const k = depthK(z);                 // 让不同景深的平面在相机里仍对齐网页坐标
    out.push((v[0] - CW / 2) / PX * k, (CH / 2 - v[1]) / PX * k, z);
  }
  return out;
}

async function textureFromPng(data) {
  const blob = new Blob([data], { type: 'image/png' });
  const bitmap = await createImageBitmap(blob);
  const tex = new THREE.Texture(bitmap);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function rgbaFromHex(hex, alpha = 1) {
  const c = new THREE.Color(hex || '#000000');
  return [c.r, c.g, c.b, alpha];
}

export async function export3DAnimation({ rec, S, recorder, canvas } = {}) {
  if (!rec || !rec.frames || rec.frames < 2) {
    throw new Error('没有可导出的记录：请先自动通关或开启 AE 记录后手动游玩');
  }
  const fps = Math.max(1, +(S.export3dFps || 30));
  const So = {
    aeFps: String(fps), aeSampling: 'bake', aeNames: 'en',
    aeAudio: 'both', aeSize: 'canvas',
  };
  // 复用 AE 记录器的采样/命名/音频与 PNG 导出，保证屏幕、AE、3D 三份结果同源。
  const ae = await recorder.exportZip(rec, So);
  const TL = ae.timeline;
  const D = TL.meta.duration;
  const frameEnd = Math.max(1, Math.round(D * fps));
  const files = ae.fileList || [];
  const fileMap = new Map(files.map(f => [f.name, f]));

  const imageAssets = TL.assets.filter(a => !a.native && /\.png$/i.test(a.file));
  const used = new Set();
  const backdropColor = rec.S.bgBottom || '#647fc7';
  const scene = new THREE.Scene();
  scene.name = 'LetterRing_3D';
  scene.background = new THREE.Color(backdropColor);

  const camera = new THREE.PerspectiveCamera(FOV, CW / CH, 0.05, 120);
  camera.name = 'Camera_LetterRing';
  camera.position.set(0, 0, CAM_D);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  scene.add(camera);

  scene.add(...stageLights());

  // 远景底板：相机在 Blender 里稍微环绕时不至于看到虚空。
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 42),
    new THREE.MeshBasicMaterial({ color: backdropColor, depthWrite: false }),
  );
  backdrop.name = 'Stage_Backdrop';
  backdrop.position.set(0, 0, -3.1);
  scene.add(backdrop);

  const textures = new Map();
  const bitmaps = [];
  await Promise.all(imageAssets.map(async a => {
    const f = fileMap.get(a.file);
    if (!f) throw new Error('缺少 3D 贴图：' + a.file);
    const tex = await textureFromPng(f.data);
    tex.name = a.id;
    textures.set(a.id, tex);
    bitmaps.push(tex.image);
  }));
  const materialMaps = new Map(), materialFiles = [];
  const sources = [...new Set(TL.assets.flatMap(a => a.native?.texture ? [a.native.texture] : []))];
  await Promise.all(sources.map(async (source, i) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const map = materialTexture(image);
    map.name = `material_${i + 1}`;
    materialMaps.set(source, map);
    materialFiles[i] = { name: `materials/${map.name}.png`, data: new Uint8Array(await (await fetch(source)).arrayBuffer()) };
  }));

  const clips = [];
  const nodes = [];
  const opacity = {};
  const statsLayers = [];
  const meshes = [];

  const mainComp = TL.comps.find(c => c.id === TL.mainComp) || TL.comps[TL.comps.length - 1];
  let layerOrder = 0;
  for (const layer of mainComp.layers) {
    const order = layerOrder++;
    if (!layer.src || !layer.src.asset) continue;
    const assetId = layer.src.asset;
    const assetMeta = TL.assets.find(a => a.id === assetId);
    const spec = assetMeta?.native;
    if (!spec && !textures.has(assetId)) continue;
    if (S.export3dHand === false && (/^hand(?:_|$)/.test(assetId) || String(assetId).includes('ripple'))) continue;
    if (S.export3dParticles === false && /^(fx|particle|spark)/.test(assetId)) continue;
    const tex = textures.get(assetId);
    const { w, h } = assetMeta;
    // Preserve the actual renderer's painter order. The same image can be used
    // both on the board and in the HUD, so asset-name categories cannot decide
    // depth reliably. Tiny stable offsets also avoid coplanar transparent cards.
    const sourceDepth = Number.isFinite(layer.z) ? layer.z : null;
    const z = spec ? PUZZLE_Z : (sourceDepth === null ? depthOf(assetId, layer.name) :
      sourceDepth >= 500 ? 2.35 : -2.55 + Math.max(0, Math.min(100, sourceDepth)) * 0.036) +
      order / Math.max(1, mainComp.layers.length) * 0.01;
    const k = depthK(z);
    const visName = safeName(layer.name + '_vis', used);
    const meshName = safeName(layer.name, used);
    const matName = safeName('mat_' + meshName, used);

    let geo, mat;
    if (spec) {
      geo = geometryFor(spec).scale(1 / PX, 1 / PX, 1 / PX);
      mat = meshMaterial(spec, matName, materialMaps.get(spec.texture));
    } else {
      const a0 = valuesAt(prop(layer.tr.anchor, [w / 2, h / 2]), 0, [w / 2, h / 2]);
      geo = new THREE.PlaneGeometry(w / PX, h / PX);
      geo.translate((w / 2 - a0[0]) / PX, (a0[1] - h / 2) / PX, 0);
      mat = new THREE.MeshBasicMaterial({
        map: tex, name: matName, transparent: true, opacity: 1, alphaTest: 0.004,
        side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
      });
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = meshName;
    mesh.frustumCulled = false;
    mesh.userData = { asset: assetId, z, in: layer.in, out: layer.out, tool: TOOL_ID,
      ...(spec ? { geometry: spec.kind } : {}), ...(layer.joint ? { joint: layer.joint } : {}) };
    const vis = new THREE.Group();
    vis.name = visName;
    vis.position.set(0, 0, z);
    vis.add(mesh);
    scene.add(vis);
    meshes.push(mesh);

    const pos = prop(layer.tr.position, [CW / 2, CH / 2]);
    const sc = prop(layer.tr.scale, [100, 100]);
    const rot = prop(layer.tr.rotation, 0);
    const op = prop(layer.tr.opacity, 100);

    const pos0 = flatPositions(pos, z);
    vis.position.set(pos0[0], pos0[1], z);
    const s0 = valuesAt(sc, 0, [100, 100]);
    const scale = s => [s[0] / 100 * k, s[1] / 100 * k, spec ? s[1] / 100 * k : 1];
    mesh.scale.set(...scale(s0));
    const r0 = valuesAt(rot, 0, 0) * Math.PI / 180;
    mesh.rotation.set(0, 0, -r0);
    mat.opacity = Math.max(0, Math.min(1, valuesAt(op, 0, 100) / 100));

    const tracks = [];
    if (hasMotion(pos)) {
      tracks.push(new THREE.VectorKeyframeTrack(visName + '.position', pos.t, flatPositions(pos, z)));
    }
    if (hasMotion(sc)) {
      const vals = [];
      for (let i = 0; i < sc.t.length; i++) {
        const s = valuesAt(sc, i, [100, 100]);
        vals.push(...scale(s));
      }
      tracks.push(new THREE.VectorKeyframeTrack(meshName + '.scale', sc.t, vals));
    }
    if (hasMotion(rot)) {
      const times = [], vals = [];
      for (let i = 0; i < rot.t.length; i++) {
        const rr = -valuesAt(rot, i, 0) * Math.PI / 180;
        times.push(rot.t[i]);
        vals.push(0, 0, Math.sin(rr / 2), Math.cos(rr / 2));
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(meshName + '.quaternion', times, vals));
    }

    // 显隐：AE 的入点/出点 → 父级 scale 的 STEP 关键帧（FBX/glTF 都能携带）。
    const inT = typeof layer.in === 'number' ? layer.in : 0;
    const outT = typeof layer.out === 'number' ? layer.out : D;
    if (inT > 0.0005 || outT < D - 0.0005) {
      const start = inT > 0.0005 ? 0 : 1;
      const times = [0], vals = [start, start, start];
      if (inT > 0.0005) { times.push(inT); vals.push(1, 1, 1); }
      if (outT < D - 0.0005) { times.push(outT); vals.push(0, 0, 0); }
      const vt = new THREE.VectorKeyframeTrack(visName + '.scale', times, vals);
      vt.setInterpolation(THREE.InterpolateDiscrete);
      tracks.push(vt);
      vis.scale.setScalar(inT > 0.0005 ? 0 : 1);
    }

    // 不透明度：glTF/FBX 动画通道不含材质，写入 scene3d.json，由 Blender 脚本逐帧驱动。
    if (op.t.length && (op.t.length > 1 || valuesAt(op, 0, 100) < 99.9)) {
      const curve = [];
      let last = null;
      for (let i = 0; i < op.t.length; i++) {
        const v = r4(Math.max(0, Math.min(100, valuesAt(op, i, 100))) / 100);
        if (last == null || Math.abs(v - last) > 0.0005) { curve.push([r4(op.t[i]), v]); last = v; }
      }
      if (curve.length) opacity[meshName] = curve;
    }

    if (tracks.length) clips.push(...tracks);
    statsLayers.push(meshName);
    nodes.push({
      name: visName, mesh: meshName, material: matName, asset: assetId,
      z: r4(z), sourceDepth, in: r4(inT), out: r4(outT), w, h,
      ...(spec ? { geometry: spec.kind } : {}), ...(layer.joint ? { joint: layer.joint } : {}),
      ...(spec?.texture ? { texture: `materials/${materialMaps.get(spec.texture).name}.png` } : {}),
      depthScale: r4(k),
    });
  }

  const clip = new THREE.AnimationClip('LetterRing_Main', D, clips);
  scene.animations = [clip];

  // ---------- glTF / GLB ----------
  const gltf = new GLTFExporter();
  const glbBuf = await gltf.parseAsync(scene, {
    binary: true, animations: [clip], embedImages: true,
    maxTextureSize: 2048, onlyVisible: false, trs: false,
  });
  const glb = new Uint8Array(glbBuf);

  // ---------- FBX（真实二进制文件；Blender 预设：Y 轴向上、单位 ×100） ----------
  const fbx = new FBXExporter();
  const fbxRaw = await fbx.parseAsync(scene, {
    preset: 'blender', fps, embedTextures: true,
    animations: [clip], includeAnimations: true, onlyVisible: false,
    // Blender 5.1 的 FBX 导入器读取灯光时会因 CyclesLightSettings.cast_shadow 报错；
    // Skip lights in the raw FBX for compatibility; GLB retains the key light.
    objectFilter: (o) => !o.isLight,
    creator: 'letter-ring-tool / three.js',
  });
  const fbxBytes = fbxRaw instanceof Uint8Array ? fbxRaw : new Uint8Array(fbxRaw);

  const d = new Date(), p2 = x => String(x).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;

  // ---------- 音频 ----------
  const audioFiles = [];
  // timeline.json remains independently usable and texture relinking works in
  // importers that do not unpack FBX embedded media automatically.
  const imageFiles = Array.from(fileMap.values()).filter(f => /^assets\/.+\.png$/i.test(f.name));
  const seeAudio = Array.from(fileMap.values()).filter(f => /^audio\/.+\.wav$/i.test(f.name));
  for (const f of seeAudio) audioFiles.push(f);
  const tracked = audioFiles.map(f => ({ t: 0, file: f.name, db: 0 }));
  const audioEvents = (rec.sfx || []).map(e => ({
    t: r4(e.t), file: `audio/sfx_${e.name}.wav`, db: 0,
  })).filter(e => seeAudio.some(f => f.name === e.file));
  const mixFile = seeAudio.find(f => f.name === 'audio/mix.wav');
  const studio = TL.assets.some(a => a.native?.finish === 'jade') ? 'materials/jade-studio.hdr' : null;

  const meta = {
    format: 'export3d/1',
    tool: TOOL_ID,
    created: d.toISOString(),
    fps, width: CW, height: CH, duration: r4(D),
    frames: frameEnd + 1, frameStart: 0, frameEnd,
    units: '1 unit = 100 canvas px',
    exports: {
      glb: 'scene.glb', fbx: 'scene.fbx',
      blender: 'blender_import.py', readme: 'README_3D.md',
    },
    camera: {
      name: camera.name, type: 'perspective', yfov: FOV,
      near: 0.05, far: 120, aspect: r4(CW / CH),
      position: [0, 0, r4(CAM_D)], rotation: [0, 0, 0], lookAt: [0, 0, 0],
      note: '各平面按景深做了投影补偿；在 z=0 处画面与网页 720×1600 逐像素对齐',
    },
    world: {
      background: backdropColor,
      ambient: { sky: LIGHT.sky, ground: LIGHT.ground, intensity: LIGHT.ambient },
      sun: { color: LIGHT.key, intensity: LIGHT.intensity, position: LIGHT.position },
      ...(studio ? { environment: studio } : {}),
    },
    nodes,
    visibility: '*_vis 节点 scale=1 显示 / 0 隐藏（STEP）；手指仅在 endCardHand / export3dHand 允许时出现',
    opacity,
    audio: audioEvents,
    mix: mixFile ? { file: 'audio/mix.wav', gain: 1 } : null,
    audioFiles: tracked,
    source: {
      aeTimeline: 'timeline.json', aeFps: TL.meta.fps, aeWidth: TL.meta.width, aeHeight: TL.meta.height,
      sampling: 'bake', names: 'en',
    },
    stats: {
      planes: nodes.filter(n => !n.geometry).length, nativeMeshes: nodes.filter(n => n.geometry).length,
      animatedNodes: Object.keys(opacity).length,
      tracks: clips.length, frames: frameEnd, duration: r4(D),
      fps, audio: audioEvents.length, camera: camera.name,
      glbBytes: glb.length, fbxBytes: fbxBytes.length,
    },
    note: '字母、杆和中空环为网格；joint 标记固定字母和被套住字母。动作为烘焙，不包含关节求解器。平面可见性/不透明度由 Blender 脚本还原。',
  };
  const scene3d = JSON.stringify(meta, null, 2);
  const timelineText = JSON.stringify(TL);

  const enc = new TextEncoder();
  const filesOut = [
    { name: 'scene.glb', data: glb },
    { name: 'scene.fbx', data: fbxBytes },
    { name: 'scene3d.json', data: enc.encode(scene3d) },
    { name: 'blender_import.py', data: enc.encode(PY_TEXT) },
    { name: 'README_3D.md', data: enc.encode(README_TEXT) },
    { name: 'timeline.json', data: enc.encode(timelineText) },
    ...imageFiles,
    ...materialFiles,
    ...(studio ? [{ name: studio, data: jadeEnvironmentFile() }] : []),
    ...audioFiles,
  ];
  const blob = makeZip(filesOut);

  const result = {
    blob,
    name: `letter_ring_3d_export_${stamp}.zip`,
    meta,
    timeline: TL,
    stats: {
      layers: nodes.length,
      frames: frameEnd,
      duration: r4(D),
      tracks: clips.length,
      glbBytes: glb.length,
      fbxBytes: fbxBytes.length,
      zipBytes: blob.size,
      audio: audioEvents.length,
      fps,
      camera: camera.name,
    },
    fileList: filesOut,
    scene,
  };

  // 让测试/二次导出仍能拿到场景；真正的资源在 zip 中，不在这里下载贴图。
  return result;
}
