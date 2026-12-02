#!/bin/zsh
# 打包 MPD 控制台客户端：dist/MPD 控制台.app
# 用法：desktop/build.sh            只打包到 dist/
#       desktop/build.sh --install  打包后复制到 ~/Applications（覆盖旧的；正在运行的话先退出它）
# 目录和默认不一样的，打包时用环境变量指定，会写进 app，客户端启动服务时带上：
#   MPD_CONTROL_DIR（台账目录，默认 ~/LocalWork/Projects/mpd-control）
#   MPD_PROJECTS_DIR（业务仓库所在目录，默认 ~/LocalWork/Projects）
#   MPD_NOTES_DIR（总控笔记目录的上一级，默认 Claude app 的 side-session-notes）
# 需要：Xcode 命令行工具（swiftc）、node。不装别的依赖。
# 平时不用手动跑：desktop/ 有新提交时，客户端会提示「现在更新」，点了由客户端调用这个脚本重新打包并重启。
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/.." && pwd)
NAME="MPD 控制台"
APP="$ROOT/dist/$NAME.app"
NODE=${MPD_NODE:-$(command -v node)}
PORT=${MPD_DESK_PORT:-3210}
# 版本号取最后一次提交的日期和提交数，不读本机时间
VERSION=$(git -C "$ROOT" log -1 --format=%cd --date=format:%Y.%m.%d 2>/dev/null || echo 0).$(git -C "$ROOT" rev-list --count HEAD 2>/dev/null || echo 0)
# 打包时的提交：客户端拿它和仓库最新提交比，desktop/ 有改动就提示重新打包
COMMIT=$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo "")
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

[ -n "$NODE" ] || { echo "找不到 node，用 MPD_NODE=/path/to/node 指定"; exit 1; }

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

# 1. 编译
swiftc -O -swift-version 5 "$HERE/main.swift" -o "$APP/Contents/MacOS/MPDDesk" \
  -framework Cocoa -framework WebKit -framework UserNotifications

# 2. 图标：desktop/icon.swift 画 1024 的透明 PNG（方案 A），再缩成各个尺寸
#    （不用 Quick Look 转 SVG：它会垫一层白底，图标四周出现白边）
swift "$HERE/icon.swift" A "$TMP/icon-1024.png"
SRC="$TMP/icon-1024.png"
SET="$TMP/AppIcon.iconset"
mkdir -p "$SET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$SRC" --out "$SET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$SRC" --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$SET" -o "$APP/Contents/Resources/AppIcon.icns"

# 3. Info.plist：控制台目录、node 位置、端口写进去，客户端启动服务时用
cat > "$APP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleIdentifier</key><string>local.mpd-desk.app</string>
  <key>CFBundleExecutable</key><string>MPDDesk</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>MPDDeskDir</key><string>$ROOT</string>
  <key>MPDNodePath</key><string>$NODE</string>
  <key>MPDPort</key><string>$PORT</string>
  <key>MPDBuildCommit</key><string>$COMMIT</string>
  <key>MPDControlDir</key><string>${MPD_CONTROL_DIR:-}</string>
  <key>MPDProjectsDir</key><string>${MPD_PROJECTS_DIR:-}</string>
  <key>MPDNotesDir</key><string>${MPD_NOTES_DIR:-}</string>
</dict>
</plist>
EOF

# 4. 本机签名（不上架，只给自己用）
codesign --force --deep -s - "$APP" >/dev/null 2>&1
echo "已打包：$APP"

if [ "$1" = "--install" ]; then
  mkdir -p "$HOME/Applications"
  rm -rf "$HOME/Applications/$NAME.app"
  cp -R "$APP" "$HOME/Applications/"
  echo "已复制到：$HOME/Applications/$NAME.app"
fi
