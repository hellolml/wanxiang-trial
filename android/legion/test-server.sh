#!/bin/bash
set -euo pipefail
project_root="$(cd "$(dirname "$0")/../.." && pwd)"
java_runtime="${WANXIANG_JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
test_dir="$(mktemp -d "${TMPDIR:-/tmp}/wanxiang-android-server.XXXXXX")"
trap 'rm -rf "$test_dir"' EXIT
"$java_runtime/bin/javac" --release 8 -Xlint:-options -d "$test_dir" \
  "$project_root/android/legion/src/local/wanxiang/legion/LocalAssetServer.java" \
  "$project_root/android/legion/src/local/wanxiang/legion/DocumentPolicy.java" \
  "$project_root/android/legion/src/local/wanxiang/legion/PendingExport.java" \
  "$project_root/android/legion/tests/LocalAssetServerTest.java" \
  "$project_root/android/legion/tests/DocumentPolicyTest.java" \
  "$project_root/android/legion/tests/PendingExportTest.java"
"$java_runtime/bin/java" -cp "$test_dir" local.wanxiang.legion.LocalAssetServerTest
"$java_runtime/bin/java" -cp "$test_dir" local.wanxiang.legion.DocumentPolicyTest
"$java_runtime/bin/java" -cp "$test_dir" local.wanxiang.legion.PendingExportTest
