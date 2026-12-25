<p align="center">
  <img src="assets/logo.svg" alt="X Media Downloader Logo" width="96" height="96" />
</p>

<h1 align="center">X Media Downloader</h1>

<p align="center">
  <strong>Zero-dependency standalone CLI</strong> (Windows / macOS / Linux) + <strong>AI Agent Plugin</strong> (Antigravity, Claude Code, Cursor, Codex) to download videos, animated GIFs, and photos from X (Twitter) posts — with interactive choices to save original MP4s, high-quality GIFs, or both.
</p>

<p align="center">
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

---

## Features

- **Works Anywhere — No Antigravity Required**: Run directly from your terminal on Windows (`x-dl.ps1`), macOS/Linux (`x-dl.sh`), or anywhere with Python 3 (`x_dl.py`). **Zero `pip` or `npm` packages needed.**
- **Interactive Format Choice & CLI Flags**: Paste a link and pick:
  1. **Both** — original `.mp4` + high-quality `.gif`
  2. **GIF only** — `.gif`
  3. **Video only** — original `.mp4`
  (Photos in image-only tweets are automatically saved at original `orig` resolution.)
- **Multi-API Reliability**: Automatically falls back across FxTwitter, VxTwitter, and Twitter Syndication APIs to fetch the highest-bitrate progressive MP4 for every media item in multi-GIF / multi-video posts.
- **High-Quality Two-Pass GIF Conversion**: Uses FFmpeg `palettegen` + `paletteuse` with adaptive scaling (keeps crisp native resolution/FPS for short clips `<= 12s`; automatically scales longer videos to 480px / 15fps to keep GIF sizes reasonable).
- **AI Agent Ready**: Also ships as a drop-in **Antigravity plugin** (`plugin.json` + auto-trigger `AGENTS.md` + `SKILL.md`) and standard **Agent Skill** for Claude Code, Cursor, or Codex — with browser fallback for login-gated tweets.

---

## Quick Start (Standalone CLI — No AI Tool Needed)

### 1. Clone or Download

```bash
git clone https://github.com/Mistral0402/x-media-downloader.git
cd x-media-downloader
```

### 2. Run Directly

#### Windows (PowerShell — zero dependencies)

Interactive mode (prompts you to choose Both / GIF / MP4):

```powershell
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890"
```

Non-interactive mode:

```powershell
# Save GIFs only
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890" -Mode gif

# Save original MP4 videos only (does not even require FFmpeg)
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890" -Mode mp4

# Save both MP4 and GIF to a custom folder
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890" -Mode both -OutputDir .\downloads
```

#### macOS / Linux (Bash / Python 3 stdlib — zero pip packages)

```bash
# Interactive mode
./x-dl.sh "https://x.com/username/status/1234567890"

# Or run Python directly (works on Windows, macOS, and Linux)
python3 x_dl.py "https://x.com/username/status/1234567890" --mode both -o ./downloads
```

### FFmpeg Prerequisite (GIF conversion only)

Downloading `.mp4` videos and photos requires **nothing extra**. Converting videos to `.gif` requires **FFmpeg**:

- **Windows**: `winget install Gyan.FFmpeg` (or Scoop / Chocolatey — `x-dl.ps1` also auto-detects `ffmpeg.exe` on PATH or common install folders)
- **macOS**: `brew install ffmpeg`
- **Linux**: `sudo apt install ffmpeg`

---

## Using as an AI Agent Plugin / Skill (Optional)

### Antigravity Plugin

Clone directly into your global plugins directory:

```powershell
# Windows (PowerShell)
git clone https://github.com/Mistral0402/x-media-downloader.git "$env:USERPROFILE\.gemini\config\plugins\x-media-downloader"
```

```bash
# macOS / Linux
git clone https://github.com/Mistral0402/x-media-downloader.git ~/.gemini/config/plugins/x-media-downloader
```

Once installed, simply paste any `https://x.com/.../status/...` link in chat — the bundled rule automatically extracts the media and lets you choose MP4, GIF, or both.

### Claude Code / Cursor / Codex

Copy `skills/x-media-downloader/` (and optionally `x-dl.ps1` / `x_dl.py`) into your agent's skills directory, or clone this repo and point your agent at `skills/x-media-downloader/SKILL.md`.

---

## CLI Options

| PowerShell (`x-dl.ps1`) | Python / Bash (`x_dl.py` / `x-dl.sh`) | Description |
| :--- | :--- | :--- |
| `-Url <url>` (or positional) | `<url>` | X / Twitter status URL |
| `-Mode mp4\|gif\|both` | `-m, --mode mp4\|gif\|both` | Output format (omit for interactive prompt) |
| `-OutputDir <dir>` | `-o, --output-dir <dir>` | Destination folder (default: `./x-media-<tweet_id>`) |
| `-Prefix <name>` | `--prefix <name>` | Filename prefix (auto `gif` or `media`) |
| `-Fps <int>` | `--fps <int>` | Override GIF frame rate (`0` = auto) |
| `-MaxWidth <int>` | `--max-width <int>` | Override GIF max width in px (`0` = auto) |
| `-FfmpegPath <path>` | `--ffmpeg <path>` | Explicit path to `ffmpeg` binary |
| `-Json` | `--json` | Print machine-readable JSON summary |

---

## Project Structure

```text
x-media-downloader/
├── x-dl.ps1                               # Standalone Windows CLI (PowerShell, zero deps)
├── x-dl.sh                                # Standalone macOS / Linux CLI wrapper
├── x_dl.py                                # Standalone cross-platform CLI (Python 3 stdlib only)
├── plugin.json                            # Antigravity plugin manifest
├── README.md                              # English documentation
├── README.zh-CN.md                        # Chinese documentation
├── LICENSE                                # MIT License
├── assets/
│   └── logo.svg                           # Plugin icon
├── rules/
│   └── AGENTS.md                          # Auto-trigger rule for Antigravity / AI Agents
└── skills/
    └── x-media-downloader/
        ├── SKILL.md                       # AI agent skill runbook
        └── scripts/
            ├── save_x_media.ps1           # Offline MP4 -> GIF/MP4 helper (Windows)
            └── save_x_media.sh            # Offline MP4 -> GIF/MP4 helper (macOS / Linux)
```

## License

[MIT](./LICENSE)
