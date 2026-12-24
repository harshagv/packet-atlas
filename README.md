# Packet Atlas

Networking explained one packet at a time, for software engineers and security engineers. Each lesson has a short explanation, an animation you control, commands to try, and a way to find the fault when it breaks.

Site: https://packet-atlas.harshagv.me, with all lessons on the [contents page](https://packet-atlas.harshagv.me/lessons/)

1. [Journey of a web request](src/content/lessons/web-request.mdx)
2. [Models and encapsulation](src/content/lessons/layers.mdx)
3. [Layer 2: the local network](src/content/lessons/layer-2.mdx)
4. [IP addressing and CIDR](src/content/lessons/ip-addressing.mdx), with a calculator
5. [Routing](src/content/lessons/routing.mdx)
6. [Ports, sockets and TCP](src/content/lessons/tcp.mdx)
7. [UDP and QUIC](src/content/lessons/udp-quic.mdx)
8. [DNS](src/content/lessons/dns.mdx)
9. [HTTP and web servers](src/content/lessons/http.mdx)
10. [Cryptography and certificates](src/content/lessons/certificates.mdx), with a [lab](labs/openssl/README.md)
11. [TLS and HTTPS](src/content/lessons/tls.mdx)
12. [SSH](src/content/lessons/ssh.mdx)
13. [Proxies, load balancers and CDN](src/content/lessons/load-balancing.mdx)
14. [NAT](src/content/lessons/nat.mdx)
15. [Web security in the browser](src/content/lessons/browser-security.mdx)
16. [Firewalls](src/content/lessons/firewalls.mdx)
17. [DDoS](src/content/lessons/ddos.mdx)
18. [VPN and enterprise WAN](src/content/lessons/vpn-wan.mdx)
19. [Zero Trust access](src/content/lessons/zero-trust.mdx)
20. [Email security](src/content/lessons/email-security.mdx)
21. [Linux networking and overlays](src/content/lessons/linux-networking.mdx), with labs for [namespaces](labs/netns/README.md) and [VLANs](labs/vlan/README.md)
22. [Kubernetes networking](src/content/lessons/kubernetes.mdx), with a [lab](labs/kind/README.md)
23. [Web protection on AWS](src/content/lessons/aws-web-protection.mdx)
24. [Network defence on AWS](src/content/lessons/aws-network-defence.mdx), with a guide to a workshop
25. [Performance, troubleshooting and practice](src/content/lessons/practice.mdx)

The [casebook](src/data/cases.ts) then has 34 broken networks to practise on, with hints and answers, and 22 quick questions.

## Run it

You need Node.js 22.23.4 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:4321. The content security policy and the offline copy exist only in a real build:

```bash
npm run build
npm run preview
```

## Check it

| Command | What it does |
| --- | --- |
| `npm run check` | Types, lint, unit and scene tests, build, internal links |
| `npm run test:e2e` | Browser tests at phone and desktop size, with accessibility checks. Build first. |
| `npm run test:lighthouse` | Performance and accessibility scores. Build first. |
| `npm run check:shell` | ShellCheck on the lab scripts |

The browser tests use your installed Google Chrome.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/content/lessons` | The lessons, as MDX |
| `src/scenes` | One data file per animation |
| `src/engine` | The animation engine |
| `src/components`, `src/layouts`, `src/pages` | The site around them |
| `src/data` | Site name, lesson list, glossary |
| `docs` | [Source coverage](docs/COVERAGE.md), [fact checks](docs/FACT_CHECKS.md), [how to add an animation](docs/ANIMATION_GUIDE.md) |
| `labs` | [Labs](labs/README.md) you run on your own machine |
| `tests` | Unit, scene and browser tests |

To rename the project, change [src/data/site.ts](src/data/site.ts).

## Hosting

The site is static files on GitHub Pages. `SITE_URL` and `BASE_PATH` set the address at build time, so one codebase serves both the custom domain and `/packet-atlas/`.

```bash
SITE_URL=https://harshagv.github.io BASE_PATH=/packet-atlas npm run build
```

Every push to `main` runs all checks and then deploys. The workflow asks GitHub for the current address, so nothing in the code changes when the address does.

**The address.** A `CNAME` record for `packet-atlas` points to `harshagv.github.io`, and **Settings > Pages** holds the custom domain. No `CNAME` file is needed. If the domain ever changes, run the **Deploy** workflow again: the base path changes between `/` and `/packet-atlas/`, and until the new build is live, styles and links are broken.

**Security headers.** GitHub Pages cannot send custom response headers. The content security policy is therefore a `<meta>` tag. That covers scripts, styles, images and connections. It cannot set `frame-ancestors`, `X-Content-Type-Options` or a custom HSTS policy. For those, put a proxy or another host in front.

## Licence

Code is [MIT](LICENSE). Lessons, captions and drawings are [CC BY 4.0](LICENSE-CONTENT).
