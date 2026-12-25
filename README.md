<div align="center">
  <img src="assets/logo.svg" alt="X Media Downloader Logo" width="88" height="88" />
  <h1>X Media Downloader</h1>
  <p>
    <strong>One-click X (Twitter) Video, GIF &amp; Photo Downloader</strong><br />
    Online Web App · Native Android APK · Zero-Dependency CLI · AI Agent Plugin
  </p>

  <p>
    <a href="https://mistral0402.github.io/x-media-downloader/"><img src="https://img.shields.io/badge/Web%20App-Open%20Online-0ea5e9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open Web App" /></a>
    <a href="https://github.com/Mistral0402/x-media-downloader/releases/latest"><img src="https://img.shields.io/badge/Android-Download%20APK-10b981?style=for-the-badge&logo=android&logoColor=white" alt="Download Android APK" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
  </p>
</div>

---

## Choose Your Platform

| Platform | Best For | Install Needed? | GIF Engine | Quick Entry |
| :--- | :--- | :---: | :--- | :--- |
| **🌐 Online Web App** | PC & Mobile browsers | **None** | Studio JS (K-Means + RGB666 + Bayer) | [Launch Web App →](https://mistral0402.github.io/x-media-downloader/) |
| **📱 Android APK** | Share directly from X app | Install APK (~4.6 MB) | On-device Kotlin (K-Means + RGB666 + Bayer) | [Download v2.4.0 APK →](https://github.com/Mistral0402/x-media-downloader/releases/latest) |
| **💻 Local Web / CLI** | Batch scripts & FFmpeg HD | Node 18+ or PowerShell/Python | Local FFmpeg two-pass palette | `start-web.bat` / `x-dl.ps1` |
| **🤖 AI Agent Plugin** | Antigravity / Claude Code / Cursor | Clone into plugins dir | Auto-trigger on pasted X links | `plugin.json` + `SKILL.md` |

---

## Highlights

- **Studio-Quality GIF Engine (v2.4.0)**: Two-pass Median-Cut + K-Means 255-color adaptive palette, 18-bit RGB666 perceptual lookup, 4×4 Bayer ordered dithering, and inter-frame diff transparency — defaults to unscaled original resolution & native 30fps.
- **Perceptual GIF Compression Slider (0%–100%)**: When a GIF is too large, slide to reduce file size smoothly (with 1-click presets: `0% Original`, `30% Lossless-feel`, `55% Balanced HD`, `80% Compact`) using temporal noise suppression and adaptive palette compaction so visual sharpness stays crisp.
- **Native Frame Smoothness**: Captures exact native video frame timing via `requestVideoFrameCallback` (short clips) and midpoint-aligned seeking to eliminate frame drops and loop hitches.
- **Flexible Formats**: Save original `.mp4`, high-quality `.gif`, or **both** (plus full-resolution `orig` photos for image posts).
- **Zero External Dependencies**: No `npm install`, no `pip install`, no bloated native JNI binaries.

---

## Quick Start

### 🌐 1. Online Web App (Zero Install)

Open **[https://mistral0402.github.io/x-media-downloader/](https://mistral0402.github.io/x-media-downloader/)** directly in any browser:
1. Paste an X / Twitter post URL and click **Extract**.
2. Preview all videos/GIFs/photos in the post.
3. Click **Download MP4**, **Download GIF**, **MP4 + GIF**, or batch-download all items.

### 📱 2. Android App (Android 7.0 – 15)

1. Download **`x-media-downloader-v2.4.0.apk`** from [Releases](https://github.com/Mistral0402/x-media-downloader/releases/latest) and install it.
2. Inside the **X** app, tap **Share → X Media Downloader** (or copy & paste the link).
3. Choose **MP4**, **GIF**, or **MP4 + GIF** — files save directly into your phone Gallery (`Movies/XMediaDownloader` & `Pictures/XMediaDownloader`).

### 💻 3. Local Web App & Standalone CLI

<details>
<summary><strong>Expand Local Web Server &amp; CLI Commands</strong></summary>

**Local Web UI (with FFmpeg &amp; automatic Windows system proxy):**
```powershell
# Windows: double-click start-web.bat or run:
node web/server.js --open
```
```bash
# macOS / Linux
./start-web.sh
```

**Standalone CLI:**
```powershell
# Windows PowerShell (zero dependencies; omit -Mode for interactive menu)
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/user/status/1234567890" -Mode both
```
```bash
# macOS / Linux / Python 3 stdlib
./x-dl.sh "https://x.com/user/status/1234567890"
python3 x_dl.py "https://x.com/user/status/1234567890" --mode gif -o ./downloads
```

</details>

### 🤖 4. Antigravity Plugin &amp; AI Agent Skill

<details>
<summary><strong>Expand Antigravity / AI Agent Installation</strong></summary>

```powershell
# Windows (PowerShell)
git clone https://github.com/Mistral0402/x-media-downloader.git "$env:USERPROFILE\.gemini\config\plugins\x-media-downloader"
```
```bash
# macOS / Linux
git clone https://github.com/Mistral0402/x-media-downloader.git ~/.gemini/config/plugins/x-media-downloader
```

Once installed, pasting any `https://x.com/.../status/...` link in chat automatically extracts the media and lets you choose MP4, GIF, or both (with browser fallback for login-gated posts).

</details>

---

<details>
<summary><strong>📁 Project Structure &amp; Build from Source</strong></summary>

```text
x-media-downloader/
├── web/
│   ├── server.js                          # Zero-dependency Node.js backend + proxy + FFmpeg engine
│   └── public/
│       ├── index.html                     # Online & local Web UI (auto-detects mode)
│       ├── gif-encoder.js                 # Studio JS GIF89a encoder (K-Means + RGB666 + Bayer)
│       └── logo.svg                       # Web favicon
├── start-web.bat / start-web.sh           # One-click local Web UI launchers
├── android/                               # Native Kotlin Android app (Material 3, MediaStore)
├── .github/workflows/
│   ├── deploy-pages.yml                   # Auto-deploy web/public to GitHub Pages
│   └── build-android.yml                  # Auto-test & build Android APK
├── x-dl.ps1 / x-dl.sh / x_dl.py           # Zero-dependency cross-platform CLIs
├── plugin.json                            # Antigravity plugin manifest
├── rules/AGENTS.md                        # AI Agent auto-trigger rule
└── skills/x-media-downloader/             # AI Agent skill & offline FFmpeg helpers
```

Build Android APK locally (requires JDK 17 + Android SDK 34):
```bash
cd android
gradle testReleaseUnitTest assembleRelease
```

</details>

## License

[MIT](./LICENSE) © [Mistral0402](https://github.com/Mistral0402)
