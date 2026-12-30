#!/usr/bin/env bash
set -eu
tools=${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}
jar=${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}
work=$(mktemp -d)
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
"$tools/apksigner" sign --ks "$BOLTZ_KEY" --ks-pass env:BOLTZ_PASS --out "$output" "$work/aligned.apk"
"$tools/apksigner" verify --verbose "$output"
"$tools/aapt" dump badging "$output" | head -16
