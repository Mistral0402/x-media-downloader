<p align="center">
  <img src="assets/logo.svg" alt="X Media Downloader Logo" width="96" height="96" />
</p>

<h1 align="center">X Media Downloader</h1>

<p align="center">
  <strong>零依赖独立命令行工具</strong>（支持 Windows / macOS / Linux，可完全脱离 Antigravity 使用）+ <strong>AI Agent 插件</strong>（支持 Antigravity、Claude Code、Cursor、Codex）：一键提取 X（Twitter）推文中的视频、动图与高清图片，支持自由选择下载原版 MP4、高清 GIF，或两者都下载。
</p>

<p align="center">
  <a href="./README.md">English</a> | <strong>简体中文</strong>
</p>

---

## 核心特性

- **完全独立运行，不依赖 Antigravity**：提供 Windows 原生 PowerShell 脚本（`x-dl.ps1`）、macOS/Linux 脚本（`x-dl.sh`）和跨平台 Python 3 标准库脚本（`x_dl.py`），**无需安装任何 `pip` 或 `npm` 第三方包**。
- **交互式选择格式 & 命令行参数**：粘贴推文链接即可选择：
  1. **两者都下载**（原版 `.mp4` + 转换后的高清 `.gif`）
  2. **仅下载 GIF**（`.gif`）
  3. **仅下载视频**（原版 `.mp4`）
  （纯图片推文自动保存最高清晰度 `orig` 原图。）
- **多接口自动容错**：依次通过 FxTwitter、VxTwitter、Twitter Syndication 接口提取最高码率 MP4，支持一条推文包含多个 GIF / 视频的批量下载。
- **高质量两阶段 GIF 转换**：采用 FFmpeg `palettegen` + `paletteuse` 调色板算法保证画质；12 秒以内短动图保留原帧率与清晰度，长视频自动适配为 480px / 15fps 防止体积过大。
- **同时兼容 AI 插件生态**：直接可作为 **Antigravity 插件** 安装（粘贴 X 链接自动提取，遇到需登录推文还可自动回退浏览器提取），也可作为标准 Skill 用于 Claude Code / Cursor / Codex。

---

## 快速开始（脱离 Antigravity 独立运行）

### 1. 获取代码

```bash
git clone https://github.com/Mistral0402/x-media-downloader.git
cd x-media-downloader
```

### 2. 直接运行

#### Windows（PowerShell，无需安装 Python 或任何依赖）

交互模式（自动提取并在终端中让你选 1 / 2 / 3）：

```powershell
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890"
```

指定格式一步下载：

```powershell
# 仅下载 GIF 动图
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890" -Mode gif

# 仅下载原版 MP4 视频（甚至不需要安装 FFmpeg）
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890" -Mode mp4

# 视频和 GIF 都下载到指定目录
powershell -ExecutionPolicy Bypass -File .\x-dl.ps1 "https://x.com/username/status/1234567890" -Mode both -OutputDir .\downloads
```

#### macOS / Linux（Bash / Python 3 标准库，无需 pip 安装）

```bash
# 交互模式
./x-dl.sh "https://x.com/username/status/1234567890"

# 或直接运行 Python 版（Windows / macOS / Linux 通用）
python3 x_dl.py "https://x.com/username/status/1234567890" --mode both -o ./downloads
```

### 关于 FFmpeg（仅转 GIF 时需要）

如果只下载原版 `.mp4` 或图片，**不需要安装任何额外软件**。如需转换为 `.gif`，请安装 FFmpeg：

- **Windows**：`winget install Gyan.FFmpeg`（脚本也会自动搜索 PATH 及常见安装目录中的 `ffmpeg.exe`）
- **macOS**：`brew install ffmpeg`
- **Linux**：`sudo apt install ffmpeg`

---

## 作为 AI 插件使用（可选）

### Antigravity 插件安装

克隆到全局插件目录即可：

```powershell
# Windows (PowerShell)
git clone https://github.com/Mistral0402/x-media-downloader.git "$env:USERPROFILE\.gemini\config\plugins\x-media-downloader"
```

```bash
# macOS / Linux
git clone https://github.com/Mistral0402/x-media-downloader.git ~/.gemini/config/plugins/x-media-downloader
```

安装后，直接在 Antigravity 对话中粘贴 `https://x.com/.../status/...` 链接即可自动触发提取并弹出格式选择。

### Claude Code / Cursor / Codex

将 `skills/x-media-downloader/` 与根目录脚本放入对应的 Skills 目录，或直接让 Agent 读取 `skills/x-media-downloader/SKILL.md` 即可调用。

---

## 命令行参数说明

| PowerShell (`x-dl.ps1`) | Python / Bash (`x_dl.py` / `x-dl.sh`) | 说明 |
| :--- | :--- | :--- |
| `-Url <url>`（或位置参数） | `<url>` | X / Twitter 推文链接 |
| `-Mode mp4\|gif\|both` | `-m, --mode mp4\|gif\|both` | 下载模式（不填则交互选择） |
| `-OutputDir <dir>` | `-o, --output-dir <dir>` | 输出目录（默认 `./x-media-<推文ID>`） |
| `-Prefix <name>` | `--prefix <name>` | 文件名前缀（默认自动为 `gif` 或 `media`） |
| `-Fps <int>` | `--fps <int>` | 自定义 GIF 帧率（`0` 为自动） |
| `-MaxWidth <int>` | `--max-width <int>` | 自定义 GIF 最大宽度（`0` 为自动） |
| `-FfmpegPath <path>` | `--ffmpeg <path>` | 手动指定 `ffmpeg` 可执行文件路径 |
| `-Json` | `--json` | 输出 JSON 结构化结果 |

---

## 目录结构

```text
x-media-downloader/
├── x-dl.ps1                               # Windows 独立命令行版（零依赖）
├── x-dl.sh                                # macOS / Linux 独立命令行入口
├── x_dl.py                                # 跨平台 Python 3 独立版（仅用标准库）
├── plugin.json                            # Antigravity 插件清单
├── README.md                              # 英文文档
├── README.zh-CN.md                        # 中文文档
├── LICENSE                                # MIT 开源协议
├── assets/
│   └── logo.svg                           # 插件图标
├── rules/
│   └── AGENTS.md                          # AI Agent 自动触发规则
└── skills/
    └── x-media-downloader/
        ├── SKILL.md                       # AI Agent 技能文档
        └── scripts/
            ├── save_x_media.ps1           # 离线 MP4 转 GIF/MP4 辅助脚本（Windows）
            └── save_x_media.sh            # 离线 MP4 转 GIF/MP4 辅助脚本（macOS / Linux）
```

## 开源协议

[MIT](./LICENSE)
