<p align="center">
  <img src="assets/logo.svg" alt="X Media Downloader Logo" width="96" height="96" />
</p>

<h1 align="center">X Media Downloader</h1>

<p align="center">
  An <strong>Antigravity</strong> plugin that automatically extracts videos and GIFs from X (Twitter) post links, letting you choose to save original MP4 videos, high-quality animated GIFs, or both.
</p>

<p align="center">
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

---

## Features

- **Paste & Auto-Extract**: Simply paste any `https://x.com/*/status/*` or `https://twitter.com/*/status/*` URL in chat — the bundled rule automatically triggers extraction without asking what you want to do with the link.
- **Interactive Format Picker**: Choose right after extraction whether to save:
  - **Both** (original `.mp4` + converted high-quality `.gif`)
  - **GIF only** (`.gif`)
  - **Video only** (original `.mp4`)
  - Or specify the format directly alongside the URL (e.g. `https://x.com/... save as gif`) to skip the prompt.
- **Multi-Media & Login-Safe**: Uses Antigravity's built-in browser subagent to handle multi-GIF/multi-video posts, HLS/progressive streams, and authenticated or age-gated tweets.
- **High-Quality Two-Pass GIF Conversion**: Bundled PowerShell (Windows) and Bash (macOS/Linux) scripts use FFmpeg's `palettegen` + `paletteuse` pipeline for crisp colors, automatically adapting resolution and frame rate for longer videos (`> 12s`) so GIF sizes stay reasonable.

## Prerequisites

- [Google Antigravity](https://antigravity.google/)
- **FFmpeg** (required only for `.gif` conversion; `.mp4`-only downloads work without FFmpeg):
  - **Windows**: `winget install Gyan.FFmpeg` (or Scoop/Chocolatey)
  - **macOS**: `brew install ffmpeg`
  - **Linux**: `sudo apt install ffmpeg` (or your distro's package manager)

## Installation

Clone this repository directly into your global Antigravity plugins directory:

### Windows (PowerShell)

```powershell
git clone https://github.com/Mistral0402/x-media-downloader.git "$env:USERPROFILE\.gemini\config\plugins\x-media-downloader"
```

### macOS / Linux

```bash
git clone https://github.com/Mistral0402/x-media-downloader.git ~/.gemini/config/plugins/x-media-downloader
```

Antigravity automatically discovers plugins in `~/.gemini/config/plugins/` and enables them by default on the next turn. You can toggle or manage the plugin anytime in **Customizations / Plugins**.

## Usage

Just paste an X/Twitter post link in Antigravity:

```text
https://x.com/username/status/1234567890
```

Or include your preferred format in the same message:

```text
https://x.com/username/status/1234567890 download as gif
https://x.com/username/status/1234567890 save mp4 only
https://x.com/username/status/1234567890 download both video and gif
```

## Project Structure

```text
x-media-downloader/
├── plugin.json                            # Antigravity plugin manifest
├── README.md                              # English documentation
├── README.zh-CN.md                        # Chinese documentation
├── LICENSE                                # MIT License
├── assets/
│   └── logo.svg                           # Plugin icon
├── rules/
│   └── AGENTS.md                          # Always-on auto-trigger rule for X URLs
└── skills/
    └── x-media-downloader/
        ├── SKILL.md                       # Extraction & conversion workflow
        └── scripts/
            ├── save_x_media.ps1           # Windows PowerShell FFmpeg helper
            └── save_x_media.sh            # macOS / Linux Bash FFmpeg helper
```

## Helper Script CLI (Optional)

You can also run the conversion helpers standalone:

**Windows (PowerShell):**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\skills\x-media-downloader\scripts\save_x_media.ps1 `
  -InputFiles "clip1.mp4,clip2.mp4" `
  -OutputDir ".\output" `
  -Mode both `
  -Prefix gif
```

**macOS / Linux (Bash):**

```bash
bash ./skills/x-media-downloader/scripts/save_x_media.sh \
  --mode both \
  --output-dir ./output \
  --prefix gif \
  clip1.mp4 clip2.mp4
```

## License

[MIT](./LICENSE)
