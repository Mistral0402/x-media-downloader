#!/usr/bin/env python3
"""
Standalone X (Twitter) Video & GIF Downloader — zero third-party Python dependencies.

Works on Windows, macOS, and Linux with Python 3.8+ (standard library only).
FFmpeg is only required when converting videos to animated .gif files.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


USER_AGENT = "x-media-downloader/1.1 (+https://github.com/Mistral0402/x-media-downloader)"
DL_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"


def parse_x_url(raw_url: str) -> Tuple[str, str]:
    match = re.search(
        r"(?:https?://)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)/([^/\s?]+)/status/(\d+)",
        raw_url.strip(),
        re.IGNORECASE,
    )
    if not match:
        raise ValueError(f"Invalid X / Twitter status URL: {raw_url}")
    return match.group(1), match.group(2)


def http_get_json(url: str, timeout: int = 20) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dest: Path, timeout: int = 60) -> int:
    req = urllib.request.Request(url, headers={"User-Agent": DL_USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp, open(dest, "wb") as out:
        shutil.copyfileobj(resp, out)
    return dest.stat().st_size


def pick_best_mp4(variants: List[Dict[str, Any]], fallback_url: Optional[str] = None) -> Optional[str]:
    mp4s = [
        v for v in (variants or [])
        if v.get("content_type") == "video/mp4" or (v.get("url") and re.search(r"\.mp4(\?|$)", str(v.get("url"))))
    ]
    if mp4s:
        mp4s.sort(key=lambda v: int(v.get("bitrate") or 0), reverse=True)
        return str(mp4s[0]["url"])
    return fallback_url


def fetch_tweet_media(user: str, tweet_id: str) -> Tuple[str, List[Dict[str, Any]]]:
    items: List[Dict[str, Any]] = []

    # 1. FxTwitter API
    try:
        fx = http_get_json(f"https://api.fxtwitter.com/{user}/status/{tweet_id}")
        media = (fx.get("tweet") or {}).get("media") or {}
        raw_list = media.get("all") or ((media.get("videos") or []) + (media.get("photos") or []))
        for m in raw_list:
            mtype = str(m.get("type") or "video")
            if mtype == "photo":
                url = str(m.get("url") or "")
                if url and "name=" not in url:
                    url += ("&" if "?" in url else "?") + "name=orig"
                items.append({
                    "kind": "photo",
                    "url": url,
                    "width": int(m.get("width") or 0),
                    "height": int(m.get("height") or 0),
                    "duration": 0.0,
                })
            else:
                best = pick_best_mp4(m.get("variants") or [], m.get("url"))
                if best:
                    items.append({
                        "kind": "gif" if mtype in ("gif", "animated_gif") else "video",
                        "url": best,
                        "width": int(m.get("width") or 0),
                        "height": int(m.get("height") or 0),
                        "duration": round(float(m.get("duration") or 0.0), 2),
                    })
        if items:
            return "fxtwitter", items
    except Exception:
        pass

    # 2. VxTwitter API
    try:
        vx = http_get_json(f"https://api.vxtwitter.com/{user}/status/{tweet_id}")
        for m in vx.get("media_extended") or []:
            mtype = str(m.get("type") or "video")
            size = m.get("size") or {}
            if mtype == "image":
                items.append({
                    "kind": "photo",
                    "url": str(m.get("url") or ""),
                    "width": int(size.get("width") or 0),
                    "height": int(size.get("height") or 0),
                    "duration": 0.0,
                })
            elif m.get("url"):
                dur_ms = float(m.get("duration_millis") or 0.0)
                items.append({
                    "kind": "gif" if mtype == "gif" else "video",
                    "url": str(m["url"]),
                    "width": int(size.get("width") or 0),
                    "height": int(size.get("height") or 0),
                    "duration": round(dur_ms / 1000.0, 2),
                })
        if items:
            return "vxtwitter", items
    except Exception:
        pass

    # 3. Twitter Syndication API
    try:
        syn = http_get_json(f"https://cdn.syndication.twimg.com/tweet-result?id={tweet_id}&lang=en&token=x")
        for m in syn.get("mediaDetails") or []:
            mtype = str(m.get("type") or "")
            orig = m.get("original_info") or {}
            if mtype == "photo" and m.get("media_url_https"):
                items.append({
                    "kind": "photo",
                    "url": f"{m['media_url_https']}?name=orig",
                    "width": int(orig.get("width") or 0),
                    "height": int(orig.get("height") or 0),
                    "duration": 0.0,
                })
            elif m.get("video_info"):
                vinfo = m["video_info"]
                best = pick_best_mp4(vinfo.get("variants") or [])
                if best:
                    dur_ms = float(vinfo.get("duration_millis") or 0.0)
                    items.append({
                        "kind": "gif" if mtype == "animated_gif" else "video",
                        "url": best,
                        "width": int(orig.get("width") or 0),
                        "height": int(orig.get("height") or 0),
                        "duration": round(dur_ms / 1000.0, 2),
                    })
        if items:
            return "syndication", items
    except Exception:
        pass

    return "", []


def find_ffmpeg(explicit: Optional[str] = None) -> Optional[str]:
    if explicit:
        if Path(explicit).is_file():
            return explicit
        raise FileNotFoundError(f"Specified ffmpeg not found: {explicit}")
    env_ff = os.environ.get("FFMPEG_PATH")
    if env_ff and Path(env_ff).is_file():
        return env_ff
    found = shutil.which("ffmpeg")
    if found:
        return found
    if os.name == "nt":
        candidates = [
            Path(r"C:\ffmpeg\bin\ffmpeg.exe"),
            Path(r"C:\Program Files\ffmpeg\bin\ffmpeg.exe"),
            Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / "ffmpeg.exe",
            Path.home() / "scoop" / "shims" / "ffmpeg.exe",
            Path(r"C:\ProgramData\chocolatey\bin\ffmpeg.exe"),
        ]
        for c in candidates:
            if c.is_file():
                return str(c)
    return None


def probe_media(ffmpeg: str, path: Path) -> Tuple[float, int, int, float]:
    proc = subprocess.run([ffmpeg, "-i", str(path)], capture_output=True, text=True)
    raw = (proc.stderr or "") + (proc.stdout or "")
    duration = 0.0
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", raw)
    if m:
        duration = round(int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)), 2)
    width = height = 0
    m = re.search(r"Video:[^\r\n]*?,\s*(\d{2,5})x(\d{2,5})(?:[\s,\[])", raw)
    if m:
        width, height = int(m.group(1)), int(m.group(2))
    fps = 0.0
    m = re.search(r"(\d+(?:\.\d+)?)\s*fps", raw)
    if m:
        fps = float(m.group(1))
    return duration, width, height, fps


def convert_to_gif(ffmpeg: str, src: Path, dst: Path, fps_override: int = 0, max_width_override: int = 0) -> Tuple[float, int, int]:
    duration, width, height, src_fps = probe_media(ffmpeg, src)
    filters: List[str] = []

    target_fps = fps_override
    if target_fps <= 0:
        if duration > 12:
            target_fps = 15
        elif src_fps > 25:
            target_fps = 25
    if target_fps > 0:
        filters.append(f"fps={target_fps}")

    target_width = max_width_override
    if target_width <= 0:
        if duration > 12 and width > 480:
            target_width = 480
        elif width > 720:
            target_width = 720
    if target_width > 0:
        filters.append(f"scale={target_width}:-1:flags=lanczos")

    prefix = (",".join(filters) + ",") if filters else ""
    vf = f"{prefix}split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3"

    subprocess.run([ffmpeg, "-y", "-v", "error", "-i", str(src), "-vf", vf, "-loop", "0", str(dst)], check=True)
    subprocess.run([ffmpeg, "-v", "error", "-i", str(dst), "-f", "null", "-"], check=True)
    return duration, width, height


def main() -> int:
    parser = argparse.ArgumentParser(description="Download videos & GIFs from an X (Twitter) post URL.")
    parser.add_argument("url", nargs="?", help="X / Twitter status URL")
    parser.add_argument("-m", "--mode", choices=["mp4", "gif", "both"], default="", help="Output format (omit to choose interactively)")
    parser.add_argument("-o", "--output-dir", default="", help="Destination folder (default: ./x-media-<tweet_id>)")
    parser.add_argument("--prefix", default="", help="Output filename prefix")
    parser.add_argument("--fps", type=int, default=0, help="Override GIF frame rate (0 = auto)")
    parser.add_argument("--max-width", type=int, default=0, help="Override GIF max width in px (0 = auto)")
    parser.add_argument("--ffmpeg", default="", help="Explicit path to ffmpeg binary")
    parser.add_argument("--json", action="store_true", help="Output machine-readable JSON summary")
    args = parser.parse_args()

    def log(msg: str) -> None:
        if not args.json:
            print(msg)

    raw_url = args.url
    if not raw_url:
        if args.json:
            print("Error: URL argument is required with --json", file=sys.stderr)
            return 1
        raw_url = input("Paste X / Twitter post URL: ").strip()

    user, tweet_id = parse_x_url(raw_url)
    log(f"Extracting media from tweet {tweet_id} (@{user})...")
    source_api, items = fetch_tweet_media(user, tweet_id)
    if not items:
        print(
            f"No downloadable media found for tweet {tweet_id}. "
            "The post may be private, deleted, age-restricted (requires login), or text-only.",
            file=sys.stderr,
        )
        return 1

    videos = [i for i in items if i["kind"] != "photo"]
    log(f"Found {len(items)} media item(s) via {source_api}:")
    for idx, it in enumerate(items, 1):
        res = f"{it['width']}x{it['height']}" if it["width"] > 0 else "unknown"
        dur = f" {it['duration']}s" if it["duration"] > 0 else ""
        log(f"  [{idx}] {it['kind']} ({res}{dur})")

    mode = args.mode
    if videos and not mode:
        if args.json:
            mode = "both"
        else:
            print("\nChoose download format:")
            print("  [1] Both - Original MP4 + High-Quality GIF (default)")
            print("  [2] GIF only (.gif)")
            print("  [3] Video only (.mp4)")
            choice = input("Enter 1, 2, or 3 [1]: ").strip()
            mode = {"2": "gif", "3": "mp4"}.get(choice, "both")

    ffmpeg = find_ffmpeg(args.ffmpeg or None)
    if videos and mode in ("gif", "both") and not ffmpeg:
        print(
            "Error: ffmpeg not found. Install FFmpeg (winget/brew/apt) or pass --ffmpeg. "
            "Use --mode mp4 to download without FFmpeg.",
            file=sys.stderr,
        )
        return 1

    out_dir = Path(args.output_dir or f"x-media-{tweet_id}").resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    prefix = args.prefix or ("gif" if videos and all(v["kind"] == "gif" for v in videos) else "media")
    results: List[Dict[str, Any]] = []

    for idx, it in enumerate(items, 1):
        base = f"{prefix}_{idx}"
        if it["kind"] == "photo":
            ext = "jpg"
            m = re.search(r"format=(\w+)", it["url"])
            if m:
                ext = m.group(1)
            else:
                m2 = re.search(r"\.(png|webp|jpg|jpeg)(\?|$)", it["url"], re.IGNORECASE)
                if m2:
                    ext = m2.group(1).lower()
            photo_path = out_dir / f"{base}.{ext}"
            size = download_file(it["url"], photo_path)
            log(f"Saved photo: {photo_path} ({size / 1024:.1f} KB)")
            results.append({
                "index": idx,
                "kind": "photo",
                "resolution": f"{it['width']}x{it['height']}" if it["width"] > 0 else "unknown",
                "durationSec": 0.0,
                "photoPath": str(photo_path),
                "photoBytes": size,
                "mp4Path": None,
                "mp4Bytes": 0,
                "gifPath": None,
                "gifBytes": 0,
            })
            continue

        tmp_mp4 = out_dir / f"{base}.tmp.mp4"
        final_mp4 = out_dir / f"{base}.mp4"
        final_gif = out_dir / f"{base}.gif"
        download_file(it["url"], tmp_mp4)

        mp4_path_str: Optional[str] = None
        mp4_bytes = 0
        gif_path_str: Optional[str] = None
        gif_bytes = 0
        duration = it["duration"]
        resolution = f"{it['width']}x{it['height']}" if it["width"] > 0 else "unknown"

        if mode in ("gif", "both"):
            assert ffmpeg is not None
            d, w, h = convert_to_gif(ffmpeg, tmp_mp4, final_gif, args.fps, args.max_width)
            gif_path_str = str(final_gif)
            gif_bytes = final_gif.stat().st_size
            if d > 0:
                duration = d
            if w > 0:
                resolution = f"{w}x{h}"
            log(f"Saved GIF:   {final_gif} ({gif_bytes / 1024:.1f} KB)")

        if mode in ("mp4", "both"):
            tmp_mp4.replace(final_mp4)
            mp4_path_str = str(final_mp4)
            mp4_bytes = final_mp4.stat().st_size
            log(f"Saved MP4:   {final_mp4} ({mp4_bytes / 1024:.1f} KB)")
        else:
            tmp_mp4.unlink(missing_ok=True)

        results.append({
            "index": idx,
            "kind": it["kind"],
            "resolution": resolution,
            "durationSec": duration,
            "photoPath": None,
            "photoBytes": 0,
            "mp4Path": mp4_path_str,
            "mp4Bytes": mp4_bytes,
            "gifPath": gif_path_str,
            "gifBytes": gif_bytes,
        })

    summary = {
        "tweetId": tweet_id,
        "user": user,
        "sourceApi": source_api,
        "mode": mode if videos else "photo",
        "outputDir": str(out_dir),
        "ffmpeg": ffmpeg,
        "count": len(results),
        "items": results,
    }

    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(f"\nDone! Saved {len(results)} item(s) to: {out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
