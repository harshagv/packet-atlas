#!/usr/bin/env bash
# Makes a private CA and one server certificate in ./out.
# Safe to run twice: it starts again from nothing each time.
set -euo pipefail
cd "$(dirname "$0")"

OPENSSL=${OPENSSL:-openssl}
command -v "$OPENSSL" > /dev/null || { echo "OpenSSL is not installed." >&2; exit 1; }

# Only you can read what is created from here on. This matters for the keys.
umask 077
rm -rf out
mkdir out

key() { "$OPENSSL" ecparam -name prime256v1 -genkey -noout -out "out/$1.key"; }

request() { # name, common name
  "$OPENSSL" req -new -key "out/$1.key" -subj "/CN=$2" -config request.cnf -out "out/$1.csr"
}

sign() { # name, signer, days, extension section
  "$OPENSSL" x509 -req -sha256 -in "out/$1.csr" -days "$3" \
    -CA "out/$2.crt" -CAkey "out/$2.key" -set_serial "0x$("$OPENSSL" rand -hex 16 | sed 's/^./1/')" \
    -extfile extensions.cnf -extensions "$4" -out "out/$1.crt" 2> /dev/null
}

echo "1. Root CA: signs its own certificate"
key root
request root "Packet Atlas Lab Root"
"$OPENSSL" x509 -req -sha256 -in out/root.csr -days 365 -signkey out/root.key \
  -extfile extensions.cnf -extensions root -out out/root.crt 2> /dev/null

echo "2. Intermediate CA: signed by the root"
key intermediate
request intermediate "Packet Atlas Lab Intermediate"
sign intermediate root 180 intermediate

echo "3. Server certificate for www.example.com: signed by the intermediate"
key server
request server "www.example.com"
sign server intermediate 30 server

echo "4. A self-signed certificate for the same name, to compare"
key self
request self "www.example.com"
"$OPENSSL" x509 -req -sha256 -in out/self.csr -days 30 -signkey out/self.key \
  -extfile extensions.cnf -extensions server -out out/self.crt 2> /dev/null

# A server sends its own certificate first, then the intermediate. Never the root.
cat out/server.crt out/intermediate.crt > out/chain.crt
rm out/*.csr

echo "Done. Everything is in $(pwd)/out"
echo "Next: ./check.sh"
