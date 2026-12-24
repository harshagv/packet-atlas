# Fact checks

Claims in the sources that are wrong, out of date or easy to misread, and what the lessons say instead. A primary source wins over an article.

**Verified** means that the source text itself was read on the date shown. **To verify** means that the correction comes from the brief and will be checked when its lesson is written.

## Corrections from the brief

| Claim | What we teach | Primary source | Status |
| --- | --- | --- | --- |
| The browser encrypts a session key with the server's RSA key | (EC)DHE agrees on the key. The certificate key only signs. RSA key transport is history. | [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846) section 1.3 (static RSA removed) | Verified 2026-12-23 |
| Encryption turns data into "binary code" | It turns it into ciphertext | [RFC 4949](https://www.rfc-editor.org/rfc/rfc4949) | Verified 2026-12-23 |
| TCP routes packets | IP routes packets. TCP runs between the two ends. | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293), [RFC 1812](https://www.rfc-editor.org/rfc/rfc1812) | Verified 2026-12-23 |
| The certificate is sent next to the ServerHello, in the open | The key share is inside the ServerHello. The certificate follows, encrypted. | RFC 9846 figure 1 | Verified 2026-12-23 |
| The name is checked against CN or SAN | Only SAN. The CN must not be used. | [RFC 9525](https://www.rfc-editor.org/rfc/rfc9525) | Verified 2026-12-23 |
| The resolver asks the root, then looks in its cache | Cache first | [RFC 1034](https://www.rfc-editor.org/rfc/rfc1034) section 5.3.3 | Verified 2026-12-23, and seen in a test network |
| The resolver sends a recursive query to the root | The client's query is recursive. The resolver's are iterative. | RFC 1034 section 4.3.1, [RFC 9499](https://www.rfc-editor.org/rfc/rfc9499) | Verified 2026-12-23 |
| The leftmost X-Forwarded-For address is the client | It can be forged. Read from the right and skip trusted proxies. | [RFC 7239](https://www.rfc-editor.org/rfc/rfc7239) section 8.1 | Verified 2026-12-23. nginx reads from the right and skips trusted addresses if [`real_ip_recursive`](https://nginx.org/en/docs/http/ngx_http_realip_module.html) is on. A forged value stayed on the left in the test network. |
| TCP options are agreed on the final ACK | They are exchanged in the SYN and SYN-ACK | RFC 9293 (MSS), [RFC 7323](https://www.rfc-editor.org/rfc/rfc7323) | Verified 2026-12-23 |
| Usable hosts are always 2^(32−N) − 2 | /31 has two usable addresses on point-to-point links. /32 is one address. | [RFC 3021](https://www.rfc-editor.org/rfc/rfc3021) | Verified 2026-12-23. The calculator tests cover /31 and /32. |
| A "classic" load balancer is layer 4 | Say "L4 load balancer". The AWS product of that name does L4 and L7. | [AWS documentation](https://docs.aws.amazon.com/elasticloadbalancing/latest/classic/elb-listener-config.html) | Verified 2026-12-23 |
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
| CORS protects the server | It lets a browser share an answer. The request still arrives. | [Fetch Standard](https://fetch.spec.whatwg.org/#http-cors-protocol), and tested in Chrome on 2026-12-23 |
| CSP stops SQL injection | It limits what a page may load and run. It does nothing on the server. | [CSP Level 3](https://www.w3.org/TR/CSP3/) |
| A CSP in a `<meta>` tag is as good as a header | It ignores `frame-ancestors`, `sandbox` and reports | CSP Level 3 |
| A certificate from a private CA is self-signed | Only the root of that CA is | [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280) |
| OCSP is how browsers check for revocation | It is being switched off. Let's Encrypt ended it on 6 August 2025. | [Let's Encrypt](https://letsencrypt.org/2024/12/05/ending-ocsp/) |
| The server's private key can decrypt a capture | Not with forward secrecy, which TLS 1.3 always has with (EC)DHE | RFC 9846 |
| Agent forwarding is safe because the key stays at home | Others on the remote host with enough rights can use the agent | [ssh_config(5)](https://man.openbsd.org/ssh_config) |
| One address allows 65,535 connections through NAT | That limit is per destination | [AWS NAT gateway](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html), and seen in the test network |
| NAT is a firewall | Dropping unknown packets is a side effect | [RFC 4787](https://www.rfc-editor.org/rfc/rfc4787) section 5 separates filtering from mapping |
| DMARC is RFC 7489, and `pct=10` starts slowly | RFC 9989 replaced it in May 2026. `pct` is gone, `t=y` asks for one level milder. | [RFC 9989](https://www.rfc-editor.org/rfc/rfc9989) |
| Everybody should end at `p=reject` | Good for domains that only send notifications. The standard warns about domains whose people write to mailing lists. | RFC 9989 |
| SPF protects the From line | It checks the envelope sender only. More than ten lookups are a permanent error. | [RFC 7208](https://www.rfc-editor.org/rfc/rfc7208) section 4.6.4 |
| DNS over TLS adds TLS on top of UDP (Cloudflare) | It runs over TCP, port 853. DNS over QUIC is the one that uses UDP. | [RFC 7858](https://www.rfc-editor.org/rfc/rfc7858) section 3.1, [RFC 9250](https://www.rfc-editor.org/rfc/rfc9250) |
| The client verifies a certificate with the CA that issued it (Cloudflare) | It checks the signatures by itself, with the roots that it has | [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280) section 6 |
| A message authentication code is a signature that proves who the server is (Cloudflare) | Both sides have the key of the MAC. The certificate and the signature in the handshake prove identity. | RFC 9846 |
| The server hello of TLS 1.3 contains the certificate (Cloudflare) | It is a message of its own, sent later and encrypted | RFC 9846 |
| Code that runs at the edge is cached content (Cloudflare) | It runs for each request. A cache stores an answer and uses it again. | [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111) |
| With IPsec everybody sees the whole network, with a TLS VPN single programs (Cloudflare) | The rules on the gateway decide. IPsec has them built in, as a policy database. | [RFC 4301](https://www.rfc-editor.org/rfc/rfc4301) section 4.4.1 |
| DMARC acts on mail that fails SPF or DKIM (Cloudflare) | It fails only if neither gives an aligned pass | RFC 9989 |
| Opening a spam message tells the sender (Cloudflare) | Only if the program loads something from the web, such as an image | How SMTP and HTML mail work. No primary source was found that says it in one place. |
| MPLS is private, so it is safe | It separates customers. It does not encrypt. | [RFC 4364](https://www.rfc-editor.org/rfc/rfc4364) |
| IKEv1 is one of two current versions | It was retired in April 2023 | [RFC 9395](https://www.rfc-editor.org/rfc/rfc9395) |
| A VXLAN isolates and protects | It separates. It has no password and no encryption. | [RFC 7348](https://www.rfc-editor.org/rfc/rfc7348) section 7 |
| `ufw` blocks a port that Docker has published | Docker rewrites the packet first, so it goes through `forward` and not `input` | [Docker documentation](https://docs.docker.com/engine/network/packet-filtering-firewalls/) |
| DROP hides a server | Silence also says that something is there | Reasoning, and seen in the test network |
| A NetworkPolicy always works | Only if the network plugin enforces it. There is no error if it does not. | [Kubernetes: Network Policies](https://kubernetes.io/docs/concepts/services-networking/network-policies/) |
| Endpoints list the pods of a Service | EndpointSlices do. Endpoints are deprecated since 1.33. | [Kubernetes: Services](https://kubernetes.io/docs/concepts/services-networking/service/) |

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

Values used in lessons 9 to 15, all checked on 2026-12-23:

- Safe and idempotent methods follow RFC 9110 section 9.2. The QUERY method is [RFC 10008](https://www.rfc-editor.org/rfc/rfc10008), June 2026.
- Idle limits: Node.js 5 seconds plus 1 second of tolerance, AWS Application Load Balancer 60 seconds, nginx 60 seconds towards the application ([Node.js](https://nodejs.org/api/http.html), [AWS](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html), [nginx](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)).
- Let's Encrypt plans 64 days from 10 February 2027 and 45 days from 16 February 2028. The limit for all public CAs is 47 days from 15 March 2029.
- OpenSSH 10.6 is current. `mlkem768x25519-sha256` is the default key exchange since 10.0, and 10.1 added the warning ([release notes](https://www.openssh.com/releasenotes.html)).
- NAT idle limits: at least 2 hours 4 minutes for TCP ([RFC 5382](https://www.rfc-editor.org/rfc/rfc5382)) and 2 minutes for UDP (RFC 4787). Linux 432,000 and 30 or 120 seconds. AWS 350 seconds. Azure 4 to 120 minutes for TCP.
- NAT ports: 55,000 per destination and address on AWS, 64,512 per address on Azure.
- `Access-Control-Max-Age` defaults to 5 seconds (Fetch Standard).
- Chrome asks before a public page may reach a local address since version 142 ([Chrome blog](https://developer.chrome.com/blog/local-network-access)).

Values used in lessons 16 to 22, all checked on 2026-12-23:

- ESP in tunnel mode with AES-GCM adds 54 to 57 bytes over IPv4, so 1,446 bytes fit into 1,500. Computed from [RFC 4303](https://www.rfc-editor.org/rfc/rfc4303) and [RFC 4106](https://www.rfc-editor.org/rfc/rfc4106), and seen in the test network. WireGuard adds 60, or 80 over IPv6. VXLAN takes 50, so 1,450 bytes fit. In the test network, 1,422 bytes of ping data passed and 1,423 did not.
- Amplification factors come from [CISA](https://www.cisa.gov/news-events/alerts/2014/01/17/udp-based-amplification-attacks): DNS 28 to 54, SSDP 30.8, CLDAP 56 to 70, NTP 556.9, Memcached 10,000 to 51,000.
- The largest Rapid Reset attack that Google saw had 398 million requests per second. The number of the flaw is CVE-2023-44487 ([Google](https://cloud.google.com/blog/products/identity-security/how-it-works-the-novel-http2-rapid-reset-ddos-attack)).
- AWS VPC peering carries 9,001 bytes inside a region and 8,500 between regions. Azure network security groups are stateful and use priorities.
- CISA and partners advised in June 2024 to move from classic remote-access VPNs towards Zero Trust, SSE and SASE ([CISA](https://www.cisa.gov/resources-tools/resources/modern-approaches-network-access-security)).
- Gmail asks every sender for SPF or DKIM, and those above 5,000 messages a day for SPF, DKIM and DMARC ([Google](https://support.google.com/a/answer/81126)). Outlook.com refuses large senders without them with `550 5.7.515`.
- `example.com` publishes `v=spf1 -all`, a DMARC record with `p=reject`, and a null MX. Asked over HTTPS, because the machine used for writing intercepts port 53.
- kube-proxy uses iptables by default. nftables is stable since 1.33. IPVS is deprecated since 1.35 ([virtual IPs](https://kubernetes.io/docs/reference/networking/virtual-ips/)).
- Without ready pods, a Service refuses at once. A Gateway should answer 503 ([Gateway API](https://gateway-api.sigs.k8s.io/)).
- Flannel does not enforce NetworkPolicy by itself. Its Helm chart can add a component that does.

Values used in lesson 25, A26 and the casebook, all checked on 2026-12-24:

- `curl -w` counts every value from the start, not from the step before ([curl](https://curl.se/docs/manpage.html#-w)).
- "Round-trip delay" is defined in [RFC 2681](https://www.rfc-editor.org/rfc/rfc2681), loss in [RFC 7680](https://www.rfc-editor.org/rfc/rfc7680). [RFC 3393](https://www.rfc-editor.org/rfc/rfc3393) avoids the word "jitter" and says "delay variation". `mdev` is explained in [ping(8)](https://man7.org/linux/man-pages/man8/ping.8.html).
- Bufferbloat, CoDel and FQ-CoDel: [RFC 8289](https://www.rfc-editor.org/rfc/rfc8289) and [RFC 8290](https://www.rfc-editor.org/rfc/rfc8290).
- Routers may limit how many ICMP errors they send ([RFC 1812](https://www.rfc-editor.org/rfc/rfc1812) section 4.3.2.8). Linux does so by default. In the test network, `mtr` showed 55% loss in the middle at five probes a second, and none at one a second.
- One connection on a line of 200 Mbit/s, measured with iperf3 for 20 seconds: 190 Mbit/s at a round trip of 20 ms, 8.7 with 1% loss. 155 Mbit/s at 160 ms, 2.4 with 1% loss. These depend on the system. Linux 7.0 with CUBIC was used.
- Bufferbloat on a line of 20 Mbit/s: 14 ms idle, 214 to 351 ms with a buffer of 1,500 kB, 23 to 36 ms with 60 kB, at nearly the same throughput.
- AWS keeps 5 addresses of every subnet, so a /28 has 11 ([AWS](https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html)). A firewall instance in the path needs "source/destination check" off on AWS and "IP forwarding" on for Azure.
- A resolver on Linux waits 5 seconds before it asks again ([resolv.conf(5)](https://man7.org/linux/man-pages/man5/resolv.conf.5.html)). nginx waits 60 seconds for the application (`proxy_read_timeout`).

**Where practice differs from the standard.** RFC 6298 repeats a SYN after 1 second and then doubles the wait: 1, 3, 7 seconds. Lesson 1 and A1 show that. Current Linux repeats the first few at a steady pace. The test network showed 1, 2, 3, 4, 5, 7 and 11 seconds. Lesson 6 says so.

Values added after reading the Cloudflare pages, all checked on 2026-12-24:

- Fields of the IPv4 header, and 65,535 bytes as the largest packet: [RFC 791](https://www.rfc-editor.org/rfc/rfc791) section 3.1. "Hop limit" and "next header": [RFC 8200](https://www.rfc-editor.org/rfc/rfc8200) section 3.
- Extended DNS Errors 15 blocked, 16 censored, 17 filtered: [RFC 8914](https://www.rfc-editor.org/rfc/rfc8914). The line `EDE: 17 (Filtered)` was seen with `dig` 9.20 and a BIND resolver with a list, in a container without a network.
- "Many well-known domains are still not signed": six of eight that were asked had no DS record.
- Office blocks macros in files from the internet by default since 2022, on Windows ([Microsoft](https://learn.microsoft.com/en-us/microsoft-365-apps/security/internet-macros-blocked)).
- "A quarter or less" for compressed HTML: the pages of lessons 8 and 9 shrink to 19% and 16% with gzip.
- Portal and tunnel as the two forms of a TLS VPN: [NIST SP 800-113](https://csrc.nist.gov/pubs/sp/800/113/final) section 2.2.

Values used in lesson 23 and A27, all checked on 2026-12-25:

- Where a web ACL can be attached: [AWS WAF guide](https://docs.aws.amazon.com/waf/latest/developerguide/how-aws-waf-works-resources.html). What each action does and which end the reading: [rule actions](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-action.html). The answers 202 and 405, the header, and who can solve the task: [CAPTCHA and Challenge](https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-and-challenge-actions.html).
- Rate-based rules: 1, 2, 5 or 10 minutes, 5 by default, usually less than 30 seconds of delay ([settings](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based-high-level-settings.html), [caveats](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based-caveats.html)). With a forwarded address, the first one in the header counts ([guide](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-forwarded-ip-address.html)).
- Bodies: the first 8 KB at a load balancer, 16 KB at CloudFront, both up to 64 KB ([guide](https://docs.aws.amazon.com/waf/latest/developerguide/waf-oversize-request-components.html)). The core rule set blocks bodies above 8 KB ([baseline groups](https://docs.aws.amazon.com/waf/latest/developerguide/aws-managed-rule-groups-baseline.html)). The list of DDoS sources only counts by default ([IP reputation](https://docs.aws.amazon.com/waf/latest/developerguide/aws-managed-rule-groups-ip-rep.html)).
- A load balancer answers 500 if AWS WAF gives no usable answer ([errors](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-troubleshooting.html), [log fields](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-access-logs.html)).
- Side door: [VPC origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html), and [prefix list with secret header](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/restrict-access-to-load-balancer.html).
- Shield: [Standard](https://docs.aws.amazon.com/waf/latest/developerguide/ddos-standard-summary.html), [Advanced](https://docs.aws.amazon.com/waf/latest/developerguide/ddos-advanced-summary-capabilities.html), [when the team calls](https://docs.aws.amazon.com/waf/latest/developerguide/ddos-srt-proactive-engagement.html), [price](https://aws.amazon.com/shield/pricing/), [the change to the Anti-DDoS group](https://aws.amazon.com/blogs/security/aws-shield-advanced-is-embracing-the-aws-waf-anti-ddos-managed-rule-group-what-changes-and-how-to-prepare/). [Rules for simulated attacks](https://aws.amazon.com/security/ddos-simulation-testing/).
- Prices of AWS WAF until and from 1 February 2027: [pricing page](https://aws.amazon.com/waf/pricing/). Check them again in February 2027, together with the dates for Shield Advanced.
- React2Shell, CVE-2025-55182: [AWS](https://aws.amazon.com/blogs/security/china-nexus-cyber-threat-groups-rapidly-exploit-react2shell-vulnerability-cve-2025-55182/).

Values used in lesson 24 and A28, all checked on 2026-12-25:

- DNS Firewall: what it filters ([overview](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-dns-firewall-overview.html)), `*.example.com` as an entry of its own ([getting started](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-dns-firewall-getting-started.html)), rules against tunnels ([rule settings](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-dns-firewall-rule-settings.html)). Network Firewall does not see questions to the resolver ([overview](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-dns-firewall.html)). Security groups and network ACLs do not filter them ([security groups](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html), [network ACLs](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-network-acls.html)), and VPC Flow Logs do not show them ([limits](https://docs.aws.amazon.com/vpc/latest/userguide/flow-logs-limitations.html)).
- Network Firewall: lists of names, the name from SNI or the Host header, `HOME_NET`, and no refusal under strict order ([domain lists](https://docs.aws.amazon.com/network-firewall/latest/developerguide/stateful-rule-groups-domain-names.html)). [Resolved IP validation](https://docs.aws.amazon.com/network-firewall/latest/developerguide/route53-resolved-ip-validation.html), with 24 hours of Alert first ([recommendations](https://docs.aws.amazon.com/network-firewall/latest/developerguide/route53-resolved-ip-validation-recommendations.html)), since 21 October 2026 ([AWS](https://aws.amazon.com/blogs/security/introducing-route-53-resolved-ip-validation-for-aws-network-firewall/)). [Next Generation policies](https://docs.aws.amazon.com/network-firewall/latest/developerguide/firewall-policy-versions.html) since November 2026 ([history](https://docs.aws.amazon.com/network-firewall/latest/developerguide/document-history.html)). [Limits of TLS inspection](https://docs.aws.amazon.com/network-firewall/latest/developerguide/tls-inspection-considerations.html). [Report on names](https://docs.aws.amazon.com/network-firewall/latest/developerguide/reporting.html).
- What Network Firewall never sees: questions to the resolver, VPC peering, traffic inside a subnet ([prerequisites](https://aws.github.io/aws-security-services-best-practices/guides/network-firewall/prerequisites/docs/)).
- Strict order, the default action and what "server-directed only" means, `HOME_NET` and all private ranges ([policy](https://aws.github.io/aws-security-services-best-practices/guides/network-firewall/firewall-policy-configuration/docs/)). Without `flow`, a rule for addresses and ports decides on the first packet, and `pass` ends all checks ([rules](https://aws.github.io/aws-security-services-best-practices/guides/network-firewall/customer-managed-rules/docs/)).
- Designs, appliance mode, and the firewall attached to a transit gateway ([deployment](https://aws.github.io/aws-security-services-best-practices/guides/network-firewall/deployment-architecture/docs/), [transit gateway design](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-best-design-practices.html)).
- Logs: `verdict` against `alert.action`, flow logs only at the end of a connection, `StreamExceptionPolicyPackets` ([logging](https://aws.github.io/aws-security-services-best-practices/guides/network-firewall/logging-and-monitoring/docs/)). `pass` counts as a hit only with `alert` ([AWS](https://aws.amazon.com/blogs/security/aws-network-firewall-now-supports-rule-hit-count/)).
- Resolved IP validation is judged on the first packet. With Alert it writes only to the flow log ([how it works](https://docs.aws.amazon.com/network-firewall/latest/developerguide/route53-resolved-ip-validation-how-it-works.html), [setting](https://docs.aws.amazon.com/network-firewall/latest/developerguide/route53-resolved-ip-validation-policy-setting.html)).
- Containers: source NAT off for EKS, `awsvpc` for ECS, and no view of pods on one node ([guide](https://docs.aws.amazon.com/network-firewall/latest/developerguide/container-associations.html), [AWS](https://aws.amazon.com/blogs/security/secure-amazon-container-workloads-using-container-attribute-based-rules-in-aws-network-firewall/)).
- DNS Firewall fails closed by default, with SERVFAIL ([configuration](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-dns-firewall-vpc-configuration.html)).
- Links in the table of tools: each address was opened on 2026-12-25, answered, and belongs to the tool. Most of them are also in the workshop itself. The manual of Suricata (docs.suricata.io) refuses automated visits, so the table leads to suricata.io. Attackers use Sliver as well ([MITRE](https://attack.mitre.org/software/S0633/)). Network Flight Simulator also contacts known control servers ([README](https://github.com/alphasoc/flightsim)).
- Cost of the workshop: about $1.62 an hour in `us-east-1`. Added up from the public price list of AWS and the number of parts in the template: 2 firewall endpoints at $0.395, 4 transit gateway attachments at $0.05, 26 private endpoints counted per zone at $0.01, 2 resolver interfaces at $0.125, one EKS cluster at $0.10, 4 public addresses at $0.005. The options are 2 VPCs with DNS Firewall Advanced at $0.16 and 2 endpoints with TLS inspection at $0.38. Servers, logs, traffic and NAT gateways are not counted. NAT gateways in the path of the firewall are [waived](https://aws.github.io/aws-security-services-best-practices/guides/network-firewall/cost-considerations/docs/).

## How the command output was made

- **Home page**: `dig`, `nc`, `openssl` and the 502 come from a private container and local servers, run on 2026-12-24 and shortened. The time of the working request is the one from lesson 1. "Your connection is not private" was seen in Chrome 159. "This site can't be reached" and the three error names were read in its source ([texts](https://chromium.googlesource.com/chromium/src/+/main/components/error_page_strings.grdp), [names](https://chromium.googlesource.com/chromium/src/+/main/net/base/net_error_list.h)). The page with the 502 is what a proxy such as nginx sends.
- **Lessons 2 to 7**: The output comes from a private test network in Linux containers, on the addresses shown, run on 2026-12-23 and shortened. The `curl` HTTP/3 check in lesson 7 is a real run against example.com over HTTP/2. For lesson 9, a real HTTP/3 request to example.com was made with a `curl` that can do it.
- **Lessons 9 to 15**: The same kind of private test network, with nginx 1.26, HAProxy 3.0, OpenSSL 3.5, OpenSSH 10.0 and a Linux router with iptables, run on 2026-12-23. Output is shortened. The certificates came from the lab in `labs/openssl`. The browser messages in lesson 15 are from Chrome. The output of the last NAT command, "Which address do others see?", is an example and was not run, and the lesson says so.
- **Lessons 16 to 18 and 21**: The same kind of private test network, with nftables, nginx, IPsec in the Linux kernel, namespaces, bridges and VXLAN, run on 2026-12-23. Output is shortened. The access log in lesson 17 is an example, and the lesson says so.
- **Lesson 23**: The WAF log is six entries, written by hand with the [field names of AWS](https://docs.aws.amazon.com/waf/latest/developerguide/logging-fields.html), and the lesson says so. The output of `jq` is real. The `curl` request to docs.aws.amazon.com and the count of address ranges are real runs on 2026-12-25. No AWS account was used, so nothing in the lesson was tried on a real web ACL. The two commands for the reader's own site were not run, and the lesson says so.
- **Lesson 24**: The three rules, the firewall log and the DNS log were written by hand, with the field names of AWS ([firewall](https://docs.aws.amazon.com/network-firewall/latest/developerguide/firewall-logging-contents.html), [resolver](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-query-logs-format.html)), and the lesson says so. The output of `grep`, `awk`, `jq`, `sed` and `xxd` is real, and so are the counts of the workshop's rules and template, fetched on 2026-12-25. No AWS account was used: the workshop was read and not run, and no rule was tried on a real firewall.
- **Lesson 19**: `nc` and `curl` against a company network are examples that were not run. The token was made and read as shown.
- **Lesson 20**: The DNS records are real answers for example.com. The `Authentication-Results` header is an example. `file` was run on macOS.
- **Lesson 22**: The output comes from the lab in `labs/kind`, with kind 0.33.0 and Kubernetes 1.37.0 on macOS, run on 2026-12-23 and shortened. The Gateway API objects in the text were not applied to a cluster.
- **Lesson 25, A26 and the casebook**: The same kind of private test network, on 2026-12-23 and 2026-12-24. Delay, loss and queues were added with `tc`. The slow DNS answer is a resolver that never replies, the slow application waits on purpose, and the distant server has 150 ms of delay. Output is shortened, and names and addresses are changed. Three casebook outputs were written by hand, and the page says so: the private name with a public address, the log behind a load balancer, and the mail header with its DMARC record. In "Refused in one environment", the two lines were recorded separately. For "The shop can reach the payroll database", the empty list of policies is real, but the connection between the two pods was not recorded.
- **Lesson 1**: `curl` output is from real runs against example.com on 2026-12-23, shortened, with public addresses replaced. The `ip route get` output comes from a container with the addresses shown.
- **Lesson 8**: The machine used for writing sits behind a DNS proxy that intercepts port 53. So the `dig` output comes from a private test network in a container: four BIND 9.20 servers that act as root, `com`, `example.com` and resolver, on the addresses used in A9. It also confirmed the "stale cache" and "name does not exist" cases of A9.
