# X Media Auto-Extraction Rule

When the user sends a message containing an X / Twitter post URL (`https://x.com/*/status/*` or `https://twitter.com/*/status/*`) — either as a standalone link or alongside a download/extract/save request — automatically read and follow the `x-media-downloader` skill.

Do not ask the user what they want to do with a bare X/Twitter post URL; immediately begin extracting its media (videos/GIFs) and offer the format choice (MP4 video, GIF, or both) unless the user explicitly requested a non-media task (such as summarizing or translating the post text).
