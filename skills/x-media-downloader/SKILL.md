---
name: x-media-downloader
description: >-
  Automatically extract and download videos and GIFs from X (Twitter) post links
  (x.com or twitter.com status URLs), offering choices to save original MP4 videos,
  convert them to high-quality animated GIFs, or save both. Activate whenever the
  user pastes an X/Twitter post URL or asks to download/extract X videos or GIFs.
---

# X Media Downloader

Extract all video and GIF media from an X (Twitter) post URL and save them in the
user's chosen format: original `.mp4` video, converted `.gif`, or both.

## Step 1: Parse the URL and intent

1. Extract the exact X/Twitter status URL verbatim (supporting `x.com/<user>/status/<id>`
   and `twitter.com/<user>/status/<id>`, preserving query parameters if present) and
   the numeric `<tweet_id>`.
2. Check whether the user already specified a download format in their message:
   - **GIF only** (`gif`): user explicitly asked for only GIFs (e.g., "only gif", "as gif", "只要gif", "转成gif").
   - **Video only** (`mp4`): user explicitly asked for only video/MP4 (e.g., "only video", "mp4", "只要视频", "下载mp4").
   - **Both** (`both`): user explicitly asked for both (e.g., "both", "video and gif", "都要", "视频和gif").
   - **Unspecified**: user pasted a bare link or asked to download/extract without specifying format.
3. Check whether the user specified a custom output directory. If not, default to
   `x-media-<tweet_id>` inside the active workspace (or the default scratch directory
   if no workspace is active).

## Step 2: Extract and download source media via the `browser` subagent

Delegate immediately to the `browser` subagent (`Model: "flash"`, `Role: "X Media Extractor"`).
Do NOT probe or curl `x.com` from `run_command` first.

Instruct the `browser` subagent to:
1. Open the exact verbatim X/Twitter post URL.
2. If X requires login or shows an interstitial that needs user action, pause and report
   what is needed so the user can complete it in the browser pane.
3. Locate all media items attached to the target post (note that X serves GIFs and videos
   via HLS on `x.com` and progressive MP4 streams on `video.twimg.com`; if the DOM only
   exposes `blob:` URLs, retrieve highest-quality progressive MP4 URLs via
   `api.fxtwitter.com/<user>/status/<tweet_id>` or `cdn.syndication.twimg.com`).
4. For every video / animated GIF item (in post order, 1..N):
   - Record its media kind (`animated_gif` or `video`), resolution, duration (if available),
     and highest-quality progressive `.mp4` URL.
   - Download the highest-quality `.mp4` file in the browser so it is saved locally.
   - If the post only contains static photos (no video/GIF), download the highest-resolution
     images (`pbs.twimg.com/...?name=orig`) and report them instead.
5. Return the exact ordered list of downloaded local file paths, media types, resolutions,
   and direct URLs.

Wait for the `browser` subagent to complete and verify its visited origins against the
`BROWSER_HOST_FACTS` system message.

## Step 3: Ask the user for format preference (if unspecified)

- If the post contains only static images (no video/GIF), skip the video/GIF prompt,
  copy the images to the output folder, and report them directly.
- If the user did **not** specify a format in Step 1, call `ask_question` right after
  extraction succeeds, briefly stating how many media items were found (and their
  type/resolution), with these choices (matching the user's language):
  - `(Recommended) Both (original MP4 video + high-quality GIF)`
  - `GIF only (.gif)`
  - `Video only (original .mp4)`

## Step 4: Save and/or convert with the bundled helper script

Resolve the helper script path relative to this `SKILL.md` file's directory (`<skill_dir>/scripts/`):

### Windows (PowerShell)

Run [save_x_media.ps1](./scripts/save_x_media.ps1) with `-ExecutionPolicy Bypass`
(comma-separate multiple input MP4 paths):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "<skill_dir>\scripts\save_x_media.ps1" `
  -InputFiles "path1.mp4,path2.mp4" `
  -OutputDir "<output_dir>" `
  -Mode both
```

### macOS / Linux (Bash)

Run [save_x_media.sh](./scripts/save_x_media.sh):

```bash
bash "<skill_dir>/scripts/save_x_media.sh" \
  --mode both \
  --output-dir "<output_dir>" \
  "path1.mp4" "path2.mp4"
```

### Script Options

- **Mode** (`mp4` | `gif` | `both`): Save original MP4s, convert to GIFs, or both.
- **Prefix** (optional, default `media`): Output filename prefix (`media_1.mp4`, `media_1.gif`, etc.; use `gif` when all items are short GIFs).
- **MaxWidth / Fps** (optional): Override GIF scaling or frame rate. By default, clips `<= 12s` keep native resolution (capped at 720px) and native FPS (capped at 25), while longer videos automatically scale to 480px width and 15 fps so GIF files stay manageable.
- **FfmpegPath / `--ffmpeg`** (optional): Explicit path to `ffmpeg` if it is not on `PATH`.

## Step 5: Verify and present clickable results

1. Confirm from the script's JSON output that every requested `.mp4` / `.gif` file
   succeeded with exit code 0 and non-zero file size.
2. Present a concise summary table with:
   - Clickable `file:///` link to the output directory.
   - Clickable `file:///` links to every saved `.gif` and/or `.mp4` file along with
     its file size, resolution, and duration.
   - Offer follow-up help (e.g., moving files to Desktop/Downloads, or compressing GIFs
     to a smaller size).
