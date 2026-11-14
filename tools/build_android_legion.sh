#!/bin/bash
# Offline-capable Android shell, built from the shared RTS frontend without Gradle/Node on the phone.
# The existing debug keystore is for local testing only. Keep it to preserve upgrade compatibility.
set -euo pipefail
project_root="$(cd "$(dirname "$0")/.." && pwd)"
android_sdk="${WANXIANG_ANDROID_SDK:-$project_root/work/android-v020/sdk}"
android_tools="$android_sdk/build-tools/35.0.1"
android_platform="$android_sdk/platforms/android-35/android.jar"
java_runtime="${WANXIANG_JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
node_runtime="${WANXIANG_NODE:-/Users/mingliaoli/.nvm/versions/node/v22.22.1/bin/node}"
signing_key="$project_root/work/android-v020/wanxiang-debug.keystore"
build_root="$project_root/work/android-legion-v087"
android_source="$project_root/android/legion"
output_dir="$project_root/builds/android"
debug_build="${WANXIANG_ANDROID_DEBUG:-0}"
for required in "$android_tools/aapt2" "$android_tools/d8" "$android_tools/apksigner" "$android_tools/zipalign" "$android_platform" "$java_runtime/bin/javac" "$signing_key"; do
  [[ -f "$required" ]] || { printf 'Missing required Android build input: %s\n' "$required" >&2; exit 1; }
done
if [[ "${1:-}" != "--skip-web-build" ]]; then
  [[ -x "$node_runtime" ]] || { printf 'Missing Node runtime: %s\n' "$node_runtime" >&2; exit 1; }
  (cd "$project_root/web-art-lab" && VITE_WANXIANG_VERSION=0.87.0 "$node_runtime" node_modules/vite/bin/vite.js build)
fi
[[ -f "$project_root/web-art-lab/dist/index.html" ]] || { printf 'Build the shared frontend first.\n' >&2; exit 1; }
mkdir -p "$build_root" "$output_dir"
build_stage="$(mktemp -d "$build_root/build.XXXXXX")"
mkdir -p "$build_stage/assets/web" "$build_stage/classes" "$build_stage/dex" "$build_stage/generated"
cp -R "$project_root/web-art-lab/dist/." "$build_stage/assets/web/"
cp "$android_source/AndroidManifest.xml" "$build_stage/AndroidManifest.xml"
if [[ "$debug_build" == 1 ]]; then
  python3 - "$build_stage/AndroidManifest.xml" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1]); p.write_text(p.read_text().replace('<application ', '<application android:debuggable="true" ', 1))
PY
fi
export JAVA_HOME="$java_runtime"
export PATH="$java_runtime/bin:$PATH"
"$android_tools/aapt2" compile --dir "$android_source/res" -o "$build_stage/resources.zip"
"$android_tools/aapt2" link -I "$android_platform" --manifest "$build_stage/AndroidManifest.xml" \
  --java "$build_stage/generated" -A "$build_stage/assets" -o "$build_stage/resources.apk" "$build_stage/resources.zip"
"$java_runtime/bin/javac" -source 8 -target 8 -Xlint:-options -bootclasspath "$android_platform:$android_tools/core-lambda-stubs.jar" \
  -d "$build_stage/classes" "$android_source"/src/local/wanxiang/legion/*.java "$build_stage"/generated/local/wanxiang/legion/R.java
"$java_runtime/bin/jar" cf "$build_stage/classes.jar" -C "$build_stage/classes" .
"$android_tools/d8" --release --min-api 26 --lib "$android_platform" --output "$build_stage/dex" "$build_stage/classes.jar"
python3 - "$build_stage" <<'PY'
from pathlib import Path
import sys, zipfile
stage=Path(sys.argv[1])
with zipfile.ZipFile(stage/'resources.apk') as resources, zipfile.ZipFile(stage/'unsigned.apk', 'w') as out:
    for source in resources.infolist():
        info=zipfile.ZipInfo(source.filename, (1980,1,1,0,0,0)); info.compress_type=source.compress_type
        out.writestr(info,resources.read(source.filename))
    for dex in sorted((stage/'dex').glob('*.dex')):
        info=zipfile.ZipInfo(dex.name, (1980,1,1,0,0,0)); info.compress_type=zipfile.ZIP_STORED
        out.writestr(info,dex.read_bytes())
PY
"$android_tools/zipalign" -f -P 16 4 "$build_stage/unsigned.apk" "$build_stage/aligned.apk"
apk_name="WanxiangLegion-v0.87-android-universal.apk"
[[ "$debug_build" != 1 ]] || apk_name="WanxiangLegion-v0.87-android-debug.apk"
"$android_tools/apksigner" sign --ks "$signing_key" --ks-key-alias androiddebugkey \
  --ks-pass pass:android --key-pass pass:android --out "$build_stage/$apk_name" "$build_stage/aligned.apk"
"$android_tools/apksigner" verify --verbose --print-certs "$build_stage/$apk_name" > "$build_stage/signature.txt"
"$android_tools/zipalign" -c -P 16 4 "$build_stage/$apk_name"
"$android_tools/aapt2" dump badging "$build_stage/$apk_name" > "$build_stage/package.txt"
cp "$build_stage/$apk_name" "$output_dir/$apk_name"
python3 - "$project_root" "$build_stage" "$output_dir/$apk_name" "$debug_build" <<'PY'
from pathlib import Path
import hashlib,json,sys,zipfile
root,stage,apk=map(Path,sys.argv[1:4])
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assets={str(p.relative_to(root/'web-art-lab/dist')):sha(p) for p in sorted((root/'web-art-lab/dist').rglob('*')) if p.is_file()}
with zipfile.ZipFile(apk) as package:
    assert package.testzip() is None
    assert 'classes.dex' in package.namelist()
    for name,digest in assets.items():
        assert hashlib.sha256(package.read('assets/web/'+name)).hexdigest()==digest, name
report={'version':'0.87.0','package':'local.wanxiang.legion','versionCode':870,'minSdk':26,'targetSdk':35,
        'architectures':'universal (Java/WebView; no bundled native library)','debuggable':sys.argv[4]=='1',
        'apk':str(apk),'apkBytes':apk.stat().st_size,'apkSha256':sha(apk),'loopbackOrigin':'http://127.0.0.1:19726',
        'signing':'existing local test key; not a production store signing key','webAssetSha256':assets,
        'nativeSourceSha256':{str(p.relative_to(root)):sha(p) for p in sorted((root/'android/legion/src').rglob('*.java'))},
        'signatureReport':str(stage/'signature.txt'),'packageReport':str(stage/'package.txt')}
(stage/'manifest.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
(apk.parent/(apk.stem+'.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'apk':str(apk),'sizeMiB':round(apk.stat().st_size/1048576,2),'sha256':sha(apk)},ensure_ascii=False))
PY
