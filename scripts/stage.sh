#!/usr/bin/env bash
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
DST="${1:-$HOME/projects/Meta/github_staging/dark-building-automation-myth}"
mkdir -p "$DST"
rsync -a --delete --exclude '.git' --exclude '.venv' --exclude '__pycache__' --exclude '*.log' --exclude 'qa_screens' \
  "$SRC/" "$DST/"
echo "staged to $DST"; du -sh "$DST"
