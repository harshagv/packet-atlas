import type { PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header } from './shared';

/*
  A22: how is a spoofed email caught?

  Checks follow RFC 7208 (SPF), RFC 6376 (DKIM) and RFC 9989 (DMARC, May 2026). What a
  receiver does with a failed message is its own decision; the policy is only a request.
*/

const OWN = '192.0.2.25';
const ATTACKER = '198.51.100.66';
const FORWARDER = '203.0.113.40';

interface Mail {
  envelope: string;
  from: string;
  signature: string;
  ip: string;
}

const mail = (name: string, start: string, at: string, m: Mail, status?: 'forged' | 'dropped'): PacketState => ({
  name,
  tag: 'MAIL',
  layer: 'l7',
  from: start,
  at,
  headers: {
    l7: header('Email', 'MAIL', {
      'From the user sees': m.from,
      'Envelope sender (MAIL FROM)': m.envelope,
      'DKIM signature': m.signature,
    }),
    l3: header('IPv4', 'IP', { Source: m.ip }),
  },
  ...(status ? { status } : {}),
});

const cells = (check: string, value: string, result: string, tone?: 'hit' | 'bad'): TableRow => ({ cells: [check, value, result], ...(tone ? { tone } : {}) });
const checks = (rows: Record<string, TableRow>): Patch<SceneState> => ({ tables: { checks: { rows } } });

const honest: Mail = { envelope: 'pay@example.com', from: 'pay@example.com', signature: 'd=example.com, selector s1', ip: OWN };

const works: Step[] = [
  {
    id: 'send',
    title: 'A message has two senders',
    caption: 'One is on the envelope, for the servers. The other is the From line, which the reader sees. Both say example.com here, but email does not check either of them. Open the message to see both.',
    focus: { actors: ['own', 'receiver'], packet: 'm' },
    set: { packets: { m: mail('Invoice', 'own', 'in-own', honest) } },
  },
  {
    id: 'spf',
    title: 'SPF: may this address send for the envelope domain?',
    caption: 'The receiver asks DNS which addresses may send for example.com. 192.0.2.25 is on the list, so SPF passes. It looks at the envelope only, never at the From line.',
    focus: { actors: ['receiver', 'dns'], packet: 'm' },
    set: checks({ spf: cells('SPF', 'example.com', 'pass') }),
  },
  {
    id: 'dkim',
    title: 'DKIM: is the signature genuine?',
    caption: 'The sending server signed the body and some header lines. The receiver gets the public key from DNS and checks. A match proves that example.com signed this message and that nobody changed it since.',
    focus: { actors: ['receiver', 'dns'], packet: 'm' },
    set: checks({ dkim: cells('DKIM', 'example.com', 'pass') }),
  },
  {
    id: 'align',
    title: 'DMARC: is it the domain in the From line?',
    caption: 'This is the step that protects the reader. The domain that passed SPF or DKIM must belong to the domain in the From line. This is called alignment. One of the two is enough.',
    focus: { actors: ['receiver'], packet: 'm' },
    set: checks({ align: cells('Same as From?', 'example.com', 'yes') }),
  },
  {
    id: 'inbox',
    title: 'DMARC passes',
    caption: 'The message goes on to the spam filter and then to the inbox. A pass proves where the message came from. It does not prove that the sender is honest: criminals can set up all three for their own domain.',
    focus: { actors: ['receiver', 'inbox'], packet: 'i' },
    set: { packets: { m: null, i: mail('Invoice', 'out', 'inbox', honest) }, ...checks({ dmarc: cells('DMARC', 'one aligned pass', 'pass', 'hit') }), actors: { inbox: { note: 'Delivered' } } },
  },
];

const spoof: Mail = { envelope: 'bounce@mailer.example', from: 'pay@example.com', signature: 'd=mailer.example, selector k1', ip: ATTACKER };

const spoofed: Step[] = [
  {
    id: 'send',
    title: 'A false invoice',
    caption: 'An attacker writes pay@example.com in the From line. On the envelope stands a domain of their own, mailer.example. The reader would only ever see the From line.',
    focus: { actors: ['other', 'receiver'], packet: 'x' },
    set: { packets: { x: mail('False invoice', 'other', 'in-other', spoof, 'forged') }, actors: { other: { note: 'Attacker’s server' } } },
  },
  {
    id: 'spf-passes',
    title: 'SPF passes, for the wrong domain',
    caption: 'The receiver asks about the envelope domain. The attacker owns mailer.example and has listed this server there. So SPF says pass. On its own, SPF does not stop this.',
    focus: { actors: ['receiver', 'dns'], packet: 'x' },
    set: checks({ spf: cells('SPF', 'mailer.example', 'pass') }),
  },
  {
    id: 'dkim-passes',
    title: 'DKIM passes too',
    caption: 'The attacker signed the message with the key of mailer.example. The signature is perfectly valid. It only proves that mailer.example sent this.',
    focus: { actors: ['receiver', 'dns'], packet: 'x' },
    set: checks({ dkim: cells('DKIM', 'mailer.example', 'pass') }),
  },
  {
    id: 'align',
    title: 'Neither one is the domain in the From line',
    caption: 'Now the receiver compares. Both passes belong to mailer.example, but the reader sees example.com. No alignment, so DMARC fails.',
    focus: { actors: ['receiver'], packet: 'x' },
    set: checks({ align: cells('Same as From?', 'example.com', 'no', 'bad'), dmarc: cells('DMARC', 'nothing aligned', 'fail', 'bad') }),
  },
  {
    id: 'policy',
    title: 'The owner of example.com decides what next',
    caption: 'The record in DNS says `p=reject`: do not deliver. The receiver refuses the message and counts it in a report to example.com. With `p=none` it would have been delivered, and only the report would tell.',
    focus: { actors: ['receiver', 'dns'], packet: 'x' },
    set: { packets: { x: { status: 'dropped' } }, actors: { inbox: { note: 'Nothing delivered' } } },
  },
  {
    id: 'confirm',
    title: 'Read what the receiver found',
    caption: 'Look at `Authentication-Results` in the full headers of a message: `spf=pass`, `dkim=pass`, `dmarc=fail` is exactly this case. `dig +short TXT _dmarc.example.com` shows the policy of a domain.',
    focus: { actors: ['receiver'] },
  },
];

const forwarded: Mail = { ...honest, ip: FORWARDER };

const forward: Step[] = [
  {
    id: 'send',
    title: 'A real message takes a detour',
    caption: 'An invoice from example.com goes to an old university address. The university’s server forwards it to the reader’s real mailbox, without changing it.',
    focus: { actors: ['other', 'receiver'], packet: 'f' },
    set: { packets: { f: mail('Forwarded invoice', 'other', 'in-other', forwarded) }, actors: { other: { note: `Forwards from ${FORWARDER}` } } },
  },
  {
    id: 'spf-fails',
    title: 'SPF fails',
    caption: 'The envelope still says example.com, but the message now comes from the university’s address. That one is not on the list of example.com. SPF cannot know that this is harmless.',
    focus: { actors: ['receiver', 'dns'], packet: 'f' },
    set: checks({ spf: cells('SPF', 'example.com', 'fail', 'bad') }),
  },
  {
    id: 'dkim-survives',
    title: 'DKIM survives',
    caption: 'The signature is inside the message and nobody changed anything. It is still valid, and it belongs to example.com. One aligned pass is enough, so DMARC passes.',
    focus: { actors: ['receiver'], packet: 'f' },
    set: checks({ dkim: cells('DKIM', 'example.com', 'pass'), align: cells('Same as From?', 'DKIM: example.com', 'yes'), dmarc: cells('DMARC', 'one aligned pass', 'pass', 'hit') }),
  },
  {
    id: 'inbox',
    title: 'Without DKIM it would be lost',
    caption: 'A domain that relies on SPF alone loses its forwarded mail as soon as it asks for `p=reject`. So sign everything with DKIM first, and only then make the policy strict.',
    focus: { actors: ['inbox'], packet: 'i' },
    set: { packets: { f: null, i: mail('Forwarded invoice', 'out', 'inbox', forwarded) }, actors: { inbox: { note: 'Delivered' } } },
  },
  {
    id: 'list',
    title: 'A mailing list breaks both',
    caption: 'Many lists add a line to the subject or the text. Then the signature no longer fits. This is why most lists now put their own address in the From line, and why DMARC asks receivers not to reject on `p=reject` alone.',
    focus: { actors: ['receiver'] },
    set: { packets: { i: null }, actors: { inbox: { note: null }, other: { note: 'A list that adds a footer' } }, ...checks({ dkim: cells('DKIM', 'body was changed', 'fail', 'bad'), align: cells('Same as From?', 'nothing passed', 'no', 'bad'), dmarc: cells('DMARC', 'nothing aligned', 'fail', 'bad') }) },
  },
  {
    id: 'confirm',
    title: 'Find your forwarders in the reports',
    caption: 'DMARC reports list the sending addresses that fail. Forwarders show up as `spf=fail` with `dkim=pass`. An address of your own with `dkim=fail` is a system that you forgot to set up. Repair it before you go on.',
    focus: { actors: ['receiver'] },
  },
];

export const A22: Scene = {
  id: 'A22',
  title: 'Email authentication',
  question: 'How is a spoofed email caught?',
  views: [
    {
      id: 'checks',
      label: 'The receiver’s checks',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 364 }, { w: 358, h: 620 }),
        actors: [
          { id: 'own', name: 'Real server', icon: 'server', role: `example.com, ${OWN}`, box: both({ x: 0, y: 0, w: 240, h: 104 }, { x: 0, y: 0, w: 172, h: 92 }) },
          { id: 'other', name: 'Another server', icon: 'server', role: 'not run by example.com', box: both({ x: 0, y: 128, w: 240, h: 104 }, { x: 186, y: 0, w: 172, h: 92 }) },
          { id: 'receiver', name: 'Receiving mail server', icon: 'resolver', role: 'mx.example.net', box: both({ x: 350, y: 0, w: 400, h: 232 }, { x: 0, y: 144, w: 358, h: 206 }) },
          { id: 'inbox', name: 'Inbox', icon: 'laptop', role: 'of the reader', box: both({ x: 836, y: 62, w: 164, h: 110 }, { x: 0, y: 402, w: 358, h: 84 }) },
          {
            id: 'dns',
            name: 'DNS records of example.com',
            icon: 'nameserver',
            role: 'anybody can read them',
            knows: ['SPF: v=spf1 ip4:192.0.2.25 -all', 'DKIM: the public key s1', 'DMARC: v=DMARC1; p=reject'],
            box: both({ x: 350, y: 250, w: 650, h: 114 }, { x: 0, y: 506, w: 358, h: 114 }),
          },
        ],
        places: {
          own: both({ x: 240, y: 52 }, { x: 86, y: 92 }),
          other: both({ x: 240, y: 180 }, { x: 272, y: 92 }),
          'in-own': both({ x: 350, y: 52 }, { x: 86, y: 144 }),
          'in-other': both({ x: 350, y: 180 }, { x: 272, y: 144 }),
          out: both({ x: 750, y: 117 }, { x: 290, y: 350 }),
          inbox: both({ x: 836, y: 117 }, { x: 290, y: 402 }),
        },
        links: [
          { id: 'a', from: 'own', to: 'in-own' },
          { id: 'b', from: 'other', to: 'in-other' },
          { id: 'c', from: 'out', to: 'inbox' },
        ],
        tables: [
          {
            id: 'checks',
            title: 'The checks',
            columns: ['Check', 'Compared', 'Result'],
            widths: both([0.36, 0.45, 0.19], [0.36, 0.45, 0.19]),
            box: both({ x: 376, y: 62, w: 362, h: 152 }, { x: 10, y: 202, w: 338, h: 132 }),
            capacity: 4,
            empty: 'Waiting for a message',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'spoofed', label: 'False From line', steps: spoofed },
        { id: 'forwarded', label: 'Forwarded mail', steps: forward },
      ],
    },
  ],
};
