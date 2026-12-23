import type { HeaderState, Headers, MarkState, MessageState, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header, ipv4 } from './shared';

/*
  A6: how does TCP open and close?

  States and sequence numbers follow RFC 9293. The order of segments, the refused and
  the unanswered case were compared with captures from a private lab on 2026-12-23. So
  was the waiting list: with SYN cookies off, a full list made a real client time out.
  With cookies on, the same client connected at once.
*/

const C = '192.168.1.20';
const S = '203.0.113.10';
const PORT = '51514';

const tcp = (from: 'client' | 'server', flags: string, seq: number, ack: number | null, more: Record<string, string> = {}): Headers => {
  const out = from === 'client';
  const l4: HeaderState = header('TCP', 'TCP', {
    'Source port': out ? PORT : '443',
    'Destination port': out ? '443' : PORT,
    Flags: flags,
    Sequence: String(seq),
    Acknowledges: ack === null ? 'not used yet' : `${ack} (next byte wanted)`,
    ...more,
  });
  return { l4, l3: out ? ipv4(C, S, { Protocol: '6 (TCP)' }) : ipv4(S, C, { Protocol: '6 (TCP)' }) };
};

const say = (from: 'client' | 'server', at: number, label: string, headers: Headers, more: Partial<MessageState> = {}): MessageState => ({
  from,
  to: from === 'client' ? 'server' : 'client',
  at,
  takes: 1.3,
  label,
  layer: 'l4',
  headers,
  ...more,
});

const state = (lane: 'client' | 'server', at: number, text: string): MarkState => ({ lane, at, text, state: true });

const SYN = tcp('client', 'SYN', 1000, null, { Options: 'MSS 1460, window scale, SACK' });

const START: Patch<SceneState> = { marks: { c0: state('client', 0.6, 'CLOSED'), s0: state('server', 0.6, 'LISTEN') } };

const works: Step[] = [
  {
    id: 'listen',
    title: 'A server listens, a client is about to call',
    caption: 'TCP keeps a state for each connection, on both machines. The packets only announce changes. Watch the state names on the outside.',
    focus: { actors: ['client', 'server'] },
    set: START,
  },
  {
    id: 'syn',
    title: 'SYN: let us talk, I start at 1000',
    caption: 'The client picks a starting number for its bytes. Real ones are hard to guess, so that a stranger cannot slip data into the connection. We use 1000 to keep the sums easy.',
    focus: { actors: ['client'], packet: 'syn' },
    set: { messages: { syn: say('client', 1.6, 'SYN, seq 1000', SYN) }, marks: { c1: state('client', 1.6, 'SYN-SENT') } },
  },
  {
    id: 'syn-ack',
    title: 'SYN-ACK: agreed, and I start at 5000',
    caption: 'The server confirms with 1001, meaning "I have 1000, send 1001 next". It also starts its own numbering. Each direction has its own count.',
    focus: { actors: ['server'], packet: 'synack' },
    set: {
      messages: { synack: say('server', 3.5, 'SYN-ACK, seq 5000, ack 1001', tcp('server', 'SYN, ACK', 5000, 1001, { Options: 'MSS 1460, window scale, SACK' })) },
      marks: { s1: state('server', 2.9, 'SYN-RECEIVED') },
    },
  },
  {
    id: 'ack',
    title: 'ACK: the connection is open',
    caption: 'The client confirms the server’s number. After this third message both sides know that the other can hear them. Options such as the segment size were settled in the first two.',
    focus: { actors: ['client', 'server'], packet: 'ack' },
    set: {
      messages: { ack: say('client', 5.4, 'ACK, ack 5001', tcp('client', 'ACK', 1001, 5001)) },
      marks: { c2: state('client', 4.8, 'ESTABLISHED'), s2: state('server', 6.7, 'ESTABLISHED') },
    },
  },
  {
    id: 'data',
    title: '100 bytes, confirmed by number',
    caption: 'The data covers bytes 1001 to 1100, so the server answers with 1101. If that answer does not come, the client sends the same bytes again. That is all "reliable" means.',
    focus: { actors: ['client', 'server'], packet: 'data' },
    set: {
      messages: {
        data: say('client', 7.6, '100 bytes, seq 1001', tcp('client', 'PSH, ACK', 1001, 5001, { Data: '100 bytes' })),
        dack: say('server', 9.4, 'ACK, ack 1101', tcp('server', 'ACK', 5001, 1101)),
      },
    },
  },
  {
    id: 'fin',
    title: 'FIN: I have nothing more to send',
    caption: 'Each direction closes on its own. The client is done sending but can still receive. The server confirms, and its application is told that the input has ended.',
    focus: { actors: ['client', 'server'], packet: 'fin' },
    set: {
      messages: {
        fin: say('client', 11.6, 'FIN, seq 1101', tcp('client', 'FIN, ACK', 1101, 5001)),
        fack: say('server', 13.4, 'ACK, ack 1102', tcp('server', 'ACK', 5001, 1102)),
      },
      marks: { c3: state('client', 11.6, 'FIN-WAIT-1'), s3: state('server', 12.9, 'CLOSE-WAIT'), c4: state('client', 14.7, 'FIN-WAIT-2') },
    },
  },
  {
    id: 'fin-back',
    title: 'The server closes its side',
    caption: 'This happens only when the server’s program calls close. If the program forgets, the connection stays in CLOSE-WAIT for as long as the program runs.',
    focus: { actors: ['server'], packet: 'fin2' },
    set: {
      messages: {
        fin2: say('server', 15.6, 'FIN, seq 5001', tcp('server', 'FIN, ACK', 5001, 1102)),
        fack2: say('client', 17.4, 'ACK, ack 5002', tcp('client', 'ACK', 1102, 5002)),
      },
      marks: { s4: state('server', 15.6, 'LAST-ACK'), c5: state('client', 16.9, 'TIME-WAIT'), s5: state('server', 18.7, 'CLOSED') },
    },
  },
  {
    id: 'time-wait',
    title: 'The side that closed first waits',
    caption: 'If the last ACK got lost, the server would send its FIN again, and someone has to answer. Waiting also keeps late packets away from a new connection. On Linux it takes 60 seconds.',
    focus: { actors: ['client'], packet: 'fack2' },
    set: { clock: 60, marks: { c6: state('client', 19.6, 'CLOSED') } },
  },
];

const noAnswer: Step[] = [
  {
    id: 'syn',
    title: 'The client sends a SYN',
    caption: 'It enters SYN-SENT and starts a timer. The packet has to reach the server, and the answer has to come back. Either one can fail.',
    focus: { actors: ['client'], packet: 'syn' },
    set: {
      marks: { c0: state('client', 0.6, 'CLOSED'), s0: state('server', 0.6, 'LISTEN'), c1: state('client', 1.6, 'SYN-SENT') },
      messages: { syn: say('client', 1.6, 'SYN, seq 1000', SYN, { lost: true }) },
    },
  },
  {
    id: 'silence',
    title: 'Nothing comes back',
    caption: 'A firewall dropped the packet, or there is no route. Nobody tells the client. From its side, a silent firewall and an unplugged server look the same.',
    focus: { actors: ['client'], packet: 'syn' },
    set: { marks: { w: { lane: 'client', at: 3.6, text: 'Waits for an answer' } } },
  },
  {
    id: 'retry',
    title: 'It tries again, and again',
    caption: 'The same SYN with the same number. The first retry comes after one second. The wait then grows. Recent Linux versions first retry a few times at one second each.',
    focus: { actors: ['client'], packet: 'syn3' },
    set: {
      messages: {
        syn2: say('client', 4.8, 'SYN, seq 1000', SYN, { lost: true }),
        syn3: say('client', 6.4, 'SYN, seq 1000', SYN, { lost: true }),
        syn4: say('client', 8, 'SYN, seq 1000', SYN, { lost: true }),
      },
    },
  },
  {
    id: 'timeout',
    title: 'The result is a timeout',
    caption: 'Left alone, Linux gives up after about two minutes. Most programs set a shorter limit. The slow failure is the clue: nothing answered at all.',
    focus: { actors: ['client'] },
    set: { marks: { c6: state('client', 10.6, 'CLOSED'), end: { lane: 'client', at: 10.6, text: 'Connection timed out', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Find out where it stops',
    caption: 'Run `sudo tcpdump -ni any tcp port 443` on the server while the client tries. No SYN means it is lost on the way there. A SYN with an answer means that the way back is broken.',
    focus: { actors: ['client', 'server'] },
  },
];

const refused: Step[] = [
  {
    id: 'closed-port',
    title: 'The machine is up, the port is closed',
    caption: 'No program listens on this port. The program crashed, never started, or listens on another port or only on `127.0.0.1`.',
    focus: { actors: ['server'] },
    set: { marks: { c0: state('client', 0.6, 'CLOSED'), s0: state('server', 0.6, 'CLOSED') } },
  },
  {
    id: 'syn',
    title: 'The client asks',
    caption: 'The SYN arrives without trouble. The network, the routes and the firewalls in between are all fine.',
    focus: { actors: ['client'], packet: 'syn' },
    set: { messages: { syn: say('client', 1.6, 'SYN, seq 1000', SYN) }, marks: { c1: state('client', 1.6, 'SYN-SENT') } },
  },
  {
    id: 'rst',
    title: 'The server says no at once',
    caption: 'It answers with RST, reset. This is a real reply from the machine, or from a firewall that was told to reject. It costs one round trip, not two minutes.',
    focus: { actors: ['server', 'client'], packet: 'rst' },
    set: {
      messages: { rst: say('server', 3.5, 'RST, ack 1001', tcp('server', 'RST, ACK', 0, 1001)) },
      marks: { c6: state('client', 4.8, 'CLOSED'), end: { lane: 'client', at: 6, text: 'Connection refused', tone: 'bad' } },
    },
  },
  {
    id: 'confirm',
    title: 'Look at the listeners, not the network',
    caption: 'On the server, `ss -ltn` lists every listening port and its address. If the port is missing, start the program. If it says `127.0.0.1:443`, it accepts only local connections.',
    focus: { actors: ['server'] },
  },
];

/* ------------------------------------------------------ view 2: the waiting list */

const packet = (name: string, tag: string, from: string, at: string, source: string, flags: string, status?: 'lost' | 'dropped' | 'forged', more: Record<string, string> = {}): PacketState => ({
  name,
  tag,
  layer: 'l4',
  from,
  at,
  headers: {
    l4: header('TCP', 'TCP', { Flags: flags, ...more }),
    l3: flags === 'SYN' || flags === 'ACK' ? ipv4(source, S) : ipv4(S, source),
  },
  ...(status ? { status } : {}),
});

const waiting = (rows: Record<string, Patch<TableRow> | null>): Patch<SceneState> => ({ tables: { half: { rows } } });
const REAL: TableRow = { cells: [C, 'SYN-RECEIVED'] };
const FORGED = ['198.51.100.7', '198.51.100.31', '198.51.100.88', '198.51.100.140'];
const full: Record<string, TableRow> = Object.fromEntries(FORGED.map((ip, i) => [`f${i}`, { cells: [ip, 'SYN-RECEIVED'], tone: 'bad' as const }]));

const normal: Step[] = [
  {
    id: 'arrives',
    title: 'A SYN takes a place in the waiting list',
    caption: 'After a SYN the server must remember the client’s number, address and options until the ACK arrives. It keeps them in a list of limited size. This one has four places.',
    focus: { actors: ['client', 'server'], packet: 'syn' },
    set: { packets: { syn: packet('SYN', 'SYN', 'client', 'in', C, 'SYN') }, ...waiting({ real: REAL }) },
  },
  {
    id: 'answers',
    title: 'The server answers and waits',
    caption: 'The place stays taken for one round trip. For normal clients that is a few milliseconds, so even a short list serves many people.',
    focus: { actors: ['server', 'client'], packet: 'sa' },
    set: { packets: { syn: null, sa: packet('SYN-ACK', 'S-A', 'in', 'client', C, 'SYN, ACK') } },
  },
  {
    id: 'completes',
    title: 'The ACK frees the place',
    caption: 'The connection is open and moves to the application. The list is empty again.',
    focus: { actors: ['client', 'server'], packet: 'ack' },
    set: { packets: { sa: null, ack: packet('ACK', 'ACK', 'client', 'in', C, 'ACK') }, actors: { server: { note: '1 connection open' }, client: { note: 'Connected' } }, ...waiting({ real: null }) },
  },
];

const flood: Step[] = [
  {
    id: 'forged',
    title: 'Someone sends SYNs with false addresses',
    caption: 'Each one looks like a new client and takes a place. The addresses are invented, so the sender never has to deal with an answer. It costs the attacker one small packet each.',
    focus: { actors: ['attacker', 'server'], packet: 'a' },
    set: {
      packets: { a: packet('Forged SYN', 'SYN', 'attacker', 'in2', FORGED[0] ?? '', 'SYN', 'forged') },
      actors: { attacker: { note: 'Many SYNs', tone: 'bad' } },
      ...waiting({ f0: { ...full['f0'] } }),
    },
  },
  {
    id: 'full',
    title: 'The list fills up',
    caption: 'The server sends SYN-ACKs to machines that never asked, and waits for ACKs that will not come. It repeats them several times before it gives up a place.',
    focus: { actors: ['server'], packet: 'a2' },
    set: {
      packets: { a: null, a2: packet('SYN-ACK to nowhere', 'S-A', 'in2', 'attacker', FORGED[3] ?? '', 'SYN, ACK', 'lost') },
      actors: { server: { note: 'Waiting list full', tone: 'bad' } },
      ...waiting(full),
    },
  },
  {
    id: 'locked-out',
    title: 'A real client finds no place',
    caption: 'Its SYN is dropped. The server has plenty of bandwidth, processor time and memory left. It is only out of places, and to the user it looks dead.',
    focus: { actors: ['client', 'server'], packet: 'syn' },
    set: { packets: { a2: null, syn: packet('SYN', 'SYN', 'client', 'in', C, 'SYN', 'dropped') }, actors: { client: { note: 'Timed out', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Count the half-open connections',
    caption: 'On the server, `ss -Htan state syn-recv | wc -l` gives the number. A large and lasting count, from addresses that never finish, is the sign of a SYN flood.',
    focus: { actors: ['server'] },
    set: { packets: { syn: null } },
  },
];

const cookies: Step[] = [
  {
    id: 'full',
    title: 'The same flood, the same full list',
    caption: 'This time SYN cookies are on, which is the default on Linux. When the list is full, the server stops storing new clients. It does not stop answering.',
    focus: { actors: ['attacker', 'server'], packet: 'a' },
    set: {
      packets: { a: packet('Forged SYN', 'SYN', 'attacker', 'in2', FORGED[3] ?? '', 'SYN', 'forged') },
      actors: { attacker: { note: 'Many SYNs', tone: 'bad' }, server: { note: 'List full: cookies on' } },
      ...waiting(full),
    },
  },
  {
    id: 'cookie',
    title: 'The server puts its notes in the answer',
    caption: 'A real client sends a SYN. The server works out its sequence number from the addresses, the ports and a secret. That number is the cookie. Then it forgets the client.',
    focus: { actors: ['server', 'client'], packet: 'sa' },
    set: { packets: { a: null, sa: packet('SYN-ACK with cookie', 'S-A', 'in', 'client', C, 'SYN, ACK', undefined, { Sequence: '2840115697 (the cookie)' }) }, actors: { client: { note: 'Got an answer' } } },
  },
  {
    id: 'returned',
    title: 'The client hands the cookie back',
    caption: 'Every TCP client confirms the number it got, plus one. The server repeats the calculation. If it fits, the client is real, and the connection opens. The list was never needed.',
    focus: { actors: ['client', 'server'], packet: 'ack' },
    set: {
      packets: { sa: null, ack: packet('ACK', 'ACK', 'client', 'in', C, 'ACK', undefined, { Acknowledges: '2840115698 (cookie + 1)' }) },
      actors: { client: { note: 'Connected' }, server: { note: 'Cookie is valid: open' } },
    },
  },
  {
    id: 'confirm',
    title: 'See whether cookies are in use',
    caption: '`nstat -az TcpExtSyncookiesSent` counts them. A rising number means the list overflows. Cookies save the list, not your bandwidth, so a very large flood still needs help upstream.',
    focus: { actors: ['server'] },
    set: { packets: { ack: null } },
  },
];

export const A6: Scene = {
  id: 'A6',
  title: 'TCP connections',
  question: 'How does TCP open and close?',
  views: [
    {
      id: 'connection',
      label: 'One connection',
      stage: {
        kind: 'sequence',
        states: true,
        rows: 20.5,
        lanes: [
          { id: 'client', name: 'Client', detail: C, icon: 'laptop' },
          { id: 'server', name: 'Server', detail: `${S}:443`, icon: 'server' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'no-answer', label: 'No answer', steps: noAnswer, rows: 11.6 },
        { id: 'refused', label: 'Refused', steps: refused, rows: 7 },
      ],
    },
    {
      id: 'waiting-list',
      label: 'The waiting list',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 360 }, { w: 358, h: 446 }),
        actors: [
          { id: 'client', name: 'Real client', icon: 'laptop', role: C, box: both({ x: 0, y: 10, w: 250, h: 130 }, { x: 0, y: 0, w: 170, h: 100 }) },
          { id: 'attacker', name: 'Attacker', icon: 'laptop', role: 'forged addresses', box: both({ x: 0, y: 220, w: 250, h: 130 }, { x: 188, y: 0, w: 170, h: 100 }) },
          { id: 'server', name: 'Server', icon: 'server', role: 'remembers half-open connections', box: both({ x: 520, y: 10, w: 480, h: 340 }, { x: 0, y: 190, w: 358, h: 256 }) },
        ],
        places: {
          client: both({ x: 250, y: 75 }, { x: 85, y: 105 }),
          attacker: both({ x: 250, y: 285 }, { x: 273, y: 105 }),
          in: both({ x: 520, y: 75 }, { x: 85, y: 185 }),
          in2: both({ x: 520, y: 285 }, { x: 273, y: 185 }),
        },
        links: [
          { id: 'c', from: 'client', to: 'in' },
          { id: 'a', from: 'attacker', to: 'in2' },
        ],
        tables: [
          {
            id: 'half',
            title: 'Waiting list',
            columns: ['Waiting for an ACK from', 'State'],
            widths: both([0.56, 0.44], [0.58, 0.42]),
            box: both({ x: 540, y: 92, w: 440, h: 160 }, { x: 12, y: 250, w: 334, h: 134 }),
            capacity: 4,
            empty: 'Nobody is waiting',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: normal },
        { id: 'syn-flood', label: 'SYN flood', steps: flood },
        { id: 'syn-cookies', label: 'SYN flood, with cookies', steps: cookies },
      ],
    },
  ],
};
