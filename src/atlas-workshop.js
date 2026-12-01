import { atlasPrompt, encodeAtlas, makeAtlas, readAtlasImage, SHEET_SIZE } from './texture-atlas.js';

export function mountAtlasWorkshop({ dialog, painter, settings, change, download }) {
  const el = id => dialog.querySelector(`#atlas-${id}`);
  const prompt = el('prompt'), file = el('file'), status = el('status'), direction = el('direction');
  const drafts = new Map();
  let busy = false, promptMode = direction.value;
  const setDirection = mode => {
    if (prompt.value) drafts.set(promptMode, prompt.value);
    direction.value = promptMode = mode;
    prompt.value = drafts.get(mode) ?? atlasPrompt(mode);
  };
  const current = () => painter.activeAtlas(settings()) ?? painter.atlas;
  const notice = (text, error = false) => {
    status.textContent = text;
    status.dataset.error = String(error);
  };
  const sync = (repaint = true) => {
    const saved = !!settings().atlasData;
    if (repaint) {
      const canvas = el('preview'), g = canvas.getContext('2d');
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(makeAtlas(current(), canvas.width, { keyColor: false }), 0, 0);
      el('active').checked = settings().atlasActive;
    }
    el('active').disabled = !saved || busy;
    el('current').disabled = !current() || busy;
    el('restore').disabled = !saved || busy;
    el('import').disabled = busy;
    el('jade').disabled = busy || (settings().theme === 'jade' && !settings().atlasActive);
  };
  const run = async fn => {
    if (busy) return;
    busy = true; sync(false);
    try { await fn(); } catch (e) { notice(e.message || '无法处理贴图。', true); }
    finally { busy = false; sync(); }
  };
  const writePng = (canvas, name) => new Promise((resolve, reject) =>
    canvas.toBlob(blob => { if (blob) { download(blob, name); resolve(); } else reject(new Error('无法生成 PNG。')); }, 'image/png'));

  setDirection(promptMode);
  direction.addEventListener('change', () => setDirection(direction.value));
  el('jade').addEventListener('click', () => run(async () => {
    await change({ theme: 'jade', atlasActive: false });
    setDirection('jade');
    notice(settings().bgImage ? '青玉鎏金已应用 · 保留已导入背景' : '青玉鎏金已应用');
    dialog.close();
  }));
  el('guide').addEventListener('click', () => run(async () => {
    const jade = direction.value === 'jade' && painter.jade;
    await writePng(makeAtlas(jade || null), jade ? 'letter-ring-uv-jade.png' : 'letter-ring-uv-template.png');
    notice('UV 模板已导出');
  }));
  el('current').addEventListener('click', () => run(async () => {
    await writePng(makeAtlas(current(), SHEET_SIZE, { guide: false }), 'letter-ring-materials.png');
    notice('当前贴图已导出');
  }));
  el('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(prompt.value);
      notice('提示词已复制');
    } catch {
      prompt.focus();
      prompt.select();
      notice(document.execCommand('copy') ? '提示词已复制' : '已选中提示词，请手动复制');
    }
  });
  el('import').addEventListener('click', () => { file.value = ''; file.click(); });
  file.addEventListener('change', () => {
    const image = file.files?.[0];
    if (!image) return;
    run(async () => {
      if (!/^image\/(?:png|webp)$/.test(image.type) || image.size > 12 * 1024 * 1024) {
        throw new Error('请选择不超过 12 MB 的 PNG 或 WebP。');
      }
      const url = URL.createObjectURL(image);
      try {
        const atlasData = encodeAtlas(await readAtlasImage(url));
        await change({ atlasData, atlasActive: true });
        notice('12 个材质位已应用');
      } finally { URL.revokeObjectURL(url); }
    });
  });
  el('active').addEventListener('change', () => run(async () => {
    await change({ atlasActive: el('active').checked });
    notice(settings().atlasActive ? '已启用贴图' : '已切回内置材质');
  }));
  el('restore').addEventListener('click', () => run(async () => {
    await change({ atlasData: '', atlasActive: false });
    notice('已恢复内置材质');
  }));
  return () => {
    if (settings().theme === 'jade' && promptMode === 'enamel') setDirection('jade');
    sync();
    notice(settings().atlasActive ? '自定义贴图已启用' : settings().theme === 'jade' ? '青玉鎏金 · 内置材质' : '内置材质');
    dialog.showModal();
  };
}
