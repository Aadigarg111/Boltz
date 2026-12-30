#!/usr/bin/env bash
set -eu
# Fail before touching SDK, models or output when stable credentials are absent.
for mode in missing-key missing-pass missing-fingerprint; do
  if output=$( (unset BOLTZ_KEY BOLTZ_PASS BOLTZ_CERT_SHA256
      export BOLTZ_REQUIRE_SIGNING=1
      case "$mode" in
        missing-key) export BOLTZ_PASS=test BOLTZ_CERT_SHA256=test;;
        missing-pass) export BOLTZ_KEY=/nonexistent BOLTZ_CERT_SHA256=test;;
        missing-fingerprint) export BOLTZ_KEY=/nonexistent BOLTZ_PASS=test;;
      esac
      bash scripts/android.sh) 2>&1 ); then
    echo "Expected stable signing to reject $mode" >&2; exit 1
  fi
  [[ "$output" == *'Stable Android signing is required:'* ]] || { echo "Wrong rejection reason for $mode" >&2; exit 1; }
done
echo 'Stable signing missing-configuration checks passed.'
