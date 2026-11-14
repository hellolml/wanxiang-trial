#!/bin/zsh
# Local test signing only; never use this known-password key for store releases.
set -euo pipefail
wanxiang_root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$wanxiang_root"
godot_binary="/Applications/Godot.app/Contents/MacOS/Godot"
test_key="$wanxiang_root/work/android-v020/wanxiang-debug.keystore"
if [[ ! -f "$test_key" ]]; then
  print -u2 'Missing Android test signing key; retain it to install updates over existing saves.'
  exit 1
fi
mkdir -p builds/android
GODOT_ANDROID_KEYSTORE_RELEASE_PATH="$test_key" \
GODOT_ANDROID_KEYSTORE_RELEASE_USER=androiddebugkey \
GODOT_ANDROID_KEYSTORE_RELEASE_PASSWORD=android \
"$godot_binary" --headless --path game --export-release Android \
  ../builds/android/WanxiangTrial-v0.20-android-arm64.apk
"$wanxiang_root/work/android-v020/sdk/build-tools/35.0.1/apksigner" verify --verbose \
  builds/android/WanxiangTrial-v0.20-android-arm64.apk
"$wanxiang_root/work/android-v020/sdk/build-tools/35.0.1/zipalign" -c -P 16 4 \
  builds/android/WanxiangTrial-v0.20-android-arm64.apk
