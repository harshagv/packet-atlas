import type { Headers, HeaderState, LayerId, Patch, Scene, SceneState, Step } from '../engine/types';

/*
  A1: how does a web request cross the layers?

  Addresses come from the ranges reserved for documentation: 203.0.113.0/24,
  198.51.100.0/24 and 192.0.2.0/24 (RFC 5737), and MAC 00:00:5e:00:53:xx (RFC 9542).
  Times and hop counts are illustrative.
*/

const ALL: LayerId[] = ['l7', 'tls', 'l4', 'l3', 'l2'];

/* ------------------------------------------------------- view 1: one packet */

const http: HeaderState = {
  name: 'HTTP request',
  short: 'HTTP',
  line: 'GET /',
  detail: 'GET / HTTP/1.1',
  fields: { Method: 'GET', Path: '/', Host: 'www.example.com', Accept: 'text/html' },
};

const tls: HeaderState = {
  name: 'TLS 1.3 record',
  short: 'TLS',
  line: 'v1.3',
  detail: 'AES-128-GCM',
  fields: { Type: '23 (application data)', Cipher: 'AES-128-GCM' },
};

const tcp: HeaderState = {
  name: 'TCP',
  short: 'TCP',
  line: 'to 443',
  detail: '51514 to 443',
  fields: { 'Source port': '51514', 'Destination port': '443', Sequence: '582 (relative)', Flags: 'PSH, ACK' },
};

const ip: HeaderState = {
  name: 'IPv4',
  short: 'IP',
  line: 'TTL 64',
  tag: 'TTL 64',
  detail: 'to 203.0.113.10',
  fields: { Source: '192.168.1.20', Destination: '203.0.113.10', TTL: '64', Protocol: '6 (TCP)' },
};

const ethernet = (line: string, detail: string, to: string, from: string, next: string): HeaderState => ({
  name: 'Ethernet',
  short: 'ETH',
  line,
  detail,
  fields: { 'Destination MAC': to, 'Source MAC': from, 'Next stop': next, Type: '0x0800 (IPv4)' },
});

const ttl = (n: number): Patch<HeaderState> => ({ line: `TTL ${n}`, tag: `TTL ${n}`, fields: { TTL: String(n) } });

const move = (at: string, headers: Patch<Headers>): Patch<SceneState> => ({ packets: { req: { at, headers } } });

const packetSteps: Step[] = [
  {
    id: 'request',
    title: 'The browser writes a request',
    caption: 'It starts as plain data at layer 7: a method, a path and a host name. No cable or router can use it yet.',
    focus: { actors: ['browser'], layers: ['l7'] },
    set: { packets: { req: { name: 'HTTP request', at: 'browser', headers: { l7: http } } } },
  },
  {
    id: 'encrypt',
    title: 'TLS seals it',
    caption:
      'TLS encrypts the request with keys both ends agreed earlier, then adds a small record header. From here to the far end of the TLS session, nobody on the path can read it.',
    focus: { actors: ['browser'], layers: ['l7', 'tls'] },
    set: move('browser', { l7: { sealed: true }, tls }),
  },
  {
    id: 'segment',
    title: 'TCP adds ports and a sequence number',
    caption:
      'The ports say which program is talking to which: `51514` on the laptop, `443` at the far end. The sequence number lets the receiver put bytes in order and ask again for any that went missing.',
    focus: { actors: ['browser'], layers: ['l4'] },
    set: move('browser', { l4: tcp }),
  },
  {
    id: 'address',
    title: 'IP adds the addresses',
    caption:
      'From `192.168.1.20`, to `203.0.113.10`. IP also sets a time to live (TTL) of 64. Every router on the way will lower it by one.',
    focus: { actors: ['browser'], layers: ['l3'] },
    set: move('browser', { l3: ip }),
  },
  {
    id: 'frame',
    title: 'Ethernet addresses the next hop, not the server',
    caption:
      'The server is on another network, so the frame goes to the router’s MAC address. The laptop learned that address with ARP. The packet is now ready to leave: five layers, one frame.',
    focus: { actors: ['browser'], layers: ['l2'] },
    set: move('browser', {
      l2: ethernet('router', 'to the router', '00:00:5e:00:53:01', '00:00:5e:00:53:20', 'Home router'),
    }),
  },
  {
    id: 'switch',
    title: 'The switch reads only layer 2',
    caption:
      'It looks up the destination MAC address, picks the port that leads there, and sends the frame on unchanged. It never looks at the IP address.',
    focus: { actors: ['switch'], layers: ['l2'] },
    set: move('switch', {}),
  },
  {
    id: 'router',
    title: 'The router opens the frame',
    caption:
      'The frame is addressed to the router, so it takes the frame off and reads the destination IP address. It picks the best route and lowers the TTL to 63. At zero it would drop the packet.',
    focus: { actors: ['router'], layers: ['l3', 'l2'] },
    set: move('router', { l3: ttl(63), l2: null }),
  },
  {
    id: 'nat',
    title: 'The router swaps the private address',
    caption:
      '`192.168.1.20` means nothing on the internet. This router does NAT: it writes in its own public address and a port it chose, and remembers the pair so the reply can get back.',
    focus: { actors: ['router'], layers: ['l3', 'l4'] },
    set: move('router', {
      l3: { fields: { Source: '198.51.100.7' } },
      l4: { detail: '62001 to 443', fields: { 'Source port': '62001' } },
    }),
  },
  {
    id: 'new-frame',
    title: 'A new frame for the next link',
    caption:
      'Same packet inside, new envelope outside. A MAC address only means something on one link, so every router writes fresh ones.',
    focus: { actors: ['router'], layers: ['l2'] },
    set: move('router', {
      l2: ethernet('ISP', 'to the ISP', '00:00:5e:00:53:fe', '00:00:5e:00:53:02', 'Internet provider'),
    }),
  },
  {
    id: 'internet',
    title: 'Eleven more routers do the same',
    caption:
      'Each one opens the frame, lowers the TTL, picks the next hop and writes a new frame. The IP addresses stay the same, and so does everything above them.',
    focus: { actors: ['internet'], layers: ['l3', 'l2'] },
    set: move('internet', {
      l3: ttl(52),
      l2: ethernet('next', 'to the next hop', '00:00:5e:00:53:10', '00:00:5e:00:53:f1', 'Load balancer'),
    }),
  },
  {
    id: 'balancer',
    title: 'The load balancer opens every layer',
    caption:
      'A layer 4 balancer would read only addresses and ports, then pass the packet on. This one works at layer 7. The TCP and TLS sessions end here, so it can read the request itself.',
    focus: { actors: ['balancer'], layers: ALL },
    set: move('balancer', { l7: { sealed: null }, tls: null, l4: null, l3: null, l2: null }),
  },
  {
    id: 'forward',
    title: 'It starts a second connection',
    caption:
      'The balancer picks a healthy server and sends the request in a new packet with new addresses. `X-Forwarded-For` records who asked. This inside leg has no TLS, so anyone on it could read the request.',
    focus: { actors: ['balancer'], layers: ALL },
    set: move('balancer', {
      l7: { fields: { 'X-Forwarded-For': '198.51.100.7' } },
      tls: { name: 'TLS', short: 'no TLS', absent: true, fields: {} },
      l4: {
        ...tcp,
        line: 'to 8080',
        detail: '40112 to 8080',
        fields: { 'Source port': '40112', 'Destination port': '8080', Sequence: '1 (relative)', Flags: 'PSH, ACK' },
      },
      l3: {
        ...ip,
        detail: 'to 10.0.1.25',
        fields: { Source: '10.0.1.10', Destination: '10.0.1.25', TTL: '64', Protocol: '6 (TCP)' },
      },
      l2: ethernet('server', 'to the server', '00:00:5e:00:53:25', '00:00:5e:00:53:11', 'App server'),
    }),
  },
  {
    id: 'server',
    title: 'The server unwraps it',
    caption:
      'From the outside in: the frame is checked and thrown away, then the IP header, then TCP. Each layer reads its own header and hands the rest up.',
    focus: { actors: ['server'], layers: ALL },
    set: move('server', { tls: null, l4: null, l3: null, l2: null }),
  },
  {
    id: 'answer',
    title: 'The server answers',
    caption:
      'Only the request is left, so the application can read it and reply. The reply makes the same trip in reverse, gaining and losing headers at every stop.',
    focus: { actors: ['server'], layers: ['l7'] },
    set: {
      packets: {
        req: {
          name: 'HTTP response',
          headers: {
            l7: {
              name: 'HTTP response',
              line: '200 OK',
              detail: '200 OK',
              fields: {
                Method: null,
                Path: null,
                Host: null,
                Accept: null,
                'X-Forwarded-For': null,
                Status: '200 OK',
                'Content-Type': 'text/html',
                'Cache-Control': 'max-age=60',
              },
            },
          },
        },
      },
    },
  },
];

/* ---------------------------------------------------- view 2: the timeline */

const CLIENT = '192.168.1.20';
const RESOLVER = '192.0.2.53';
const SERVER = '203.0.113.10';

const l3 = (source: string, destination: string, protocol: string): HeaderState => ({
  name: 'IPv4',
  short: 'IP',
  fields: { Source: source, Destination: destination, Protocol: protocol },
});

const dnsHeaders = (reply: boolean): Headers => ({
  l7: {
    name: reply ? 'DNS response' : 'DNS query',
    short: 'DNS',
    fields: reply
      ? { Question: 'www.example.com A', Answer: `${SERVER}, TTL 300`, Status: 'NOERROR' }
      : { Question: 'www.example.com A', 'Recursion desired': 'yes' },
  },
  l4: {
    name: 'UDP',
    short: 'UDP',
    fields: reply ? { 'Source port': '53', 'Destination port': '54021' } : { 'Source port': '54021', 'Destination port': '53' },
  },
  l3: reply ? l3(RESOLVER, CLIENT, '17 (UDP)') : l3(CLIENT, RESOLVER, '17 (UDP)'),
});

const segment = (fromClient: boolean, fields: Record<string, string>, upper: Headers = {}): Headers => ({
  ...upper,
  l4: {
    name: 'TCP',
    short: 'TCP',
    fields: {
      'Source port': fromClient ? '51514' : '443',
      'Destination port': fromClient ? '443' : '51514',
      ...fields,
    },
  },
  l3: fromClient ? l3(CLIENT, SERVER, '6 (TCP)') : l3(SERVER, CLIENT, '6 (TCP)'),
});

const record = (name: string, fields: Record<string, string>): Headers => ({
  tls: { name, short: 'TLS', fields },
});

const web = (name: string, fields: Record<string, string>): Headers => ({
  l7: { name, short: 'HTTP', fields, sealed: true },
  tls: { name: 'TLS 1.3 record', short: 'TLS', fields: { Type: '23 (application data)' } },
});

const messages: SceneState['messages'] = {
  query: { from: 'browser', to: 'resolver', at: 1.3, takes: 0.8, label: 'DNS query', layer: 'l7', headers: dnsHeaders(false) },
  reply: { from: 'resolver', to: 'browser', at: 2.9, takes: 0.8, label: 'DNS answer', layer: 'l7', headers: dnsHeaders(true) },
  syn: {
    from: 'browser',
    to: 'server',
    at: 4.3,
    takes: 0.9,
    label: 'SYN',
    layer: 'l4',
    headers: segment(true, { Flags: 'SYN', Sequence: '0 (relative)', Options: 'MSS 1460, window scale, SACK' }),
  },
  synack: {
    from: 'server',
    to: 'browser',
    at: 5.4,
    takes: 0.9,
    label: 'SYN-ACK',
    layer: 'l4',
    headers: segment(false, { Flags: 'SYN, ACK', Sequence: '0 (relative)', Acknowledges: '1', Options: 'MSS 1460, window scale, SACK' }),
  },
  ack: {
    from: 'browser',
    to: 'server',
    at: 6.5,
    takes: 0.9,
    label: 'ACK',
    layer: 'l4',
    headers: segment(true, { Flags: 'ACK', Sequence: '1', Acknowledges: '1' }),
  },
  hello: {
    from: 'browser',
    to: 'server',
    at: 7.4,
    takes: 0.9,
    label: 'ClientHello',
    layer: 'tls',
    headers: segment(true, { Flags: 'PSH, ACK', Sequence: '1' }, record('ClientHello', {
      'Server name': 'www.example.com (visible)',
      Versions: 'TLS 1.3, TLS 1.2',
      ALPN: 'h2, http/1.1',
      'Key share': 'X25519 public key',
    })),
  },
  shello: {
    from: 'server',
    to: 'browser',
    at: 8.7,
    takes: 0.9,
    label: 'ServerHello + certificate',
    layer: 'tls',
    headers: segment(false, { Flags: 'PSH, ACK' }, record('ServerHello to Finished', {
      'In the clear': 'version, cipher, key share',
      Encrypted: 'certificate, signature, Finished',
      Cipher: 'TLS_AES_128_GCM_SHA256',
    })),
  },
  finished: {
    from: 'browser',
    to: 'server',
    at: 10.8,
    takes: 0.9,
    label: 'Finished',
    layer: 'tls',
    headers: segment(true, { Flags: 'PSH, ACK' }, record('Finished', { Encrypted: 'proof that nothing was altered' })),
  },
  get: {
    from: 'browser',
    to: 'server',
    at: 11.7,
    takes: 0.9,
    label: 'GET /',
    layer: 'l7',
    headers: segment(true, { Flags: 'PSH, ACK', Sequence: '582' }, web('HTTP request', { Method: 'GET', Path: '/', Host: 'www.example.com' })),
  },
  ok: {
    from: 'server',
    to: 'browser',
    at: 13.4,
    takes: 0.9,
    label: '200 OK',
    layer: 'l7',
    headers: segment(false, { Flags: 'PSH, ACK' }, web('HTTP response', { Status: '200 OK', 'Content-Type': 'text/html' })),
  },
  get2: {
    from: 'browser',
    to: 'server',
    at: 15.8,
    takes: 0.9,
    label: 'GET /style.css',
    layer: 'l7',
    headers: segment(true, { Flags: 'PSH, ACK' }, web('HTTP request', { Method: 'GET', Path: '/style.css', Host: 'www.example.com' })),
  },
  ok2: {
    from: 'server',
    to: 'browser',
    at: 16.9,
    takes: 0.9,
    label: '200 OK',
    layer: 'l7',
    headers: segment(false, { Flags: 'PSH, ACK' }, web('HTTP response', { Status: '200 OK', 'Content-Type': 'text/css' })),
  },
};

type MessageId = keyof typeof messages;

/** Picks messages from the list above so each step names only what is new. */
const send = (...ids: MessageId[]): Pick<SceneState, 'messages'> => ({
  messages: Object.fromEntries(ids.map((id) => [id, messages[id]])) as SceneState['messages'],
});

const lose = (id: MessageId, at?: number, tick?: string): SceneState['messages'][string] => {
  const message = messages[id];
  if (!message) throw new Error(`A1 has no message "${id}"`);
  return { ...message, lost: true, at: at ?? message.at, ...(tick ? { tick } : {}) };
};

const readUrl: Step = {
  id: 'url',
  title: 'Read the URL first',
  caption:
    'The browser splits `https://www.example.com/` into scheme, host and path. HSTS may turn `http` into `https`. Then it looks for a cached page, a cached address and an open connection.',
  focus: { actors: ['browser'] },
  set: { marks: { url: { lane: 'browser', at: 0.45, text: 'Reads the URL, checks HSTS and caches' } } },
};

const dnsSpan = { dns: { label: 'DNS', value: '24 ms', layer: 'l7' as const, from: 1.3, to: 3.7 } };
const tcpSpan = { tcp: { label: 'TCP', value: '40 ms', layer: 'l4' as const, from: 4.3, to: 6.3 } };

const timelineSteps: Step[] = [
  readUrl,
  {
    id: 'ask-dns',
    title: 'Ask DNS for the address',
    caption:
      'There is no cached address, so a DNS query goes to the resolver over UDP port 53. The web server knows nothing about this yet.',
    focus: { actors: ['browser', 'resolver'], packet: 'query' },
    set: send('query'),
  },
  {
    id: 'dns-answers',
    title: 'DNS answers',
    caption:
      'The resolver replies with `203.0.113.10` and a time to live that says how long to keep it. This resolver had the answer cached. The DNS lesson shows what happens when it does not.',
    focus: { actors: ['browser', 'resolver'], packet: 'reply' },
    set: { ...send('reply'), spans: dnsSpan },
  },
  {
    id: 'syn',
    title: 'TCP asks to connect',
    caption: 'The browser sends a SYN to port 443. If a firewall drops it, the browser hears nothing and has to wait.',
    focus: { actors: ['browser', 'server'], packet: 'syn' },
    set: send('syn'),
  },
  {
    id: 'syn-ack',
    title: 'The server agrees',
    caption:
      'A SYN-ACK proves the port is open and the path works both ways. That took one full round trip, and no data has moved yet.',
    focus: { actors: ['browser', 'server'], packet: 'synack' },
    set: { ...send('synack'), spans: tcpSpan },
  },
  {
    id: 'client-hello',
    title: 'TLS starts straight away',
    caption:
      'The ACK finishes the TCP handshake and the ClientHello follows it. It carries the server name (SNI), the TLS versions the browser supports, and a key share.',
    focus: { actors: ['browser', 'server'], packet: 'hello' },
    set: send('ack', 'hello'),
  },
  {
    id: 'server-hello',
    title: 'The server proves who it is',
    caption:
      'The ServerHello holds the other key share, so both sides can now work out the same keys. The certificate comes after it, already encrypted.',
    focus: { actors: ['browser', 'server'], packet: 'shello' },
    set: send('shello'),
  },
  {
    id: 'verify',
    title: 'The browser checks the certificate',
    caption:
      'Is it signed by an authority I trust? Is it in date? Is it for this exact name? Three times yes, so the browser sends Finished and the channel is open.',
    focus: { actors: ['browser'], packet: 'finished' },
    set: {
      ...send('finished'),
      marks: { valid: { lane: 'browser', at: 10.15, text: 'Certificate is valid' } },
      spans: { tls: { label: 'TLS', value: '44 ms', layer: 'tls', from: 7.4, to: 10.8 } },
    },
  },
  {
    id: 'request',
    title: 'Now the request can go',
    caption:
      'This is the packet from the other view. It took three round trips to be allowed to send it: one for DNS, one for TCP and one for TLS.',
    focus: { actors: ['browser', 'server'], packet: 'get' },
    set: send('get'),
  },
  {
    id: 'response',
    title: 'The answer comes back',
    caption:
      'The server finds or builds the page and replies. The wait from request to first byte mixes two things: the distance, and the server’s own work.',
    focus: { actors: ['browser', 'server'], packet: 'ok' },
    set: { ...send('ok'), spans: { http: { label: 'HTTP', value: '70 ms', layer: 'l7', from: 11.7, to: 14.3 } } },
  },
  {
    id: 'render',
    title: 'The browser builds the page',
    caption:
      'HTML becomes the DOM and CSS becomes the CSSOM. Together they give the layout and then the pixels. On the way, the browser finds more files it needs.',
    focus: { actors: ['browser'], packet: 'ok' },
    set: { marks: { render: { lane: 'browser', at: 15.05, text: 'Builds the DOM, layout and pixels' } } },
  },
  {
    id: 'reuse',
    title: 'The next request skips the queue',
    caption:
      'The connection is still open, so the stylesheet costs one round trip instead of four. This is why keeping connections open matters so much.',
    focus: { actors: ['browser', 'server'], packet: 'get2' },
    set: { ...send('get2', 'ok2'), spans: { reuse: { label: 'Reused', value: '42 ms', layer: 'l7', from: 15.8, to: 17.8 } } },
  },
];

const blockDns: Step[] = [
  readUrl,
  {
    id: 'silence',
    title: 'The query gets no answer',
    caption:
      'Something on the path drops UDP port 53. UDP has no connection to fail, so there is no error. There is only silence.',
    focus: { actors: ['browser', 'resolver'], packet: 'query' },
    set: { messages: { query: lose('query') } },
  },
  {
    id: 'retry',
    title: 'It asks again, then waits again',
    caption:
      'The system tries once more after a pause. On Linux the default wait is five seconds. The page looks frozen, yet nothing is on the wire.',
    focus: { actors: ['browser', 'resolver'], packet: 'query2' },
    set: { messages: { query2: lose('query', 3.1, '+5 s') } },
  },
  {
    id: 'give-up',
    title: 'The lookup fails',
    caption:
      'The browser shows a name error and stops. `curl` says `(6) Could not resolve host`. No packet ever left for the web server, so its logs are empty.',
    focus: { actors: ['browser'], packet: 'query2' },
    set: {
      spans: { dns: { label: 'DNS', value: '10 s', layer: 'l7', from: 1.3, to: 5.2, tone: 'bad' } },
      marks: { failed: { lane: 'browser', at: 5.2, text: 'Could not resolve host', tone: 'bad' } },
    },
  },
  {
    id: 'confirm',
    title: 'Prove it with one command',
    caption:
      'Ask the resolver directly: `dig @192.0.2.53 www.example.com`. If that times out but the same query with `+tcp` works, something is filtering UDP port 53.',
    focus: { actors: ['browser', 'resolver'], packet: 'query2' },
  },
];

const block443: Step[] = [
  {
    ...readUrl,
    id: 'dns-works',
    title: 'DNS works as normal',
    caption: 'The name turns into `203.0.113.10`. Nothing looks wrong so far, and a ping to that address may even succeed.',
    focus: { actors: ['browser', 'resolver'], packet: 'reply' },
    set: { ...send('query', 'reply'), marks: readUrl.set?.marks, spans: dnsSpan },
  },
  {
    id: 'dropped',
    title: 'The SYN disappears',
    caption:
      'A firewall drops packets to port 443 and says nothing. From the laptop, a blocked port looks exactly like a slow network.',
    focus: { actors: ['browser', 'server'], packet: 'syn' },
    set: { messages: { syn: lose('syn') } },
  },
  {
    id: 'retries',
    title: 'TCP tries again, slower each time',
    caption:
      'The laptop resends the SYN about 1, 3 and 7 seconds after the first, doubling the gap each time. Every one is dropped.',
    focus: { actors: ['browser', 'server'], packet: 'syn4' },
    set: { messages: { syn2: lose('syn', 5.5, '+1 s'), syn3: lose('syn', 6.7, '+3 s'), syn4: lose('syn', 7.9, '+7 s') } },
  },
  {
    id: 'timeout',
    title: 'The connection times out',
    caption:
      '`curl` reports `(28)`, a timeout. The server saw nothing at all. A closed port would have answered at once with a reset, and the error would say "connection refused".',
    focus: { actors: ['browser'], packet: 'syn4' },
    set: {
      spans: { tcp: { label: 'TCP', value: 'timeout', layer: 'l4', from: 4.3, to: 9.6, tone: 'bad' } },
      marks: { failed: { lane: 'browser', at: 9.6, text: 'Connection timed out', tone: 'bad' } },
    },
  },
  {
    id: 'confirm',
    title: 'Prove it with one command',
    caption:
      '`nc -vz 203.0.113.10 443` hangs, while another open port on the same address answers. That points to a rule on the path, not to a dead server.',
    focus: { actors: ['browser', 'server'], packet: 'syn4' },
  },
];

const badCertificate: Step[] = [
  {
    ...readUrl,
    id: 'tcp-works',
    title: 'DNS and TCP both work',
    caption: 'The name resolves and port 443 is open. Layers 3 and 4 are healthy, so firewalls and routes are not the problem.',
    focus: { actors: ['browser', 'server'], packet: 'synack' },
    set: {
      ...send('query', 'reply', 'syn', 'synack', 'ack'),
      marks: readUrl.set?.marks,
      spans: { ...dnsSpan, ...tcpSpan },
    },
  },
  {
    id: 'hello',
    title: 'TLS starts as usual',
    caption: 'The browser asks for `www.example.com` and offers a key share, exactly as in the working case.',
    focus: { actors: ['browser', 'server'], packet: 'hello' },
    set: send('hello'),
  },
  {
    id: 'expired',
    title: 'The certificate ran out yesterday',
    caption:
      'The server sends its certificate and signs the handshake correctly. The encryption would work. The proof of identity is what has failed.',
    focus: { actors: ['browser', 'server'], packet: 'shello' },
    set: send('shello'),
  },
  {
    id: 'alert',
    title: 'The browser walks away',
    caption:
      'It sends a TLS alert and closes the connection. The request was never sent, so the web server’s access log shows nothing. `curl` reports `(60)`.',
    focus: { actors: ['browser', 'server'], packet: 'alert' },
    set: {
      marks: { failed: { lane: 'browser', at: 10.15, text: 'Certificate has expired', tone: 'bad' } },
      spans: { tls: { label: 'TLS', value: 'failed', layer: 'tls', from: 7.4, to: 10.8, tone: 'bad' } },
      messages: {
        alert: {
          from: 'browser',
          to: 'server',
          at: 10.8,
          takes: 0.9,
          label: 'Alert, then close',
          layer: 'tls',
          headers: segment(true, { Flags: 'PSH, ACK' }, record('Alert', { Level: 'fatal', Description: 'certificate_expired (45)' })),
        },
      },
    },
  },
  {
    id: 'confirm',
    title: 'Prove it with one command',
    caption:
      '`openssl s_client -connect www.example.com:443 -servername www.example.com` prints the certificates and the verify error. Check the dates first.',
    focus: { actors: ['browser', 'server'], packet: 'shello' },
  },
];

export const A1: Scene = {
  id: 'A1',
  title: 'Journey of a web request',
  question: 'How does a web request cross the layers?',
  views: [
    {
      id: 'packet',
      label: 'One packet',
      stage: {
        kind: 'layers',
        actors: [
          { id: 'browser', name: 'Browser', detail: '192.168.1.20', icon: 'laptop', reads: ALL },
          { id: 'switch', name: 'Switch', detail: 'layer 2 only', icon: 'switch', reads: ['l2'] },
          { id: 'router', name: 'Home router', detail: '192.168.1.1', icon: 'router', reads: ['l3', 'l2'] },
          { id: 'internet', name: 'Internet routers', detail: '11 hops', icon: 'internet', reads: ['l3', 'l2'] },
          { id: 'balancer', name: 'Load balancer', detail: '203.0.113.10', icon: 'balancer', reads: ALL },
          { id: 'server', name: 'App server', detail: '10.0.1.25', icon: 'server', reads: ALL },
        ],
      },
      tracks: [{ id: 'works', label: 'All working', steps: packetSteps }],
    },
    {
      id: 'timeline',
      label: 'Full timeline',
      stage: {
        kind: 'sequence',
        rows: 18,
        lanes: [
          { id: 'browser', name: 'Browser', detail: CLIENT, icon: 'laptop' },
          { id: 'resolver', name: 'Resolver', detail: RESOLVER, icon: 'resolver' },
          { id: 'server', name: 'Web server', detail: SERVER, icon: 'server' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: timelineSteps },
        { id: 'block-dns', label: 'Block DNS', steps: blockDns },
        { id: 'block-443', label: 'Block port 443', steps: block443 },
        { id: 'bad-certificate', label: 'Bad certificate', steps: badCertificate },
      ],
    },
  ],
};
