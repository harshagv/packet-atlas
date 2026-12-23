# Lab: a private certificate authority

Goes with [lesson 10, Cryptography and certificates](../../src/content/lessons/certificates.mdx).

You make a root CA, an intermediate CA and a server certificate for `www.example.com`. Then you see why a client accepts it, and four ways to make it fail.

| | |
| --- | --- |
| Works on | macOS and Linux |
| Needs | `bash` and OpenSSL 3 or 4. The LibreSSL that comes with macOS runs the file checks only. |
| Root rights | Not needed |
| Changes | Only the folder `out/`. Your system's trust store is not touched. |
| Network | A test server on 127.0.0.1, port 8443, for a few seconds |

## Run it

```bash
./setup.sh
./check.sh
./cleanup.sh
```

`setup.sh` starts from nothing each time, so you can run it twice. If port 8443 is busy, use `PORT=9443 ./check.sh`.

## What to look at

- `openssl x509 -in out/server.crt -noout -text` shows the names, the dates and who signed.
- [extensions.cnf](extensions.cnf) says what each certificate may be used for. Remove a name from `subjectAltName`, run the lab again and watch a check fail.
- `out/chain.crt` is what you would give to a web server: its own certificate first, then the intermediate. The root is not in it, because the client must have it already.

## Keep in mind

The private keys in `out/` are not encrypted. That is fine for a lab. Git ignores the folder, so they cannot be committed by accident. Do not add this root CA to a trust store that you use every day: whoever has `root.key` could then pretend to be any website to you.

**Tested** on 2026-12-23 with OpenSSL 4.1.1 and 3.6.3 on macOS, OpenSSL 3.5 on Debian 13, and LibreSSL 3.3.6 on macOS (file checks only).
