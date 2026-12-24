# Source coverage

Where each source goes, and what was wrong or missing in it. Sources were used for facts and coverage only. No wording, structure or image was copied.

Read on 2026-12-22 and 2026-12-23. The Cloudflare pages were read on 2026-12-24, and the AWS slides and workshop on 2026-12-25.

**Status words**

- **Read**: the whole page was read.
- **Partly read**: only part of it could be reached. The note says which part.
- **Unavailable**: it could not be opened. Its content was not guessed.
- **Rewritten**: the original was missing, so the file was written for this project.

"Lesson" is the one lesson that absorbs the source. All 25 lessons exist.

## Main notes

| Source | Status | Lesson | Notes |
| --- | --- | --- | --- |
| `_sources/networking-guide.txt` | Rewritten | 1 to 9, 13, 14, 21, 22, 25 | The original was never on the machine. This version was written on 2026-12-24 from the finished lessons and their primary sources. |
| `_sources/security-topics.txt` | Rewritten | 3, 8, 10 to 12, 15 to 20, 22, 25 | Same. |

Because they come from the lessons, these two files cannot show what the lessons leave out. The "must cover" lists in the brief did that job. If the originals turn up, compare them with the lessons.

| Section of the networking guide | Lesson | Section of the security topics | Lesson |
| --- | --- | --- | --- |
| 1 From URL to page | 1 | 1 Cryptography and certificates | 10 |
| 2 Models and encapsulation | 2 | 2 TLS | 11 |
| 3 The local network | 3 | 3 SSH | 12 |
| 4 IP addresses and CIDR | 4 | 4 The local network | 3 |
| 5 Ports, sockets and TCP | 6 | 5 DNS | 8 |
| 6 Routing | 5 | 6 The browser | 15 |
| 7 UDP and QUIC | 7 | 7 Firewalls | 16 |
| 8 DNS | 8 | 8 DDoS | 17 |
| 9 HTTP | 9 | 9 VPN and enterprise networks | 18 |
| 10 Proxies, load balancers, CDN | 13 | 10 Zero Trust | 19 |
| 11 NAT | 14 | 11 Email | 20 |
| 12 Linux and Kubernetes | 21, 22 | 12 Kubernetes | 22 |
| 13 Troubleshooting toolkit | 25 | 13 Evidence and cases | 25 |

**The CIDR examples.** All worked examples in section 4 of the networking guide are tested in `tests/unit/cidr.test.ts`, next to those of lesson 4. Python's `ipaddress` module gives the same numbers.

## Links

| Source | Status | Lesson | Notes |
| --- | --- | --- | --- |
| [how-web-works](https://github.com/vasanthk/how-web-works) | Read | 1, 2, 9 | Out of date on RSA key transport, HSTS and SPDY. |
| Medium: what happens when you type a URL (maneesa) | Unavailable | 1 | HTTP 403 to automated reading. |
| [AWS Mobile Blog: type a URL](https://aws.amazon.com/blogs/mobile/what-happens-when-you-type-a-url-into-your-browser/) | Partly read | 1 | The last part, on the response and rendering, was cut off. Says TCP finds the server. IP does. |
| Instagram post DcQqJjpyN3C | Unavailable | 1 | The brief says it cannot be opened. A1 is an original drawing. |
| [AWS: web server vs application server](https://aws.amazon.com/compare/the-difference-between-web-server-and-application-server/) | Read | 9 | Contradicts itself on whether the two are the same. Lesson 9 links to it and says so. |
| Computer Networking Fundamentals (course named in the notes) | Partly read | 3, 21 | Probably [this iximiuz Labs course](https://labs.iximiuz.com/courses/computer-networking-fundamentals). Only its landing page is open. Please confirm. Lessons 3 and 21 were written without its content. Lesson 21 links to it. |
| [Cloudflare: internet protocol](https://www.cloudflare.com/learning/network-layer/internet-protocol/) | Read | 4, 5 | Added to lesson 4: the fields of the IP header. |
| [AWS: what is CIDR](https://aws.amazon.com/what-is/cidr/) | Read | 4 | Its /23 example is wrong: a /23 is two /24 networks. Leaves out /31 and reserved addresses. Lesson 4 links to it and says so. |
| [Amazon Route 53 guide](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/welcome-dns-service.html) | Read | 8 | Good walk from root to authoritative. Does not say that the cache is checked first. |
| [Cloudflare: DNS cache poisoning](https://www.cloudflare.com/learning/dns/dns-cache-poisoning/) | Read | 8 | Added: a changed or captured resolver, censorship, and that many domains are not signed. |
| [Cloudflare: DNS over TLS](https://www.cloudflare.com/learning/dns/dns-over-tls/) | Read | 8 | Says DoT adds TLS on top of UDP. It uses TCP. The table in lesson 8 now names the transport. |
| LinkedIn: DNS post (7113122383904829441) | Partly read | 8 | Guest view. Calls the resolver's own walk "recursive". It is iterative. |
| Cloudflare: [public key encryption](https://www.cloudflare.com/learning/ssl/how-does-public-key-encryption-work/), [what is SSL](https://www.cloudflare.com/learning/ssl/what-is-ssl/), [how SSL works](https://www.cloudflare.com/learning/ssl/how-does-ssl-work/), [TLS handshake](https://www.cloudflare.com/learning/ssl/what-happens-in-a-tls-handshake/) | Read | 10, 11 | Added to lesson 10: DV, OV and EV, many names in one certificate. Three errors, see below. |
| [TutorialsTeacher: how SSL works](https://www.tutorialsteacher.com/https/how-ssl-works) | Read | 10, 11 | RSA key transport. Lists DSA as encryption. It only signs. |
| [IBM: how a connection is established](https://www.ibm.com/docs/en/cics-tg-multi/9.2.0?topic=ssl-how-connection-is-established) | Read | 11 | RSA key transport, specific to one Java library. |
| [DevOpsCube: self-signed certificates](https://devopscube.com/create-self-signed-certificates-openssl/) | Read | 10 | Calls a certificate signed by a private CA "self-signed". Leaves the key unencrypted without saying so. |
| [dev.to: HTTPS, CORS, CSP](https://dev.to/ahmedatefae/web-security-knowledge-you-must-understand-it-part-i-https-tls-ssl-cors-csp-298l) | Read | 11, 15 | Wrong that CORS protects the server and that CSP stops SQL injection. |
| LinkedIn: Alex Xu on HTTPS (6927644079627382784) | Partly read | 11 | "Binary code" and RSA key transport. |
| [ByteByteGo EP124: SSH](https://blog.bytebytego.com/p/ep124-how-does-ssh-work) | Read | 12 | Three layers only. No key exchange or host key check, so those come from RFC 4251 to 4254. |
| Cloudflare: [CDN benefits](https://www.cloudflare.com/learning/cdn/cdn-benefits/), [static and dynamic content](https://www.cloudflare.com/learning/cdn/caching-static-and-dynamic-content/) | Read | 13 | Added: pages that are partly personal, ESI, code at the edge, compression. Calls edge code "cached". Its speed figures have no source and were not used. |
| [Palo Alto: layer 3 vs layer 7 firewall](https://www.paloaltonetworks.com/cyberpedia/layer-3-vs-layer-7-firewall) | Partly read | 16 | Says layer 3 firewalls filter ports. Ports are layer 4. Nothing on stateful filtering. Lesson 16 links to it and says so. |
| [Cloudflare: application layer DDoS](https://www.cloudflare.com/learning/ddos/application-layer-ddos-attack/) | Read | 17 | Added: reputation lists, with their limit. |
| Cloudflare: [IPsec vs SSL VPN](https://www.cloudflare.com/learning/network-layer/ipsec-vs-ssl-vpn/), [leaving MPLS](https://www.cloudflare.com/learning/network-layer/how-to-migrate-from-mpls/), [network modernisation](https://www.cloudflare.com/learning/network-layer/how-to-prepare-for-network-modernization-projects/) | Read | 18 | Added: portal and tunnel, why SD-WAN alone is not enough for people outside an office, comparing with the first measurements. Left out: how to win over managers, and product steps. |
| Cloudflare: [Zero Trust](https://www.cloudflare.com/learning/access-management/how-to-implement-zero-trust/), [SDP](https://www.cloudflare.com/learning/access-management/software-defined-perimeter/), [browser isolation](https://www.cloudflare.com/learning/access-management/what-is-browser-isolation/) | Read | 19, 8 | Added: three forms of browser isolation, isolation on the device, and DNS filtering in lesson 8. |
| Cloudflare: [DMARC, DKIM and SPF](https://www.cloudflare.com/learning/email-security/dmarc-dkim-spf/), [attachments](https://www.cloudflare.com/learning/email-security/email-attachments/), [phishing](https://www.cloudflare.com/learning/email-security/how-to-prevent-phishing/), [spam](https://www.cloudflare.com/learning/email-security/how-to-stop-spam-emails/) | Read | 20 | Added: signs of a false message, what spam is and how filters decide, kinds of attachments. Two errors, see below. Left out: the US law on advertising mail. |
| [aiengineer.net: pod networking from scratch](https://aiengineer.net/tech/kubernetes/kubernetes-pod-networking-from-scratch) | Partly read | 21, 22 | Useful order: namespace, veth, bridge, tunnel. kube-proxy part covers only iptables and IPVS. Lessons 21 and 22 link to it. |
| [freeCodeCamp: Kubernetes networking](https://www.freecodecamp.org/news/kubernetes-networking-tutorial-for-developers) | Partly read | 22 | Ingress NGINX as the default, Endpoints instead of EndpointSlices, a NetworkPolicy without DNS egress. Lesson 22 links to it and names the first two. |
| ITNext: Kubernetes networking maze | Unavailable | 22 | HTTP 403 to automated reading. Taught from kubernetes.io. |

**Cloudflare.** The site refuses automated reading with HTTP 403, and that was respected. On 2026-12-24 the author of this project saved all 20 pages by hand, and they were compared with the lessons. Most of their content was already covered from RFCs and other primary sources. The table names what was added, each time checked against a primary source where there is one. The errors in the pages are listed in [FACT_CHECKS.md](FACT_CHECKS.md). The saved pages are not in the repository.

## AWS slides and workshop

Four slide decks by AWS on web application protection and the text of one AWS workshop, added by the author of this project on 2026-12-25. All were read whole, except the pictures in the workshop. They are not in this repository, and nothing was copied from them. Lessons 23 and 24 with A27 and A28 were written from the AWS documentation. The decks and the workshop showed which topics matter.

| Source | Status | Lesson | Notes |
| --- | --- | --- | --- |
| Introduction (7 slides) | Read | 23 | An overview. |
| Best practices (4 slides) | Read | 23 | Puts rate limits and address lists before the Anti-DDoS rules. The [developer guide](https://docs.aws.amazon.com/waf/latest/developerguide/waf-managed-protections-best-practices.html) and the WAF deck want Anti-DDoS near the top, because it must see all the traffic. Lesson 23 follows the guide. |
| WAF deep dive (52 slides) | Read | 23, 16 | Shows "Elastic Load Balancer" as a place for a web ACL. Of the common load balancers, only the Application Load Balancer can have one. Misspells the React2Shell rule. Its name is `ReactJSRCE_BODY`. |
| Shield Advanced (33 slides) | Read | 23, 17 | Names the automatic defence on layer 7 as a step of the setup, and says elsewhere that it is being replaced. Lesson 23 gives the dates. |
| Workshop: Hands-on Network Defense with AWS Network Firewall and Route 53 DNS Firewall ([catalog](https://catalog.workshops.aws/network-security/en-US), [the same at its older address](https://catalog.us-east-1.prod.workshops.aws/workshops/cbfa9f18-1175-4916-b7e7-e33dbbca9f9d/en-US), and as a Word document) | Read | 24, 16 | Lesson 24 has a guide to it: the steps, each lab and each tool, in new words. How to run the attack tool of lab 4 is left to the workshop. Its list of allowed names contains all of `amazonaws.com` and `cloudfront.net`, where anybody can rent space. Lesson 24 warns about that. The labs were not run. |
| [Repository of the workshop](https://github.com/aws-samples/sample-aws-network-security-workshop) | Read | 24 | MIT-0. The rules were read in full. The template (440 KB) was searched and counted: 259 resources. |
| Notes from a workshop, a `.md` file | Unavailable | none | It never arrived. By its name it is probably the same workshop. Its content was not guessed. |

The workshop ends with a list of additional reading. Its pages were opened on 2026-12-25:

| Pages | Status | Used for |
| --- | --- | --- |
| [Network Firewall guide](https://docs.aws.amazon.com/network-firewall/latest/developerguide/what-is-aws-network-firewall.html): policies of both kinds, managed rules, firewall at the internet gateway, proxy | Partly read | 24. The pages behind the statements in the lesson. |
| [DNS Firewall guide](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-dns-firewall-managed-domain-lists.html): managed lists, automated allow lists | Partly read | 24. How they work and their limits. |
| [Best practices for Network Firewall](https://aws.github.io/aws-security-services-best-practices/guides/network-firewall/), ten chapters | Partly read | 24. Eight chapters, for their recommendations. The main source for the order of rules, the default action, `flow` and `HOME_NET`. |
| [Best practices for DNS Firewall](https://aws.github.io/aws-security-services-best-practices/guides/dns-firewall/) | Partly read | 24. The overview. |
| [Transit gateway design](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-best-design-practices.html) and two posts on [deployment models](https://aws.amazon.com/blogs/networking-and-content-delivery/deployment-models-for-aws-network-firewall/) | Read | 24 |
| Posts on context-aware rules, container rules, rule hit counts, country filters, TLS inspection, reports on names, advanced DNS threats, active defence and the way in | Partly read | 24. The parts on how each one works, not every step of the setup. |
| Launch notes of September to November 2026 | Read | The note "New in 2026" in lesson 24 |
| Rules by Palo Alto Networks and Infoblox for DNS Firewall | Partly read | Not used. They are products of other vendors, bought separately. |
| Four repositories with templates and automation examples | Not read | Not used. Only their licence (MIT-0) was checked. |

## Primary sources from section 7 of the brief

| Source | Status | Used for |
| --- | --- | --- |
| [Kubernetes blog: IPVS removal](https://kubernetes.io/blog/2026/11/16/ipvs-removal/) | Read | 22 |
| [Kubernetes blog: Ingress NGINX retirement](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/) | Read | 22 |
| [Let's Encrypt: certificate lifetimes](https://letsencrypt.org/docs/cert-lifetimes/) | Read | 10 |

## One home for each concept

| Concept | Appears in | Home |
| --- | --- | --- |
| Typing a URL | how-web-works, Medium, AWS blog, Instagram | Lesson 1 |
| DNS resolution | how-web-works, AWS blog, Route 53, LinkedIn | Lesson 8. Lesson 1 links to it. |
| TLS handshake | how-web-works, Cloudflare, TutorialsTeacher, IBM, dev.to, LinkedIn | Lesson 11. Lesson 1 names the steps only. |
| ARP | how-web-works, course | Lesson 3. Lesson 1 mentions it. |
| Layers and encapsulation | how-web-works | Lesson 2. Lesson 1 shows it on one request. |
| Subnets and CIDR | AWS: what is CIDR, notes | Lesson 4. Lesson 5 uses it for longest prefix match. |
| TCP handshake | how-web-works, AWS blog | Lesson 6. Lesson 1 names it only. |
| MTU and MSS | notes | Lesson 2 for the idea. Lesson 18 for VPN tunnels and black holes. Lesson 21 for the size of a VXLAN. |
| Head-of-line blocking | none | Lesson 7. Lesson 9 reuses the animation. |
| Certificates and the chain of trust | Cloudflare, TutorialsTeacher, DevOpsCube | Lesson 10. Lesson 11 uses the result. |
| Cookies | how-web-works | Lesson 9 for how they work. Lesson 15 for the flags. |
| Idle limits and keep-alive | notes | Lesson 9 for proxies. Lesson 14 for NAT. |
| TLS termination | none | Lesson 11. Lesson 13 links to it by way of layer 4 and layer 7. |
| CDN and caching | Cloudflare (2 pages) | Lesson 13 |
| CORS and CSP | dev.to | Lesson 15 |
| DNS poisoning, private DNS and DNS filtering | Cloudflare (2 pages) | Lesson 8 |
| Stateful filtering | Palo Alto, notes | Lesson 16. Lesson 14 has the same table for NAT. |
| SYN flood | notes | Lesson 6 for the handshake. Lesson 17 for the attack among others. |
| Amplification | notes | Lesson 17. Lessons 7 and 8 mention it. |
| The way out (egress) | AWS workshop | Lesson 16 for the idea. Lesson 24 for four layers on AWS. Lesson 8 has DNS filtering. |
| Web application firewall | Palo Alto, AWS slides | Lesson 16 for the idea. Lesson 23 for a real one, rule by rule. |
| Traffic between your own networks (east-west) | AWS workshop | Lesson 24. Lesson 16 has segmentation, lesson 22 has NetworkPolicy. |
| VPN and Zero Trust | Cloudflare (6 pages) | Lesson 18 for tunnels. Lesson 19 for access. |
| SPF, DKIM and DMARC | Cloudflare (4 pages) | Lesson 20 |
| VLAN | course, notes | Lesson 3 for the idea. Lesson 21 next to VXLAN, with a lab. |
| Namespaces, veth and bridges | aiengineer.net, course | Lesson 21 |
| Service mesh and mTLS | notes | Lesson 11 for mTLS. Lesson 22 for the mesh. |
| Latency, bandwidth and loss | none | Lesson 25. Lesson 6 has the bandwidth-delay product. |
| Finding a fault | notes (toolkits, lost), Appendix B of the brief | Lesson 25 for the method. The [casebook](../src/data/cases.ts) for practice: 26 scenarios, 8 security scenarios and 22 quick questions. Lesson 2 has the ladder from layer 1 to layer 7. |
| Pod networking | aiengineer.net, freeCodeCamp, ITNext | Lesson 22, built on lesson 21. |

## Images lost from the notes

The layer diagram, subnetting, DNS and two troubleshooting toolkits were images and are gone. The replacements are original: A1 for the layers, A9 for DNS, A4 for subnetting, and lesson 25 with A26 for the troubleshooting toolkits.
