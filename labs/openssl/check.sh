#!/usr/bin/env bash
# Checks the certificates from setup.sh, first as files and then over a real TLS
# connection to a server that listens only on this machine.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

OPENSSL=${OPENSSL:-openssl}
PORT=${PORT:-8443}
[ -f out/chain.crt ] || { echo "Run ./setup.sh first." >&2; exit 1; }

failed=0
expect() { # description, text that must appear, output
  if printf '%s' "$3" | grep -qi -- "$2"; then
    printf 'ok    %s\n' "$1"
  else
    printf 'FAIL  %s\n      expected "%s" in:\n%s\n' "$1" "$2" "$3"
    failed=1
  fi
}

echo "Files"
expect "the full chain is trusted" "server.crt: OK" \
  "$("$OPENSSL" verify -CAfile out/root.crt -untrusted out/intermediate.crt out/server.crt 2>&1)"
expect "without the intermediate it fails" "unable to get local issuer certificate" \
  "$("$OPENSSL" verify -CAfile out/root.crt out/server.crt 2>&1)"
expect "in 60 days it will have expired" "certificate has expired" \
  "$("$OPENSSL" verify -attime "$(($(date +%s) + 60 * 86400))" -CAfile out/root.crt -untrusted out/intermediate.crt out/server.crt 2>&1)"
expect "the self-signed one is not trusted" "self.signed certificate\|unable to get local issuer" \
  "$("$OPENSSL" verify -CAfile out/root.crt out/self.crt 2>&1)"
expect "the key belongs to the certificate" "same" \
  "$([ "$("$OPENSSL" pkey -in out/server.key -pubout)" = "$("$OPENSSL" x509 -in out/server.crt -noout -pubkey)" ] && echo same)"

result() {
  if [ "$failed" = 0 ]; then echo "All checks passed."; else echo "Some checks failed."; fi
  exit "$failed"
}

case "$("$OPENSSL" version)" in
  LibreSSL*)
    # Its test server cannot be limited to this machine, so it is not started.
    echo "Connections: skipped. The LibreSSL that comes with macOS cannot do this part safely."
    echo "To run it: brew install openssl, then OPENSSL=\"\$(brew --prefix openssl)/bin/openssl\" ./check.sh"
    result
    ;;
esac

echo "Connections to 127.0.0.1:$PORT"
server=''
stop() { [ -z "$server" ] || { kill "$server" 2> /dev/null; wait "$server" 2> /dev/null; }; server=''; }
trap stop EXIT

start() { # certificate, key, further options
  stop
  local cert=$1 key=$2
  shift 2
  "$OPENSSL" s_server -accept "127.0.0.1:$PORT" -cert "$cert" -key "$key" "$@" -www > /dev/null 2>&1 &
  server=$!
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "$server" 2> /dev/null || { echo "FAIL  the server did not start. Is port $PORT in use? Try PORT=9443 ./check.sh"; exit 1; }
    echo | "$OPENSSL" s_client -connect "127.0.0.1:$PORT" > /dev/null 2>&1 && return
    sleep 0.2
  done
}
ask() { echo | "$OPENSSL" s_client -connect "127.0.0.1:$PORT" -servername "$1" -verify_hostname "$1" -CAfile out/root.crt 2>&1; }

# With -CAfile the server finds the intermediate and sends it along.
start out/server.crt out/server.key -CAfile out/intermediate.crt
expect "www.example.com is accepted" "Verify return code: 0 (ok)" "$(ask www.example.com)"
expect "another name is refused" "hostname mismatch" "$(ask shop.example.com)"

start out/server.crt out/server.key
expect "a server that forgets the intermediate fails" "unable to \(get local issuer\|verify the first\)" "$(ask www.example.com)"

start out/self.crt out/self.key
expect "a self-signed certificate fails" "self.signed certificate" "$(ask www.example.com)"

result
