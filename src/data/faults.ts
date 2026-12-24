import type { LayerId } from '../engine/types';

/*
  The small demonstration on the home page: one request, four checks, one fault.

  The outputs of the faults were made on 2026-12-24 in a private container and with
  local servers, then shortened, with names and addresses changed. The time of the
  working request is the one measured in lesson 1. Chrome's error names come from its
  source: net/base/net_error_list.h.
*/

export interface Check {
  name: string;
  does: string;
  layer: LayerId;
}

/** What has to work before a page can open, in this order. */
export const CHECKS: Check[] = [
  { name: 'DNS', does: 'find the address', layer: 'l7' },
  { name: 'TCP', does: 'open a connection', layer: 'l4' },
  { name: 'TLS', does: 'agree on keys', layer: 'tls' },
  { name: 'HTTP', does: 'ask for the page', layer: 'l7' },
];

export interface Fault {
  id: string;
  label: string;
  /** Index of the check that fails. Without it, everything works. */
  stops?: number;
  /** What the browser shows. */
  page: { title: string; code?: string };
  command: string;
  output: string;
  means: string;
  /** Lesson that explains it. */
  lesson: string;
}

export const FAULTS: Fault[] = [
  {
    id: 'none',
    label: 'Nothing',
    page: { title: 'Example' },
    command: "curl -s -o /dev/null -w '%{http_code} in %{time_total} s\\n' https://www.example.com",
    output: '200 in 0.100873 s',
    means: 'Four checks, one after the other, and each needs the one before it. That order is also the order in which to look for a fault.',
    lesson: 'web-request',
  },
  {
    id: 'dns',
    label: 'DNS is blocked',
    stops: 0,
    page: { title: 'This site can’t be reached', code: 'ERR_NAME_NOT_RESOLVED' },
    command: 'dig @192.0.2.53 www.example.com +tries=1 +time=2',
    output: ';; communications error to 192.0.2.53#53: timed out\n;; no servers could be reached',
    means: 'The resolver does not answer, so there is no address to connect to. The web server never hears of this request, and its log stays empty.',
    lesson: 'dns',
  },
  {
    id: 'port',
    label: 'Port 443 is blocked',
    stops: 1,
    page: { title: 'This site can’t be reached', code: 'ERR_CONNECTION_TIMED_OUT' },
    command: 'nc -vz -w3 www.example.com 443',
    output: 'nc: connect to www.example.com (203.0.113.10) port 443 (tcp) timed out: Operation now in progress',
    means: 'The name has an address, so DNS works. A machine with a closed port would refuse at once. Silence points to a firewall that drops the packet.',
    lesson: 'firewalls',
  },
  {
    id: 'certificate',
    label: 'The certificate has expired',
    stops: 2,
    page: { title: 'Your connection is not private', code: 'NET::ERR_CERT_DATE_INVALID' },
    command: 'openssl s_client -connect www.example.com:443 </dev/null 2>/dev/null | openssl x509 -noout -dates',
    output: 'notBefore=Sep  1 00:00:00 2026 GMT\nnotAfter=Nov 30 23:59:59 2026 GMT',
    means: 'The server answers, so the network is fine. The browser reads the date, does not accept the proof of identity and leaves before it asks for anything.',
    lesson: 'certificates',
  },
  {
    id: 'app',
    label: 'The application is down',
    stops: 3,
    page: { title: '502 Bad Gateway' },
    command: 'curl -sI https://www.example.com/',
    output: 'HTTP/1.1 502 Bad Gateway',
    means: 'Something answered in HTTP, so everything below it works. A 502 comes from the proxy or load balancer: it got no good answer from the server behind it.',
    lesson: 'http',
  },
];

/** The one that is chosen when the page opens. */
export const FIRST_FAULT = 'port';
