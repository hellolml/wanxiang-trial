#!/bin/bash
# Production APK smoke through Android Instrumentation + UiAutomation only.
# --build-only compiles the dependency-free test APK without starting a device.
# All runtime state lives in a fresh QA AVD; existing AVD userdata is never changed.
set -euo pipefail
project_root="$(cd "$(dirname "$0")/.." && pwd)"
android_sdk="${WANXIANG_ANDROID_SDK:-$project_root/work/android-v020/sdk}"
android_tools="$android_sdk/build-tools/35.0.1"
java_runtime="${WANXIANG_JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
platform="$android_sdk/platforms/android-35/android.jar"
visual_only="${WANXIANG_ANDROID_VISUAL_ONLY:-false}"
qa_root="${WANXIANG_ANDROID_QA_ROOT:-$project_root/work/android-legion-v032/qa}"
evidence_name=legion-smoke
if [[ "$visual_only" == true ]]; then qa_root="$project_root/work/android-legion-v032/qa-visual"; evidence_name=legion-visual-smoke; fi
build_dir="$qa_root/instrumentation"
test_source="$project_root/android/legion/tests/instrumentation"
app_apk="${WANXIANG_ANDROID_APK:-$project_root/builds/android/WanxiangLegion-v0.32-android-universal.apk}"
signing_key="$project_root/work/android-v020/wanxiang-debug.keystore"
avd_name=WanxiangLegion32QA
emulator_port="${WANXIANG_EMULATOR_PORT:-5558}"
serial="emulator-$emulator_port"
mkdir -p "$build_dir/classes" "$build_dir/dex" "$qa_root"
export JAVA_HOME="$java_runtime"
export PATH="$java_runtime/bin:$PATH"
"$android_tools/aapt2" link -I "$platform" --manifest "$test_source/AndroidManifest.xml" -o "$build_dir/resources.apk"
"$java_runtime/bin/javac" -source 8 -target 8 -Xlint:-options -bootclasspath "$platform:$android_tools/core-lambda-stubs.jar" -d "$build_dir/classes" "$test_source"/src/local/wanxiang/legion/smoke/*.java
"$java_runtime/bin/jar" cf "$build_dir/classes.jar" -C "$build_dir/classes" .
"$android_tools/d8" --release --min-api 26 --lib "$platform" --output "$build_dir/dex" "$build_dir/classes.jar"
python3 - "$build_dir" <<'PY'
from pathlib import Path
import sys,zipfile
root=Path(sys.argv[1])
with zipfile.ZipFile(root/'resources.apk') as src,zipfile.ZipFile(root/'unsigned.apk','w') as out:
 for item in src.infolist():out.writestr(item,src.read(item.filename))
 for dex in (root/'dex').glob('*.dex'):out.write(dex,dex.name)
PY
"$android_tools/zipalign" -f 4 "$build_dir/unsigned.apk" "$build_dir/aligned.apk"
"$android_tools/apksigner" sign --ks "$signing_key" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out "$build_dir/smoke.apk" "$build_dir/aligned.apk"
"$android_tools/apksigner" verify "$build_dir/smoke.apk"
printf 'Instrumentation APK: %s\n' "$build_dir/smoke.apk"
[[ "${1:-}" != --build-only ]] || exit 0
[[ -f "$app_apk" ]] || { printf 'APK missing: %s\n' "$app_apk" >&2; exit 1; }
adb="$android_sdk/platform-tools/adb"
if [[ "${1:-}" == --existing ]]; then
 [[ "$("$adb" -s "$serial" emu avd name | head -1 | tr -d "\r")" == "$avd_name" ]] || { printf "Refusing non-QA device\n" >&2; exit 1; }
else
if "$adb" devices | awk 'NR>1 {print $1}' | rg -qx "$serial"; then
 printf 'Refusing to reuse occupied device %s. Pick a free WANXIANG_EMULATOR_PORT.\n' "$serial" >&2
 exit 1
fi
# Copy the AVD hardware configuration only, and use the SDK pristine userdata.
# This never opens the old AVD raw/qcow2 images, so a user's running emulator is safe.
export ANDROID_SDK_ROOT="$android_sdk"
export ANDROID_HOME="$android_sdk"
export ANDROID_AVD_HOME="$qa_root/avd"
avd_dir="$ANDROID_AVD_HOME/$avd_name.avd"
mkdir -p "$avd_dir"
cp "$project_root/work/android-v020/avd/WanxiangAndroid35.avd/config.ini" "$avd_dir/config.ini"
python3 - "$avd_dir" "$avd_name" <<'PY'
from pathlib import Path
import sys
avd=Path(sys.argv[1]);name=sys.argv[2]
config=dict(line.split('=',1) for line in (avd/'config.ini').read_text().splitlines() if '=' in line)
config.update({'avd.id':name,'avd.name':name,'disk.dataPartition.path':str(avd/'userdata-qemu.img'),'hw.gpu.enabled':'yes','hw.gpu.mode':'swiftshader_indirect','hw.initialOrientation':'landscape','showDeviceFrame':'no','fastboot.forceColdBoot':'yes','fastboot.forceFastBoot':'no','firstboot.bootFromDownloadableSnapshot':'no','firstboot.bootFromLocalSnapshot':'no','firstboot.saveToLocalSnapshot':'no','hw.ramSize':'2048','hw.cpu.ncore':'4'})
(avd/'config.ini').write_text('\n'.join(k+'='+v for k,v in config.items())+'\n')
(avd.parent/(name+'.ini')).write_text('avd.ini.encoding=UTF-8\npath='+str(avd)+'\ntarget=android-35\n')
PY
# A fresh QA profile for each run, restricted to this script's dedicated directory.
find "$avd_dir" -maxdepth 1 -name '*.lock' -exec rm -rf {} +
emulator_pid=''
cleanup(){
 if [[ -n "$emulator_pid" && "${WANXIANG_KEEP_EMULATOR:-0}" != 1 ]]; then
  "$adb" -s "$serial" emu kill >/dev/null 2>&1 || true
  kill "$emulator_pid" >/dev/null 2>&1 || true
 fi
}
trap cleanup EXIT
"$android_sdk/emulator/emulator" -avd "$avd_name" -port "$emulator_port" -no-window -no-audio -no-boot-anim -no-snapshot -wipe-data -gpu swiftshader_indirect > "$qa_root/emulator.log" 2>&1 &
emulator_pid=$!
printf 'QA emulator PID %s, device %s\n' "$emulator_pid" "$serial"
booted=0
for ((attempt=0;attempt<180;attempt++)); do
 if [[ "$("$adb" -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; then booted=1;break;fi
 if ! kill -0 "$emulator_pid" 2>/dev/null;then tail -n 60 "$qa_root/emulator.log";exit 1;fi
 sleep 1
done
[[ "$booted" == 1 ]] || { printf 'QA emulator boot timed out\n' >&2;exit 1; }
fi
"$adb" -s "$serial" shell settings put system accelerometer_rotation 0
"$adb" -s "$serial" shell settings put system user_rotation "${WANXIANG_ANDROID_ROTATION:-1}"
# Optional official cutout emulation, confined to this fresh QA-only device.
if [[ -n "${WANXIANG_ANDROID_CUTOUT:-}" ]]; then
  [[ "$WANXIANG_ANDROID_CUTOUT" == com.android.internal.display.cutout.emulation.* ]] || { printf 'Unsupported QA cutout overlay\n' >&2;exit 1; }
  "$adb" -s "$serial" shell cmd overlay enable --user 0 "$WANXIANG_ANDROID_CUTOUT"
fi
"$adb" -s "$serial" shell settings put secure immersive_mode_confirmations confirmed
"$adb" -s "$serial" shell settings put global window_animation_scale 0
"$adb" -s "$serial" shell settings put global transition_animation_scale 0
"$adb" -s "$serial" shell settings put global animator_duration_scale 0
"$adb" -s "$serial" install -r "$app_apk" > "$qa_root/install-app.txt"
"$adb" -s "$serial" install -r "$build_dir/smoke.apk" > "$qa_root/install-test.txt"
"$adb" -s "$serial" logcat -c
"$adb" -s "$serial" shell am instrument -w -r -e visualOnly "$visual_only" -e stage "${WANXIANG_ANDROID_STAGE:-full}" local.wanxiang.legion.smoke/.SmokeInstrumentation | tee "$qa_root/instrumentation.log"
evidence_pulled=0
for ((pull_attempt=0;pull_attempt<3;pull_attempt++));do
 if "$adb" -s "$serial" pull "/sdcard/Android/data/local.wanxiang.legion/files/$evidence_name" "$qa_root/" > "$qa_root/pull.txt" 2> "$qa_root/pull-error.txt";then evidence_pulled=1;break;fi
 sleep 1
done
[[ "$evidence_pulled" == 1 ]] || { cat "$qa_root/pull-error.txt" >&2;exit 1; }
"$adb" -s "$serial" logcat -d > "$qa_root/logcat.txt"
python3 - "$qa_root" "$app_apk" "$evidence_name" <<'PY'
from pathlib import Path
import sys,json,hashlib
qa=Path(sys.argv[1]);apk=Path(sys.argv[2]);evidence=sys.argv[3];r=json.loads((qa/evidence/'report.json').read_text())
r['apkSha256']=hashlib.sha256(apk.read_bytes()).hexdigest();r['apk']=str(apk)
(qa/'report.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'passed':r['passed'],'phase':r['phase'],'evidence':str(qa/evidence),'durationSeconds':round(r['durationMs']/1000)},ensure_ascii=False))
if not r['passed']:sys.exit(1)
PY
