---
name: x-media-downloader
description: >-
  Automatically extract and download videos, GIFs, and photos from X (Twitter)
  post links (x.com or twitter.com status URLs), offering choices to save
  original MP4 videos, convert them to high-quality animated GIFs, or save both.
  Works standalone via bundled CLIs (Windows PowerShell, macOS/Linux Bash/Python)
  or with a browser subagent fallback for login-gated tweets.
---

# X Media Downloader

Extract all video, animated GIF, and photo media from an X (Twitter) post URL
and save them in the user's chosen format: original `.mp4`, converted `.gif`,
or both.

## Step 1: Parse the URL and intent

1. Extract the exact X/Twitter status URL verbatim (`x.com/<user>/status/<id>`
   or `twitter.com/<user>/status/<id>`) and the numeric `<tweet_id>`.
2. Detect whether the user already specified a format:
   - **GIF only** (`gif`): e.g. "only gif", "as gif", "只要gif", "转成gif".
   - **Video only** (`mp4`): e.g. "only video", "mp4", "只要视频", "下载mp4".
   - **Both** (`both`): e.g. "both", "video and gif", "都要", "视频和gif".
   - **Unspecified**: bare link or generic "download/extract" request.
3. Choose the output directory (user-specified, or `x-media-<tweet_id>` in the
   active workspace / default scratch directory).

## Step 2: Choose extraction path

Resolve `<plugin_root>` relative to this `SKILL.md` file (`../..` from
`skills/x-media-downloader/SKILL.md`).

### Path A: Standalone CLI (fastest — works in any agent or terminal with network access)

If the user did **not** specify a format yet, ask them first (or inspect with the
browser subagent first if running in an offline terminal sandbox):
- `(Recommended) Both (original MP4 video + high-quality GIF)`
- `GIF only (.gif)`
- `Video only (original .mp4)`

Then run the standalone CLI directly:

- **Windows (PowerShell)**:
  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin_root>\x-dl.ps1" `
    -Url "<tweet_url>" `
    -Mode <mp4|gif|both> `
    -OutputDir "<output_dir>" `
    -Json
  ```
- **macOS / Linux (Bash / Python 3 stdlib)**:
  ```bash
  python3 "<plugin_root>/x_dl.py" "<tweet_url>" \
    --mode <mp4|gif|both> \
    --output-dir "<output_dir>" \
    --json
  ```

### Path B: Browser subagent + local converter (for network-sandboxed terminals or login-gated / age-restricted tweets)

If Path A is blocked by a network sandbox, or if the tweet is private / age-gated
and requires browser authentication (in Antigravity):

1. Delegate to the `browser` subagent (`Model: "flash"`, `Role: "X Media Extractor"`)
   to open the verbatim X URL, pause if sign-in is required, locate all media items
   (via DOM or `api.fxtwitter.com` / `cdn.syndication.twimg.com`), download the
   highest-quality progressive `.mp4` (or `orig` photo) files, and return the ordered
   local file paths, types, and resolutions.
2. If the user did not specify a format and videos/GIFs were found, call `ask_question`
   with the 3 format choices (`Both`, `GIF only`, `Video only`).
3. Run the bundled offline converter on the downloaded MP4 paths:
   - **Windows**:
     ```powershell
     powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin_root>\skills\x-media-downloader\scripts\save_x_media.ps1" `
       -InputFiles "path1.mp4,path2.mp4" `
       -OutputDir "<output_dir>" `
       -Mode <mp4|gif|both>
     ```
   - **macOS / Linux**:
     ```bash
     bash "<plugin_root>/skills/x-media-downloader/scripts/save_x_media.sh" \
       --mode <mp4|gif|both> \
       --output-dir "<output_dir>" \
       "path1.mp4" "path2.mp4"
     ```

## Step 3: Verify and present results

1. Confirm every output file succeeded with exit code 0 and non-zero size.
2. Present a concise summary table with clickable `file:///` links to the output
   folder and every saved `.gif`, `.mp4`, or photo file (with size, resolution,
   and duration).
