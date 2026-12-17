#!/bin/bash
# Creates a trusted HTTPS certificate for the TV remote using mkcert (free, local only).
set -e
SRC="$(cd "$(dirname "$0")" && pwd)"

if ! command -v mkcert >/dev/null 2>&1; then
  echo "mkcert is not installed. Run:  brew install mkcert   then run this script again."
  exit 1
fi

mkcert -install   # trusts the local certificate authority on this Mac (asks for your password)

NAMES="localhost 127.0.0.1 ::1"
HOST="$(scutil --get LocalHostName 2>/dev/null || hostname -s)"
NAMES="$NAMES $HOST.local"
for IF in $(networksetup -listallhardwareports 2>/dev/null | awk '/Device:/{print $2}'); do
  IP="$(ipconfig getifaddr "$IF" 2>/dev/null || true)"
  [ -n "$IP" ] && NAMES="$NAMES $IP"
done

mkdir -p "$SRC/certs"
# shellcheck disable=SC2086
mkcert -cert-file "$SRC/certs/cert.pem" -key-file "$SRC/certs/key.pem" $NAMES
cp "$(mkcert -CAROOT)/rootCA.pem" "$SRC/certs/rootCA.pem"

echo
echo "Done. Certificate covers: $NAMES"
echo
echo "Next:"
echo "  1. Run ./install-service.sh to restart the remote with HTTPS."
echo "  2. Send $SRC/certs/rootCA.pem to your Android phone (email, Google Drive or USB)."
echo "  3. On the phone: Settings > Security > Encryption & credentials > Install a certificate"
echo "     > CA certificate > pick rootCA.pem. (Menu names vary a little by phone.)"
echo "  4. Open the https:// address that install-service.sh prints."
echo
echo "If your Mac's address changes, run this script again."
