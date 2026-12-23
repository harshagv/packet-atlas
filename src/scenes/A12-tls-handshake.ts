import type { Headers, MarkState, MessageState, Scene, SpanState, Step } from '../engine/types';
import { header, ipv4 } from './shared';

/*
  A12: what happens in a TLS 1.3 handshake?

  Messages follow RFC 9846 (TLS 1.3) and RFC 5246 (TLS 1.2). The order, the two alerts and
  the times were compared with a private lab on 2026-12-23: with a round trip of 50 ms,
  TLS 1.3 took 57 ms and TLS 1.2 took 107 ms, after TCP was open.
*/

const C = '192.168.1.20';
const S = '203.0.113.10';
const NAME = 'www.example.com';

type Side = 'client' | 'server';

const tls = (from: Side, name: string, open: boolean, fields: Record<string, string>): Headers => {
  const out = from === 'client';
  return {
    tls: header(name, 'TLS', { 'On the wire': open ? 'readable by anyone' : 'encrypted', ...fields }),
    l4: header('TCP', 'TCP', { 'Source port': out ? '51514' : '443', 'Destination port': out ? '443' : '51514' }),
    l3: out ? ipv4(C, S) : ipv4(S, C),
  };
};

const http = (from: Side, name: string, fields: Record<string, string>): Headers => ({
  l7: header(name, 'HTTP', fields),
  ...tls(from, 'TLS record', false, { Type: 'application data' }),
});

const say = (from: Side, at: number, label: string, headers: Headers, layer: 'tls' | 'l7' = 'tls'): MessageState => ({
  from,
  to: from === 'client' ? 'server' : 'client',
  at,
  takes: 1.2,
  label,
  layer,
  headers,
});

const mark = (lane: Side, at: number, text: string, tone?: 'ok' | 'bad'): MarkState => ({ lane, at, text, ...(tone ? { tone } : {}) });
const encrypted = (at: number): MarkState => ({ lane: 'client', at, text: 'Encrypted from here on', rule: true });
const trip = (n: number, value: string, from: number, to: number, layer: 'tls' | 'l7' = 'tls'): SpanState => ({ label: `Trip ${n}`, value, layer, from, to });

const HELLO = { Versions: 'TLS 1.3, TLS 1.2', 'Server name (SNI)': NAME, 'Protocols (ALPN)': 'h2, http/1.1', Ciphers: 'a list' };
const KEY = 'X25519MLKEM768, public half';

const works: Step[] = [
  {
    id: 'client-hello',
    title: 'The client makes an offer',
    caption: 'TCP is open. The client lists its versions and ciphers, the site it wants (SNI) and the protocols it speaks (ALPN). It also guesses the key exchange method and sends its half at once.',
    focus: { actors: ['client'], packet: 'ch' },
    set: { messages: { ch: say('client', 0.7, 'ClientHello + key share', tls('client', 'ClientHello', true, { ...HELLO, 'Key share': KEY })) } },
  },
  {
    id: 'server-hello',
    title: 'The server chooses',
    caption: 'It picks one version and one cipher, and sends its own half of the key exchange. Both halves are public. Neither of them is enough to find the key.',
    focus: { actors: ['server'], packet: 'sh' },
    set: { messages: { sh: say('server', 3.2, 'ServerHello + key share', tls('server', 'ServerHello', true, { Version: 'TLS 1.3', Cipher: 'TLS_AES_256_GCM_SHA384', 'Key share': KEY })) } },
  },
  {
    id: 'keys',
    title: 'Both sides now have the same key',
    caption: 'Each side combines its own secret with the public half of the other, and both get the same result. The key itself never crosses the network. After two messages, everything is encrypted.',
    focus: { actors: ['client', 'server'], packet: 'sh' },
    set: { marks: { k1: mark('server', 2.6, 'Works out the key'), k2: mark('client', 5, 'Works out the same key'), line: encrypted(6) } },
  },
  {
    id: 'certificate',
    title: 'The server proves who it is',
    caption: 'It sends its certificate, and signs the conversation so far with its private key. The signature is the real proof. Anyone can copy a certificate, but only its owner can sign.',
    focus: { actors: ['server'], packet: 'cv' },
    set: {
      messages: {
        cert: say('server', 6.7, 'Settings, Certificate', tls('server', 'EncryptedExtensions, Certificate', false, { 'Chosen protocol': 'h2', Certificate: `${NAME}, then the intermediate` })),
        cv: say('server', 8, 'CertificateVerify, Finished', tls('server', 'CertificateVerify, Finished', false, { Signature: 'over all messages so far', Finished: 'checksum over all messages' })),
      },
    },
  },
  {
    id: 'finished',
    title: 'The client checks everything',
    caption: 'It checks the chain, the dates, the name and the signature. Then it sends Finished, a checksum over all messages. If anyone had changed one byte on the way, the checksums would not fit.',
    focus: { actors: ['client'], packet: 'fin' },
    set: {
      marks: { ok: mark('client', 9.8, 'Chain, name and proof fit', 'ok') },
      messages: { fin: say('client', 10.5, 'Finished', tls('client', 'Finished', false, { Finished: 'checksum over all messages' })) },
      spans: { t1: trip(1, 'set up', 0.7, 9.4) },
    },
  },
  {
    id: 'request',
    title: 'The request follows at once',
    caption: 'The client does not wait for an answer to Finished. Setting up TLS 1.3 cost one round trip. In our lab, with 50 ms per round trip, it took 57 ms.',
    focus: { actors: ['client', 'server'], packet: 'get' },
    set: {
      messages: {
        get: say('client', 11.9, 'GET /', http('client', 'HTTP/2 request', { ':method': 'GET', ':authority': NAME, ':path': '/' }), 'l7'),
        ok: say('server', 13.7, '200 OK', http('server', 'HTTP/2 response', { ':status': '200' }), 'l7'),
      },
      spans: { t2: trip(2, 'data', 10.5, 14.9, 'l7') },
    },
  },
];

const older: Step[] = [
  {
    id: 'client-hello',
    title: 'TLS 1.2: only an offer',
    caption: 'The client lists what it supports, but it cannot send its half of the key exchange yet. In TLS 1.2 the server decides first how that works.',
    focus: { actors: ['client'], packet: 'ch' },
    set: { messages: { ch: say('client', 0.7, 'ClientHello', tls('client', 'ClientHello', true, { ...HELLO, Versions: 'TLS 1.2', 'Key share': 'none yet' })) } },
  },
  {
    id: 'readable',
    title: 'The certificate travels in the open',
    caption: 'Everyone on the path can read which certificate the server sends. TLS 1.3 hides it. The server also signs its half of the key exchange here, with its private key.',
    focus: { actors: ['server'], packet: 'cert' },
    set: {
      messages: {
        cert: say('server', 2.5, 'ServerHello, Certificate', tls('server', 'ServerHello, Certificate', true, { Version: 'TLS 1.2', Cipher: 'ECDHE-ECDSA-AES256-GCM-SHA384', Certificate: `${NAME}, then the intermediate` })),
        ske: say('server', 3.8, 'ServerKeyExchange', tls('server', 'ServerKeyExchange, ServerHelloDone', true, { 'Key share': 'X25519, public half', Signature: 'over the key share' })),
      },
      spans: { t1: trip(1, 'agree', 0.7, 5.2) },
    },
  },
  {
    id: 'keys',
    title: 'Only now can both work out the key',
    caption: 'The client sends its half. Encryption starts after that, at the end of the second round trip and not in the middle of the first.',
    focus: { actors: ['client', 'server'], packet: 'cke' },
    set: {
      messages: { cke: say('client', 6, 'ClientKeyExchange', tls('client', 'ClientKeyExchange', true, { 'Key share': 'X25519, public half' })) },
      marks: { ok: mark('client', 5.4, 'Chain, name and proof fit', 'ok'), k1: mark('server', 7.8, 'Works out the key'), line: encrypted(8.7) },
    },
  },
  {
    id: 'finished',
    title: 'Two checksums, one more wait',
    caption: 'Both sides send Finished. The client has to wait for the one from the server before it can send the request. That is the second round trip.',
    focus: { actors: ['client', 'server'], packet: 'sf' },
    set: {
      messages: {
        fin: say('client', 9.3, 'Finished', tls('client', 'ChangeCipherSpec, Finished', false, { Finished: 'checksum over all messages' })),
        sf: say('server', 11, 'Finished', tls('server', 'ChangeCipherSpec, Finished', false, { Finished: 'checksum over all messages' })),
      },
      spans: { t2: trip(2, 'keys', 6, 12.2) },
    },
  },
  {
    id: 'request',
    title: 'The request leaves one round trip later',
    caption: 'In our lab this took 107 ms, against 57 ms for TLS 1.3. TLS 1.2 is still safe with an ECDHE cipher. The very old way, RSA key transport, is not: a key stolen later opens recorded traffic.',
    focus: { actors: ['client', 'server'], packet: 'get' },
    set: {
      messages: {
        get: say('client', 12.8, 'GET /', http('client', 'HTTP/2 request', { ':method': 'GET', ':authority': NAME, ':path': '/' }), 'l7'),
        ok: say('server', 14.6, '200 OK', http('server', 'HTTP/2 response', { ':status': '200' }), 'l7'),
      },
      spans: { t3: trip(3, 'data', 12.8, 15.8, 'l7') },
    },
  },
  {
    id: 'confirm',
    title: 'See which version you get',
    caption: 'Run `curl -v https://www.example.com` and look for the line `SSL connection using TLSv1.3`. Add `--tls-max 1.2` to see whether the server still accepts the older version.',
    focus: { actors: ['client', 'server'] },
  },
];

const versions: Step[] = [
  {
    id: 'client-hello',
    title: 'An old client offers TLS 1.2 at most',
    caption: 'This server was set up for TLS 1.3 only. The client is an older program that has never heard of it. There is no version that both know.',
    focus: { actors: ['client'], packet: 'ch' },
    set: { messages: { ch: say('client', 0.7, 'ClientHello, TLS 1.2 at most', tls('client', 'ClientHello', true, { ...HELLO, Versions: 'TLS 1.2' })) } },
  },
  {
    id: 'alert',
    title: 'The server ends it with an alert',
    caption: 'The alert says "protocol version". No certificate was sent and no key was made. So the certificate is not the problem, although people often look there first.',
    focus: { actors: ['server', 'client'], packet: 'al' },
    set: {
      messages: { al: say('server', 2.7, 'Alert: protocol version', tls('server', 'Alert', true, { Level: 'fatal', Description: 'protocol_version (70)' })) },
      marks: { end: mark('client', 4.6, 'No common version', 'bad') },
    },
  },
  {
    id: 'confirm',
    title: 'Try one version at a time',
    caption: 'Run `openssl s_client -connect www.example.com:443 -tls1_2`, then again with `-tls1_3`. If only one works, update the client. Do not switch TLS 1.0 or 1.1 back on: both were retired in 2021.',
    focus: { actors: ['client', 'server'] },
  },
];

const noName: Step[] = [
  {
    id: 'client-hello',
    title: 'The client does not say which site it wants',
    caption: 'Two sites share this address. Without the server name (SNI), the server cannot know which one is meant. Old programs do this, and so does a check that connects to the bare IP address.',
    focus: { actors: ['client'], packet: 'ch' },
    set: { messages: { ch: say('client', 0.7, 'ClientHello, no server name', tls('client', 'ClientHello', true, { ...HELLO, 'Server name (SNI)': 'missing', 'Key share': KEY })) } },
  },
  {
    id: 'default',
    title: 'The server uses its default certificate',
    caption: 'It has to choose something, so it takes the first site in its configuration. Here that is `shop.example.com`. Other servers refuse with an "unrecognized name" alert.',
    focus: { actors: ['server'], packet: 'cert' },
    set: {
      messages: {
        sh: say('server', 3, 'ServerHello + key share', tls('server', 'ServerHello', true, { Version: 'TLS 1.3', 'Key share': KEY })),
        cert: say('server', 5.4, 'Certificate of another site', tls('server', 'Certificate', false, { Certificate: 'shop.example.com' })),
      },
      marks: { d: mark('server', 2.4, 'No name: use the default'), line: encrypted(4.8) },
    },
  },
  {
    id: 'mismatch',
    title: 'The name does not match',
    caption: 'The client wanted `www.example.com` and stops. The right certificate is on the server all the time. That makes this fault confusing.',
    focus: { actors: ['client'], packet: 'al' },
    set: {
      marks: { end: mark('client', 7.2, 'Name does not match', 'bad') },
      messages: { al: say('client', 7.8, 'Alert, connection closed', tls('client', 'Alert', false, { Level: 'fatal', Description: 'the certificate is not accepted' })) },
    },
  },
  {
    id: 'confirm',
    title: 'Ask with the name and without it',
    caption: 'Run `openssl s_client -connect 203.0.113.10:443 -servername www.example.com`, then with `-noservername`. Two different certificates mean that the client in trouble does not send the name.',
    focus: { actors: ['client', 'server'] },
  },
];

export const A12: Scene = {
  id: 'A12',
  title: 'The TLS handshake',
  question: 'What happens in a TLS 1.3 handshake?',
  views: [
    {
      id: 'handshake',
      label: 'The handshake',
      stage: {
        kind: 'sequence',
        rows: 15.2,
        lanes: [
          { id: 'client', name: 'Client', detail: C, icon: 'browser' },
          { id: 'server', name: 'Server', detail: `${S}:443`, icon: 'server' },
        ],
      },
      tracks: [
        { id: 'works', label: 'TLS 1.3', steps: works },
        { id: 'tls-1-2', label: 'TLS 1.2, to compare', steps: older, rows: 16.1 },
        { id: 'no-shared-version', label: 'No shared version', steps: versions, rows: 5.4 },
        { id: 'missing-sni', label: 'Missing server name', steps: noName, rows: 9.4 },
      ],
    },
  ],
};
