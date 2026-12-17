#!/bin/bash
# Runs the TV remote in the background on macOS: starts at login and restarts if it stops.
set -e

SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="$HOME/.tvremote"
LABEL="com.tvremote.server"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
NODE="$(command -v node || true)"

if [ -z "$NODE" ]; then
  echo "Node.js was not found. Install it first (brew install node), then run this again."
  exit 1
fi

# QR codes use the qrcode package; the remote itself works without it.
[ -d "$SRC/node_modules/qrcode" ] || (cd "$SRC" && npm install --omit=dev --no-audit --no-fund --silent) || echo "Could not install the QR code package (offline?). Skipping QR codes."

# macOS blocks background jobs from reading ~/Documents, so run from a private copy.
mkdir -p "$DEST"
rsync -a --delete --exclude 'server.log' --exclude 'config.json' \
  "$SRC/server.js" "$SRC/package.json" "$SRC/public" "$SRC/node_modules" "$DEST/"
if [ -f "$SRC/certs/cert.pem" ] && [ -f "$SRC/certs/key.pem" ]; then
  mkdir -p "$DEST/certs" && cp "$SRC/certs/cert.pem" "$SRC/certs/key.pem" "$DEST/certs/"
  SECURE=1
fi
[ -f "$SRC/config.json" ] && [ ! -f "$DEST/config.json" ] && cp "$SRC/config.json" "$DEST/config.json"

mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/usr/bin/caffeinate</string><string>-i</string><string>$NODE</string><string>$DEST/server.js</string></array>
  <key>WorkingDirectory</key><string>$DEST</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DEST/server.log</string>
  <key>StandardErrorPath</key><string>$DEST/server.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl kickstart -k "gui/$(id -u)/$LABEL"

sleep 1
echo "TV remote is running in the background."
echo
echo "Open it here:"
echo "  This Mac:    http://localhost:3000"
FOUND=0
QR=()
for IF in $(networksetup -listallhardwareports 2>/dev/null | awk '/Device:/{print $2}'); do
  IP="$(ipconfig getifaddr "$IF" 2>/dev/null || true)"
  if [ -n "$IP" ]; then
    echo "  Your phone:  http://$IP:3000   (same Wi-Fi, $IF)"
    [ "$SECURE" = 1 ] && echo "  Secure:      https://$IP:3443"
    if [ "$FOUND" = 0 ]; then
      QR=(); [ "$SECURE" = 1 ] && QR+=("https://$IP:3443"); QR+=("http://$IP:3000")
    fi
    FOUND=1
  fi
done
[ "$FOUND" = 0 ] && echo "  Your phone:  not on a network right now. Connect to Wi-Fi and run this again."
echo "  By name:     http://$(scutil --get LocalHostName 2>/dev/null || hostname -s).local:3000"
if [ "${#QR[@]}" -gt 0 ]; then
  echo
  echo "Scan with your phone camera:"
  echo
  [ -d "$SRC/node_modules/qrcode" ] && { "$NODE" "$SRC/qr.js" "${QR[@]}" || true; }
  echo
  echo "Bigger codes for every address: http://localhost:3000/qr"
fi
echo
echo "It starts automatically when you log in. Logs: $DEST/server.log"
echo "After editing files in this folder, run this script again to update it."
