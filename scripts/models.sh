#!/usr/bin/env bash
set -eu
mkdir -p web/models
for pack in en-ru-uk.tzf.gz hi-mr-ur.tzf.gz silero_vad.onnx.gz tinypar.tpar.gz; do
  file=web/models/$pack
  if [ ! -f "$file" ]; then
    curl -fsSL --retry 2 "https://raw.githubusercontent.com/dkaraush/tinyasr/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/models/$pack" -o "$file" ||
      curl -fsSL --retry 2 "https://dkaraush.github.io/tinyasr/models/$pack" -o "$file"
  fi
done
sha256sum -c scripts/engine.sha256
