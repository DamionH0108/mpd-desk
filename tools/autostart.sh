#!/bin/zsh
# 开机自动启动 MPD 控制台：装一个 macOS 登录项（launchd 的 LaunchAgent），登录后自动跑 node server.mjs，挂了自动重启。
# 不再依赖 Claude app 的浏览器面板（面板一关，用它起的服务就停了）。
#
# 用法：tools/autostart.sh install | uninstall | status
#   install    写 ~/Library/LaunchAgents/local.mpd-desk.plist 并加载；日志在 ~/Library/Logs/mpd-desk.log
#   uninstall  卸载并删掉这个文件
#   status     看装没装、http://127.0.0.1:3210 能不能打开
# 可选：MPD_NODE=/path/to/node 指定 node（默认用当前终端里的 node）
set -e
LABEL=local.mpd-desk
DIR=$(cd "$(dirname "$0")/.." && pwd)
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/mpd-desk.log"
PORT=${MPD_DESK_PORT:-3210}

case "$1" in
  install)
    NODE=${MPD_NODE:-$(command -v node)}
    if [ -z "$NODE" ] || [ ! -x "$NODE" ]; then echo "找不到 node，用 MPD_NODE=/path/to/node 指定"; exit 1; fi
    mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
    cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>$DIR/server.mjs</string>
  </array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$(dirname "$NODE"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>MPD_DESK_PORT</key><string>$PORT</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
    launchctl bootout "gui/$UID/$LABEL" 2>/dev/null || true
    launchctl bootstrap "gui/$UID" "$PLIST"
    echo "已安装：$PLIST"
    echo "控制台：http://127.0.0.1:$PORT （日志 $LOG）"
    ;;
  uninstall)
    launchctl bootout "gui/$UID/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "已卸载，删掉了 $PLIST"
    ;;
  status)
    if [ -f "$PLIST" ]; then echo "已安装：$PLIST"; else echo "没有安装"; fi
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/" || true)
    if [ "$code" = "200" ]; then echo "http://127.0.0.1:$PORT 能打开"; else echo "http://127.0.0.1:$PORT 打不开（$code）"; fi
    ;;
  *)
    echo "用法：tools/autostart.sh install | uninstall | status"
    exit 2
    ;;
esac
