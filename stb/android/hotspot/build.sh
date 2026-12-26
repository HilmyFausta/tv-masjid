#!/bin/sh
# Bangun APK hotspot tanpa gradle. Perlu Android SDK (build-tools + platforms;android-28) dan JDK.
# Pakai: SDK=/path/ke/sdk BT=34.0.0 sh build.sh  -> menghasilkan hotspot.apk
set -e
cd "$(dirname "$0")"
: "${SDK:?set SDK ke folder Android SDK}"
BT=${BT:-34.0.0}
T=$SDK/build-tools/$BT
AJ=$SDK/platforms/android-28/android.jar
KS=debug.keystore
rm -rf out; mkdir out

[ -f $KS ] || keytool -genkeypair -keystore $KS -alias d -storepass android -keypass android \
  -dname CN=masjid -keyalg RSA -keysize 2048 -validity 10000 >/dev/null 2>&1

"$T/aapt2" link -o out/base.apk -I "$AJ" --manifest AndroidManifest.xml --min-sdk-version 21 --target-sdk-version 28
javac -source 8 -target 8 -cp "$AJ" -d out/classes $(find src -name '*.java')
"$T/d8" --lib "$AJ" --min-api 21 --output out $(find out/classes -name '*.class')
( cd out && zip -qj base.apk classes.dex )
"$T/zipalign" -f -p 4 out/base.apk out/aligned.apk
"$T/apksigner" sign --ks $KS --ks-pass pass:android --out hotspot.apk out/aligned.apk
rm -rf out
echo "OK: $(pwd)/hotspot.apk"
