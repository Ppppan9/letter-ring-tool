# 字母解环 / After Effects

解压完整 ZIP 后，在 After Effects 通过「文件 → 脚本 → 运行脚本文件」运行 `build_ae_project.jsx`。保存当前项目后再运行；脚本将新建工程并按设置提示保存 AEP。保留 `timeline.json`、`assets` 和 `audio` 目录。

背景、字母、杆、套环、槽位、界面、手指和结束页由独立图层重建。时间单位秒；图层坐标单位像素；缩放单位百分比。`both` 模式默认关掉混音层，以免与逐事件层重复播放。
