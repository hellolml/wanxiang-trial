#!/bin/bash
set -euo pipefail
DESKTOP_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_PATH="${1:-$DESKTOP_DIR/build/WanxiangRTS.app}"
mkdir -p "$APP_PATH/Contents/MacOS" "$APP_PATH/Contents/Resources" "$DESKTOP_DIR/build/module-cache"
xcrun swiftc -swift-version 5 -O -parse-as-library -target arm64-apple-macosx13.0 \
  -module-cache-path "$DESKTOP_DIR/build/module-cache" \
  -framework AppKit -framework WebKit -framework UniformTypeIdentifiers \
  "$DESKTOP_DIR/native/WanxiangRTS.swift" -o "$APP_PATH/Contents/MacOS/WanxiangRTS"
cat > "$APP_PATH/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.wanxiangtrial.rts</string>
<key>CFBundleName</key><string>WanxiangRTS</string>
<key>CFBundleDisplayName</key><string>万象军团</string>
<key>CFBundleExecutable</key><string>WanxiangRTS</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.40</string>
<key>CFBundleVersion</key><string>40</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSUIElement</key><false/>
<key>NSHighResolutionCapable</key><true/>
<key>NSLocalNetworkUsageDescription</key><string>用于与同一局域网中的玩家联机。</string>
<key>NSAppTransportSecurity</key><dict>
<key>NSAllowsLocalNetworking</key><true/>
<key>NSAllowsArbitraryLoadsInWebContent</key><true/>
</dict>
</dict></plist>
PLIST
codesign --force --sign - "$APP_PATH"
printf 'Native host: %s\n' "$APP_PATH"
