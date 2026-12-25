<div align="center">
  <img src="assets/logo.svg" alt="X Media Downloader Logo" width="88" height="88" />
  <h1>X Media Downloader</h1>
  <p>
    <strong>全平台 X（Twitter）视频、动图与原图一键下载工具</strong><br />
    在线网页版 · 原生 Android APK · 零依赖命令行 · AI Agent 插件
  </p>

  <p>
    <a href="https://mistral0402.github.io/x-media-downloader/"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E7%BD%91%E9%A1%B5%E7%89%88-%E4%B8%80%E9%94%AE%E6%89%93%E5%BC%80-0ea5e9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="一键打开在线网页版" /></a>
    <a href="https://github.com/Mistral0402/x-media-downloader/releases/latest"><img src="https://img.shields.io/badge/Android%20APK-%E7%AB%8B%E5%8D%B3%E4%B8%8B%E8%BD%BD-10b981?style=for-the-badge&logo=android&logoColor=white" alt="下载手机端 APK" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
  </p>
</div>

---

## 全平台使用方式一览

| 使用形态 | 适用场景 | 需要安装？ | GIF 画质引擎 | 快速入口 |
| :--- | :--- | :---: | :--- | :--- |
| **🌐 在线网页版** | 电脑 & 手机浏览器即开即用 | **免安装** | 自研 K-Means + RGB666 + Bayer 抖动 | [一键打开网页版 →](https://mistral0402.github.io/x-media-downloader/) |
| **📱 手机端 APK** | 在 X App 里直接点「分享」下载 | 安装 APK（~4.6 MB） | 端上纯 Kotlin（K-Means + RGB666） | [下载 v2.4.0 APK →](https://github.com/Mistral0402/x-media-downloader/releases/latest) |
| **💻 本地网页 / CLI** | 批量下载 & 本地 FFmpeg | Node 18+ 或系统自带终端 | 本地 FFmpeg 双阶段调色板 | `start-web.bat` / `x-dl.ps1` |
| **🤖 AI 插件** | Antigravity / Claude Code / Cursor | 克隆到插件目录 | 粘贴 X 链接自动提取 | `plugin.json` + `SKILL.md` |

---

## 核心亮点

- **高还原 GIF 引擎（v2.4.0）**：采用两阶段 Median-Cut + K-Means 255 色专属调色板、18-bit RGB666 精确色彩查找、4×4 Bayer 有序抖动与帧间透明差分压缩——默认最高原画分辨率与原速 30fps。
- **画质优先 GIF 滑动压缩（0%–100%）**：遇到动图体积过大时，可在网页版与 Android 端直接拖动滑块按需缩小体积（内置 `原画 0%`、`保真轻压 30%`、`高清均衡 55%`、`轻量小图 80%` 一键预设），优先利用时间域背景噪点抑制与自适应调色板精简，在大幅瘦身的同时最大程度保住清晰度。
- **原速丝滑流畅度**：短动图自动通过浏览器原生逐帧捕获（`requestVideoFrameCallback`）保留原始帧间隔，配合中点对齐采样消除循环卡顿。
- **格式随心选**：支持单独下载原版 `.mp4`、高清 `.gif`，或 **MP4 + GIF 同时下载**；纯图推文自动提取 `orig` 原图。
- **零第三方包依赖**：无需 `npm install`、无需 `pip install`，纯标准库开箱即用。

---

## 快速开始

### 🌐 1. 在线网页版（免安装，一键打开）

直接点击打开 **[https://mistral0402.github.io/x-media-downloader/](https://mistral0402.github.io/x-media-downloader/)**：
1. 粘贴 X / Twitter 推文链接，点击 **立即提取**；
2. 网页内实时循环预览全部视频、动图与原图；
3. 按需点击 **下载 MP4**、**下载 GIF**、**MP4 + GIF 都下载** 或一键批量下载。

### 📱 2. 手机端 Android APK（支持 Android 7.0 – 15）

1. 前往 [Releases](https://github.com/Mistral0402/x-media-downloader/releases/latest) 下载 **`x-media-downloader-v2.4.0.apk`** 并安装；
2. 在手机 **X App** 中点击 **分享 → X 动图视频下载**（或复制链接后打开粘贴）；
3. 选择 **下载 MP4** / **下载 GIF** / **都下载**，文件自动保存到手机相册（`Movies/XMediaDownloader` 与 `Pictures/XMediaDownloader`）。

### 💻 3. 电脑本地网页版 & 独立命令行

<details>
<summary><strong>点击展开本地服务与命令行用法</strong></summary>

**本地网页版（调用本机 FFmpeg，自动识别 Windows 系统代理）：**
```powershell
# Windows：双击 start-web.bat 或终端运行
node web/server.js --open
```
```bash
# macOS / Linux
./start-web.sh
```

**独立命令行：**
```powershell
# Windows PowerShell（不填 -Mode 时自动弹出 1/2/3 格式菜单）
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/用户名/status/推文ID" -Mode both
```
```bash
# macOS / Linux / Python 3 标准库
./x-dl.sh "https://x.com/用户名/status/推文ID"
python3 x_dl.py "https://x.com/用户名/status/推文ID" --mode gif -o ./downloads
```

</details>

### 🤖 4. Antigravity 插件与其他 AI Agent

<details>
<summary><strong>点击展开 AI 插件安装命令</strong></summary>

```powershell
# Windows（PowerShell）
git clone https://github.com/Mistral0402/x-media-downloader.git "$env:USERPROFILE\.gemini\config\plugins\x-media-downloader"
```
```bash
# macOS / Linux
git clone https://github.com/Mistral0402/x-media-downloader.git ~/.gemini/config/plugins/x-media-downloader
```

安装后在对话中直接粘贴 `https://x.com/.../status/...` 链接即可自动触发提取（需登录的私密推文会自动回退浏览器提取）。

</details>

---

<details>
<summary><strong>📁 项目结构与源码编译</strong></summary>

```text
x-media-downloader/
├── web/
│   ├── server.js                          # 零依赖 Node.js 本地服务（自动代理 + FFmpeg）
│   └── public/
│       ├── index.html                     # 在线与本地共用网页界面
│       ├── gif-encoder.js                 # 自研高画质 GIF89a 编码器（K-Means + RGB666 + Bayer）
│       └── logo.svg                       # 网页图标
├── start-web.bat / start-web.sh           # 一键启动本地网页脚本
├── android/                               # 原生 Kotlin Android 工程（Material 3 + MediaStore）
├── .github/workflows/
│   ├── deploy-pages.yml                   # 自动部署 web/public 到 GitHub Pages
│   └── build-android.yml                  # 自动测试并打包 Android APK
├── x-dl.ps1 / x-dl.sh / x_dl.py           # 零依赖跨平台命令行工具
├── plugin.json                            # Antigravity 插件清单
├── rules/AGENTS.md                        # AI Agent 自动触发规则
└── skills/x-media-downloader/             # AI Agent 技能与离线转换辅助脚本
```

本地自行编译 APK（需要 JDK 17 与 Android SDK 34）：
```bash
cd android
gradle testReleaseUnitTest assembleRelease
```

</details>

## 开源协议

[MIT](./LICENSE) © [Mistral0402](https://github.com/Mistral0402)
