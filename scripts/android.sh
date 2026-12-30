#!/usr/bin/env bash
set -eu
# Never enable xtrace here: signing passphrases are read from the environment.
set +x
umask 077
if [ "${BOLTZ_REQUIRE_SIGNING:-0}" = 1 ]; then
  if [ -z "${BOLTZ_KEY:-}" ] || [ -z "${BOLTZ_PASS:-}" ] || [ -z "${BOLTZ_CERT_SHA256:-}" ]; then
    echo 'Stable Android signing is required: configure the protected keystore, password and certificate fingerprint.' >&2
    exit 1
  fi
fi
if [ -n "${BOLTZ_KEY:-}" ] && { [ ! -f "$BOLTZ_KEY" ] || [ -z "${BOLTZ_PASS:-}" ]; }; then
  echo 'Signing keystore or password is missing.' >&2; exit 1
fi
tools=${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}
jar=${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
output=${1:-$PWD/Boltz-Android.apk}
mkdir -p "$work/classes"
python3 scripts/stage.py "$work/assets"
cp android/mobile.html "$work/assets/"
"$tools/aapt2" compile --dir android/res -o "$work/resources.zip"
"$tools/aapt2" link -I "$jar" --manifest android/AndroidManifest.xml -A "$work/assets" -0 bin -o "$work/unsigned.apk" "$work/resources.zip"
if [ -n "${ECJ:-}" ]; then
 java -jar "$ECJ" -source 1.8 -target 1.8 -bootclasspath "$jar:$tools/core-lambda-stubs.jar" -proc:none -d "$work/classes" android/*.java
else
 javac -source 8 -target 8 -bootclasspath "$jar:$tools/core-lambda-stubs.jar" -d "$work/classes" android/*.java
fi
"$tools/d8" --min-api 28 --lib "$jar" --output "$work" $(find "$work/classes" -name '*.class')
(cd "$work" && zip -q unsigned.apk classes.dex)
"$tools/zipalign" -f 4 "$work/unsigned.apk" "$work/aligned.apk"
if [ -z "${BOLTZ_KEY:-}" ]; then
 BOLTZ_KEY="$work/preview.jks"
 export BOLTZ_PASS=$(openssl rand -hex 24)
 keytool -genkeypair -keystore "$BOLTZ_KEY" -storepass:env BOLTZ_PASS -alias boltz -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Boltz Preview'
fi
"$tools/apksigner" sign --ks "$BOLTZ_KEY" --ks-key-alias boltz --ks-pass env:BOLTZ_PASS --out "$work/signed.apk" "$work/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$work/signed.apk" > "$work/verify.txt"
if [ "${BOLTZ_REQUIRE_SIGNING:-0}" = 1 ]; then
  expected=$(printf '%s' "$BOLTZ_CERT_SHA256" | tr -d ':[:space:]' | tr '[:upper:]' '[:lower:]')
  actual=$(sed -n 's/^Signer #1 certificate SHA-256 digest: //p' "$work/verify.txt" | tr '[:upper:]' '[:lower:]')
  if [ "${#expected}" != 64 ] || [ "$actual" != "$expected" ]; then
    echo 'Stable signing certificate fingerprint mismatch; APK was not published.' >&2; exit 1
  fi
fi
cat "$work/verify.txt"
mv -- "$work/signed.apk" "$output"
"$tools/aapt" dump badging "$output" | head -16
