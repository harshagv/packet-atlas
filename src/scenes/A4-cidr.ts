import type { Scene, Step } from '../engine/types';

/* A4: what does /26 mean? Every number on screen is worked out by src/lib/cidr.ts. */

const steps: Step[] = [
  {
    id: 'bits',
    title: 'An address is 32 bits',
    caption: 'The four numbers are only a way to write them down. Each number stands for eight bits, so it runs from 0 to 255. Routers work with the bits.',
    focus: { actors: ['address'] },
    set: { block: { address: '192.168.10.77', show: ['address'] } },
  },
  {
    id: 'prefix',
    title: '/26 draws a line after bit 26',
    caption: 'The first 26 bits say which network. The 6 bits that are left say which machine in it. This is the same idea as an area code and a phone number, but the line can move.',
    focus: { actors: ['address'] },
    set: { block: { prefix: 26 } },
  },
  {
    id: 'mask',
    title: 'A mask says the same thing',
    caption: 'Write a 1 for every network bit and a 0 for every host bit. The result is `255.255.255.192`. Older tools ask for the mask, newer ones for `/26`. They mean the same.',
    focus: { actors: ['mask'] },
    set: { block: { show: ['address', 'mask'] } },
  },
  {
    id: 'network',
    title: 'All host bits 0: the network',
    caption: 'This is the name of the whole block, `192.168.10.64/26`. Notice that it does not end in 0. The line cuts through the last number, so blocks start at 0, 64, 128 and 192.',
    focus: { actors: ['network'] },
    set: { block: { show: ['address', 'mask', 'network'] } },
  },
  {
    id: 'broadcast',
    title: 'All host bits 1: the broadcast address',
    caption: 'A packet to `192.168.10.127` is for every machine in the block. Everything between the network and the broadcast address can be given to a machine.',
    focus: { actors: ['last'] },
    set: { block: { show: ['address', 'mask', 'network', 'last'] } },
  },
  {
    id: 'count',
    title: '6 host bits make 64 addresses',
    caption: 'Two to the power of 6 is 64. Take away the network and the broadcast address and 62 are left for machines. Cloud providers keep a few more for themselves.',
    set: { block: { facts: true } },
  },
  {
    id: 'smaller',
    title: 'Move the line by one, halve the block',
    caption: 'With `/27` the block has 32 addresses, and our machine is still in it. Each step to the right cuts the block in half. Each step to the left doubles it.',
    focus: { actors: ['network', 'last'] },
    set: { block: { prefix: 27 } },
  },
  {
    id: 'whole-numbers',
    title: 'At /24 the line falls between two numbers',
    caption: 'That is why `/8`, `/16` and `/24` are easy to read. There is nothing special about them. The bits do not care where we put the dots.',
    focus: { actors: ['network', 'last'] },
    set: { block: { prefix: 24 } },
  },
  {
    id: 'pair',
    title: '/31 breaks the "minus two" rule',
    caption: 'Two addresses, and both can be used. A link between two routers has no need for a network or a broadcast address, so RFC 3021 gives both to the routers. A `/32` is one single address.',
    focus: { actors: ['network', 'last'] },
    set: { block: { prefix: 31 } },
  },
  {
    id: 'try',
    title: 'Now move the line yourself',
    caption: 'Drag the handle, or use the slider under the drawing. Try to predict the network address before you look. Then try `/0`: it covers every address there is.',
    set: { block: { prefix: 20 } },
  },
];

export const A4: Scene = {
  id: 'A4',
  title: 'CIDR and subnet masks',
  question: 'What does /26 mean?',
  views: [{ id: 'block', label: 'One block', stage: { kind: 'bits', mode: 'block', adjustable: true }, tracks: [{ id: 'works', label: 'One address', steps }] }],
};
