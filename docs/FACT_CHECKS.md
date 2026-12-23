# Fact checks

Claims in the sources that are wrong, out of date or easy to misread, and what the lessons say instead. A primary source wins over an article.

**Verified** means that the source text itself was read on the date shown. **To verify** means that the correction comes from the brief and will be checked when its lesson is written.

## Corrections from the brief

| Claim | What we teach | Primary source | Status |
| --- | --- | --- | --- |
| The browser encrypts a session key with the server's RSA key | (EC)DHE agrees on the key. The certificate key only signs. RSA key transport is history. | [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846) section 1.3 (static RSA removed) | Verified 2026-12-23 |
| Encryption turns data into "binary code" | It turns it into ciphertext | [RFC 4949](https://www.rfc-editor.org/rfc/rfc4949) | To verify, lesson 10 |
| TCP routes packets | IP routes packets. TCP runs between the two ends. | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293), [RFC 1812](https://www.rfc-editor.org/rfc/rfc1812) | Verified 2026-12-23 |
| The certificate is sent next to the ServerHello, in the open | The key share is inside the ServerHello. The certificate follows, encrypted. | RFC 9846 figure 1 | Verified 2026-12-23 |
| The name is checked against CN or SAN | Only SAN. The CN must not be used. | [RFC 9525](https://www.rfc-editor.org/rfc/rfc9525) | Verified 2026-12-23 |
| The resolver asks the root, then looks in its cache | Cache first | [RFC 1034](https://www.rfc-editor.org/rfc/rfc1034) section 5.3.3 | Verified 2026-12-23, and seen in a test network |
| The resolver sends a recursive query to the root | The client's query is recursive. The resolver's are iterative. | RFC 1034 section 4.3.1, [RFC 9499](https://www.rfc-editor.org/rfc/rfc9499) | Verified 2026-12-23 |
| The leftmost X-Forwarded-For address is the client | It can be forged. Read from the right and skip trusted proxies. | [RFC 7239](https://www.rfc-editor.org/rfc/rfc7239) section 8.1 | Verified 2026-12-23 that the values cannot be trusted. The reading order is still to verify, lesson 13. |
| TCP options are agreed on the final ACK | They are exchanged in the SYN and SYN-ACK | RFC 9293 (MSS), [RFC 7323](https://www.rfc-editor.org/rfc/rfc7323) | Verified 2026-12-23 |
| Usable hosts are always 2^(32−N) − 2 | /31 has two usable addresses on point-to-point links. /32 is one address. | [RFC 3021](https://www.rfc-editor.org/rfc/rfc3021) | Verified 2026-12-23. The calculator tests cover /31 and /32. |
| A "classic" load balancer is layer 4 | Say "L4 load balancer". The AWS product of that name does L4 and L7. | AWS documentation | To verify, lesson 13 |
| MAC addresses are fixed in hardware | They can be changed and are often random | [RFC 9724](https://www.rfc-editor.org/rfc/rfc9724) | Verified 2026-12-23 |
| A VPN MTU black hole needs ICMP blocked or DF set | It needs both | [RFC 1191](https://www.rfc-editor.org/rfc/rfc1191), [RFC 2923](https://www.rfc-editor.org/rfc/rfc2923) | Verified 2026-12-23 |
| HSTS is deprecated | It is current and recommended | [RFC 6797](https://www.rfc-editor.org/rfc/rfc6797) | Verified 2026-12-23 |
| "SSL" is in use | All SSL versions are obsolete. Say TLS. | [RFC 6176](https://www.rfc-editor.org/rfc/rfc6176), [RFC 7568](https://www.rfc-editor.org/rfc/rfc7568), [RFC 8996](https://www.rfc-editor.org/rfc/rfc8996) | Verified 2026-12-23 |
| Let's Encrypt certificates always last 90 days | 90 is the default and six days is an option. At most 45 days by February 2028. The industry limit is 47 days from 15 March 2029. | [Let's Encrypt](https://letsencrypt.org/docs/cert-lifetimes/) | Verified 2026-12-23 |
| IPVS is the scalable kube-proxy mode | Deprecated in 1.35, removal planned for 1.40. nftables is stable since 1.33. | [Kubernetes blog](https://kubernetes.io/blog/2026/11/16/ipvs-removal/) | Verified 2026-12-23 |
| Ingress NGINX is the normal way in | The community controller retired in March 2026. The Ingress API is frozen. Teach Gateway API. | [Kubernetes blog](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/) | Verified 2026-12-23 |

## Found while writing

| Claim | What we teach | Source |
| --- | --- | --- |
| TLS 1.3 is RFC 8446 | RFC 9846 replaced it in July 2026 | [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846) |
| SNI is always visible | Usually. Encrypted Client Hello can hide it. | [RFC 9849](https://www.rfc-editor.org/rfc/rfc9849), March 2026 |
| DNS uses only UDP | TCP support is required | [RFC 7766](https://www.rfc-editor.org/rfc/rfc7766) |
| Negative answers use one fixed TTL | The lower of the SOA's own TTL and its last field | [RFC 2308](https://www.rfc-editor.org/rfc/rfc2308) section 5 |
| DNSSEC hides queries | It proves origin and integrity. It gives no confidentiality. | [RFC 4033](https://www.rfc-editor.org/rfc/rfc4033) section 4 |
| Alias is a record type | It is a Route 53 feature | [Route 53 guide](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/welcome-dns-service.html), checked 2026-12-23 |
| A /23 in the AWS article is explained with the wrong networks | A /23 is two /24 networks | Arithmetic. `tests/unit/cidr.test.ts` covers /23 blocks. |
| ARP spoofing needs a request to answer | Many systems also accept an ARP message that nobody asked for | [RFC 5227](https://www.rfc-editor.org/rfc/rfc5227), [RFC 826](https://www.rfc-editor.org/rfc/rfc826) |
| Bonding two links makes one download twice as fast | One connection normally stays on one link | [Linux bonding documentation](https://docs.kernel.org/networking/bonding.html) |
| Every subnet loses two addresses | On a LAN yes. AWS and Azure keep five, Google Cloud four. | Vendor documentation, checked 2026-12-23 |
| A resolver is safe if it checks the query ID | It also needs a random source port. DNSSEC is the real fix. | [RFC 5452](https://www.rfc-editor.org/rfc/rfc5452), [RFC 4035](https://www.rfc-editor.org/rfc/rfc4035) |
| QUIC works everywhere | About 3 to 5% of networks block UDP. Clients need TCP as a fallback. | [RFC 9308](https://www.rfc-editor.org/rfc/rfc9308) |
| A 0-RTT request is as safe as any other | It can be replayed. Use it only for requests that change nothing. | [RFC 9001](https://www.rfc-editor.org/rfc/rfc9001), [RFC 8470](https://www.rfc-editor.org/rfc/rfc8470) |

Other values used in lessons 1 and 8:

- The root zone file gives `com` a TTL of 172800 seconds, 13 servers for the root and 13 for `com` ([internic.net](https://www.internic.net/domain/root.zone), 2026-12-23).
- Linux resolver defaults are `ndots:1`, a timeout of 5 seconds and 2 attempts ([resolv.conf(5)](https://man7.org/linux/man-pages/man5/resolv.conf.5.html), 2026-12-23).
- The first TCP retransmission comes after about 1 second and the wait then doubles ([RFC 6298](https://www.rfc-editor.org/rfc/rfc6298)).
- 502, 503 and 504 follow [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) section 15.6.

Values used in lessons 2 to 7:

- MAC addresses come from 00:00:5e:00:53:00 to :ff, the range for documentation ([RFC 9542](https://www.rfc-editor.org/rfc/rfc9542)).
- A Linux bridge forgets a silent address after 300 seconds. Seen in the test network.
- AWS subnets go from /16 to /28. Azure subnets can be as small as /29. Checked 2026-12-23.
- AWS uses the most specific route. Azure does too, and prefers user routes, then BGP, then system routes when prefixes are equal. Checked 2026-12-23.
- The administrative distances in lesson 5 are Cisco defaults, checked 2026-12-23. Other vendors differ.
- Linux takes client ports from 32768 to 60999, repeats a SYN six times and has SYN cookies on. Checked in the [kernel documentation](https://docs.kernel.org/networking/ip-sysctl.html) and in the test network.
- Keepalive starts after two hours or more by default, and TIME-WAIT is twice the segment lifetime ([RFC 9293](https://www.rfc-editor.org/rfc/rfc9293)). Linux uses 60 seconds.
- TCP starts with about ten segments ([RFC 6928](https://www.rfc-editor.org/rfc/rfc6928)). A7 starts with one, so that the doubling can be seen, and says so.
- QUIC servers send at most three times what they received until the client's address is proven ([RFC 9000](https://www.rfc-editor.org/rfc/rfc9000)).

**Where practice differs from the standard.** RFC 6298 repeats a SYN after 1 second and then doubles the wait: 1, 3, 7 seconds. Lesson 1 and A1 show that. Current Linux repeats the first few at a steady pace. The test network showed 1, 2, 3, 4, 5, 7 and 11 seconds. Lesson 6 says so.

## How the command output was made

- **Lessons 2 to 7**: The output comes from a private test network in Linux containers, on the addresses shown, run on 2026-12-23 and shortened. The `curl` HTTP/3 check in lesson 7 is a real run against example.com over HTTP/2. No HTTP/3 connection was made, because the `curl` at hand cannot do it.
- **Lesson 1**: `curl` output is from real runs against example.com on 2026-12-23, shortened, with public addresses replaced. The `ip route get` output comes from a container with the addresses shown.
- **Lesson 8**: The machine used for writing sits behind a DNS proxy that intercepts port 53. So the `dig` output comes from a private test network in a container: four BIND 9.20 servers that act as root, `com`, `example.com` and resolver, on the addresses used in A9. It also confirmed the "stale cache" and "name does not exist" cases of A9.
