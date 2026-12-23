import type { ActorState, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header } from './shared';

/*
  A11: why does my browser trust this certificate?

  The checks follow RFC 5280 (path and dates) and RFC 9525 (names). The chain, the dates
  and the error texts match the lab in labs/openssl, run on 2026-12-23.
*/

const NAME = 'www.example.com';
const UNTIL = '22 Jan 2027';

const certificate = (subject: string, fields: Record<string, string>, from: string, at: string, status?: 'dropped'): PacketState => ({
  name: `Certificate of ${subject}`,
  tag: 'SIG',
  layer: 'tls',
  from,
  at,
  headers: { tls: header('Certificate', 'CERT', { Subject: subject, ...fields }) },
  ...(status ? { status } : {}),
});

const LEAF = { Names: `${NAME}, example.com`, 'Valid until': UNTIL, Issuer: 'Example Intermediate CA', 'May sign others': 'no' };
const INTER = { 'Valid until': '21 Jun 2027', Issuer: 'Example Root CA', 'May sign others': 'yes, but no further CAs' };

const leaf = (status?: 'dropped'): PacketState => certificate(NAME, LEAF, 'leaf', 'inter-in', status);
const inter = (): PacketState => certificate('Example Intermediate CA', INTER, 'inter-out', 'root');

type Check = 'signatures' | 'root' | 'dates' | 'name';
const LABEL: Record<Check, string> = { signatures: 'Signatures', root: 'Root', dates: 'Dates', name: 'Name' };

/** Lines on the browser's list. `true` is a pass and a text is the reason for a failure. */
const checks = (list: Partial<Record<Check, [seen: string, pass: boolean]>>): Patch<SceneState> => ({
  tables: {
    checks: {
      rows: Object.fromEntries(
        Object.entries(list).map(([id, [seen, pass]]): [string, TableRow] => [id, { cells: [LABEL[id as Check], seen, pass ? 'OK' : 'Fails'], tone: pass ? 'hit' : 'bad' }]),
      ),
    },
  },
});

const notes = (actors: Record<string, Patch<ActorState>>): Patch<SceneState> => ({ actors });

const START = notes({
  leaf: { note: 'Signed by the intermediate' },
  inter: { note: 'Signed by the root' },
  root: { note: 'Came with the device' },
  browser: { note: `You typed ${NAME}` },
});

const CHAIN: Step = {
  id: 'chain',
  title: 'The signatures lead to a known root',
  caption: 'Signatures and root are fine, as in the working case. A browser still refuses the certificate if one other thing is wrong.',
  focus: { actors: ['leaf', 'inter', 'root'], packet: 'i' },
  set: { ...START, packets: { i: inter() }, ...checks({ signatures: ['2 of 2 are valid', true], root: ['in the trust store', true] }) },
};

const works: Step[] = [
  {
    id: 'sent',
    title: 'The server sends two certificates',
    caption: 'The first is its own. The second belongs to the authority that signed it. The root is not sent: a root that a stranger hands you would prove nothing.',
    focus: { actors: ['leaf', 'inter'] },
    set: START,
  },
  {
    id: 'issuer',
    title: 'Who signed the first one?',
    caption: 'The certificate names its issuer, and the server sent that certificate too. The browser takes the public key from it and checks the signature. One changed letter would make the check fail.',
    focus: { actors: ['leaf', 'inter'], packet: 'l' },
    set: { packets: { l: leaf() }, ...checks({ signatures: ['1 of 2 is valid', true] }) },
  },
  {
    id: 'root',
    title: 'Who signed that one?',
    caption: 'The issuer is a root, and the browser already has it. Roots come with the operating system or the browser. They sign themselves, so the signature proves nothing. Being on the list does.',
    focus: { actors: ['inter', 'root'], packet: 'i' },
    set: { packets: { l: null, i: inter() }, ...checks({ signatures: ['2 of 2 are valid', true], root: ['in the trust store', true] }) },
  },
  {
    id: 'dates',
    title: 'Is it valid today?',
    caption: 'Every certificate in the chain has a first and a last day. Short lives limit the damage of a stolen key, because revoking a certificate works poorly in practice.',
    focus: { actors: ['browser', 'leaf'] },
    set: { packets: { i: null }, ...checks({ dates: [`until ${UNTIL}`, true] }) },
  },
  {
    id: 'name',
    title: 'Is it for the name in the address bar?',
    caption: 'The browser compares the name with the list in the certificate, called subject alternative names (SAN). It ignores the older common name field.',
    focus: { actors: ['browser', 'leaf'] },
    set: checks({ name: ['listed in the SAN', true] }),
  },
  {
    id: 'trusted',
    title: 'Every check passes',
    caption: 'You now know the name of the server. You do not know that its owner is honest: a phishing site can have a perfect certificate for its own name. The server must also prove that it holds the private key, as A12 shows.',
    focus: { actors: ['browser'] },
    set: notes({ browser: { note: 'Certificate accepted', tone: 'ok' } }),
  },
];

const missing: Step[] = [
  {
    id: 'sent',
    title: 'The server sends only its own certificate',
    caption: 'Someone installed the certificate file but not the chain file. This is one of the most common mistakes with certificates.',
    focus: { actors: ['leaf', 'inter'] },
    set: { ...START, ...notes({ leaf: { note: 'Signed by the intermediate' }, inter: { note: 'Not sent', tone: 'bad' }, root: { note: 'Came with the device' }, browser: { note: `You typed ${NAME}` } }), links: { a: { blocked: true }, b: { blocked: true } } },
  },
  {
    id: 'gap',
    title: 'The issuer is unknown',
    caption: 'The browser reads "signed by Example Intermediate CA" and has no such certificate. It cannot check the signature, so it cannot reach the root. Nothing is wrong with the certificate itself.',
    focus: { actors: ['leaf', 'browser'], packet: 'l' },
    set: { packets: { l: leaf('dropped') }, ...checks({ signatures: ['issuer not found', false] }) },
  },
  {
    id: 'works-here',
    title: 'Why it may still work on your machine',
    caption: 'Some browsers know common intermediates or fetch a missing one. `curl` and most programs do not. The result is the classic report: "it works in the browser, but not from our server".',
    focus: { actors: ['browser'] },
    set: { packets: { l: null }, ...notes({ browser: { note: 'curl: unable to get local issuer', tone: 'bad' } }) },
  },
  {
    id: 'confirm',
    title: 'Count the certificates that are sent',
    caption: 'Run `openssl s_client -connect www.example.com:443 -servername www.example.com`. Under "Certificate chain" you should see entries 0 and 1. If there is only 0, configure the full chain file.',
    focus: { actors: ['leaf', 'inter'] },
  },
];

const expired: Step[] = [
  CHAIN,
  {
    id: 'too-late',
    title: 'Today is one day too late',
    caption: `The certificate was valid until ${UNTIL}. Nothing about it has changed, but the browser now refuses it. The same error appears when the clock of the client is wrong.`,
    focus: { actors: ['leaf', 'browser'] },
    set: { packets: { i: null }, ...checks({ dates: [`ended ${UNTIL}`, false] }), ...notes({ browser: { note: 'Today is 23 Jan 2027', tone: 'bad' } }) },
  },
  {
    id: 'why',
    title: 'Renewal is a job for a machine',
    caption: 'Either nobody renewed it, or the new file is on disk but the server still uses the old one in memory. Lifetimes are getting shorter, so renewal and reload have to be automatic.',
    focus: { actors: ['leaf'] },
  },
  {
    id: 'confirm',
    title: 'Ask the running server, not the file',
    caption: 'Run `openssl s_client -connect www.example.com:443 -servername www.example.com </dev/null | openssl x509 -noout -dates`. If the file on disk has a later date, reload the server.',
    focus: { actors: ['leaf'] },
  },
];

const wrong: Step[] = [
  { ...CHAIN, set: { ...CHAIN.set, ...notes({ leaf: { note: 'Signed by the intermediate' }, inter: { note: 'Signed by the root' }, root: { note: 'Came with the device' }, browser: { note: 'You typed shop.example.com' } }) } },
  {
    id: 'no-match',
    title: 'The name is not on the list',
    caption: 'You asked for `shop.example.com`. The certificate lists `www.example.com` and `example.com`. It is a genuine certificate for another name, and that is exactly what an attacker could show you.',
    focus: { actors: ['leaf', 'browser'] },
    set: { packets: { i: null }, ...checks({ dates: [`until ${UNTIL}`, true], name: ['not in the SAN', false] }), ...notes({ browser: { note: 'Name does not match', tone: 'bad' } }) },
  },
  {
    id: 'why',
    title: 'Three usual reasons',
    caption: 'The name was never added to the certificate. Or the server has several certificates and chose the wrong one. Or DNS points to the wrong server. A wildcard `*.example.com` covers one level only, so not `a.b.example.com`.',
    focus: { actors: ['leaf'] },
  },
  {
    id: 'confirm',
    title: 'Read the list of names',
    caption: 'Run `openssl s_client -connect shop.example.com:443 -servername shop.example.com </dev/null | openssl x509 -noout -ext subjectAltName` and look for the name that you typed.',
    focus: { actors: ['leaf'] },
  },
];

const self: Step[] = [
  {
    id: 'sent',
    title: 'The certificate is signed by itself',
    caption: 'Anyone can make one in a second, for any name. Here the subject and the issuer are the same, and no authority was asked.',
    focus: { actors: ['leaf'] },
    set: { ...notes({ leaf: { note: 'Signed by itself', tone: 'bad' }, inter: { note: 'Not involved' }, root: { note: 'Did not sign it' }, browser: { note: `You typed ${NAME}` } }), links: { a: { blocked: true }, b: { blocked: true } } },
  },
  {
    id: 'no-root',
    title: 'The signature is valid, and worthless',
    caption: 'It proves only that whoever made the certificate also has its key. An attacker in the middle could show you one that looks just the same. The connection would be encrypted, but to whom?',
    focus: { actors: ['leaf', 'browser'] },
    set: { ...checks({ signatures: ['signed by itself', true], root: ['not in the store', false] }), ...notes({ browser: { note: 'Self-signed certificate', tone: 'bad' } }) },
  },
  {
    id: 'instead',
    title: 'Do not teach people to click through',
    caption: 'For a public site, use a public CA: it can be free. For internal names, run a private CA and install its root on your own machines. Then a warning means something again.',
    focus: { actors: ['root', 'browser'] },
  },
  {
    id: 'confirm',
    title: 'Compare the subject and the issuer',
    caption: 'Run `openssl x509 -in server.crt -noout -subject -issuer`. If both lines are the same, the certificate is self-signed. The lab for this lesson builds a private CA to replace it.',
    focus: { actors: ['leaf'] },
  },
];

export const A11: Scene = {
  id: 'A11',
  title: 'The certificate chain',
  question: 'Why does my browser trust this certificate?',
  views: [
    {
      id: 'chain',
      label: 'The chain',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 368 }, { w: 358, h: 602 }),
        groups: [
          { id: 'sent', name: 'Sent by the server', box: both({ x: 0, y: 0, w: 632, h: 158 }, { x: 0, y: 0, w: 358, h: 238 }) },
          { id: 'store', name: 'Trust store on your device', box: both({ x: 726, y: 0, w: 274, h: 158 }, { x: 0, y: 250, w: 358, h: 122 }) },
        ],
        actors: [
          { id: 'leaf', name: NAME, icon: 'nameserver', role: 'certificate of the server', box: both({ x: 14, y: 36, w: 248, h: 108 }, { x: 10, y: 32, w: 338, h: 76 }) },
          { id: 'inter', name: 'Example Intermediate CA', icon: 'nameserver', role: 'certificate of an authority', box: both({ x: 356, y: 36, w: 262, h: 108 }, { x: 10, y: 152, w: 338, h: 76 }) },
          { id: 'root', name: 'Example Root CA', icon: 'nameserver', role: 'certificate of a root', box: both({ x: 740, y: 36, w: 246, h: 108 }, { x: 10, y: 284, w: 338, h: 76 }) },
          { id: 'browser', name: 'Browser', icon: 'browser', role: 'or any other client', box: both({ x: 0, y: 178, w: 1000, h: 190 }, { x: 0, y: 384, w: 358, h: 218 }) },
        ],
        places: {
          leaf: both({ x: 262, y: 90 }, { x: 290, y: 108 }),
          'inter-in': both({ x: 356, y: 90 }, { x: 290, y: 152 }),
          'inter-out': both({ x: 618, y: 90 }, { x: 290, y: 228 }),
          root: both({ x: 740, y: 90 }, { x: 290, y: 284 }),
        },
        links: [
          { id: 'a', from: 'leaf', to: 'inter-in' },
          { id: 'b', from: 'inter-out', to: 'root' },
        ],
        tables: [
          {
            id: 'checks',
            title: 'Checks so far',
            columns: ['Check', 'What the browser finds', 'Result'],
            widths: both([0.24, 0.56, 0.2], [0.26, 0.54, 0.2]),
            box: both({ x: 330, y: 194, w: 654, h: 156 }, { x: 10, y: 438, w: 338, h: 134 }),
            capacity: 4,
            empty: 'Nothing checked yet',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'missing-intermediate', label: 'Missing intermediate', steps: missing },
        { id: 'expired', label: 'Expired', steps: expired },
        { id: 'wrong-name', label: 'Wrong name', steps: wrong },
        { id: 'self-signed', label: 'Self-signed', steps: self },
      ],
    },
  ],
};
