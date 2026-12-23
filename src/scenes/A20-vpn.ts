import type { Headers, HeaderState, PacketState, Patch, Scene, SceneState, Step } from '../engine/types';
import { header, ipv4 } from './shared';

/*
  A20: what does a VPN wrap?

  Sizes are for ESP in tunnel mode with AES-GCM over IPv4, without NAT traversal. A private
  lab with Linux on 2026-12-23 gave the same limit (1,446 bytes inside), the same ICMP
  message, and the hanging download when that message was blocked.
*/

const LAPTOP = '10.1.0.20';
const SERVER = '10.2.0.30';
const GATE_A = '192.0.2.10';
const GATE_B = '198.51.100.10';

const sized = (state: HeaderState, bytes: number, detail: string): HeaderState => ({ ...state, bytes, detail });

const inner = (from: string, to: string, data: number, what: HeaderState, sealed: boolean): Headers => ({
  l3: { ...sized(ipv4(from, to, { 'Don’t fragment': 'set', Length: String(data + 40) }), 20, `to ${to}`), sealed },
  l4: { ...sized(header('TCP', 'TCP', { 'Source port': from === LAPTOP ? '51000' : '443', 'Destination port': from === LAPTOP ? '443' : '51000' }), 20, from === LAPTOP ? 'to port 443' : 'to port 51000'), sealed },
  l7: { ...sized(what, data, what.detail ?? ''), sealed },
});

const request = { ...header('Data', 'Data', { Content: 'a TLS record with a request for wiki.example.com' }), detail: 'request' };
const page = { ...header('Data', 'Data', { Content: 'part of a large file' }), detail: 'part of a file' };

/** ESP adds 8 bytes of header, 8 of IV, 2 of trailer, 16 of proof, and padding up to a multiple of 4. */
const espSize = (packet: number): number => 34 + ((4 - ((packet + 2) % 4)) % 4);
const esp = (from: string, to: string, spi: string, packet: number): Headers => ({
  l3: sized(ipv4(from, to, { Protocol: '50 (ESP)' }), 20, `to ${to}`),
  tls: sized({ ...header('ESP', 'ESP', { 'Security parameters index': spi, 'Sequence number': '1', Cipher: 'AES-GCM, encrypts and proves who sent it' }), code: 'ENC' }, espSize(packet), `SPI ${spi}`),
});

const there = (sealed: boolean): Headers => inner(LAPTOP, SERVER, 400, request, sealed);

const ipsec: Step[] = [
  {
    id: 'plain',
    title: 'An ordinary packet between two offices',
    caption: 'A laptop in office A opens the wiki in office B. Both use private addresses. The internet has no route to either of them, so this packet could never cross it as it is.',
    focus: { actors: ['laptop'], packet: 'p' },
    set: { packets: { p: { name: 'Request', at: 'laptop', headers: there(false) } } },
  },
  {
    id: 'match',
    title: 'Gateway A has a rule for it',
    caption: 'The laptop sends it to its default gateway and knows nothing about a VPN. The gateway sees that 10.2.0.0/16 belongs to the other office, and that traffic for it must go through the tunnel.',
    focus: { actors: ['a'], packet: 'p' },
    set: { packets: { p: { at: 'a' } } },
  },
  {
    id: 'wrap',
    title: 'The whole packet becomes the content',
    caption: 'The gateway encrypts all of it, the addresses too. In front come an ESP header and a new IP header, from gateway to gateway. The packet grows by 56 bytes. IKE agreed on the keys before.',
    focus: { actors: ['a'], packet: 'p' },
    set: { packets: { p: { name: 'Request in the tunnel', headers: there(true), outer: esp(GATE_A, GATE_B, '0x1001', 440) } } },
  },
  {
    id: 'internet',
    title: 'What the internet sees',
    caption: 'Two public addresses, protocol 50, a number that names the tunnel, and a counter. Not who talks to whom, not which program. How much and when can still be seen.',
    focus: { actors: ['net'], packet: 'p' },
    set: { packets: { p: { at: 'net' } } },
  },
  {
    id: 'unwrap',
    title: 'Gateway B checks, then opens it',
    caption: 'The number tells it which key to use. If one bit was changed on the way, or the counter was seen before, the packet is dropped. Otherwise the outer headers have done their work and are removed.',
    focus: { actors: ['b'], packet: 'p' },
    set: { packets: { p: { name: 'Request', at: 'b', headers: there(false), outer: null } } },
  },
  {
    id: 'arrive',
    title: 'The server sees the real sender',
    caption: 'It receives exactly the packet that left the laptop. Note where the protection ended: at gateway B. Inside the office the packet travels as before, so TLS is still needed.',
    focus: { actors: ['server'], packet: 'p' },
    set: { packets: { p: { at: 'server' } } },
  },
];

const file = (data: number, sealed: boolean): Headers => inner(SERVER, LAPTOP, data, page, sealed);
const down = (at: string, headers: Headers, more: Partial<PacketState> = {}): Patch<SceneState> => ({ packets: { d: { name: 'Part of a file', at, headers, ...more } } });

const blackHole: Step[] = [
  {
    id: 'full-size',
    title: 'The answer is a large file',
    caption: 'The login worked and small pages load. Now the server sends a file in packets of 1,500 bytes, the usual maximum. They carry “don’t fragment”, as almost all TCP packets do.',
    focus: { actors: ['server'], packet: 'd' },
    set: down('server', file(1460, false)),
  },
  {
    id: 'too-big',
    title: 'With the wrapper it no longer fits',
    caption: 'Gateway B would need 1,556 bytes. The next link takes 1,500. The gateway may not cut the packet into pieces, so it has to drop it.',
    focus: { actors: ['b'], packet: 'd' },
    set: { packets: { d: { at: 'b', status: 'dropped', headers: file(1460, true), outer: esp(GATE_B, GATE_A, '0x1002', 1500) } } },
  },
  {
    id: 'message',
    title: 'It tells the server the right size',
    caption: 'An ICMP message goes back: “fragmentation needed, 1,446 bytes fit”. Normally the server now sends smaller packets, and nobody notices anything. This is path MTU discovery.',
    focus: { actors: ['b'], packet: 'i' },
    set: {
      packets: {
        d: null,
        i: {
          name: 'ICMP message',
          at: 'b',
          headers: { l3: sized(header('ICMP in IPv4', 'ICMP', { Source: GATE_B, Destination: SERVER, Type: '3, code 4 (fragmentation needed)', 'Largest size': '1446' }), 56, 'use 1446') },
        },
      },
    },
  },
  {
    id: 'blocked',
    title: 'But a firewall blocks all ICMP',
    caption: 'Somebody thought that ICMP is only for ping. The message is dropped in front of the server, which never hears that its packets are too large.',
    focus: { actors: ['server'], packet: 'i' },
    set: { packets: { i: { at: 'server', status: 'dropped' } } },
  },
  {
    id: 'hang',
    title: 'So it sends the same packet again',
    caption: 'And again. The connection is open, small answers arrive, and the download stands at 0 bytes. It needs both faults: packets that may not be cut, and a message that does not arrive.',
    focus: { actors: ['b'], packet: 'd' },
    set: { packets: { i: null, d: { name: 'Part of a file, again', at: 'b', status: 'dropped', headers: file(1460, true), outer: esp(GATE_B, GATE_A, '0x1002', 1500) } } },
  },
  {
    id: 'fix',
    title: 'Allow the message, and send less',
    caption: 'Let ICMP type 3 code 4 through. As a second protection, gateways lower the segment size that both sides agree on in the handshake (“MSS clamping”). With 1,406 bytes of data everything fits.',
    focus: { actors: ['b'], packet: 'e' },
    set: { packets: { d: null, e: { name: 'Smaller part of the file', at: 'b', headers: file(1406, true), outer: esp(GATE_B, GATE_A, '0x1002', 1446) } } },
  },
  {
    id: 'confirm',
    title: 'Find the largest packet that gets through',
    caption: '`ping -M do -s 1472 10.2.0.30` sends 1,500 bytes that may not be cut. “Frag needed (mtu = 1446)” means that the message arrives. Silence means a black hole: go down until it answers. Here that is `-s 1418`.',
    focus: { actors: ['laptop'] },
  },
];

const HOME = '192.168.1.20';
const HOTEL = '203.0.113.5';
const VPN_IP = '10.9.0.5';

const userInner = (sealed: boolean): Headers => ({
  l3: { ...sized(ipv4(VPN_IP, SERVER), 20, `to ${SERVER}`), sealed },
  l4: { ...sized(header('TCP', 'TCP', { 'Source port': '51000', 'Destination port': '443' }), 20, 'to port 443'), sealed },
  l7: { ...sized(request, 400, 'request'), sealed },
});
const tlsOuter = (from: string, port: string): Headers => ({
  l3: sized(ipv4(from, GATE_B, { Protocol: '6 (TCP)' }), 20, `to ${GATE_B}`),
  l4: sized(header('TCP', 'TCP', { 'Source port': port, 'Destination port': '443' }), 20, 'to port 443'),
  tls: sized(header('TLS record', 'TLS', { Version: 'TLS 1.3', Type: 'Application data', Content: 'encrypted' }), 22, 'TLS 1.3'),
});

const tlsVpn: Step[] = [
  {
    id: 'virtual',
    title: 'A program on the laptop is the other end',
    caption: 'An employee works from a hotel. The VPN client has logged in and added a virtual network interface with the address 10.9.0.5. Traffic for the company is sent to it.',
    focus: { actors: ['laptop'], packet: 'p' },
    set: { packets: { p: { name: 'Request', at: 'laptop', headers: userInner(false) } } },
  },
  {
    id: 'wrap',
    title: 'The packet goes into a TLS connection',
    caption: 'The client writes the whole packet into its TLS connection to the gateway. To everybody else this is a connection to port 443, like any website. The idea is the same as before, only the wrapper is different.',
    focus: { actors: ['laptop'], packet: 'p' },
    set: { packets: { p: { name: 'Request in the tunnel', headers: userInner(true), outer: tlsOuter(HOME, '52000') } } },
  },
  {
    id: 'nat',
    title: 'The hotel’s router lets it pass',
    caption: 'NAT rewrites the outer address and port, as for every connection. Hotels often block IPsec’s ports, UDP 500 and 4500. Port 443 is almost always open. This is the main reason to choose TLS.',
    focus: { actors: ['nat'], packet: 'p' },
    set: { packets: { p: { at: 'nat', outer: tlsOuter(HOTEL, '40001') } } },
  },
  {
    id: 'internet',
    title: 'What the internet sees',
    caption: 'A TLS connection between the hotel and the VPN gateway. One weak point: TCP inside TCP. If one outer packet is lost, everything in the tunnel waits. Many products therefore prefer DTLS, which is TLS over UDP.',
    focus: { actors: ['net'], packet: 'p' },
    set: { packets: { p: { at: 'net' } } },
  },
  {
    id: 'unwrap',
    title: 'The gateway knows the person',
    caption: 'It takes the packet out and can apply rules for this user, because the login was for a person and not for an office. Then it sends the packet into the company network.',
    focus: { actors: ['b'], packet: 'p' },
    set: { packets: { p: { name: 'Request', at: 'b', headers: userInner(false), outer: null } } },
  },
  {
    id: 'arrive',
    title: 'The server sees a VPN address',
    caption: 'For the server, the laptop is a host in 10.9.0.0/24. In many companies it can now reach every other server as well. The Zero Trust lesson is about that problem.',
    focus: { actors: ['server'], packet: 'p' },
    set: { packets: { p: { at: 'server' } } },
  },
];

export const A20: Scene = {
  id: 'A20',
  title: 'VPN tunnels',
  question: 'What does a VPN wrap?',
  views: [
    {
      id: 'ipsec',
      label: 'Two offices, IPsec',
      stage: {
        kind: 'wrap',
        mtu: 1500,
        stops: [
          { id: 'laptop', name: 'Laptop', detail: LAPTOP, icon: 'laptop' },
          { id: 'a', name: 'Gateway A', detail: GATE_A, icon: 'router' },
          { id: 'net', name: 'Internet', detail: 'other people’s routers', icon: 'internet' },
          { id: 'b', name: 'Gateway B', detail: GATE_B, icon: 'router' },
          { id: 'server', name: 'Server', detail: SERVER, icon: 'server' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: ipsec },
        { id: 'black-hole', label: 'Large packets vanish', steps: blackHole },
      ],
    },
    {
      id: 'tls',
      label: 'One person, TLS',
      stage: {
        kind: 'wrap',
        mtu: 1500,
        stops: [
          { id: 'laptop', name: 'Laptop', detail: HOME, icon: 'laptop' },
          { id: 'nat', name: 'Hotel router', detail: HOTEL, icon: 'router' },
          { id: 'net', name: 'Internet', detail: 'other people’s routers', icon: 'internet' },
          { id: 'b', name: 'VPN gateway', detail: GATE_B, icon: 'router' },
          { id: 'server', name: 'Server', detail: SERVER, icon: 'server' },
        ],
      },
      tracks: [{ id: 'works', label: 'All working', steps: tlsVpn }],
    },
  ],
};
