# Labs

| Lab | Lesson | Needs | Status |
| --- | --- | --- | --- |
| [`openssl`](openssl/README.md): a private CA, a certificate with a SAN, and checks | 10 | OpenSSL, no root | Ready. Tested on macOS and Debian. |
| [`netns`](netns/README.md): two network namespaces, then a bridge, then a way out | 21 | Linux, root | Ready. Tested in a Debian container. |
| [`vlan`](vlan/README.md): VLANs on Linux bridges, then a VXLAN overlay | 21 | Linux, root | Ready. Tested in a Debian container. |
| [`kind`](kind/README.md): pods, Services and NetworkPolicy | 22 | Docker, kind, kubectl | Ready. Tested on macOS. |

Each lab has a README and scripts for setup, check and cleanup. Setup is safe to run twice. Keys are made on your machine and are never committed.
