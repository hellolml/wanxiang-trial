#!/bin/bash
set -euo pipefail
DESKTOP_DIR="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$DESKTOP_DIR/build/module-cache"
xcrun swiftc -swift-version 5 -O -parse-as-library -D NATIVE_TESTS -target arm64-apple-macosx13.0 \
  -module-cache-path "$DESKTOP_DIR/build/module-cache" \
  -framework AppKit -framework WebKit -framework UniformTypeIdentifiers \
  "$DESKTOP_DIR/native/WanxiangRTS.swift" "$DESKTOP_DIR/native/ProtocolTests.swift" \
  -o "$DESKTOP_DIR/build/NativeProtocolTests"
"$DESKTOP_DIR/build/NativeProtocolTests"
