<p align="center">
  <img src="assets/logo.svg" alt="X Media Downloader Logo" width="96" height="96" />
</p>

<h1 align="center">X Media Downloader</h1>

<p align="center">
  全平台 <strong>X（Twitter）视频、动图与原图下载工具</strong>：
  <strong>电脑端网页版</strong> · <strong>手机端 Android APK</strong> · <strong>独立命令行工具</strong> · <strong>AI Agent 插件</strong>。
  粘贴或分享 X 推文链接，一键选择下载原版 MP4、高清 GIF，或两者都下载。
</p>

<p align="center">
  <a href="./README.md">English</a> | <strong>简体中文</strong>
</p>

<p align="center">
  <a href="https://mistral0402.github.io/x-media-downloader/" target="_blank"><strong>🚀 一键打开在线网页版（免安装直接用）</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Mistral0402/x-media-downloader/releases/latest"><strong>📱 下载手机端 Android APK</strong></a>
</p>

---

## 1. 网页版（支持一键在线打开 / 本地 FFmpeg 模式）

### 方式 A：免安装，一键打开在线网页版（推荐）

直接点击下面链接在新页面打开即可使用（电脑与手机浏览器通用）：

👉 **https://mistral0402.github.io/x-media-downloader/**

- 纯浏览器运行，支持视频循环预览、原版 `.mp4` 下载与浏览器端直接转 `.gif` 动图

### 方式 B：电脑本地启动（可选，使用 FFmpeg 高清引擎）

如需使用本地 FFmpeg 两阶段调色板生成更高画质的 GIF（Node.js 18+，无需 `npm install`，自动识别系统代理）：

- **Windows**：直接双击 `start-web.bat`（或在终端运行 `node web/server.js --open`）
- **macOS / Linux**：运行 `./start-web.sh`（或 `node web/server.js --open`）

启动后会自动在浏览器打开 `http://127.0.0.1:8765`（需先运行上面的启动脚本，否则本地端口未开启无法访问）：
- 粘贴推文链接自动提取多动图、多视频和高清原图
- 网页内实时循环预览每一项视频/动图
- 支持单条下载或一键批量 **全部下载 MP4** / **全部下载 GIF** / **全部下载 MP4 + GIF**
- 可自定义 GIF 宽度（720px / 480px / 320px）与帧率（25 / 15 / 10 fps）
- 同时兼容纯静态托管模式（内置纯 JS GIF 编码器）

---

## 2. 手机端 Android APK（原生 Kotlin 应用）

超轻量原生安卓客户端（约 4.6 MB，支持 Android 7.0 – 15，Material 3 深色界面）：

- **X App 直接分享下载**：在手机 X App 中点击 **分享 -> X 动图视频下载**，自动打开并提取全部媒体
- **一键粘贴提取**：支持剪贴板粘贴与回车快速提取
- **手机端离线转 GIF**：使用 Android 原生 `MediaMetadataRetriever` + 纯 Kotlin GIF89a 编码器，无需额外安装任何插件或 FFmpeg，并支持高清 / 均衡 / 表情包三档清晰度
- **直接保存到手机相册**：MP4 保存到 `Movies/XMediaDownloader/`，GIF 与原图保存到 `Pictures/XMediaDownloader/`，相册与微信表情可直接读取
- **自动中英双语界面**：中文手机自动显示为「X 动图视频下载」

### 下载安装 APK

前往 [GitHub Releases](https://github.com/Mistral0402/x-media-downloader/releases/latest) 页面直接下载最新版 `x-media-downloader-v2.1.0.apk` 安装到手机即可。

### 本地自行编译

```bash
cd android
gradle testReleaseUnitTest assembleRelease
```

*(同时配置了 `.github/workflows/build-android.yml`，推送代码到 GitHub 会自动在云端运行测试并打包 APK。)*

---

## 3. 独立命令行工具（零依赖）

### Windows（PowerShell）

```powershell
# 交互式选择：1. 都下载 / 2. 仅 GIF / 3. 仅 MP4
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/用户名/status/推文ID"

# 直接指定格式一步下载
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/用户名/status/推文ID" -Mode gif
```

### macOS / Linux / Python 3（仅用标准库）

```bash
./x-dl.sh "https://x.com/用户名/status/推文ID"
# 或
python3 x_dl.py "https://x.com/用户名/status/推文ID" --mode both -o ./downloads
```

> **FFmpeg 说明**：电脑端只下载原版 `.mp4` 或原图无需安装任何依赖；如需转 `.gif`，安装 FFmpeg 即可（Windows：`winget install Gyan.FFmpeg`，macOS：`brew install ffmpeg`，Linux：`sudo apt install ffmpeg`）。手机端 APK 内置端上编码器，无需安装 FFmpeg。

---

## 4. Antigravity 插件与其他 AI Agent

克隆到 Antigravity 全局插件目录即可：

```powershell
# Windows
git clone https://github.com/Mistral0402/x-media-downloader.git "$env:USERPROFILE\.gemini\config\plugins\x-media-downloader"
```

```bash
# macOS / Linux
git clone https://github.com/Mistral0402/x-media-downloader.git ~/.gemini/config/plugins/x-media-downloader
```

安装后在对话中直接粘贴 X 链接即可自动触发提取（遇到需登录的私密推文会自动回退浏览器登录态提取）。同时也支持 Claude Code / Cursor / Codex 作为标准 Skill 使用。

---

## 项目结构

```text
x-media-downloader/
├── web/
│   ├── server.js                          # 零依赖 Node.js 后端（自动代理 + FFmpeg GIF 引擎）
│   └── public/
│       ├── index.html                     # 电脑端网页界面（支持本地服务与静态模式）
│       └── gif-encoder.js                 # 静态模式纯 JS GIF89a 编码器
├── start-web.bat / start-web.sh           # 一键启动电脑端网页脚本
├── android/                               # 原生 Kotlin Android Studio / Gradle 工程（APK 源码）
├── .github/workflows/build-android.yml    # GitHub Actions 自动编译测试 APK 工作流
├── x-dl.ps1 / x-dl.sh / x_dl.py           # 零依赖跨平台命令行工具
├── plugin.json                            # Antigravity 插件清单
├── rules/AGENTS.md                        # AI Agent 自动触发规则
└── skills/x-media-downloader/             # AI Agent 技能文档与离线转换辅助脚本
```

## 开源协议

[MIT](./LICENSE)
