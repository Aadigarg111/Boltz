#!/usr/bin/env bash
set -eu
bash scripts/models.sh
mkdir -p "$1/models"
find web -maxdepth 1 -type f -exec cp {} "$1/" \;
for p in web/models/*.gz; do cp "$p" "$1/models/$(basename "$p").bin"; done
