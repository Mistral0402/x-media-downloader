<p align="center">
  <img src="assets/logo.svg" alt="X Media Downloader Logo" width="96" height="96" />
</p>

<h1 align="center">X Media Downloader</h1>

<p align="center">
  All-in-one <strong>X (Twitter) Video, GIF &amp; Photo Downloader</strong>:
  <strong>PC Web App</strong> · <strong>Android APK</strong> · <strong>Standalone CLI</strong> · <strong>AI Agent Plugin</strong>.
  Extract any X post and save original MP4s, converted high-quality GIFs, or both.
</p>

<p align="center">
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="https://mistral0402.github.io/x-media-downloader/" target="_blank"><strong>🚀 Open Online Web App (No Install Required)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Mistral0402/x-media-downloader/releases/latest"><strong>📱 Download Android APK</strong></a>
</p>

---

## 1. Web App (Online 1-Click or Local FFmpeg Mode)

### Option A: Open Online Immediately (Zero Install)

Click to open in a new page and use directly in Chrome / Edge / Safari / Mobile Browser:

👉 **https://mistral0402.github.io/x-media-downloader/**

- Runs 100% in your browser (supports live preview, direct `.mp4` download, and in-browser `.gif` conversion)

### Option B: Run Locally with FFmpeg HD Engine (Optional)

If you want FFmpeg's two-pass palette engine or automatic system-proxy support on PC (Node.js 18+, zero `npm install`):

- **Windows**: Double-click `start-web.bat` (or run `node web/server.js --open`)
- **macOS / Linux**: Run `./start-web.sh` (or `node web/server.js --open`)

Then open `http://127.0.0.1:8765` in your browser (it opens automatically after the local server starts):
- Paste any X/Twitter link (auto-extracts multi-GIF, multi-video, and photo posts)
- Live autoplay preview for every item
- Per-item and one-click batch buttons: **Download MP4**, **Download GIF**, or **Download Both (MP4 + GIF)**
- Customizable GIF width (720px / 480px / 320px) and frame rate (25 / 15 / 10 fps)
- Also supports pure static mode (direct browser extraction + built-in JS GIF encoder) when hosted statically

---

## 2. Android App (Native Kotlin APK)

A lightweight (~4.6 MB) native Android app (Android 7.0 – 15) built with Kotlin & Material 3:

- **Share directly from the X app**: Tap **Share -> X Media Downloader** on any post to extract immediately
- **Paste & Extract**: One-tap clipboard paste + instant extraction
- **On-device MP4 -> Animated GIF conversion**: Uses Android `MediaMetadataRetriever` + a pure-Kotlin GIF89a encoder (zero heavy native bloat)
- **Direct Gallery Save**: Saves MP4 videos to `Movies/XMediaDownloader/` and GIFs/Photos to `Pictures/XMediaDownloader/` via Android `MediaStore`
- **Bilingual UI**: Automatically displays Chinese (`X 动图视频下载`) or English based on phone locale

### Install APK

Download the latest APK (`x-media-downloader-v2.1.0.apk`) directly from the [GitHub Releases](https://github.com/Mistral0402/x-media-downloader/releases/latest) page and install it on your Android phone.

### Build from Source

```bash
cd android
gradle testReleaseUnitTest assembleRelease
```

*(Also automatically built via `.github/workflows/build-android.yml` on GitHub Actions.)*

---

## 3. Standalone CLI (Zero Dependencies)

### Windows (PowerShell)

```powershell
# Interactive format picker (Both / GIF / MP4)
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890"

# Direct format flags
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890" -Mode gif
```

### macOS / Linux / Python 3 (stdlib only)

```bash
./x-dl.sh "https://x.com/username/status/1234567890"
# or
python3 x_dl.py "https://x.com/username/status/1234567890" --mode both -o ./downloads
```

> **FFmpeg Note**: Downloading `.mp4` videos and original photos requires **nothing extra**. Converting videos to `.gif` on PC requires FFmpeg (`winget install Gyan.FFmpeg` / `brew install ffmpeg` / `sudo apt install ffmpeg`). The Android app converts GIFs natively on-device without FFmpeg.

---

## 4. Antigravity Plugin & AI Agent Skill

Clone into Antigravity's global plugins folder:

```powershell
# Windows
git clone https://github.com/Mistral0402/x-media-downloader.git "$env:USERPROFILE\.gemini\config\plugins\x-media-downloader"
```

```bash
# macOS / Linux
git clone https://github.com/Mistral0402/x-media-downloader.git ~/.gemini/config/plugins/x-media-downloader
```

Paste any X link in chat and the bundled rule (`rules/AGENTS.md`) + skill (`skills/x-media-downloader/SKILL.md`) automatically extract media and prompt for MP4 / GIF / Both (with browser fallback for login-gated posts). Also works with Claude Code, Cursor, and Codex.

---

## Project Structure

```text
x-media-downloader/
├── web/
│   ├── server.js                          # Zero-dependency Node.js backend + proxy + FFmpeg GIF engine
│   └── public/
│       ├── index.html                     # Modern PC Web UI (supports local server & static fallback)
│       └── gif-encoder.js                 # Pure-JS GIF89a encoder for static mode
├── start-web.bat / start-web.sh           # One-click PC Web UI launchers
├── android/                               # Native Kotlin Android Studio / Gradle project (APK)
├── .github/workflows/build-android.yml    # GitHub Actions CI for Android APK builds
├── x-dl.ps1 / x-dl.sh / x_dl.py           # Zero-dependency standalone CLIs
├── plugin.json                            # Antigravity plugin manifest
├── rules/AGENTS.md                        # AI Agent auto-trigger rule
└── skills/x-media-downloader/             # AI Agent skill & offline conversion helpers
```

## License

[MIT](./LICENSE)
