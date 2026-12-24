<p align="center">
  <img src="assets/logo.svg" alt="X Media Downloader Logo" width="96" height="96" />
</p>

<h1 align="center">X Media Downloader</h1>

<p align="center">
  一个 <strong>Antigravity</strong> 插件：在对话中直接粘贴 X（Twitter）推文链接即可自动提取里面的视频与动图，并支持选择下载原版 MP4 视频、高清 GIF 动图，或两者都下载。
</p>

<p align="center">
  <a href="./README.md">English</a> | <strong>简体中文</strong>
</p>

---

## 功能特性

- **粘贴链接即自动提取**：发送任意 `https://x.com/*/status/*` 或 `https://twitter.com/*/status/*` 链接，内置规则会自动触发提取流程，无需额外说明。
- **灵活选择下载格式**：提取完成后弹出交互选项：
  - **视频和 GIF 都下载**（保留原版 `.mp4` + 转为高清 `.gif`）
  - **仅下载 GIF 动图**（`.gif`）
  - **仅下载视频**（原版 `.mp4`）
  - 也可在粘贴链接时直接说明格式（例如“只要 gif”、“下载视频”、“都要”），跳过询问一步保存。
- **支持多图/多视频与登录场景**：通过 Antigravity 内置浏览器子代理自动提取多动图推文、HLS/MP4 流，遇到需要登录的推文会自动暂停等待登录。
- **跨平台高清 GIF 转换**：内置 Windows PowerShell 与 macOS/Linux Bash 脚本，使用 FFmpeg 两阶段调色板（`palettegen` + `paletteuse`）保证画质；12 秒以内短动图保留原帧率与清晰度，长视频自动适配为 480px / 15fps 防止体积过大。

## 环境依赖

- [Google Antigravity](https://antigravity.google/)
- **FFmpeg**（仅转换 `.gif` 时需要；若只下载 `.mp4` 原视频则无需安装）：
  - **Windows**：`winget install Gyan.FFmpeg`（或使用 Scoop / Chocolatey）
  - **macOS**：`brew install ffmpeg`
  - **Linux**：`sudo apt install ffmpeg`

## 安装方法

将本仓库克隆到 Antigravity 的全局插件目录即可：

### Windows（PowerShell）

```powershell
git clone https://github.com/Mistral0402/x-media-downloader.git "$env:USERPROFILE\.gemini\config\plugins\x-media-downloader"
```

### macOS / Linux

```bash
git clone https://github.com/Mistral0402/x-media-downloader.git ~/.gemini/config/plugins/x-media-downloader
```

Antigravity 会自动发现 `~/.gemini/config/plugins/` 下的新插件并默认启用，随时可在 **Customizations / Plugins** 页面开关或管理。

## 使用示例

直接在 Antigravity 对话中粘贴推文链接：

```text
https://x.com/username/status/1234567890
```

或者直接指定想要的格式：

```text
https://x.com/username/status/1234567890 只要 gif
https://x.com/username/status/1234567890 只要原版视频
https://x.com/username/status/1234567890 视频和 gif 都要
```

## 目录结构

```text
x-media-downloader/
├── plugin.json                            # Antigravity 插件清单
├── README.md                              # 英文说明文档
├── README.zh-CN.md                        # 中文说明文档
├── LICENSE                                # MIT 开源协议
├── assets/
│   └── logo.svg                           # 插件图标
├── rules/
│   └── AGENTS.md                          # 自动识别 X 链接的常驻规则
└── skills/
    └── x-media-downloader/
        ├── SKILL.md                       # 提取与转换执行流程
        └── scripts/
            ├── save_x_media.ps1           # Windows PowerShell 转换脚本
            └── save_x_media.sh            # macOS / Linux Bash 转换脚本
```

## 开源协议

[MIT](./LICENSE)
