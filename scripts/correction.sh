#!/usr/bin/env bash
set -eu
repo=https://huggingface.co/visheratin/t5-efficient-tiny-grammar-correction/resolve/a98f126664317cf2e68d33234c7072fdd6b289f3
mkdir -p cleanup-model
for name in encoder_model_quant.onnx init_decoder_quant.onnx tokenizer.json tokenizer_config.json; do
 if [ ! -f cleanup-model/"$name" ]; then
  curl -fsSL --retry 2 --max-time 75 "$repo/$name" -o cleanup-model/"$name"
 fi
done
sha256sum -c scripts/correction.sha256
