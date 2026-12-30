#!/usr/bin/env bash
set -eu
bash scripts/models.sh
mkdir -p "$1/models"
find web -maxdepth 1 -type f -exec cp {} "$1/" \;
# Fingerprint the exact shipped static shell so each deployment invalidates stale code.
revision="$(find web -maxdepth 1 -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-20)"
sed -i "s/__BOLTZ_BUILD_REVISION__/$revision/g" "$1/sw.js"
for p in web/models/*.gz; do cp "$p" "$1/models/$(basename "$p").bin"; done
