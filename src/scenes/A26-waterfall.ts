import type { Scene, Step, TimerState } from '../engine/types';

/*
  A26: where did the time go?

  All numbers were measured with curl 8.14 in a test network on Linux and rounded to
  whole milliseconds. One round trip took 12 ms, and 150 ms in the case "Far away". The
  page has 48,000 bytes. See docs/FACT_CHECKS.md.
*/

type Id = 'dns' | 'tcp' | 'tls' | 'server' | 'download';
const at = (timers: Partial<Record<Id, TimerState>>): NonNullable<Step['set']> => ({ timers });

const works: Step[] = [
  {
    id: 'start',
    title: 'One request, five times',
    caption: '`curl -w` can print how far a request had come at five moments. All five count from the start, not from the step before. The length of a step is therefore the difference between two numbers.',
  },
  {
    id: 'dns',
    title: 'DNS: 13 ms',
    caption: 'First the name has to become an address. The outlined part of the bar is one round trip through the network, 12 ms here. The solid part is everything else.',
    focus: { actors: ['dns'] },
    set: at({ dns: { at: 13, trip: 12 } }),
  },
  {
    id: 'tcp',
    title: 'TCP: 12 ms, your yardstick',
    caption: 'The TCP handshake is one round trip, and no program has to think about it. So `time_connect` minus `time_namelookup` tells you how far away the server is. Keep this number in mind.',
    focus: { actors: ['tcp'] },
    set: at({ tcp: { at: 25, trip: 12 } }),
  },
  {
    id: 'tls',
    title: 'TLS: 15 ms',
    caption: 'TLS 1.3 needs one more round trip. The other 3 ms are work with keys and certificates on both sides.',
    focus: { actors: ['tls'] },
    set: at({ tls: { at: 40, trip: 12 } }),
  },
  {
    id: 'server',
    title: 'Server: 58 ms',
    caption: 'The request travels out, and the first byte travels back. That is one round trip again. The other 46 ms are the time the application needed. Nothing else in the list shows the application so clearly.',
    focus: { actors: ['server'] },
    set: at({ server: { at: 98, trip: 12 } }),
  },
  {
    id: 'download',
    title: 'Download: 26 ms',
    caption: 'The rest of the 48 KB arrives. A new connection may send only a little before it has to wait for an answer, so this took about two more round trips.',
    focus: { actors: ['download'] },
    set: at({ download: { at: 124 } }),
  },
  {
    id: 'read',
    title: 'Look for the longest bar first',
    caption: '124 ms in all, and the longest step is the server. But a second request on the same connection would skip the first three steps and save 40 ms. Now choose a case above and find its longest bar.',
    focus: { actors: ['server'] },
  },
];

const slowDns: Step[] = [
  {
    id: 'symptom',
    title: 'Sometimes the page hangs for five seconds',
    caption: 'Then it appears at once, and the next page is fast again. The log of the server shows nothing unusual. So we measure one of the slow requests.',
  },
  {
    id: 'dns',
    title: 'DNS: 5,022 ms',
    caption: 'The question to the DNS server was lost on the way. This Linux machine waited five seconds, which is its default, and asked again. The second try was answered at once.',
    focus: { actors: ['dns'] },
    set: at({ dns: { at: 5022, trip: 12, tone: 'bad' } }),
  },
  {
    id: 'rest',
    title: 'Everything after it is fast',
    caption: 'The other four steps took as long as always. On this scale they are only thin lines. The server did nothing wrong, and it has no way of seeing this delay.',
    focus: { actors: ['tcp', 'tls', 'server', 'download'] },
    set: at({ tcp: { at: 5035, trip: 12 }, tls: { at: 5049, trip: 12 }, server: { at: 5111, trip: 12 }, download: { at: 5139 } }),
  },
  {
    id: 'confirm',
    title: 'Prove it',
    caption: '`time getent hosts www.example.com` takes the same five seconds, without any web server. `sudo tcpdump -ni any port 53` shows the same question twice, five seconds apart.',
    focus: { actors: ['dns'] },
  },
];

const slowApp: Step[] = [
  {
    id: 'symptom',
    title: 'A report takes two seconds',
    caption: 'The people who run the application blame the network. The people who run the network blame the application. One command can settle it.',
  },
  {
    id: 'network',
    title: 'DNS, TCP and TLS: 43 ms together',
    caption: 'The first three steps are quick. That rules out the resolver, the distance and the certificate. The TCP step says that one round trip takes 13 ms.',
    focus: { actors: ['dns', 'tcp', 'tls'] },
    set: at({ dns: { at: 13, trip: 12 }, tcp: { at: 26, trip: 13 }, tls: { at: 43, trip: 13 } }),
  },
  {
    id: 'server',
    title: 'Server: 1,914 ms',
    caption: 'Then nothing comes for almost two seconds. The network needs 13 ms of it to carry the request there and the answer back. In all the rest, the application was working or waiting for something itself.',
    focus: { actors: ['server'] },
    set: at({ server: { at: 1957, trip: 13, tone: 'bad' } }),
  },
  {
    id: 'confirm',
    title: 'Prove it on the server itself',
    caption: 'Run the same `curl -w` on the server against the port of the application, with no network in between. If it takes as long there, leave the network alone. Look at the slow queries and calls of the application.',
    focus: { actors: ['server'] },
    set: at({ download: { at: 1982 } }),
  },
];

const far: Step[] = [
  {
    id: 'symptom',
    title: 'The same page, from another continent',
    caption: 'Nobody changed the server or the application. Only the distance is new: one round trip now takes 150 ms and not 12.',
  },
  {
    id: 'handshakes',
    title: 'DNS, TCP and TLS: 455 ms',
    caption: 'Three steps, three round trips. The bars are nearly all outline. This is time on the road, not work. (In our test, the DNS server was far away too.)',
    focus: { actors: ['dns', 'tcp', 'tls'] },
    set: at({ dns: { at: 152, trip: 150 }, tcp: { at: 303, trip: 150 }, tls: { at: 455, trip: 150 } }),
  },
  {
    id: 'answer',
    title: 'Server 197 ms, download 302 ms',
    caption: 'The application needs its 46 ms, as before. The download takes two more round trips, as before. Only each trip is longer.',
    focus: { actors: ['server', 'download'] },
    set: at({ server: { at: 652, trip: 150 }, download: { at: 954 } }),
  },
  {
    id: 'confirm',
    title: 'When every step grows, it is the distance',
    caption: '`time_connect` minus `time_namelookup` is 151 ms, and `ping` shows the same. More bandwidth will not help. Keep connections open, and answer from a place near the user, for example with a CDN.',
    focus: { actors: ['tcp'] },
  },
];

export const A26: Scene = {
  id: 'A26',
  title: 'Where did the time go?',
  question: 'Which part of a slow request is slow?',
  views: [
    {
      id: 'request',
      label: 'One request',
      stage: {
        kind: 'waterfall',
        phases: [
          { id: 'dns', name: 'DNS', timer: 'time_namelookup', layer: 'l7' },
          { id: 'tcp', name: 'TCP', timer: 'time_connect', layer: 'l4' },
          { id: 'tls', name: 'TLS', timer: 'time_appconnect', layer: 'tls' },
          { id: 'server', name: 'Server', timer: 'time_starttransfer', layer: 'l7' },
          { id: 'download', name: 'Download', timer: 'time_total', layer: 'l7' },
        ],
      },
      tracks: [
        { id: 'works', label: 'Normal', steps: works },
        { id: 'slow-dns', label: 'Slow DNS', steps: slowDns },
        { id: 'slow-app', label: 'Slow app', steps: slowApp },
        { id: 'far', label: 'Far away', steps: far },
      ],
    },
  ],
};
