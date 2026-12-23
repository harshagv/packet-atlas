export interface GlossaryTerm {
  term: string;
  /** One or two plain sentences. Shown on hover, so it must stand on its own. */
  means: string;
  /** Other names and spellings, for search. */
  also?: string;
  /** The lesson that explains it properly. */
  lesson: string;
}

const term = (lesson: string, name: string, means: string, also?: string): GlossaryTerm =>
  also === undefined ? { term: name, means, lesson } : { term: name, means, also, lesson };

/** Every defined term, by id. The id is also its address on the glossary page. */
export const GLOSSARY: Record<string, GlossaryTerm> = {
  aaaa: term('dns', 'AAAA record', 'A DNS record that holds an IPv6 address for a name.', 'quad A'),
  'a-record': term('dns', 'A record', 'A DNS record that holds an IPv4 address for a name.'),
  alpn: term('tls', 'ALPN', 'A field in the first TLS message where the client lists the protocols it speaks, such as HTTP/2. The server picks one.', 'Application-Layer Protocol Negotiation'),
  anycast: term('routing', 'Anycast', 'Announcing one IP address from many places. Routing takes each user to one of them, usually a near one.'),
  arp: term('layer-2', 'ARP', 'The question "who has this IPv4 address?", sent to everyone on the local network. The owner replies with its MAC address.', 'Address Resolution Protocol'),
  authoritative: term('dns', 'Authoritative server', 'A DNS server that holds the real records for a domain. Its answers do not come from a cache.', 'authoritative name server'),
  'cache-poisoning': term('dns', 'Cache poisoning', 'Tricking a DNS resolver into storing a false answer, so that everyone who uses it is sent to the wrong address.', 'DNS spoofing Kaminsky'),
  cdn: term('load-balancing', 'CDN', 'A group of servers in many places that keep copies of content close to users.', 'content delivery network edge'),
  certificate: term('certificates', 'Certificate', 'A signed file that ties a public key to one or more names. It lets a browser check who it is talking to.', 'X.509 SSL certificate'),
  ciphertext: term('certificates', 'Ciphertext', 'Encrypted data. It looks like random bytes to anyone without the key.'),
  cname: term('dns', 'CNAME record', 'A DNS record that says "this name is an alias, look up that name instead".', 'alias canonical name'),
  conntrack: term('nat', 'Connection tracking', 'A table in a firewall or NAT device that remembers active connections, so replies can be matched to them.', 'conntrack state table'),
  cookie: term('http', 'Cookie', 'A small value a site asks the browser to store and send back with later requests.'),
  cssom: term('web-request', 'CSSOM', 'The tree of style rules a browser builds from CSS. Together with the DOM it decides what the page looks like.', 'CSS Object Model'),
  dhcp: term('ip-addressing', 'DHCP', 'The protocol that gives a device its IP address, gateway and DNS servers when it joins a network.'),
  dig: term('dns', 'dig', 'A command-line tool that sends DNS queries and shows the full reply.'),
  dnssec: term('dns', 'DNSSEC', 'Signatures on DNS records. A resolver that checks them can tell a forged answer from a real one. It does not hide anything.', 'DNS Security Extensions'),
  doh: term('dns', 'DNS over HTTPS (DoH)', 'DNS queries sent inside HTTPS on port 443, so they look like other web traffic.', 'encrypted DNS'),
  dom: term('web-request', 'DOM', 'The tree of elements a browser builds from HTML.', 'Document Object Model'),
  dot: term('dns', 'DNS over TLS (DoT)', 'DNS queries sent through a TLS connection on port 853. Encrypted, but easy to recognise by the port.', 'encrypted DNS'),
  edns: term('dns', 'EDNS', 'An extension to DNS. Among other things, it lets a client say how large a UDP reply it can accept.', 'EDNS(0)'),
  encapsulation: term('layers', 'Encapsulation', 'Each layer puts its own header in front of the data from the layer above, like an envelope inside another envelope.'),
  'ephemeral-port': term('tcp', 'Ephemeral port', 'A temporary port number the operating system picks for the client side of a connection.', 'source port'),
  fragment: term('web-request', 'Fragment', 'The part of a URL after the #. The browser keeps it to itself and never sends it to the server.', 'hash anchor'),
  frame: term('layer-2', 'Frame', 'The unit that crosses one local link. It carries a packet, plus the MAC addresses for that link.', 'Ethernet frame'),
  gateway: term('routing', 'Default gateway', 'The router a device sends to when the destination is not on its own local network.'),
  glue: term('dns', 'Glue record', 'The address of a name server, included in a referral when its name sits inside the domain being looked up.'),
  handshake: term('tcp', 'TCP handshake', 'Three messages (SYN, SYN-ACK, ACK) in which both sides agree to talk and exchange starting numbers.', 'three-way handshake'),
  header: term('layers', 'Header', 'The part one layer adds in front of the data so that the same layer on the other side knows what to do with it.'),
  hsts: term('browser-security', 'HSTS', 'A response header that tells browsers to use only HTTPS for this site from now on.', 'Strict-Transport-Security'),
  iterative: term('dns', 'Iterative query', 'A DNS query that asks for the best answer the server already has. That can be a pointer to another server.'),
  'key-exchange': term('certificates', 'Key exchange', 'A method for two sides to agree on a shared secret over a public channel without ever sending the secret.', 'Diffie-Hellman ECDHE'),
  latency: term('practice', 'Latency', 'The time a message takes to get from one place to another.', 'delay'),
  'load-balancer': term('load-balancing', 'Load balancer', 'A device or service that receives connections or requests and shares them out over several servers.'),
  mac: term('layer-2', 'MAC address', 'The address of a network interface on its local link. It can be changed, and phones and laptops often use random ones.', 'hardware address'),
  mss: term('tcp', 'MSS', 'The largest piece of data one side is willing to receive in a single TCP segment. Each side announces it in its SYN.', 'maximum segment size'),
  mtu: term('layer-2', 'MTU', 'The largest packet a link can carry. On Ethernet it is normally 1500 bytes.', 'maximum transmission unit'),
  mx: term('dns', 'MX record', 'A DNS record that names the mail servers for a domain.'),
  nat: term('nat', 'NAT', 'Rewriting addresses as packets pass through a router. Home routers use it to share one public address.', 'network address translation SNAT'),
  ndots: term('dns', 'ndots', 'A resolver setting. A name with fewer dots than this number is tried with each search suffix first.', 'resolv.conf search'),
  'negative-caching': term('dns', 'Negative caching', 'Remembering that a name or record does not exist, so the same question is not asked again for a while.'),
  nxdomain: term('dns', 'NXDOMAIN', 'The DNS status for "this name does not exist".'),
  packet: term('layers', 'Packet', 'The unit that IP carries from the source to the destination, across as many networks as needed.', 'IP datagram'),
  port: term('tcp', 'Port', 'A number from 0 to 65535 that says which program on a machine the data is for.'),
  recursive: term('dns', 'Recursive query', 'A DNS query that means "find the final answer for me". Your device sends these to its resolver.'),
  referral: term('dns', 'Referral', 'A DNS reply that does not contain the answer, but names the servers that are closer to it.', 'delegation'),
  resolver: term('dns', 'Recursive resolver', 'The DNS server that does the searching for you and keeps the answers in a cache.', 'recursor caching resolver'),
  'root-server': term('dns', 'Root server', 'A server for the top of the DNS tree. It knows which servers run each top-level domain.'),
  router: term('routing', 'Router', 'A device that joins networks. It reads the destination IP address and passes the packet to the next hop.'),
  rtt: term('practice', 'Round trip', 'The time for a message to reach the other side and for the reply to come back.', 'RTT round-trip time'),
  segment: term('tcp', 'Segment', 'The unit TCP sends: a piece of the byte stream with a TCP header.'),
  sni: term('tls', 'SNI', 'The server name in the first TLS message. It lets one address serve many sites with different certificates.', 'Server Name Indication'),
  soa: term('dns', 'SOA record', 'The record that describes a DNS zone. One of its numbers sets how long "does not exist" may be cached.', 'start of authority'),
  'split-horizon': term('dns', 'Split-horizon DNS', 'Giving different answers for the same name depending on who asks, for example inside and outside a company.', 'split-view'),
  'stub-resolver': term('dns', 'Stub resolver', 'The small DNS client in an operating system. It passes questions to a recursive resolver and waits.'),
  switch: term('layer-2', 'Switch', 'A device that connects machines on one local network. It forwards frames by MAC address.'),
  tcp: term('tcp', 'TCP', 'The protocol that turns separate packets into a reliable, ordered stream of bytes between two programs.', 'Transmission Control Protocol'),
  tld: term('dns', 'Top-level domain (TLD)', 'The last part of a name, such as com, org or uk.', 'TLD'),
  tls: term('tls', 'TLS', 'The protocol that encrypts a connection and proves who the server is. HTTPS is HTTP inside TLS.', 'SSL Transport Layer Security'),
  'ttl-dns': term('dns', 'TTL (DNS)', 'Time to live: how many seconds a DNS answer may be kept in a cache.', 'time to live'),
  'ttl-ip': term('routing', 'TTL (IP)', 'A counter in each IP packet. Every router lowers it by one and drops the packet at zero, so nothing loops forever.', 'time to live hop limit'),
  udp: term('udp-quic', 'UDP', 'A simple way to send single messages between programs. No handshake, no resending, no ordering.', 'User Datagram Protocol'),
  url: term('web-request', 'URL', 'A web address: scheme, host, optional port, path, query and fragment.', 'URI link'),
  zone: term('dns', 'Zone', 'The part of the DNS tree that one owner manages, for example example.com and the names below it.'),
};
