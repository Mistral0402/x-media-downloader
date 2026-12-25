#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if command -v python3 >/dev/null 2>&1; then
  exec python3 "${SCRIPT_DIR}/x_dl.py" "$@"
elif command -v python >/dev/null 2>&1; then
  exec python "${SCRIPT_DIR}/x_dl.py" "$@"
else
  echo "Error: python3 is required to run x-dl.sh on macOS/Linux (standard library only, no pip packages needed)." >&2
  exit 1
fi
