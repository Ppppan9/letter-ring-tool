import { createAERecorder } from './ae/recorder.js';
import { export3DAnimation } from './export3d/export3d.js';
import { h5Package } from './h5/export.js';
import { END_SETTLED_MS } from './finish.js';

const portrait = ['video/mp4;codecs=avc1.42001f,mp4a.40.2', 'video/mp4'];
const webm = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
export function mountExport({ stage, sfx, getSettings, download, status, recBtn, buttons, symbol }) {
  let frame, last, owner, video, winTimer, autoTimer, exporting = false;
  const recorder = createAERecorder({ sfx, env: () => ({
    canvas: stage.canvas, L: stage.game.level, S: getSettings(), A: frame?.assets ?? {}, items: frame?.items ?? [],
  }) });
  const ae = buttons.get('_aeToggle');
  function sync() {
    symbol(ae, recorder.rec ? 'square' : 'circle', recorder.rec ? '停止记录时间轴' : '开始记录时间轴');
    ae.setAttribute('aria-pressed', String(!!recorder.rec));
    symbol(recBtn, video ? 'square' : 'circle', video ? '停止录制' : '开始录制');
    recBtn.setAttribute('aria-pressed', String(!!video));
  }
  function startTimeline(source) {
    clearTimeout(autoTimer);
    recorder.start(); owner = source; sync();
  }
  function stopTimeline() {
    const result = recorder.stop();
    if (result.frames >= 2) last = result;
    owner = null; sync();
    return result;
  }
  const exportLast = () => recorder.rec?.frames >= 2 ? recorder.rec : last;
  async function job(fn) {
    if (exporting) throw new Error('已有导出正在进行。');
    exporting = true; status('正在打包导出…');
    try { await fn(); } finally { exporting = false; }
  }
  async function makeAE(rec) {
    const { blob, name } = await recorder.exportZip(rec, getSettings());
    download(blob, name);
  }
  function startRecord() {
    const S = getSettings(), candidates = S.recFormat === 'webm' ? webm : [...portrait, ...webm];
    if (!window.MediaRecorder || !stage.canvas.captureStream) throw new Error('此浏览器不支持舞台录制。');
    const mimeType = candidates.find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error('没有可用的 MP4 或 WebM 编码器。');
    sfx.ensure(); sfx.resume({ ...S, sfxMute: false, sfxVolume: 1 })?.catch(() => {});
    const stream = stage.canvas.captureStream(S.recFps);
    const audio = sfx.recDest?.stream.getAudioTracks()[0];
    if (audio) stream.addTrack(audio);
    let media;
    try { media = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: S.recBitrate * 1e6 }); }
    catch (e) { stream.getVideoTracks().forEach(t => t.stop()); throw e; }
    const entry = { media, chunks: [], aeWithRec: S.aeWithRec, scene: stage.game.level.id, failed: false };
    media.ondataavailable = e => { if (e.data.size) entry.chunks.push(e.data); };
    media.onerror = () => {
      entry.failed = true; status('视频编码失败，可尝试 WebM。'); finishRecord();
    };
    media.onstop = () => {
      stream.getVideoTracks().forEach(t => t.stop());
      if (video === entry) { video = null; sync(); }
      if (entry.failed) return;
      const type = media.mimeType || mimeType, ext = type.includes('mp4') ? 'mp4' : 'webm';
      const clip = new Blob(entry.chunks, { type });
      if (clip.size) download(clip, `letter-ring_${entry.scene}_${Date.now()}.${ext}`);
      else { status('录制过短，没有生成视频。'); return; }
      status(`已导出 ${ext.toUpperCase()} 录制`);
      if (entry.timeline && entry.timeline.frames >= 2 && entry.aeWithRec) {
        makeAE(entry.timeline).catch(e => status(e.message));
      }
    };
    try { media.start(250); }
    catch (e) { stream.getVideoTracks().forEach(t => t.stop()); throw e; }
    video = entry;
    if (!recorder.rec) startTimeline('video');
    sync();
    status(S.recFormat === 'mp4' && !mimeType.includes('mp4') ? 'MP4 不可用，正在录制 WebM' : '正在录制舞台');
  }
  function finishRecord() {
    if (!video) return;
    clearTimeout(winTimer);
    if (recorder.rec) video.timeline = owner === 'video' ? stopTimeline() : recorder.rec;
    if (video.media.state !== 'inactive') video.media.stop();
  }
  sync();
  return {
    get recording() { return !!video; },
    snapshots: () => exportLast()?.snaps ?? [],
    frame(t, next) { frame = next; recorder.sample(t); },
    win() {
      const S = getSettings();
      if (!video || !S.autoStop) return;
      const entry = video;
      const ms = Math.max(S.tailSec * 1000, S.endCard ? S.endDelay + END_SETTLED_MS + 240 : 0);
      winTimer = setTimeout(() => { if (video === entry) finishRecord(); }, ms);
    },
    autoStart() {
      clearTimeout(autoTimer);
      if (getSettings().autoRec && !video) startRecord();
      if (!recorder.rec) startTimeline('auto');
    },
    autoEnd(ok) {
      if (owner !== 'auto') return;
      const { endDelay, endCard } = getSettings();
      autoTimer = setTimeout(() => { if (owner === 'auto') stopTimeline(); }, ok && endCard ? endDelay + END_SETTLED_MS + 240 : 30);
    },
    toggleRecord() { if (video) finishRecord(); else startRecord(); },
    toggleTimeline() {
      if (recorder.rec) { stopTimeline(); status('时间轴已记录'); }
      else { startTimeline('manual'); status('正在记录独立图层'); }
    },
    ae: () => job(async () => { await makeAE(exportLast()); status('AE 独立图层 ZIP 已导出'); }),
    scene3d: () => job(async () => {
      const result = await export3DAnimation({ rec: exportLast(), S: getSettings(), recorder, canvas: stage.canvas });
      download(result.blob, result.name); status(`3D 动画已导出 · ${result.stats.layers} 个节点`);
    }),
    h5: () => job(async () => {
      const blob = await h5Package(getSettings(), __PLAY_BUNDLE__);
      download(blob, `letter_ring_h5_${Date.now()}.zip`); status('H5 试玩 ZIP 已导出');
    }),
  };
}
