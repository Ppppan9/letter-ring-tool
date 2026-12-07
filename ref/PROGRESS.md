# 字母解环 · 交付与验收

日期：2026-12-01。交付入口：`../index.html`。

## 舞台性能复测（2026-12-03）

- 静止时保留最近一帧，不重复组装舞台或合成画布。拖动、回弹、飞入、自动演示、手指和结束动效仍按需更新；主题、图片和 WebGL 状态变化会触发重绘。视频录制继续绘制静止帧，AE 时间轴继续按原节奏采样。
- 用同一套离线 Chrome 脚本复测第 15 关 FRIENDLY。1440×960 桌面冰瓷、390×844 触屏模拟青玉，开局静止与结算静止各取 3 个约 650 ms 窗口。性能专项中，每窗从 39–40 次合成和重绘降为 0 次；两种尺寸的通关、重开共 4 张截图逐字节一致。这不是手机真机帧率或功耗测试。
- `npm run build` 通过。2026-12-08 单独跑通 `test:textures` 和 `test:jade` 后，`npm run test:all` 完整复跑通过，之前的 Blender 超时未复现。23 项规则测试、桌面和触屏通关、搭建器、2D 回退、H.264 + AAC 实录、Blender 实导 GLB / FBX、贴图和离线 H5 均通过；AE JSX 和 8 个渠道回调只做了本地模拟，未实测真实 AE、UE5、C4D 或广告平台。
- 最新全量复跑的 12 个性能采样中，11 个没有合成或重绘，手机开局首窗各有 1 次。全量证据位于测试临时目录 `letter-ring-qa-73PLnS`，含通关、重开截图及实际导出；贴图、青玉专项为 `letter-ring-qa-ujiXLP`、`letter-ring-qa-P0J4oN`。`npm run test:performance` 可单独复跑。

## 整词关卡

- 第 4–15 关改用固定的完整英文单词，如 TREE、LANTERN、FRIENDLY；CAT、CAKE 和经典种子关保留。随机关先按长度与排布选词，再安排扣位；重新生成会换词。字母可以按机关允许的顺序拆出，字槽与结算按拼写归位，重复字母分别入槽。
- `npm run build` 和 `npm run test:all` 通过。23 项规则测试覆盖固定关拼写与字槽、169 组单词和排布组合的通关、同排布换词及草稿往返。另用上一版生成的四种八字母草稿核对新版导入，确认原有字母和扣位不变。
- Chrome 断网打开离线成品，实测四种搭建预览和换词，鼠标解出 FLUTTERS、自动完成 FRIENDLY；390×844 Generic H5 用触屏斜拖通关并确认 FRIENDLY 的结算字牌。录制与 Blender 实导回归通过；AE 和渠道回调只做本地模拟。
- 本轮完整证据：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-qvtAFh`，含 `network-template-4.png`、`network-twin-win.png` 和 `h5-custom-touch-win.png`。

## 控制台发布前验收

- `npm run build`、`npm run test:all` 和补测后的 `npm test` 通过（23 项规则测试）。Chrome 断网打开离线文件，检查 1440×960 桌面、390×844 触屏和 320 / 768 px 布局；桌面、手机主流程均无页面异常、控制台错误或 HTTP 请求。
- 实测 9 组参数展开 / 收起、字段搜索和空结果、清空搜索恢复原展开状态、舞台放大、取消和确认恢复默认、主题独立切换、设置 / 关卡 / 贴图往返、重开、换关和自动通关中途停止。CAT、CAKE 桌面手动通关，CAT 和 Generic H5 在手机尺寸下断网触屏通关。
- 关闭上轮斜拖待测项：青玉第 13 关实测未拆 T 时 F 不动、拆 T 后 F 短拉回弹、斜拉松手入槽。R 上的套筒留在原位，F 所属空套筒随 F 移动；第 15 关双簇另经导出的 Generic H5 断网斜拖触屏通关。
- 检查 720×1600 PNG、H.264 + AAC MP4（约 3.77 秒）和录制抽帧；Blender 实导 GLB / FBX，核对独立网格、动画、音轨和渲染帧。AE 46 层通过 JSX 模拟和代表帧对照，8 个 H5 渠道 CTA 通过本地模拟。真实 AE、UE5、C4D 和广告平台审核未执行。
- 证据位于测试输出的临时目录：完整回归 `letter-ring-qa-FFIfjJ`（含 `jade-rail-cleared-held.png`、`video-frame.png`、`blender/`）；控制台补测 `letter-ring-qa-mMzCQt`（含 `desktop.png`、`console-filter.png`、`mobile-console.png`）。

## 滑扣拖出判定

- 修复画面已抽离但松手回弹：画面会限制字母的横向位移，旧判定却额外检查未限位的指针横向位移。现在按画面实际的轴向位移判定脱扣；向反方向推、拉不够、取消手势及子扣未拆仍不会解锁。保留原抽拉距离、扣件归属与转环规则。
- `npm run build` 和 23 项规则测试通过。第 13 关另验证 F 在 T 未拆时不能拉出，抽走 T 后 F 短拉回弹、斜拉可入槽，R 的套筒不动、F 自带的空扣跟随 F。
- Chrome 离线回归首轮完成参考关桌面鼠标与触屏通关、搭建器、新关双簇自动通关和 3D 包导出。新增青玉鼠标用例因导出后舞台未在视口内而中断，测试脚本已补滚动定位和抓取断言。后续浏览器重跑未获执行，新增青玉鼠标与 H5 斜拉触屏仍待实测。

## 青玉字母管径与光照复测

- 以附件里 E 的横截面校准。上一版实机笔画约占字高 12%，新版原生舞台 E 实测 28 / 186 px（约 15%），三个截面的唯一主高光都在左侧约 25%；与参考图中亮边相对位置相近。提高矿物纹的暗亮层次，并把浅层乳光与白高光分开计算。
- 玉石默认模型半径 13.1（基础主题仍为 10.5）；厚扣套随之加大内孔并维持 4.15 的径向余量。可抽出的笔画端头轴向长度不变，密集的旧布局按静态笔画间距收细，不改关卡、杆根或滑动限位。
- `npm run test:jade` 通过：Chrome 离线舞台、贴图往返、CAT 手动脱扣、720×1600 实录（H.264 + AAC，约 3.18 秒）、390×844 Generic H5 触屏通关。Blender 实导 GLB / FBX 并加载 HDR 渲染；网页专用光照未烘焙进 DCC。AE 独立层通过 JSX 模拟与开场对照（约 34.23 dB），未在真实 AE、UE5、C4D 执行。
- 实机证据：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-dncd5k`，包括 `letter-ring_route-10.png`、`jade-h5-mobile.png`、`jade-video-frame.png` 和 `jade-3d/render_0s.png`。
- `npm run test:all` 通过（22 项规则及离线浏览器、录制、导出回归），本轮完整证据目录：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-4XzzAZ`。

## 青玉鎏金材质与扣件修订

- 比对同关实机画面后，调整乳白矿物云纹、浅绿石色与背光，加入实时 HDR 条形反射。黄金件采用独立金属材质、细杆一体圆肩和圆鼓中空扣套；短长杆的圆肩保持近似同尺寸，仍是一杆一扣，孔径、归属及滑动限位不变。
- 通过 `npm run test:all`，并补验玉石扣套孔径和短长杆边界。1440×960 Chrome 离线鼠标验证 CAT 拉扣与转动、同局换肤、贴图导回；390×844 Generic H5 离线触屏通关。查验 720×1600 H.264 + AAC 实录（约 3.18 秒）和六字母截图。
- Blender 实导 GLB、FBX，并运行随包脚本加载 HDR 环境后渲染开局。Blender 高光比网页版锐利；两者未做像素级色彩对齐。AE 通过 JSX 模拟与开场对照（约 34.90 dB），未运行真实 AE、UE5 或 C4D。
- 实机证据：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-bBZ6td`，包含 `letter-ring_route-10.png`、`jade-cat-c-mid-turn.png`、`jade-video-frame.png`、`jade-h5-mobile.png` 和 `jade-3d/render_0s.png`。

## 青玉鎏金

- 加入内置玉石主题，统一替换字母和金色扣件，并匹配背景、玉托盘、字槽、HUD 和结算页；游戏规则与控制台皮肤独立。切换时保持当前关进度、自定义图集数据和独立背景。
- 工坊新增一键套用、玉石和按参考图的提示词。可导出带玉纹的定位模板和干净图集；误选整张游戏截图会明确提示所需格式，不覆盖原材质。
- `npm run test:jade` 通过：1440×960 Chrome 断网中途换肤、自定义图集保留、模板往返、设置重载和 720×1600 PNG；390×844 Generic H5 离线触屏通关并重开。实际导出 GLB / FBX，Blender 验证三张字母纹理加载，GLB 保留抛光涂层数据；AE 独立层通过 JSX 模拟与开场对照（约 33.63 dB），未在真实 AE、UE5 或 C4D 执行。
- 专项证据：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-eNLd4Z`，包括 `jade-six-letters.png`、`jade-workshop.png`、`jade-win.png`、`jade-h5-mobile.png` 和实际导出。
- `npm run test:all` 通过，包括 22 项规则测试、原主题 H.264 + AAC 实录、3D 导出和 H5 回归。完整验收证据：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-ta4z0D`。

## 游戏控制台与贴图工坊

- 控制台采用深青珐琅机台，新增真实 3D C 环标志、关卡实时字槽、凸起压键及一杆一套筒的装配清单。保留独立控制台主题、九个常用动作的顺序、小游戏舞台和随机搭建。
- 参考方块配对的图集往返流程，支持导出 1024×1024 定位 PNG、复制提示词、导入 PNG / WebP、透明区预览、开关、导出整洁图集与恢复。12 个格位覆盖字母色位、杆、套筒、托盘和槽内衬；不改几何、限位、独立背景或关卡。
- `npm run build` 生成 2.10 MB 离线页面。Chrome 断网实测图集往返、错误图集不覆盖、设置 JSON 迁移、刷新和切换不重置当前局；检查桌面与 320 / 390 px 手机控制台。带贴图的 Generic H5 实际触屏通关。
- 实导贴图 GLB / FBX：CAT 7 个独立网格均有 UV 与贴图，5 张去重源图随包交付；用 Blender 实际导入两种格式检查贴图加载。UE5 / C4D 和真实广告平台未执行。
- `npm run test:all` 通过：22 项规则测试、参考关与四种新排布、约 3.73 秒 H.264 + AAC 录制及结算末帧、Blender 开场和结算渲染、Generic 触屏与八渠道本地回调。AE 46 层通过 JSX 模拟及代表帧比对，未在真实 AE 执行。
- 完整验收证据：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-dIBpSJ`，含 `console-workshop.png`、`texture-workshop.png`、`texture-workshop-mobile.png`、`video-finish.png`、定位模板、干净图集及 3D ZIP。

## 非中心关卡与按数量生成

- 新增第 4–15 关：折线长链、阶梯接力、梯形分支、双簇错层。搭建器默认按 2–8 个字母随机生成，可随机混合或指定排布；旧 C 环、旧草稿及两关参考机关保留。
- 每组仍是一根杆和一个中空套筒。新关校验杆根归属、套筒轴线、可抽出的开放笔画、连续抽拉扫掠、舞台边界和合法通关顺序。子扣未解除时父字母不动；脱开的空扣随杆所属字母移动。解决过程不是通用三维刚体仿真。
- `npm run build` 产出 2.08 MB 离线文件。`npm run test:all` 通过，含 22 个规则测试和 12 个新关的正反可选末端顺序；另外抽测 690 个新布局种子。旧 400 个种子及经典搭建模式通过回归。
- Chrome/Playwright 断网实测四套八字母预览、非法数量拦截、父字母不能提前抽出、分支鼠标通关、双簇自动通关、草稿导出/载回和工作台重载。检查 390×844 手机搭建器与新关 H5，八字母双簇在 Generic H5 触屏通关并重新开始。单独复查最终版八张结算字牌的色标。
- 新关实导 GLB / FBX，核对 8 个字母、6 根杆、6 个套筒及归属；Blender 实际导入新关 GLB 并验证动画与音轨。参考关截图、录制、Blender GLB / FBX 走完整回归；AE 是本地 JSX 模拟，广告渠道是本地回调模拟，未在真实 AE / UE5 / C4D 或广告平台运行。
- 证据目录：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-lzEWK5`，含四种 `network-template-*.png`、`mobile-builder.png`、`h5-custom-touch-win.png` 和 `three-network/scene.glb`。最终八字牌截图为 `/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-K6ii7F/network-eight-win.png`。

## 四种排布与独立控制台主题

- 「关卡搭建」新增均衡环绕、弧列排布、远近错层、左右两翼四套模板。同词可对照原生 3D 预览，有效变体可继续调整扣位和距离。所选滑扣保持原轴；无安全方案时不应用草稿。
- 控制台参考方块配对本地同仓源码、珐琅系与机舱系截图：拆分游戏和控制台主题，保留九宫格动作区，增加参数计数和全展收。字母进度、杆所属字母、被扣字母及解扣状态集中到独立装配组。
- `npm run build` 生成 2.05 MB 离线页面；`npm run test:all` 通过。18 项逻辑测试含 400 个种子、2–6 字母四种模板、重复宽字、滑扣对轴、同模板变体和 JSON 往返。Chrome/Playwright 断网验证 1440×960 控制台与 390×844 触屏搭建器；实导四套不同坐标的 CART 草稿，弧列关手动和自动通关，非法草稿被拦截，导回后重载保持。控制台换肤保留结算进度，设置导入、重载和恢复默认通过。
- 错层 CLAY 实际导出 Generic H5 后断网触屏通关并重开；八渠道仅本地模拟。PNG 和约 3.70 秒 H.264 + AAC 实录通过，已查看解码末帧。AE JSX 模拟和代表帧对照通过，未在真实 AE 运行；Blender 实际导入 GLB/FBX 并渲染验证，未实测 UE5/C4D。
- 证据目录：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-efdchX`。含 `desktop.png`、`console-graphite.png`、`builder-pattern-1.png` 至 `builder-pattern-4.png`、`mobile-builder.png` 和 `h5-custom-touch-win.png`。

## A–Z 字形复核

- 逐个检查 26 个原生 3D 字母。S 改为一笔连续曲线，B、D、G、J、P、R、U 的弧段也改用连续曲线；保留其他字母的辨识折角和中心机关 C。2D 回退、搭建器校验与 3D 网格使用同一笔画来源。
- `npm run build` 重建 2.04 MB 离线页面；`npm run test:all` 通过。17 项规则测试含 400 个种子、26 种字母分别装配并解扣、S 曲线连续性及旧版 S 杆根。Chrome 断网在桌面 3D 与 390 px 宽的无 WebGL 2 环境分别手动通关 `CYASQ`，核对各扣归属。
- Blender 实际导入新版 `Letter_3_S` GLB 网格；参考关 GLB、FBX、渲染与音轨回归通过。实录约 3.73 秒 H.264 + AAC，已查看解码末帧。AE 46 层经 JSX 本地模拟，未运行真实 AE；Generic H5 断网触屏通过，八渠道回调为本地模拟。
- 证据目录：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-rxltpX`。字形总览 `glyphs-3d.png`；装配 `s-assembled-3d.png`、`s-assembled-2d.png`；S 网格导出 `three-glyphs/scene.glb`。

## 冰瓷装配台与关卡搭建

- 参考方块配对的双栏、九宫格动作和参数组，重做控制台，新增扣件归属、解除方式及实时状态。游戏更新为冰瓷 / 夜班两套配色，并与控制台独立。CAT、CAKE 的关卡坐标、动作和标定锚点保留。
- 修复旧种子 2719 的 CLAY 断接：L 的杆根移回实际笔画，Y 孔轴与竖笔画对齐，杆延伸到金扣侧壁。搭建器可改目标单词、滑扣字母、间距和转环扣方位；先检查初始重叠、活动范围、边界、焊接与合法手势通关，再开放导出或应用。
- `npm run build` 生成 2.04 MB 离线页面；`npm run test:all` 通过。14 项规则测试含 400 个种子、2–6 字母、旧 CLAY 断接、超限/重复扣位、回弹后的手势和 JSON 往返。
- Chrome/Playwright `file://` 断网桌面手动通关 CAT / CAKE；手动拔出 CLAY 的 Y。验证搭建 CART、重合扣位被拦截且不影响原局、草稿导出导入、重载和自动通关。390×844 触屏通关 CAT、打开与关闭搭建器，320 / 768 宽无横向溢出。
- 实际生成 720×1600 PNG、约 4.00 秒 H.264 + AAC MP4，解码核对结算末帧。AE 46 层，JSX 本地模拟通过；Blender 实际导入 GLB/FBX、渲染开场与结算并验证动画和音轨。未执行真实 AE / UE5 / C4D。
- Generic H5 断网触屏通关 CAT 和导出的自定义 CLAY，验证结算按钮可重开；8 渠道回调仅本地模拟，未通过真实广告渠道审核。
- 证据目录：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-W9rHlz`。重点截图：`desktop.png`、`clay-assembled.png`、`builder.png`、`mobile-builder.png`、`h5-custom-touch-win.png`。

## 工坊美术与动态结算

- CAT 的两组、CAKE 的三组均为一根深色杆与一个浅金中空套筒。调整固定镜头的观察方向，未改杆根、套筒位置或拖动限位。概念稿不作为扣件结构来源。
- 舞台采用薄荷色与珐琅奶油色，保持昼夜切换和原有设置。字体与奖牌图随 HTML 内置。通关后金色 C 旋入奖牌、字牌依序落位，再显示奖励和继续按钮；系统偏好减少动效时直接定格。
- `npm run build` 生成 2.01 MB 离线单文件，`npm run test:all` 通过。规则测试 11 项通过；Chrome 断网在桌面手动通关 CAT 和 CAKE、390×844 触屏通关 CAT，检查了 T 半拉、T 拔出、空扣随 C 转动、320/768 宽无横向溢出和长中文标题。
- 实际导出了 720×1600 PNG 和约 3.78 秒 H.264 + AAC 的 MP4，解码核对末帧含完整奖牌、字牌、奖励与继续按钮。AE ZIP 包含 46 层，奖牌、金 C、各字牌和按钮可独立编辑；JSX 本地模拟、代表帧对照通过，未在真实 AE 执行。
- Blender 实际导入 GLB 与 FBX，检查了 7 个独立玩法网格及动画键、音轨；GLB 渲染了开场和结算帧，与浏览器对照分别为 28.07 / 35.80 dB。未在 UE5 / C4D 执行。
- Generic H5 断网触屏通关并用结算按钮重开，触摸不显示键盘焦点框；八渠道 SDK 回调本地模拟通过，未做真实广告平台审核。
- 证据目录：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-W1GGuN`。可先看 `cat-t-out.png`、`cat-c-mid-turn.png`、`cat-win-motion.png`、`h5-mobile-win.png` 和 `video-end.png`。

## 3D 扣件版

- CAT、CAKE 逐帧复核了杆根归属、套筒套住的笔画、脱扣后哪个字母带走空扣，详见 [ANALYSIS](ANALYSIS.md)。额外主题不改变连接。
- 试玩与 GLB / FBX 使用同一套厚度几何：立体字母、独立杆、中空套筒。固定镜头下是轴向和圆弧限位，不是连续三维碰撞。录制和截图仍使用 720×1600 舞台。

### 本版实测

- `npm run build` 生成约 1.34 MB 的离线页面，`npm run test:all` 通过。11 个逻辑测试覆盖倒推止挡、侧向游隙、杆长、扣件归属、孔洞与 180 个种子。
- Chrome / Playwright 断网打开 `file://`。桌面手动通关 CAT 和 CAKE，检查 T 拉一半、空扣随 C 旋转、A 的扣留在 A 上；390×844 触屏手动 CAT 通关。桌面和手机均检查了 WebGL 网格、舞台像素和无横向溢出。
- 实际录制 MP4（H.264 + AAC，约 3.10 秒）、下载 PNG 和 AE ZIP。AE 独立图层经 JSX 模拟和画面重建比对通过，未在真实 AE 执行。
- GLB 记录 31 个节点、37 个动画通道，CAT 的 7 个字母、杆和套筒网格均有厚度。Blender 实际导入 GLB/FBX、渲染开场并检查颜色、关键帧与音轨；未在 UE5 / C4D 执行。
- Generic H5 断网触屏通关并验证 CTA。八渠道回调只做本地模拟；无 WebGL 2 的二维回退未专项实测。
- 证据目录：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-dzZsbH`，包含 `cat-t-mid-pull.png`、`cat-c-mid-turn.png`、`cake-initial.png`、`mobile.png` 以及实际导出。

## 初版功能与历史验收

- 对齐 CAT（2.23 秒）和 CAKE（9.55 秒）的开场布局；实装方向拖拉、转环脱扣、独立飞字和结算。ELF 在视频里只有结算，其后四关没有当成复刻关交付。
- 桌面工作台、手机上下布局、晴空 / 夜色游戏主题、自定义背景、可迁移设置、固定种子与关卡 JSON。
- PNG 截图、带音轨录制、独立 AE 关键帧、GLB / FBX / Blender、8 渠道 H5 ZIP。

- `npm run build` 产出约 0.64 MB 单文件；Chrome / Playwright 断网用 `file://` 启动，无 HTTP 请求和页面异常。
- 桌面 1440×960 手动 CAT：错误方向回弹，正确拖动通关；390×844 触屏 CAT 通关，320 和 768 宽无水平溢出。再测重开、换局、自动停止、CAKE 自动通关、换肤不重置、设置迁移 / 错误导入 / 复位、背景导入 / 重载、手指可见性。
- `npm run test:logic`：CAT、CAKE、错误及取消手势、自定义约束，以及 180 个种子直接使用规则可解。
- 实际下载 PNG，720×1600；下载 MP4 为 H.264 + AAC，时长 3.20 秒，实测约 30.02 fps。通过 ffmpeg 解出代表帧并确认音轨非静音。
- 实际下载 AE ZIP：背景、字槽、字母、扣件、手指和结束页可单独编辑；混音/事件 WAV、引用和标记已校验。JSX **模拟**重建成功；浏览器代表帧合成对比 PSNR 超过 50 dB。未在真实 After Effects 运行。
- 实际下载 GLB / FBX 并用 Blender 导入。Blender 脚本用 Cycles 渲染开场、校验相机、独立节点、动画键与音轨；与录制采样帧对比 PSNR 超过 40 dB。UE5 / C4D 未实测。
- 实际下载并解包八渠道 H5。Generic 用 `file://` 在手机触屏手动通关、结算重开；平板和桌面检查舞台包含关系。AppLovin、Meta、Google Ads、Mintegral、Moloco、TikTok/Pangle、Unity Ads 和 Generic 的 CTA 均通过本地回调模拟。
- 全套 `npm run test:all` 通过。证据临时目录：`/var/folders/yc/nn4xzy796371d251l86l7gg00000gn/T/letter-ring-qa-KVCGrX`（`desktop.png`、`mobile.png`、`video-frame.png` 和解包产物）。

## 差异与边界

- 限位由参考视频可见动作和几何估计，不声称知道原作的精确数值。结算使用独立的原创奖牌素材，非参考游戏像素复制。首屏提示可关，演示手仅在自动或明确启用跟随时出现。
- 不带参考视频、截帧或原音。没有分发或平台审核通过声明。运行时不依赖网络；AppLovin 渠道模板按约定引用宿主提供的 `mraid.js`。
