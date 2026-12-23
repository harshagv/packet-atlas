import { useState } from 'preact/hooks';
import { blockOf, contains, formatAddress, formatCidr, overlaps, parseCidr, rangeName, type Block } from '../lib/cidr';
import './cidr.css';

/** AWS and Azure each keep five addresses in every subnet (docs checked 2026-12-23). */
const CLOUD_RESERVED = 5;

const number = (n: number): string => n.toLocaleString('en');

function facts(block: Block): [string, string][] {
  return [
    ['Network', formatCidr(block)],
    ['Mask', formatAddress(block.mask)],
    [block.hasBroadcast ? 'Broadcast' : 'Last address', formatAddress(block.last)],
    ['Usable range', block.usable === 1 ? formatAddress(block.firstHost) : `${formatAddress(block.firstHost)} to ${formatAddress(block.lastHost)}`],
    ['Addresses', number(block.total)],
    ['Usable', number(block.usable)],
    ['Free in an AWS or Azure subnet', block.prefix > 29 ? 'too small for a subnet' : block.prefix === 29 ? '3 in Azure, too small for AWS' : number(block.total - CLOUD_RESERVED)],
    ['Kind', rangeName(block) ?? 'Mixed: spans several ranges'],
  ];
}

/** Shown while the input is wrong, so that a typing error does not move the page. */
const NO_FACTS: [string, string][] = ['Network', 'Mask', 'Broadcast', 'Usable range', 'Addresses', 'Usable', 'Free in an AWS or Azure subnet', 'Kind'].map((name) => [name, '–']);

function compare(a: Block, b: Block): string {
  const [x, y] = [formatCidr(a), formatCidr(b)];
  if (x === y) return `They are the same block, ${x}.`;
  if (!overlaps(a, b)) return `No overlap. ${x} and ${y} share no address, so these networks can be joined.`;
  const [outer, inner] = contains(a, b) ? [x, y] : [y, x];
  return `They overlap. ${inner} lies inside ${outer}, so these two networks cannot be joined without NAT or new addresses.`;
}

const HELP = 'Write four numbers from 0 to 255 and a prefix from 0 to 32, for example 10.0.0.0/16.';

/** Everything about one IPv4 block, and whether it collides with another. */
export default function CidrCalculator() {
  const [text, setText] = useState('192.168.10.77/26');
  const [other, setOther] = useState('192.168.10.0/24');
  const one = parseCidr(text);
  const two = parseCidr(other);
  const block = one && blockOf(one);
  const second = two && blockOf(two);

  return (
    <div class="cidr needs-js">
      <div class="cidr-field">
        <label for="cidr-one">Address and prefix</label>
        <input id="cidr-one" type="text" autocapitalize="none" autocomplete="off" spellcheck={false} value={text} aria-invalid={!block} aria-describedby="cidr-one-help" onInput={(e) => setText(e.currentTarget.value)} />
        <p id="cidr-one-help" class={block ? 'visually-hidden' : 'cidr-error'}>
          {HELP}
        </p>
      </div>
      <dl class="cidr-facts" aria-live="polite">
        {(block ? facts(block) : NO_FACTS).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div class="cidr-field">
        <label for="cidr-two">Does it overlap with</label>
        <input id="cidr-two" type="text" autocapitalize="none" autocomplete="off" spellcheck={false} value={other} aria-invalid={!second} aria-describedby="cidr-result" onInput={(e) => setOther(e.currentTarget.value)} />
        <p id="cidr-result" class={second ? 'cidr-result' : 'cidr-error'} aria-live="polite">
          {second ? (block ? compare(block, second) : '') : HELP}
        </p>
      </div>
    </div>
  );
}
