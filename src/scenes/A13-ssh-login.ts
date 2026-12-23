import type { Headers, MarkState, MessageState, Scene, Step } from '../engine/types';
import { header, ipv4 } from './shared';

/*
  A13: how does SSH log me in?

  The order follows RFC 4252, 4253 and 4254. Names of algorithms, log lines and error
  texts come from OpenSSH 10.0 in a private lab on 2026-12-23.
*/

const C = '192.168.1.20';
const S = '203.0.113.10';

type Side = 'client' | 'server';

const ssh = (from: Side, name: string, open: boolean, fields: Record<string, string>): Headers => {
  const out = from === 'client';
  return {
    l7: header(name, 'SSH', { 'On the wire': open ? 'readable by anyone' : 'encrypted', ...fields }),
    l4: header('TCP', 'TCP', { 'Source port': out ? '54696' : '22', 'Destination port': out ? '22' : '54696' }),
    l3: out ? ipv4(C, S) : ipv4(S, C),
  };
};

const say = (from: Side, at: number, label: string, headers: Headers): MessageState => ({
  from,
  to: from === 'client' ? 'server' : 'client',
  at,
  takes: 1.2,
  label,
  layer: 'l7',
  headers,
});

const mark = (lane: Side, at: number, text: string, tone?: 'ok' | 'bad'): MarkState => ({ lane, at, text, ...(tone ? { tone } : {}) });

const VERSION = { Version: 'SSH-2.0-OpenSSH_10.0' };
const v1 = say('client', 0.7, 'SSH-2.0-OpenSSH_10.0', ssh('client', 'Version', true, VERSION));
const v2 = say('server', 2.2, 'SSH-2.0-OpenSSH_10.0', ssh('server', 'Version', true, VERSION));
const k1 = say('client', 3.8, 'Algorithms, key share', ssh('client', 'Key exchange', true, { Method: 'mlkem768x25519-sha256', 'Key share': 'public half of the client' }));
const reply = (key: string): MessageState =>
  say('server', 5.4, 'Key share, host key, signature', ssh('server', 'Key exchange reply', true, { 'Key share': 'public half of the server', 'Host key': key, Signature: 'over this key exchange, made with the host key' }));

const works: Step[] = [
  {
    id: 'versions',
    title: 'Both sides say hello in plain text',
    caption: 'TCP to port 22 is open. Each side sends one line with its SSH version. This is why a scanner can list the SSH version of every server that it can reach.',
    focus: { actors: ['client', 'server'], packet: 'v2' },
    set: { messages: { v1, v2 } },
  },
  {
    id: 'key-exchange',
    title: 'They agree on a key',
    caption: 'The idea is the same as in TLS: two public halves make one shared secret. The server also sends its host key, and signs this exchange with the private part of it.',
    focus: { actors: ['server', 'client'], packet: 'k2' },
    set: { messages: { k1, k2: reply('ssh-ed25519 SHA256:pfUvhWed…') } },
  },
  {
    id: 'host-key',
    title: 'The client checks the server',
    caption: 'There is no certificate authority here. The client compares the host key with the copy in its `known_hosts` file from an earlier visit. The same key means the same server.',
    focus: { actors: ['client'], packet: 'k2' },
    set: { marks: { host: mark('client', 7.2, 'Same key as in known_hosts', 'ok'), line: { lane: 'client', at: 8.1, text: 'Encrypted from here on', rule: true } } },
  },
  {
    id: 'offer',
    title: 'Now the server checks the user',
    caption: 'The client names the account and offers a public key. The server looks for that key in the file `~/.ssh/authorized_keys` of the account. Finding it is not enough yet.',
    focus: { actors: ['client', 'server'], packet: 'a2' },
    set: {
      messages: {
        a1: say('client', 8.7, 'User alex, may I use this key?', ssh('client', 'User authentication', false, { User: 'alex', Method: 'publickey', 'Public key': 'ssh-ed25519 SHA256:8bBodNhc…' })),
        a2: say('server', 10.3, 'Yes, prove that it is yours', ssh('server', 'User authentication', false, { Reply: 'this key is acceptable' })),
      },
    },
  },
  {
    id: 'signature',
    title: 'A signature, not a secret',
    caption: 'The laptop signs data that includes the unique id of this session. The private key stays on the laptop. The signature is useless for any other session, so a hostile server cannot reuse it.',
    focus: { actors: ['client', 'server'], packet: 'a3' },
    set: {
      messages: {
        a3: say('client', 11.9, 'Signature for this session', ssh('client', 'User authentication', false, { User: 'alex', Signature: 'over the session id and this request' })),
        a4: say('server', 13.5, 'Success', ssh('server', 'User authentication', false, { Reply: 'success' })),
      },
    },
  },
  {
    id: 'channel',
    title: 'A channel opens, and you get a shell',
    caption: 'One connection can carry many channels at once: shells, file copies and forwarded ports. That is why SSH is also used as a tunnel, and why a firewall sees only "port 22".',
    focus: { actors: ['client', 'server'], packet: 'c1' },
    set: {
      messages: {
        c1: say('client', 15.1, 'Open a channel, start a shell', ssh('client', 'Channel', false, { Type: 'session', Request: 'shell' })),
        c2: say('server', 16.7, 'Output of the shell', ssh('server', 'Channel', false, { Channel: '0', Data: 'the prompt of the server' })),
      },
    },
  },
];

const first: Step[] = [
  {
    id: 'unknown',
    title: 'The host key is new to you',
    caption: 'The exchange worked, and the server signed it. But `known_hosts` has no entry for this name. The client cannot tell your server from somebody who answers in its place.',
    focus: { actors: ['client'], packet: 'k2' },
    set: { messages: { v1, v2, k1, k2: reply('ssh-ed25519 SHA256:pfUvhWed…') }, marks: { host: mark('client', 7.2, 'Not in known_hosts') } },
  },
  {
    id: 'question',
    title: 'SSH asks you to decide',
    caption: 'It shows a fingerprint, which is a short hash of the key, and asks whether to continue. If you type yes without looking, you trust whoever answered. This is called trust on first use.',
    focus: { actors: ['client'] },
    set: { marks: { ask: mark('client', 8.3, 'yes, no or fingerprint?') } },
  },
  {
    id: 'confirm',
    title: 'Compare the fingerprint',
    caption: 'On the server’s own console, run `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Paste that fingerprint in place of "yes", and SSH does the comparison for you.',
    focus: { actors: ['client', 'server'] },
    set: { marks: { ok: mark('client', 9.4, 'Fits: stored for next time', 'ok') } },
  },
];

const changed: Step[] = [
  {
    id: 'other-key',
    title: 'The server shows a different key',
    caption: 'You have connected to this name before, and `known_hosts` holds its key. Today the key exchange arrives with another one.',
    focus: { actors: ['server', 'client'], packet: 'k2' },
    set: { messages: { v1, v2, k1, k2: reply('ssh-ed25519 SHA256:lT4TqclX…') } },
  },
  {
    id: 'stop',
    title: 'The client stops here',
    caption: 'It prints "REMOTE HOST IDENTIFICATION HAS CHANGED!" and closes the connection. It has not sent your user name, a password or a signature. The check comes first for this reason.',
    focus: { actors: ['client'] },
    set: { marks: { host: mark('client', 7.2, 'Not the key we know', 'bad'), end: mark('client', 8.2, 'Host key verification failed', 'bad') } },
  },
  {
    id: 'reasons',
    title: 'Harmless or an attack? It looks the same',
    caption: 'Usually the server was reinstalled, or its address now belongs to another machine. But somebody between you and the server would cause the same message. Do not guess.',
    focus: { actors: ['client', 'server'] },
  },
  {
    id: 'confirm',
    title: 'Check on another way in, then replace it',
    caption: 'Get the fingerprint from the console of the server with `ssh-keygen -lf`, or ask whoever runs it. Only if it fits the message, remove the old key with `ssh-keygen -R ssh.example.com`.',
    focus: { actors: ['client', 'server'] },
  },
];

export const A13: Scene = {
  id: 'A13',
  title: 'An SSH login',
  question: 'How does SSH log me in?',
  views: [
    {
      id: 'login',
      label: 'The login',
      stage: {
        kind: 'sequence',
        rows: 18.2,
        lanes: [
          { id: 'client', name: 'Laptop', detail: C, icon: 'laptop' },
          { id: 'server', name: 'SSH server', detail: `${S}:22`, icon: 'server' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'first-visit', label: 'First visit', steps: first, rows: 10 },
        { id: 'host-key-changed', label: 'Host key changed', steps: changed, rows: 8.8 },
      ],
    },
  ],
};
