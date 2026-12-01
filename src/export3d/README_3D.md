# 字母解环 / 3D 动画

保留解压后所有文件。GLB / FBX 中字母、金属杆和中空套筒均为独立三维网格，背景、界面与手指保留贴图平面。`scene3d.json` 的 `joint` 标记杆固定的字母 `ownerGlyph` 及被套字母 `targetGlyph`。导出保存采样后的独立节点变换，不包含可在 DCC 里继续求解的关节。

如需还原结算淡入、逐帧显隐及音轨，在 Blender 文本编辑器打开并运行 `blender_import.py`（或使用 `blender -b --python blender_import.py`）。GLB 带主光；原始 FBX 为导入兼容省去灯光，从其他角度查看时可自行布光。GLB / FBX 不内嵌音频。

「青玉鎏金」随包提供 `materials/jade-studio.hdr`，Blender 脚本会自动装入环境反射。只导入裸 GLB／FBX 时，需要另外加载 HDRI 才能看到同类条形反光；FBX 的材质表现也取决于导入器。

UE5 / C4D 可尝试导入对应交换格式；只有验收记录明确列出的环境已经实测。
