#!/usr/bin/env bash
set -euo pipefail

MODE=""
OUTPUT_DIR=""
PREFIX="media"
FPS=0
MAX_WIDTH=0
FFMPEG_BIN=""
INPUT_FILES=()

usage() {
  cat <<'EOF'
Usage: save_x_media.sh --mode <mp4|gif|both> --output-dir <dir> [options] <file1.mp4> [file2.mp4 ...]

Options:
  --mode <mp4|gif|both>   Output format mode (required)
  --output-dir <dir>      Destination directory (required)
  --prefix <name>         Output filename prefix (default: media)
  --fps <int>             Override GIF frame rate (0 = auto)
  --max-width <int>       Override GIF max width in pixels (0 = auto)
  --ffmpeg <path>         Explicit path to ffmpeg binary
EOF
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)       MODE="${2:-}"; shift 2 ;;
    --output-dir) OUTPUT_DIR="${2:-}"; shift 2 ;;
    --prefix)     PREFIX="${2:-}"; shift 2 ;;
    --fps)        FPS="${2:-0}"; shift 2 ;;
    --max-width)  MAX_WIDTH="${2:-0}"; shift 2 ;;
    --ffmpeg)     FFMPEG_BIN="${2:-}"; shift 2 ;;
    -h|--help)    usage ;;
    *)            INPUT_FILES+=("$1"); shift ;;
  esac
done

if [[ -z "$MODE" || -z "$OUTPUT_DIR" || ${#INPUT_FILES[@]} -eq 0 ]]; then
  usage
fi

case "$MODE" in
  mp4|gif|both) ;;
  *) echo "Invalid --mode: $MODE (must be mp4, gif, or both)" >&2; exit 1 ;;
esac

if [[ -z "$FFMPEG_BIN" ]]; then
  FFMPEG_BIN="$(command -v ffmpeg || true)"
fi

if [[ ("$MODE" == "gif" || "$MODE" == "both") && -z "$FFMPEG_BIN" ]]; then
  echo "ffmpeg not found. Install FFmpeg (e.g. 'brew install ffmpeg' or 'apt install ffmpeg') or pass --ffmpeg." >&2
  exit 1
fi

mkdir -p "$OUTPUT_DIR"

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '%s' "$s"
}

file_size() {
  if stat -c%s "$1" >/dev/null 2>&1; then
    stat -c%s "$1"
  else
    stat -f%z "$1"
  fi
}

echo "{"
echo "  \"OutputDir\": \"$(json_escape "$OUTPUT_DIR")\","
echo "  \"Mode\": \"$(json_escape "$MODE")\","
if [[ -n "$FFMPEG_BIN" ]]; then
  echo "  \"Ffmpeg\": \"$(json_escape "$FFMPEG_BIN")\","
else
  echo "  \"Ffmpeg\": null,"
fi
echo "  \"Count\": ${#INPUT_FILES[@]},"
echo "  \"Items\": ["

INDEX=0
TOTAL=${#INPUT_FILES[@]}

for IN_FILE in "${INPUT_FILES[@]}"; do
  INDEX=$((INDEX + 1))
  if [[ ! -f "$IN_FILE" ]]; then
    echo "Input file not found: $IN_FILE" >&2
    exit 1
  fi

  BASE_NAME="${PREFIX}_${INDEX}"
  MP4_PATH=""
  MP4_BYTES=0
  GIF_PATH=""
  GIF_BYTES=0
  DURATION_SEC="0"
  WIDTH=0
  HEIGHT=0
  SRC_FPS="0"

  if [[ -n "$FFMPEG_BIN" ]]; then
    RAW_INFO="$("$FFMPEG_BIN" -i "$IN_FILE" 2>&1 || true)"

    if [[ "$RAW_INFO" =~ Duration:\ ([0-9]+):([0-9]+):([0-9]+(\.[0-9]+)?) ]]; then
      DURATION_SEC="$(awk -v h="${BASH_REMATCH[1]}" -v m="${BASH_REMATCH[2]}" -v s="${BASH_REMATCH[3]}" 'BEGIN { printf "%.2f", h*3600 + m*60 + s }')"
    fi

    if [[ "$RAW_INFO" =~ Video:[^$'\n']*,[[:space:]]*([0-9]{2,5})x([0-9]{2,5}) ]]; then
      WIDTH="${BASH_REMATCH[1]}"
      HEIGHT="${BASH_REMATCH[2]}"
    fi

    if [[ "$RAW_INFO" =~ ([0-9]+(\.[0-9]+)?)[[:space:]]*fps ]]; then
      SRC_FPS="${BASH_REMATCH[1]}"
    fi
  fi

  if [[ "$MODE" == "mp4" || "$MODE" == "both" ]]; then
    MP4_PATH="${OUTPUT_DIR}/${BASE_NAME}.mp4"
    cp -f "$IN_FILE" "$MP4_PATH"
    MP4_BYTES="$(file_size "$MP4_PATH")"
  fi

  if [[ "$MODE" == "gif" || "$MODE" == "both" ]]; then
    GIF_PATH="${OUTPUT_DIR}/${BASE_NAME}.gif"
    FILTERS=""

    TARGET_FPS="$FPS"
    if [[ "$TARGET_FPS" -le 0 ]]; then
      IS_LONG="$(awk -v d="$DURATION_SEC" 'BEGIN { print (d > 12) ? 1 : 0 }')"
      IS_HIGH_FPS="$(awk -v f="$SRC_FPS" 'BEGIN { print (f > 25) ? 1 : 0 }')"
      if [[ "$IS_LONG" -eq 1 ]]; then
        TARGET_FPS=15
      elif [[ "$IS_HIGH_FPS" -eq 1 ]]; then
        TARGET_FPS=25
      fi
    fi
    if [[ "$TARGET_FPS" -gt 0 ]]; then
      FILTERS="fps=${TARGET_FPS},"
    fi

    TARGET_WIDTH="$MAX_WIDTH"
    if [[ "$TARGET_WIDTH" -le 0 ]]; then
      IS_LONG="$(awk -v d="$DURATION_SEC" 'BEGIN { print (d > 12) ? 1 : 0 }')"
      if [[ "$IS_LONG" -eq 1 && "$WIDTH" -gt 480 ]]; then
        TARGET_WIDTH=480
      elif [[ "$WIDTH" -gt 720 ]]; then
        TARGET_WIDTH=720
      fi
    fi
    if [[ "$TARGET_WIDTH" -gt 0 ]]; then
      FILTERS="${FILTERS}scale=${TARGET_WIDTH}:-1:flags=lanczos,"
    fi

    VF="${FILTERS}split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3"

    "$FFMPEG_BIN" -y -v error -i "$IN_FILE" -vf "$VF" -loop 0 "$GIF_PATH"
    "$FFMPEG_BIN" -v error -i "$GIF_PATH" -f null -

    GIF_BYTES="$(file_size "$GIF_PATH")"
    if [[ "$GIF_BYTES" -le 0 ]]; then
      echo "Generated GIF is empty: $GIF_PATH" >&2
      exit 1
    fi
  fi

  RESOLUTION="unknown"
  if [[ "$WIDTH" -gt 0 ]]; then
    RESOLUTION="${WIDTH}x${HEIGHT}"
  fi

  COMMA=","
  if [[ "$INDEX" -eq "$TOTAL" ]]; then
    COMMA=""
  fi

  echo "    {"
  echo "      \"Index\": $INDEX,"
  echo "      \"Source\": \"$(json_escape "$IN_FILE")\","
  echo "      \"DurationSec\": $DURATION_SEC,"
  echo "      \"Resolution\": \"$RESOLUTION\","
  if [[ -n "$MP4_PATH" ]]; then
    echo "      \"Mp4Path\": \"$(json_escape "$MP4_PATH")\","
  else
    echo "      \"Mp4Path\": null,"
  fi
  echo "      \"Mp4Bytes\": $MP4_BYTES,"
  if [[ -n "$GIF_PATH" ]]; then
    echo "      \"GifPath\": \"$(json_escape "$GIF_PATH")\","
  else
    echo "      \"GifPath\": null,"
  fi
  echo "      \"GifBytes\": $GIF_BYTES"
  echo "    }${COMMA}"
done

echo "  ]"
echo "}"
