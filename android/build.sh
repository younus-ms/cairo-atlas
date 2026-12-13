#!/usr/bin/env bash
# build.sh — builds the Android shell around the single-file atlas, with no
# Gradle and no Android Studio: aapt2 + javac + d8 + zipalign + apksigner.
#
#   ANDROID_HOME=~/android ./build.sh
#
# Needs: a JDK (8+), Android build-tools (aapt2, d8, zipalign, apksigner) and a
# platform android.jar. The paths default to ~/android/bt/android-14 and
# ~/android/plat/android-34/android.jar.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
ANDROID_HOME="${ANDROID_HOME:-$HOME/android}"
BUILD_TOOLS="${BUILD_TOOLS:-$ANDROID_HOME/bt/android-14}"
ANDROID_JAR="${ANDROID_JAR:-$ANDROID_HOME/plat/android-34/android.jar}"
APP="$HERE/app/src/main"
BUILD="$HERE/build"
OUT="$HERE/dist"
KS="$HERE/debug.keystore"

# a JDK is needed for javac/keytool; the Android tools only need a JRE
if ! command -v javac >/dev/null 2>&1 && [ -d "$HOME/android/jdk-17.0.21.1+2/bin" ]; then
  export PATH="$HOME/android/jdk-17.0.21.1+2/bin:$PATH"
fi
if ! command -v javac >/dev/null 2>&1; then
  echo "javac not found — install a JDK or put its bin/ on PATH"; exit 1
fi

for f in "$BUILD_TOOLS/aapt2" "$ANDROID_JAR"; do
  [ -e "$f" ] || { echo "missing $f — set ANDROID_HOME/BUILD_TOOLS/ANDROID_JAR"; exit 1; }
done

echo "→ assets"
mkdir -p "$APP/assets"
cp "$ROOT/dist/cairo-atlas.html" "$APP/assets/atlas.html"

echo "→ resources"
rm -rf "$BUILD"; mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$OUT"
"$BUILD_TOOLS/aapt2" compile --dir "$APP/res" -o "$BUILD/res.zip"

echo "→ link"
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$APP/AndroidManifest.xml" \
  -A "$APP/assets" \
  --min-sdk-version 21 --target-sdk-version 34 \
  -R "$BUILD/res.zip" \
  --java "$BUILD/gen" \
  --auto-add-overlay

echo "→ javac"
find "$APP/java" "$BUILD/gen" -name '*.java' > "$BUILD/sources.txt"
# android.jar goes on the class path, not the boot class path: the boot path
# would also hide java.lang.invoke.LambdaMetafactory, which javac needs for the
# lambda in onBackPressed (d8 desugars it back down to minSdk 21 afterwards)
javac -source 8 -target 8 -nowarn -classpath "$ANDROID_JAR" \
  -d "$BUILD/classes" @"$BUILD/sources.txt" 2>&1 | grep -v 'bootstrap class path' || true
if [ ! -d "$BUILD/classes/com" ]; then echo "javac produced no classes"; exit 1; fi

echo "→ d8"
find "$BUILD/classes" -name '*.class' > "$BUILD/classes.txt"
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 21 --release \
  --output "$BUILD/dex" @"$BUILD/classes.txt"

echo "→ package"
cp "$BUILD/base.apk" "$BUILD/app.apk"
( cd "$BUILD/dex" && zip -q -X "$BUILD/app.apk" classes.dex )
"$BUILD_TOOLS/zipalign" -f 4 "$BUILD/app.apk" "$BUILD/app-aligned.apk"

echo "→ sign"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -v -keystore "$KS" -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Cairo Atlas Debug,O=Instinct,C=EG" >/dev/null 2>&1
fi
"$BUILD_TOOLS/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --v1-signing-enabled true --v2-signing-enabled true \
  --out "$OUT/cairo-atlas.apk" "$BUILD/app-aligned.apk"

echo "→ verify"
"$BUILD_TOOLS/apksigner" verify --print-certs "$OUT/cairo-atlas.apk" | head -4
ls -l "$OUT/cairo-atlas.apk"
