import type { LayerId } from '../engine/types';

/** Something the reader gets to see: a command, its output, or both. */
export interface Shown {
  command?: string;
  output?: string;
  /** Written by hand. Everything without this mark was recorded in a test network. */
  example?: true;
}

export interface Case {
  /** Part of the address of the case, so keep it stable once published. */
  id: string;
  /** Says what somebody notices, and never the cause. */
  title: string;
  story: string;
  shown?: Shown;
  /** Given one at a time, from vague to clear. */
  hints: [string, string, ...string[]];
  answer: [string, ...string[]];
  /** For the cases whose answer is an order of work. */
  steps?: string[];
  confirm: Shown & { command: string; means: string };
  /** What to do about it. */
  fix: string;
  /** Where the fault sits. Shown with the answer, because it gives the answer away. */
  layer: LayerId;
  /** Lesson, and a section in it. The first one is the home of the topic. */
  read: [slug: string, section?: string][];
}

export interface CaseGroup {
  id: string;
  title: string;
  intro: string;
  cases: Case[];
}

export interface QuickQuestion {
  id: string;
  q: string;
  a: string;
  read: [slug: string, section?: string];
}

/** In every text below, `backticks` mark code. */
export const CASES: CaseGroup[] = [
  {
    id: 'no-answer',
    title: 'Nothing answers',
    intro: 'Packets leave, and nothing useful comes back. The way in which it fails is the first clue.',
    cases: [
      {
        id: 'ping-but-no-page',
        title: 'Ping works, but curl times out',
        story: 'A new server answers `ping` without any loss. Its web page does not open. A colleague says: the server can be reached, so it must be the application.',
        shown: {
          command: 'ping -c 2 www.example.com; curl -m 5 http://www.example.com/',
          output: `64 bytes from 203.0.113.10: icmp_seq=1 ttl=63 time=0.032 ms
64 bytes from 203.0.113.10: icmp_seq=2 ttl=63 time=0.065 ms
curl: (28) Connection timed out after 5001 milliseconds`,
        },
        hints: [
          'Ping and curl do not use the same protocol. What has ping not tested?',
          'The message says “timed out” and not “refused”. What does a machine normally do with a packet for a port on which nothing listens?',
        ],
        answer: [
          'A firewall drops the packets to port 80. Ping uses ICMP, and ICMP has no ports. It proves that the address, the route and the machine are fine, and nothing more.',
          'If nothing listened on the port, the machine would refuse at once. Silence means that something threw the packet away. The application never saw it.',
        ],
        confirm: {
          command: "sudo tcpdump -ni any 'tcp port 80'",
          means: 'Run it on the server and repeat the request. No SYN arrives: the filter stands in front of the server. SYNs arrive and nothing goes back: it is the firewall on the server itself.',
        },
        fix: 'Allow the port in the filter that drops it, for the addresses that need it and no others.',
        layer: 'l4',
        read: [['firewalls', 'DROP or REJECT'], ['tcp', 'Refused, reset, timed out']],
      },
      {
        id: 'refused-or-timeout',
        title: 'Refused in one environment, timed out in the other',
        story: 'The same database should run in test and in production. From your machine it works in neither. In test the error comes at once. In production you have to wait for it.',
        shown: {
          command: 'nc -zv -w 3 test.example.com 5432; nc -zv -w 3 www.example.com 5432',
          output: `nc: connect to test.example.com (203.0.113.11) port 5432 (tcp) failed: Connection refused
nc: connect to www.example.com (203.0.113.10) port 5432 (tcp) timed out: Operation now in progress`,
        },
        hints: ['One of these two errors was sent by a machine. Which one?', 'Only one of the two is a question for the people who run the firewall.'],
        answer: [
          'They are two different faults. In test, the machine answered with a reset. The packet arrived, but nothing listens on this port. Perhaps the service is not running, or it listens on `127.0.0.1` only.',
          'In production nothing answered at all. A firewall drops the packet, or a route is missing. (A firewall can also be set to refuse. Then it looks like the first case.)',
        ],
        confirm: {
          command: 'sudo ss -ltnp',
          means: 'Run it on the test server. If no line shows port 5432 on `0.0.0.0` or on the address of the server, nobody outside can connect. In production, capture on the server and see whether the SYN arrives.',
        },
        fix: 'In test, start the service or correct the address on which it listens. In production, add the missing rule or route. Do not copy the cure of one to the other.',
        layer: 'l4',
        read: [['tcp', 'Refused, reset, timed out'], ['firewalls', 'See all three answers']],
      },
      {
        id: 'allowed-but-silent',
        title: 'Port 443 is allowed, and it still times out',
        story: 'You added a rule to the security group of a cloud server: TCP port 443, from anywhere. The rule is saved and it is correct. Requests still time out.',
        hints: [
          'Your rule is not the only filter between the user and the program.',
          'Answers have to get back as well. Which kind of filter has no memory of the request?',
          'Is the rule on the group that this server really uses? And does the subnet have a way to the internet at all?',
        ],
        answer: [
          'An open rule is one of several conditions, and all must be true. From the outside in: the server needs a public address, and its subnet a route to the internet. A network ACL has no memory, so it needs a second rule for the answers to high ports. The security group must be attached to this server. And the server has a firewall of its own.',
          'If the program itself were missing, you would see “refused” and not a timeout.',
        ],
        confirm: {
          command: "sudo tcpdump -ni any 'tcp port 443'",
          means: 'Run it on the server. No SYN: look in front of the server. A SYN and no answer: look at the server’s own firewall. A SYN, an answer, and still a timeout: the way back is closed, for example by a network ACL.',
        },
        fix: 'Correct the one condition that fails. Then close everything again that you opened while you were searching.',
        layer: 'l4',
        read: [['firewalls', 'In a cloud: two filters'], ['routing', 'The way back is a different question']],
      },
      {
        id: 'lost-after-default-route',
        title: 'A server loses the internet after a route change',
        story: 'All traffic of a cloud network should pass a firewall. So you point the default route of the subnet at it. From that moment the server reaches nothing outside. The firewall says that it allows the packets.',
        shown: {
          command: "sudo tcpdump -nni eth1 'tcp port 443'",
          output: `16:43:59.687351 IP 10.0.1.10.43424 > 203.0.113.10.443: Flags [S], …
16:44:00.690085 IP 10.0.1.10.43424 > 203.0.113.10.443: Flags [S], …
16:44:01.716096 IP 10.0.1.10.43424 > 203.0.113.10.443: Flags [S], …`,
        },
        hints: ['The capture is from the outer side of the firewall. Look at the sender. Where would an answer go?', 'A machine that forwards packets for others needs more than a rule that allows them.'],
        answer: [
          'The firewall forwards the packets but does not translate their address. They leave with the sender `10.0.1.10`, which is private. Nobody on the internet can answer that.',
          'Two other mistakes look the same from the server. The firewall may not forward packets for others at all. Or the answers take another way back, around the firewall, because the server has a public address of its own.',
        ],
        confirm: {
          command: "sudo tcpdump -nni eth1 'tcp port 443'",
          means: 'A private sender on the outer side: address translation is missing. Nothing on the outer side: forwarding is off. Check `sysctl net.ipv4.ip_forward`, and the setting of the network card in the cloud. AWS calls it “source/destination check” (switch it off), Azure “IP forwarding” (switch it on).',
        },
        fix: 'Add source NAT for traffic to the internet, and make sure that answers come back through the same firewall.',
        layer: 'l3',
        read: [['nat', 'Three words for three directions'], ['routing', 'The way back is a different question']],
      },
      {
        id: 'neighbours-apart',
        title: 'Two servers in one subnet cannot see each other',
        story: '`10.0.1.10` and `10.0.1.20` are in the same subnet. Both reach the gateway and the internet. Between the two nothing works, not even ping.',
        shown: {
          command: 'ping -c 2 10.0.1.20; ip neigh',
          output: `2 packets transmitted, 0 received, 100% packet loss, time 1023ms

10.0.1.20 dev eth0 INCOMPLETE
10.0.1.1 dev eth0 lladdr 00:00:5e:00:53:01 REACHABLE`,
        },
        hints: ['What must a machine know before it can send a packet to a neighbour?', 'The gateway answered the same kind of question. So the cable, the address and the card are fine.'],
        answer: [
          '`INCOMPLETE` means that the question “who has 10.0.1.20?” got no answer. Frames do not pass between these two ports, although each port works. The switch or the Wi-Fi keeps its clients apart on purpose. This is called port isolation, private VLAN or client isolation, and in a guest network it is what you want.',
          'If only a firewall on the other machine were in the way, ARP would still work, and you would see its MAC address here.',
        ],
        confirm: {
          command: 'sudo arping -I eth0 10.0.1.20',
          means: 'No answer, while `10.0.1.1` answers: the two are kept apart at layer 2. An answer: look at the firewall of the other machine instead.',
        },
        fix: 'Move servers that have to talk into a network without isolation, or make an exception for their ports. Also compare the VLAN and the prefix of both.',
        layer: 'l2',
        read: [['layer-2', 'ARP: from IP address to MAC address'], ['layer-2', 'Look at your neighbours']],
      },
      {
        id: 'a-cannot-reach-b',
        title: '“Service A cannot talk to service B”',
        story: 'That is all the ticket says. There is no error message, no address and no time. It has been passed between three teams since Monday.',
        hints: [
          'Do not test anything yet. What do you have to ask first?',
          'Test from A itself and not from your laptop. Your laptop has another route, another DNS server and other firewall rules.',
          'One test in the middle cuts the problem in half.',
        ],
        answer: ['There is no single cause here. What you need is an order of work, in which each result removes half of the possibilities:'],
        steps: [
          'Ask for the exact error, the exact name and port, the time it began, whether it fails always or sometimes, and what was changed.',
          'On A, turn the name into an address with `getent hosts b.internal`. No address, or a wrong one: it is DNS.',
          'On A, try the port with `nc`. This is the cut in the middle.',
          'It times out: a filter or a route. Look at `ip route get`, then capture on B. Does the SYN arrive?',
          'It is refused: B is there and the program is not. `sudo ss -ltnp` on B shows who listens where.',
          'It is open: the network has done its job. Go up. `openssl s_client` tests TLS, and `curl -v` shows the answer.',
          'A 502 or 504 was written by a proxy in between. Its log knows more than the log of B.',
          'Write down what you have ruled out. The next person starts there.',
        ],
        confirm: { command: 'nc -vz -w3 b.internal 8443', means: 'Open, refused or timed out: three results that send you to three different places.' },
        fix: 'Change one thing. Then repeat the same test, from the same place.',
        layer: 'l4',
        read: [['practice', 'A method: cut the problem in half'], ['layers', 'Climb the ladder']],
      },
    ],
  },
  {
    id: 'names',
    title: 'Names that lead astray',
    intro: 'The network is fine. It takes people to the wrong place, or it takes too long to tell them the right one.',
    cases: [
      {
        id: 'old-address',
        title: 'Users still reach the old server',
        story: 'This morning you moved a shop to a new server and changed its A record. Half of the visitors still arrive at the old one. The company’s resolver is `10.0.1.1`.',
        shown: {
          command: 'dig @10.0.1.1 +noall +answer shop.example.com; dig @ns1.example.com +noall +answer shop.example.com',
          output: `shop.example.com.	297	IN	A	203.0.113.10
shop.example.com.	300	IN	A	198.51.100.20`,
        },
        hints: ['Two servers give two answers to one question. Which one holds the truth, and what is the other one doing?', 'Ask the first server again. The number in the second column has become smaller.'],
        answer: [
          'The first answer comes from the cache of a resolver. It may keep the old address until the time to live has run down, here for another 297 seconds. Every resolver started its clock at a different moment, so users change over one after another.',
          'The change itself is correct. Some programs keep an address longer than they should, for example until they are restarted.',
        ],
        confirm: { command: 'dig @ns1.example.com shop.example.com', means: 'This asks the authoritative server. If it shows the new address, you only have to wait. If it shows the old one, your change has not been published.' },
        fix: 'Leave the old server running until its log is quiet. Before the next move, lower the time to live early enough: at least one old time to live ahead.',
        layer: 'l7',
        read: [['dns', 'Time to live']],
      },
      {
        id: 'five-seconds',
        title: 'Now and then, a call takes five seconds longer',
        story: 'A service on Linux calls an API. Most calls take 30 ms. A few take a little more than five seconds, but never four and never six. The API knows nothing of slow requests.',
        shown: {
          command: 'sudo tcpdump -ni eth0 udp port 53',
          output: `16:44:14.759422 IP 10.0.1.10.57230 > 203.0.113.10.53: 10304+ A? www.example.com. (33)
16:44:14.759443 IP 10.0.1.10.57230 > 203.0.113.10.53: 42561+ AAAA? www.example.com. (33)
16:44:19.768440 IP 10.0.1.10.57230 > 203.0.113.10.53: 10304+ A? www.example.com. (33)
16:44:19.768542 IP 10.0.1.10.57230 > 203.0.113.10.53: 42561+ AAAA? www.example.com. (33)
16:44:19.769077 IP 203.0.113.10.53 > 10.0.1.10.57230: 10304*- 2/0/0 A 203.0.113.10, A 203.0.113.11 (65)
16:44:19.769169 IP 203.0.113.10.53 > 10.0.1.10.57230: 42561*- 0/1/0 (77)`,
        },
        hints: ['A slow server is slow in many ways. A delay that is always the same is somebody’s timer.', 'Read the times on the left. What is repeated, and after how long?'],
        answer: [
          'A DNS question or its answer was lost. UDP repeats nothing by itself. The resolver library of Linux waits five seconds, its default, and then asks again.',
          'In Kubernetes there is a well-known reason. The questions for the IPv4 and the IPv6 address leave at the same moment from the same port, and the connection tracking of the kernel can drop one of them.',
        ],
        confirm: { command: 'sudo tcpdump -ni any port 53', means: 'The same question appears twice, five seconds apart. The number after the port (`10304`) is the id of the question, and it is the same both times.' },
        fix: 'Find the loss: a full connection table, an overloaded DNS server, a rate limit. In Kubernetes, a DNS cache on every node avoids the race. A shorter `timeout` in `/etc/resolv.conf` only makes the delay smaller.',
        layer: 'l7',
        read: [['dns', 'Four roles'], ['kubernetes', 'DNS in the cluster']],
      },
      {
        id: 'private-name-public-address',
        title: 'A private service has a public address',
        story: 'A cloud database now has a private endpoint, so that traffic stays inside your network. Public access is switched off. In the cloud, all is well. From the office, the application is refused.',
        shown: {
          command: 'dig +short db-7.example.com',
          output: `10.0.4.12        (on a server in the cloud network)
203.0.113.40     (on a laptop in the office)`,
          example: true,
        },
        hints: ['One name has two right answers. Who decides which one you get?', 'Leave out `+short`. The last lines of `dig` say which server answered.'],
        answer: [
          'The private address exists only in a private DNS zone. Only resolvers that are connected to this network know the zone. The office asks another resolver and gets the public record. So the application knocks at the public door, and that one is closed.',
        ],
        confirm: {
          command: 'dig db-7.example.com; dig @10.0.0.2 db-7.example.com',
          means: 'The `SERVER` line names the resolver that answered. The second command asks the resolver of the cloud network, here `10.0.0.2`. If it gives the private address, only the forwarding is missing.',
        },
        fix: 'Let the resolver of the office forward this one zone to a resolver inside the cloud network. Do not write the address into a hosts file, because it can change.',
        layer: 'l7',
        read: [['vpn-wan', 'Joining cloud networks'], ['dns', 'Different answers for different people']],
      },
    ],
  },
  {
    id: 'web',
    title: 'Certificates, proxies and web errors',
    intro: 'The connection opens. Then a certificate is refused, or a machine in the middle answers in place of your application.',
    cases: [
      {
        id: 'browser-yes-curl-no',
        title: 'The browser is happy, curl is not',
        story: 'You installed a new certificate, and every browser shows the page without a warning. A partner reports that their program cannot connect. You see the same with curl.',
        shown: { command: 'curl https://www.example.com/', output: 'curl: (60) SSL certificate problem: unable to get local issuer certificate' },
        hints: ['Both check the same certificate. What might a browser already have that curl does not?', 'How many certificates should a server send?'],
        answer: [
          'The server sends only its own certificate and not the intermediate one that signed it. Browsers often fill the gap. They know the intermediate from another site, or they fetch it.',
          'curl and most programs do neither. They find no path from this certificate to a root that they trust.',
        ],
        confirm: {
          command: 'openssl s_client -connect www.example.com:443 -servername www.example.com </dev/null',
          output: `Certificate chain
 0 s:CN=www.example.com
   i:CN=Test Intermediate
---
Verify return code: 21 (unable to verify the first certificate)`,
          means: 'There is one entry under “Certificate chain”, number 0. There should be at least two. The line `i:` names the one that is missing.',
        },
        fix: 'Install the full chain, often a file called `fullchain.pem`. Do not switch the check off with `curl -k`.',
        layer: 'tls',
        read: [['certificates', 'The chain of trust'], ['certificates', 'Check the chain, then forget the intermediate']],
      },
      {
        id: 'one-of-two-addresses',
        title: 'A certificate warning that comes and goes',
        story: 'Some users get a certificate warning. They reload, and it is gone. Your monitoring checks the site every minute and is almost always green.',
        shown: {
          command: 'dig +short www.example.com',
          output: `203.0.113.11
203.0.113.10`,
        },
        hints: ['There is one name and there are two addresses. Which one does your monitoring test?', 'You can tell curl which address to use for a name.'],
        answer: ['One of the two servers has another certificate. Perhaps it was forgotten at the last renewal. Chance decides which server a user gets, so every test by name finds the fault only sometimes.'],
        confirm: {
          command: `for ip in 203.0.113.10 203.0.113.11; do
  curl -sS -o /dev/null -w "$ip %{http_code}\\n" --resolve www.example.com:443:$ip https://www.example.com/
done`,
          output: `203.0.113.10 200
curl: (60) SSL: no alternative certificate subject name matches target hostname 'www.example.com'
203.0.113.11 000`,
          means: '`--resolve` replaces DNS for this one call. The first server is fine. The second shows a certificate for another name.',
        },
        fix: 'Install the right certificate on the second server. Then monitor each address, and not only the name.',
        layer: 'tls',
        read: [['certificates', 'What is in a certificate'], ['tls', 'Ask without the name']],
      },
      {
        id: 'errors-after-deployment',
        title: 'Some 502 errors after every deployment',
        story: 'Every release brings 502 errors for some seconds. Then all is well until the next one. The log of the application shows no error at all.',
        shown: {
          command: "for i in $(seq 12); do curl -s -o /dev/null -w '%{http_code} ' http://localhost/; sleep 0.25; done",
          output: '502 502 502 502 502 502 200 200 200 200 200 200',
        },
        hints: ['Who wrote the 502? It was not the application.', 'What does the proxy know about the moment at which a process stops?'],
        answer: ['The old process stops while the proxy is still sending it requests. Or the new one gets requests before it is ready. The proxy finds a closed door and reports 502. The application cannot log a request that never reached it.'],
        confirm: {
          command: 'grep upstream /var/log/nginx/error.log',
          output: 'connect() failed (111: Connection refused) while connecting to upstream, … upstream: "http://127.0.0.1:8080/"',
          means: 'Compare the times of these lines with the time of the deployment.',
        },
        fix: 'Change the order. Take the old instance out of the balancer, let its running requests finish, and only then stop it. Send traffic to the new one after its health check passes.',
        layer: 'l7',
        read: [['load-balancing', 'Health checks and draining'], ['http', 'Status codes']],
      },
      {
        id: 'sixty-seconds',
        title: 'The report fails after exactly one minute',
        story: 'A monthly report worked for years. The data has grown, and now users see a 504. The time until the error is always the same.',
        shown: { command: "curl -s -o /dev/null -w '%{http_code} after %{time_total} s\\n' http://www.example.com/report", output: '504 after 60.024077 s' },
        hints: ['What has a limit of exactly one minute?', 'Ask the application directly, without the proxy in front of it. Does it ever finish?'],
        answer: [
          'The proxy gives up after 60 seconds. This is the default of nginx and also of the AWS Application Load Balancer. 504 means: I am the proxy, and I got no answer in time.',
          'The application knows nothing about it. It works on and finishes a report that nobody is waiting for.',
        ],
        confirm: {
          command: "curl -s -o /dev/null -w '%{http_code} after %{time_total} s\\n' http://127.0.0.1:8080/report",
          output: '200 after 75.002568 s',
          means: 'Run it on the server, against the application itself. Without the proxy, the same request succeeds after 75 seconds.',
        },
        fix: 'A longer limit helps for the moment. The better way: start the report in the background, answer 202 at once, and let the browser fetch the result later.',
        layer: 'l7',
        read: [['load-balancing', 'Timeouts, retries and circuit breakers'], ['http', 'Status codes']],
      },
      {
        id: 'everybody-is-10-0-0-5',
        title: 'All visitors have the same address',
        story: 'You moved an application behind a load balancer. Now its log shows one client for all requests. The limit on failed logins locks everybody out at once.',
        shown: {
          output: `10.0.0.5 "GET / HTTP/1.1" 200
10.0.0.5 "POST /login HTTP/1.1" 429
10.0.0.5 "GET /cart HTTP/1.1" 200`,
          example: true,
        },
        hints: ['Whose address is `10.0.0.5`?', 'How many TCP connections are there between the user and the application: one, or two?'],
        answer: ['It is the address of the load balancer. It ends the connection of the user and opens its own to the application. The address of the user travels in a header, `X-Forwarded-For`, and the application does not read it.'],
        confirm: {
          command: "sudo tcpdump -nni any -A 'tcp port 8080' | grep -i x-forwarded-for",
          means: 'Run it on the application server. The header appears: the application only has to use it. It does not: the balancer has to add it first.',
        },
        fix: 'Tell the application which proxies it can trust. It should then read the header from the right and take the first address that is not one of yours. The left end can be written by anybody.',
        layer: 'l7',
        read: [['load-balancing', 'Who is the client?']],
      },
      {
        id: 'one-busy-backend',
        title: 'One server is busy, the others are idle',
        story: 'A gRPC service has three servers behind a layer 4 load balancer. One is at 95% CPU, and the other two have nothing to do. A fourth server did not help.',
        hints: ['What does a layer 4 balancer hand out: requests, or something else?', 'How many connections does a gRPC client open, and for how long?'],
        answer: ['It hands out connections. A gRPC client opens one HTTP/2 connection and sends all its calls through it, for hours. So the balancer decided once, when the connection opened, and has had nothing to decide since.'],
        confirm: { command: "ss -Htn state established '( sport = :50051 )' | wc -l", means: 'Run it on each server. A few connections on one server and none on the others: the calls have no choice.' },
        fix: 'Use a balancer that understands HTTP/2 and divides single calls. Or let the client choose between the servers. Or have the servers close connections after some minutes, so that they are handed out again.',
        layer: 'l4',
        read: [['load-balancing', 'Layer 4 or layer 7'], ['load-balancing', 'Connection or request?']],
      },
      {
        id: 'open-a-page',
        title: '“What happens when you open https://example.com?”',
        story: 'It is the classic question in interviews. You have two minutes, and the person in front of you may ask back at any point.',
        hints: ['Go in the order of time. Each step needs something that the step before it has found out.', 'Name one thing that can go wrong at each step. This is what tells understanding from a list learned by heart.'],
        answer: ['Seven steps. Each has its own way to fail:'],
        steps: [
          'The browser reads the address and looks into its cache. It also knows whether this site must use HTTPS.',
          'DNS turns the name into an address. (An old answer, or none.)',
          'The packet goes to the default gateway, whose MAC address comes from ARP. NAT replaces the private address on the way out. (No route.)',
          'TCP opens a connection in one round trip. (Refused, or timed out.)',
          'TLS agrees on keys and checks the certificate. (Expired, wrong name, incomplete chain.)',
          'The HTTP request passes a CDN, a load balancer and a proxy, and reaches the application. (502, 503, 504.)',
          'The browser draws the page and fetches the rest over the same connection. (Slow, although the server is fast.)',
        ],
        confirm: { command: 'curl -v https://example.com -o /dev/null', means: 'It shows the name, the connection, TLS, the request and the answer in this order.' },
        fix: 'Say it aloud once, and stop at the step at which you are least sure. That is the lesson to read next.',
        layer: 'l7',
        read: [['web-request', 'See every step at once']],
      },
    ],
  },
  {
    id: 'plans',
    title: 'Addresses and plans',
    intro: 'Nothing is broken yet. A wrong answer here breaks something later.',
    cases: [
      {
        id: 'same-range',
        title: 'Two networks, and both are 10.0.0.0/16',
        story: 'Your company has bought another one. Both built their cloud network with `10.0.0.0/16`. The two should be connected by tomorrow.',
        shown: {
          command: 'ip route get 10.0.5.20; ip neigh show 10.0.5.20',
          output: `10.0.5.20 dev eth0 src 10.0.1.10 uid 0
10.0.5.20 dev eth0 INCOMPLETE`,
        },
        hints: ['`10.0.5.20` is a server of the other company. Where does your server look for it?', 'There is no `via` in the first line. What does that mean?'],
        answer: [
          'You cannot simply connect them. Your server takes every address in `10.0.0.0/16` for a neighbour and asks for it on its own network. The packet never gets to the tunnel. Cloud providers refuse to peer networks that overlap.',
          'There are three ways out. Give one side new addresses: clean, but slow. Translate addresses on both sides: quick, but hard to follow later. Or connect no networks at all, and offer single services through a private endpoint.',
        ],
        confirm: { command: 'ip route get 10.0.5.20', means: 'With no `via`, the machine looks for the address on its own network. A route to the other side would name a gateway or a tunnel.' },
        fix: 'For tomorrow, offer the few services that are needed. Then plan new addresses for one side, and keep one list of all ranges in use.',
        layer: 'l3',
        read: [['ip-addressing', 'Overlapping blocks'], ['vpn-wan', 'Joining cloud networks']],
      },
      {
        id: 'slash-28',
        title: 'Do 14 servers fit into a /28?',
        story: 'A team needs a cloud subnet for 14 servers. Somebody suggests a /28. It has 16 addresses, minus two, which makes 14. It fits exactly.',
        hints: ['“Minus two” is the rule for ordinary networks. A cloud keeps more for itself.', 'What takes an address in a subnet, apart from servers?'],
        answer: [
          'They do not fit. AWS and Azure keep five addresses in every subnet, so 11 are left. Google Cloud keeps four, so 12 are left (checked on 2026-12-24).',
          'Load balancers, private endpoints and often pods take their addresses from the same subnet. And there would be no room to replace a server by starting the new one first.',
        ],
        confirm: { command: `python3 -c "import ipaddress; print(ipaddress.ip_network('10.0.1.0/28').num_addresses - 5)"`, output: '11', means: 'All addresses of the block, minus the five that AWS and Azure keep.' },
        fix: 'Take a /27, which leaves 27, or better a /26, which leaves 59. Private addresses cost nothing, and a subnet in use is hard to enlarge.',
        layer: 'l3',
        read: [['ip-addressing', 'Subnets in the cloud'], ['ip-addressing', 'Calculator']],
      },
      {
        id: 'one-allowed-address',
        title: 'A partner accepts only one sender address',
        story: 'A bank answers calls to its API only from one address, and you have to name it. Your application runs in containers, on machines that come and go.',
        hints: ['Which address does the bank see: that of the container, of the machine, or another one?', 'Many machines can share one door to the outside.'],
        answer: ['Send all traffic to the bank through one NAT with a fixed public address, and name that address. The containers can stay as they are. Two things to plan for: the door must not depend on one machine, and all connections to the bank now share the ports of one address.'],
        confirm: { command: 'curl -s https://checkip.amazonaws.com', output: '203.0.113.5', means: 'Run it in several containers on different machines. All must print the same address.' },
        fix: 'Reserve the address in the cloud account, so that it survives a rebuild. Offer the bank a client certificate as well, because an address alone proves little.',
        layer: 'l3',
        read: [['nat', 'One address for going out'], ['nat', 'How many connections fit?']],
      },
    ],
  },
  {
    id: 'slow',
    title: 'Slow, full or forgetful',
    intro: 'It works in the morning, or for small files, or until Thursday. These cases need numbers rather than opinions.',
    cases: [
      {
        id: 'out-of-ports',
        title: 'New calls fail at once, old ones still work',
        story: 'At peak time, a service cannot open new connections to its database. The database has nothing to do. Connections that are already open work.',
        shown: {
          command: 'nc -vz 10.0.1.1 5432; ss -Htan state time-wait | wc -l',
          output: `nc: connect to 10.0.1.1 port 5432 (tcp) failed: Cannot assign requested address
998`,
        },
        hints: ['The error comes at once. It is from your own machine and not from the network.', 'What does each new connection need on your side? How long is it kept after the connection has closed?'],
        answer: [
          'The machine has no temporary ports left. The program opens a new connection for each query and closes it again. The side that closes first keeps the port for 60 seconds, in the state TIME-WAIT.',
          'Our test machine had only 1,000 temporary ports. The default of Linux is about 28,000 for each destination. That is enough for some 470 new connections per second, and no more.',
        ],
        confirm: { command: 'ss -Htan state time-wait | wc -l; sysctl net.ipv4.ip_local_port_range', means: 'If the first number is close to the size of the range, this is the cause.' },
        fix: 'Reuse connections, with a pool. TIME-WAIT itself is not a fault. It protects new connections from late packets of old ones.',
        layer: 'l4',
        read: [['tcp', 'Closing'], ['nat', 'How many connections fit?']],
      },
      {
        id: 'close-wait-grows',
        title: 'CLOSE-WAIT grows until the service stops',
        story: 'After a restart the service runs well. Each day it has more connections in CLOSE-WAIT, now over 4,000. In the end it reports “too many open files”. A restart cures it for a week.',
        shown: {
          command: 'sudo ss -tanp state close-wait',
          output: `Recv-Q Send-Q Local Address:Port Peer Address:Port Process
3      0       203.0.113.10:8080 192.168.1.20:49974 users:(("python3",pid=80,fd=4))
3      0       203.0.113.10:8080 192.168.1.20:49982 users:(("python3",pid=80,fd=5))`,
        },
        hints: ['In TIME-WAIT, the kernel is waiting. Who has to act in CLOSE-WAIT?', 'The other side has said goodbye. What has not happened since?'],
        answer: ['The program does not close its connections. The other side has closed, and the kernel has confirmed it. Now it is the turn of the program, and it never calls `close`. Often this happens on one path only, the one that handles an error. No kernel setting cures it.'],
        confirm: { command: 'sudo ss -tanp state close-wait', means: 'The last column names the program and the number of the open file. The same program in every line is the one to repair.' },
        fix: 'Close the connection on every path, also after an error. Most languages have a construct for it, such as `with`, `defer` or `try`-with-resources. An alarm on this number warns you days earlier.',
        layer: 'l4',
        read: [['tcp', 'Closing'], ['tcp', 'Find the program that forgets to close']],
      },
      {
        id: 'first-query-after-lunch',
        title: 'The first query after lunch fails',
        story: 'Nobody uses an internal tool over lunch. The first query after that hangs and fails. The second try works, and there is no trouble all afternoon.',
        shown: {
          output: `query 1 ok after 0.000 s
query 2 ok after 0.000 s
query 3, after a pause TimeoutError after 5.0 s`,
        },
        hints: ['Time without traffic seems to be the cause. Who keeps a list of connections and crosses out the quiet ones?', 'Both ends still believe that the connection is open.'],
        answer: ['Between the tool and the database stands a NAT or a firewall. It forgets connections that are idle for too long, on an AWS NAT gateway after 350 seconds. It tells neither side. The next query fits no entry and is dropped. Then the tool opens a new connection, and that one works.'],
        confirm: {
          command: 'ss -tno dst 203.0.113.10',
          output: `State Recv-Q Send-Q Local Address:Port  Peer Address:Port
ESTAB 0      0          10.0.1.10:34198 203.0.113.10:5432`,
          means: 'With keepalive, the line would end in `timer:(keepalive,…)`. Here nothing keeps the entry alive.',
        },
        fix: 'Switch on TCP keepalive with a time below the shortest limit on the path, for example 60 seconds. Or let the pool close idle connections before anybody else forgets them.',
        layer: 'l4',
        read: [['nat', 'When does an entry go away?'], ['tcp', 'Keepalive']],
      },
      {
        id: 'uploads-hang',
        title: 'Small requests work, large uploads hang',
        story: 'Over the new VPN, logins and small pages work. The upload of a photo starts and then hangs for ever. SSH works too, until somebody pastes a long text.',
        shown: {
          command: 'curl http://10.2.0.30/; curl -m 10 -T photo.jpg http://10.2.0.30/',
          output: `small page here
curl: (28) Operation timed out after 10004 milliseconds with 0 bytes received`,
        },
        hints: ['What do all the failing actions have in common?', 'A tunnel needs room for headers of its own. What happens to a full packet that no longer fits?'],
        answer: [
          'Full packets are too large for the tunnel. The router that has to drop them reports it with an ICMP message that names the right size. A firewall blocks this message. So the sender never learns about it, and repeats the same packet again and again.',
          'This is a path MTU black hole. It needs both conditions: packets that must not be cut, and ICMP that does not get through.',
        ],
        confirm: {
          command: 'ping -c 1 -M do -s 1472 10.2.0.30; ping -c 1 -M do -s 1372 10.2.0.30',
          output: `1 packets transmitted, 0 received, 100% packet loss, time 0ms
1 packets transmitted, 1 received, 0% packet loss, time 0ms`,
          means: 'The large packet gets no answer and the smaller one does. Try sizes in between to find the limit. On macOS, write `-D` and not `-M do`.',
        },
        fix: 'Allow the ICMP message “fragmentation needed”. Also let the gateway of the tunnel lower the segment size of TCP connections (MSS clamping).',
        layer: 'l3',
        read: [['vpn-wan', 'Large packets that vanish'], ['vpn-wan', 'What the black hole looks like']],
      },
      {
        id: 'who-is-slow',
        title: 'Three users, three slow pages',
        story: 'Three users say that your page is slow. You ask each of them for the output of the same `curl -w` command. Who has which problem?',
        shown: {
          output: `                     user 1   user 2   user 3
time_namelookup       5.022    0.013    0.152
time_connect          5.035    0.026    0.303
time_appconnect       5.049    0.043    0.455
time_starttransfer    5.111    1.957    0.652
time_total            5.139    1.982    0.954`,
        },
        hints: ['All these numbers count from the start. Subtract each from the one below it.', 'Find the longest step in each column. For user 3, no single step stands out.'],
        answer: [
          'User 1 waited five seconds for DNS. A question was lost. User 2 waited 1.9 seconds between the end of TLS and the first byte. That is the application.',
          'For user 3, every step takes about 150 ms or a multiple of it. Nothing is slow there. The server is simply far away.',
        ],
        confirm: {
          command: `curl -s -o /dev/null -w 'DNS   %{time_namelookup}\\nTCP   %{time_connect}\\nTLS   %{time_appconnect}\\nFirst %{time_starttransfer}\\nTotal %{time_total}\\n' https://www.example.com/`,
          means: 'TCP minus DNS is one round trip. If it is large, the distance is the problem. First minus TLS, minus one round trip, is the application.',
        },
        fix: 'Three cures: repair DNS for the first, look at the slow query for the second, and bring the content closer to the third, for example with a CDN.',
        layer: 'l7',
        read: [['practice', 'Animation'], ['web-request', 'Measure each step']],
      },
      {
        id: 'loss-in-the-middle',
        title: 'mtr shows 55% loss in the middle',
        story: 'A user complains about a slow site and sends you this. They write: “Your provider loses half of the packets!”',
        shown: {
          command: 'mtr -rwn -c 20 -i 0.2 203.0.113.10',
          output: `HOST: laptop        Loss%   Snt   Last   Avg  Best  Wrst StDev
  1.|-- 192.168.1.1  55.0%    20    0.0   0.0   0.0   0.1   0.0
  2.|-- 192.0.2.1    55.0%    20    6.4   6.7   6.2   7.4   0.5
  3.|-- 198.51.100.2 55.0%    20   12.7  13.7  12.1  15.0   1.1
  4.|-- 203.0.113.10  0.0%    20   13.6  13.6  12.3  15.0   0.9`,
        },
        hints: ['If a router really lost half of all packets, what would the lines below it show?', 'Who has to answer these probes? How important is this job for a router?'],
        answer: ['There is no fault here. The last line shows no loss, so every packet came through all the routers above it. The routers only limit how often they answer a probe themselves. Real loss begins at one line and continues down to the last.'],
        confirm: {
          command: 'mtr -rwn -c 10 -i 1 203.0.113.10',
          output: `  1.|-- 192.168.1.1   0.0%    10    0.0   0.0   0.0   0.1   0.0
  2.|-- 192.0.2.1     0.0%    10    6.5   6.6   6.1   7.2   0.3
  3.|-- 198.51.100.2  0.0%    10   13.4  13.4  12.1  15.0   1.0
  4.|-- 203.0.113.10  0.0%    10   12.1  13.1  12.1  15.1   1.1`,
          means: 'Ask more slowly. With one probe per second in place of five, the loss is gone.',
        },
        fix: 'Look for the slowness elsewhere, first with `curl -w`. If the last line does show loss, run mtr from the other end too, because the way back can be a different one.',
        layer: 'l3',
        read: [['routing', 'TTL: why packets do not live for ever'], ['routing', 'Follow the path']],
      },
      {
        id: 'failover-gap',
        title: 'A short outage at every firewall failover',
        story: 'Two firewalls share the address `192.168.1.1`, and the second one stands by. When it takes over, everything stops for up to a minute. Long downloads have to be started again.',
        shown: { command: 'ip neigh show 192.168.1.1', output: '192.168.1.1 dev eth0 lladdr 00:00:5e:00:53:21 REACHABLE' },
        hints: ['The active firewall now has the MAC address `00:00:5e:00:53:22`. The IP address has moved. What have the neighbours written down?', 'The second firewall now sees packets from the middle of a conversation. What does it know about it?'],
        answer: [
          'There are two causes. The neighbours go on sending to the MAC address of the first firewall until they renew their entry. And the second firewall does not know the connections that were open. A stateful filter drops packets that fit no entry.',
          'A second or two before all this are normal. The standby has to notice first that the other one is gone.',
        ],
        confirm: { command: 'ip neigh show 192.168.1.1', means: 'Run it on a neighbour during the outage. The old MAC address: the change was not announced. Already the new one: the missing connection table is to blame.' },
        fix: 'The firewall that takes over must announce itself with a gratuitous ARP, or both must share a virtual MAC address. Synchronise the connection tables. Then practise the failover on purpose, in working hours.',
        layer: 'l2',
        read: [['layer-2', 'ARP: from IP address to MAC address'], ['firewalls', 'Stateful: the table does the work']],
      },
    ],
  },
  {
    id: 'security',
    title: 'Is this an attack?',
    intro: 'Here the first question is what happened, and the second is what to keep as evidence. All commands look at your own systems.',
    cases: [
      {
        id: 'two-addresses-one-mac',
        title: 'The gateway and a laptop share a MAC address',
        story: 'In one office, several people see certificate warnings on sites that were fine yesterday. You look at the neighbour table of one of their machines.',
        shown: {
          command: 'ip neigh',
          output: `192.168.1.1 dev eth0 lladdr 00:00:5e:00:53:66 REACHABLE
192.168.1.66 dev eth0 lladdr 00:00:5e:00:53:66 REACHABLE`,
        },
        hints: ['`192.168.1.1` should be the router. What do the two lines have in common?', 'What proof does ARP ask for, when a machine says “192.168.1.1, that is me”?'],
        answer: [
          '`192.168.1.66` answers for the gateway as well. This is ARP spoofing. ARP asks for no proof, so any device in the network can claim any address. All traffic to the internet now passes through this machine. It can read what is not encrypted. It also tries to get into TLS connections, and that causes the warnings.',
          'There are harmless reasons for one MAC address with two IP addresses, such as a router with two of them. An ordinary client address speaks against that.',
        ],
        confirm: { command: 'ip neigh show 192.168.1.1', means: 'Compare the result with the MAC address on the router itself. If they differ, search for the false one in the table of the switch. It names the port.' },
        fix: 'Take this port off the network and keep the evidence. Change passwords that were used without encryption. On the switches, turn on DHCP snooping and dynamic ARP inspection. Use TLS inside the company too.',
        layer: 'l2',
        read: [['layer-2', 'For security engineers']],
      },
      {
        id: 'one-resolver-lies',
        title: 'One resolver gives another answer',
        story: 'Users in one office land on a page that looks like yours and is not. Everywhere else all is fine. Nobody changed a record.',
        shown: {
          command: 'dig +short @10.0.0.2 www.example.com; dig +short @ns1.example.com www.example.com',
          output: `198.51.100.66
203.0.113.10`,
        },
        hints: ['The first line is from the resolver of the office. The second is from the server that holds the truth.', 'How can a false answer get into a cache, and how long does it stay there?'],
        answer: [
          'The resolver of this office has a false record in its cache. Somebody sent it a forged answer that arrived before the real one and matched the question. Everybody who asks this resolver gets it, until its time to live is over.',
          'Rule out the harmless causes first: an internal zone with the same name, or a filter that redirects on purpose. HTTPS limits the damage, because the false server has no valid certificate for your name.',
        ],
        confirm: { command: 'dig @10.0.0.2 www.example.com; dig @ns1.example.com www.example.com', means: 'Two different addresses, and only the second is yours. Save both outputs before you empty the cache, because emptying it also removes the evidence.' },
        fix: 'Empty the cache. Update the resolver, let it answer only your own network, and switch on DNSSEC validation. Sign your zone, so that resolvers can recognise a forgery.',
        layer: 'l7',
        read: [['dns', 'How poisoning is stopped']],
      },
      {
        id: 'around-the-waf',
        title: 'The firewall blocked it, and it arrived anyway',
        story: 'A web application firewall at `203.0.113.20` stands in front of your shop. It answers a certain test request with 403. In the log of the shop itself you find this:',
        shown: {
          output: `192.0.2.77 "GET /?test=waf-rule HTTP/1.1" 200
203.0.113.20 "GET / HTTP/1.0" 200`,
        },
        hints: ['Which sender should all lines in this log have?', 'The shop has a public address of its own. Who could know it?'],
        answer: ['The first request did not come through the firewall. The shop also answers on its own public address, and somebody spoke to it directly. Such an address is easy to find: in old DNS records, in the headers of a mail, or by asking every address in turn.'],
        confirm: {
          command: `curl -s -o /dev/null -w '%{http_code}\\n' --resolve www.example.com:443:198.51.100.10 'https://www.example.com/?test=waf-rule'`,
          output: '200',
          means: 'Run it from outside, against your own server only. `198.51.100.10` is its own address. Any answer is a finding. What you want to see is a timeout.',
        },
        fix: 'Accept connections only from the firewall: by address, or better with a client certificate, or over a private link with no public address at all. Then change the old address, because it is known.',
        layer: 'l7',
        read: [['firewalls', 'What can it see?'], ['load-balancing', 'What a CDN does']],
      },
      {
        id: 'strange-names',
        title: 'Thousands of names that nobody has ever seen',
        story: 'The DNS resolver of a server network has more work than usual, but web traffic has not grown. You count the questions, the different names and their average length for each domain.',
        shown: {
          output: `domain          queries    names   length
example.net          60       60       60
example.com          52        2       15`,
        },
        hints: ['A normal domain is asked for the same few names over and over. Compare the second and third columns.', 'Who gets to see a question for a name under `example.net`, apart from your resolver?'],
        answer: [
          'A machine is probably carrying data out, hidden in DNS names. Every name is new and long, so no cache can answer it. Each question travels to the server that is responsible for `example.net`, and whoever runs that server collects the pieces.',
          'It works even where the firewall blocks all other traffic, because the resolver passes the questions on. Some virus scanners and CDNs also use long, unique names. So look at the domain before you raise the alarm.',
        ],
        confirm: {
          command: "grep 'example.net' query.log | awk '{print $3}' | cut -d'#' -f1 | sort | uniq -c",
          output: '     60 10.0.3.17',
          means: 'This works with the query log of BIND. It names the machine that asks. One machine with all the questions is a clear sign.',
        },
        fix: 'Take this machine off the network and examine it. Allow DNS only to your own resolver, keep its log, and set an alarm for many new names under one domain.',
        layer: 'l7',
        read: [['dns', 'For security engineers'], ['firewalls', 'The other direction: egress']],
      },
      {
        id: 'every-origin-is-welcome',
        title: 'An API that welcomes every origin',
        story: 'You review an API that uses login cookies. The developers had trouble with CORS and found a solution that always works. You send one request with an origin that you made up.',
        shown: {
          command: "curl -si -H 'Origin: https://other.example' http://127.0.0.1:8080/account",
          output: `HTTP/1.0 200 OK
Access-Control-Allow-Origin: https://other.example
Access-Control-Allow-Credentials: true

{"balance": 120}`,
        },
        hints: ['Where does the value of `Access-Control-Allow-Origin` come from?', 'A user is logged in to your API and then visits https://other.example. What can a script on that page do now?'],
        answer: ['The server copies back whatever origin the request names, and it also allows credentials. So any website can call the API with the cookies of its visitor and read the answer. For this API, the same-origin policy of the browser is switched off. Cookies with `SameSite` lower the risk, because other sites then do not send them.'],
        confirm: {
          command: "curl -si -H 'Origin: https://other.example' https://api.example.com/account | grep -i access-control",
          means: 'It is a finding if your invented origin comes back together with `Access-Control-Allow-Credentials: true`.',
        },
        fix: 'Compare the origin with a fixed list, as a whole string, and add `Vary: Origin`. A check that looks only at the end of the name also lets other domains through that happen to end in the same way.',
        layer: 'l7',
        read: [['browser-security', 'CORS makes exceptions'], ['browser-security', 'What CORS does not protect']],
      },
      {
        id: 'host-key-changed',
        title: 'SSH says that the server has changed',
        story: 'A build job has stopped, and its log shows this. Somebody suggests the option `StrictHostKeyChecking=no`. Then the job would run again.',
        shown: {
          output: `@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @
…
The fingerprint for the ED25519 key sent by the remote host is
SHA256:lT4TqclX19w6tGYVSokOMF0/KULtrsNrBBrw7ZfeNX0.
…
Host key verification failed.`,
        },
        hints: ['What does SSH compare here, and with what?', 'There is a harmless and a serious explanation. How can you tell them apart without using this connection?'],
        answer: [
          'The server showed another host key than last time. Perhaps it was rebuilt and got new keys. Perhaps its address now belongs to another machine. Or somebody stands in between and pretends to be the server.',
          'The message cannot tell you which. If you switch the check off, you accept all three, and for all future connections too.',
        ],
        confirm: {
          command: 'ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub',
          means: 'Run it on the server itself, through the console of the provider and not over SSH. The same fingerprint as in the warning: the server is real and has a new key.',
        },
        fix: 'Only then remove the old line with `ssh-keygen -R ssh.example.com` and add the new key. If your servers are rebuilt often, keep their host keys or sign them with an SSH certificate authority.',
        layer: 'l7',
        read: [['ssh', 'Is this really my server?'], ['ssh', 'A host key that has changed']],
      },
      {
        id: 'forwarded-and-refused',
        title: 'Some customers no longer get your invoices',
        story: 'Last week you changed your DMARC policy to `p=reject`. Since then some customers miss your invoices. All of them use an address that forwards their mail to another mailbox.',
        shown: {
          output: `Authentication-Results: mx.example.net;
   spf=fail smtp.mailfrom=example.com;
   dkim=fail (body hash did not verify) header.d=example.com;
   dmarc=fail header.from=example.com`,
          example: true,
        },
        hints: ['After the forwarding, which server delivers the message to the last mailbox? Is it in your SPF record?', 'DKIM can survive forwarding. What must not happen to the message on the way?'],
        answer: ['Forwarding breaks SPF, because the forwarding server is not in your record. DKIM would still pass if nobody changed the message. Here the forwarder added a line to the text, so the signature no longer fits either. Now nothing passes, DMARC fails, and your own policy says: reject.'],
        confirm: {
          command: 'dig +short TXT _dmarc.example.com',
          output: '"v=DMARC1; p=reject; rua=mailto:dmarc@example.com"',
          example: true,
          means: 'The reports go to the address after `rua=`. Look in them for senders that you do not know, with both `spf` and `dkim` failed. These are the forwarders.',
        },
        fix: 'Sign all your mail with DKIM for your own domain. Simple forwarding leaves the signature intact. Go back to `p=none` or `p=quarantine` until the reports show only strangers failing.',
        layer: 'l7',
        read: [['email-security', 'DMARC: does it fit the From line?'], ['email-security', 'From none to reject']],
      },
      {
        id: 'flat-cluster',
        title: 'The shop can reach the payroll database',
        story: 'In your Kubernetes cluster, you open a shell in a pod of the public shop. You try the port of the payroll database, which lives in another namespace. There is no reason why this should work. It does.',
        hints: ['What does a namespace separate: names, or traffic?', 'How many rules about traffic between pods does this cluster have?'],
        answer: ['A namespace is a folder for names. It stops no packet. Without a NetworkPolicy, every pod can reach every other pod in the cluster. One hole in the shop is then enough to reach everything else.'],
        confirm: { command: 'kubectl get networkpolicy -A', output: 'No resources found', means: 'There is not a single rule. The network between the pods is flat.' },
        fix: 'In every namespace, begin with a policy that denies all incoming traffic. Then allow the few paths that are needed. If you limit outgoing traffic too, remember DNS. And test it: some network plugins accept a policy and do not enforce it.',
        layer: 'l3',
        read: [['kubernetes', 'NetworkPolicy: who may talk to whom']],
      },
    ],
  },
];

/** Short questions with short answers, for repetition. */
export const QUICK: QuickQuestion[] = [
  { id: 'hub-switch-router', q: 'What is the difference between a hub, a switch and a router?', a: 'A hub repeats every signal on all ports and understands nothing. A switch reads MAC addresses and sends a frame only where it belongs. A router reads IP addresses and connects different networks.', read: ['layer-2', 'Hub, bridge, switch, router'] },
  { id: 'duplicate-ip', q: 'What happens if two machines have the same IP address?', a: 'Both answer ARP questions, and each neighbour keeps the answer that came last. Connections work and break in turns. `sudo arping -I eth0 192.168.1.30` shows two MAC addresses for one IP address.', read: ['layer-2', 'Is somebody else using my address?'] },
  { id: 'arp-and-routers', q: 'Why does ARP stop at a router?', a: 'ARP is a broadcast at layer 2, and a router does not pass broadcasts on. It is not needed there either. A machine only has to find the MAC address of the next hop, never that of a distant server.', read: ['layer-2', 'ARP: from IP address to MAC address'] },
  { id: 'switch-learning', q: 'How does a switch know where a machine is?', a: 'It reads the sender of every frame and notes the port on which it came in. If it does not know the receiver yet, it sends the frame out of all other ports of the same VLAN. The answer then teaches it the right port.', read: ['layer-2', 'How a switch decides'] },
  { id: 'collision-broadcast', q: 'What is the difference between a collision domain and a broadcast domain?', a: 'In a collision domain, two machines that send at once disturb each other. On a switch, each port is one of its own, and with full duplex there are no collisions. A broadcast domain is everybody who receives a broadcast: one VLAN, up to the next router.', read: ['layer-2', 'Hub, bridge, switch, router'] },
  { id: 'syn-flood', q: 'What is a SYN flood, and how do SYN cookies help?', a: 'An attacker sends many first messages and never the third. The server remembers each one until its list is full. With SYN cookies it remembers nothing. It hides what it needs in its own sequence number, and the client has to send it back.', read: ['ddos', 'SYN cookies in two sentences'] },
  { id: 'time-wait', q: 'Why does TIME-WAIT exist?', a: 'For two reasons. The last ACK can get lost, and then somebody must be there to send it again. And late packets of the old connection must not end up in a new one with the same addresses and ports.', read: ['tcp', 'Closing'] },
  { id: 'flow-congestion', q: 'What is the difference between flow control and congestion control?', a: 'Flow control protects the receiver, which states how much room it has. Congestion control protects the network, and the sender has to estimate it from loss and delay. The smaller of the two decides.', read: ['tcp', 'Two brakes: receiver and network'] },
  { id: 'why-udp', q: 'Why do DNS and QUIC use UDP?', a: 'For different reasons. DNS sends one small question and wants one answer, and a handshake would double the time. QUIC needs connections, but builds its own on top of UDP, because devices on the way let UDP pass and would block a new protocol.', read: ['udp-quic', 'UDP: a port number and little else'] },
  { id: 'recursive-authoritative', q: 'What is the difference between a recursive and an authoritative DNS server?', a: 'The authoritative server holds the records of a zone and answers only for it. The recursive one holds nothing of its own. It asks others on behalf of its users, and keeps the answers for a while.', read: ['dns', 'Four roles'] },
  { id: 'cname-apex', q: 'Why can example.com itself not be a CNAME?', a: 'A name with a CNAME may have no other records. The top of a zone must have SOA and NS records. Providers offer a record of their own for this, often called ALIAS or flattening. It looks the address up and answers with an A record.', read: ['dns', 'Record types'] },
  { id: 'ndots', q: 'What does ndots:5 do in Kubernetes?', a: 'A name with fewer than five dots is first tried with each suffix of the search list, and only then as it is. So one lookup of `api.example.com` causes several questions that lead nowhere. A dot at the end, `api.example.com.`, avoids them.', read: ['kubernetes', 'DNS in the cluster'] },
  { id: '502-503-504', q: 'What do 502, 503 and 504 mean?', a: '502: the proxy got a broken answer, or none, from the server behind it. 503: nobody is available at the moment, for example because all health checks fail. 504: the server behind it took too long.', read: ['http', 'Status codes'] },
  { id: 'sni', q: 'What is SNI for?', a: 'The client names the site in its first TLS message. A server with many sites on one address then knows which certificate to show. The name is sent in the clear, unless Encrypted Client Hello is used.', read: ['tls', 'Three fields worth knowing'] },
  { id: 'forward-secrecy', q: 'What is forward secrecy?', a: 'Each connection uses fresh keys that are deleted afterwards. If somebody steals the private key of the server later, recorded traffic still stays unreadable. In TLS 1.3 this holds for every full handshake.', read: ['tls', 'Forward secrecy'] },
  { id: 'snat-dnat-pat', q: 'What are SNAT, DNAT and PAT?', a: 'SNAT changes the sender, so that private machines can go out. DNAT changes the destination, so that somebody outside can reach a machine inside. PAT also changes the port, so that many machines can share one address.', read: ['nat', 'Three words for three directions'] },
  { id: 'l4-l7', q: 'What is the difference between layer 4 and layer 7 load balancing?', a: 'At layer 4, the balancer sees addresses and ports and hands out connections. It is fast and does not need the certificate. At layer 7, it reads each request. It can choose by path or name, repeat a request, and divide the calls of one connection.', read: ['load-balancing', 'Layer 4 or layer 7'] },
  { id: 'peering', q: 'Why is VPC peering not transitive?', a: 'A peering allows traffic between two networks, with sender and receiver in these two. If A is peered with B, and B with C, the cloud does not carry packets from A through B to C. Use a third peering, or a hub such as a transit gateway.', read: ['vpn-wan', 'Joining cloud networks'] },
  { id: 'anycast', q: 'What is anycast?', a: 'Many places announce the same address. Routing brings each user to one of them, usually a near one. Large DNS services and CDNs use it, and it also spreads an attack over many places.', read: ['routing', 'Anycast'] },
  { id: 'multi-tier', q: 'How would you design the network for a web application with a database?', a: 'Three kinds of subnets, each in at least two zones. Only the load balancer is public. Applications are private, and accept traffic from the balancer alone. The database accepts traffic from the applications alone, and cannot reach the internet. Applications go out through a NAT. Leave room in every range.', read: ['firewalls', 'Segmentation: walls inside the house'] },
  { id: 'traceroute', q: 'How does traceroute work?', a: 'It sends packets with a TTL of 1, then 2, then 3. The router at which the TTL reaches zero drops the packet and reports it. The sender of this report is the next line of the output. Some routers stay silent, and that is not a fault.', read: ['routing', 'TTL: why packets do not live for ever'] },
  { id: 'mtu', q: 'How do you find and fix an MTU problem?', a: 'Suspect it if small things work and large ones hang. Send pings that must not be cut, and lower their size until one gets through: `ping -M do -s 1472`. Then let the ICMP message “fragmentation needed” pass, lower the segment size at the tunnel, or set the right MTU on the interface.', read: ['vpn-wan', 'Large packets that vanish'] },
];

export const CASE_COUNT = CASES.reduce((n, group) => n + group.cases.length, 0);
