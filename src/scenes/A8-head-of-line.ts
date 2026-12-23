import type { ChunkState, Patch, Scene, SceneState, Step, Track } from '../engine/types';

/*
  A8: what is head-of-line blocking?

  Nine packets, three files, three protocols. The model is simple on purpose: one packet
  arrives per slot, each packet holds data of one file, and a lost packet arrives again
  four slots later (one round trip). Every status and time below is computed by `run`.
*/

export const PROTOCOLS = ['h1', 'h2', 'h3'] as const;
type Protocol = (typeof PROTOCOLS)[number];

export const FILES = ['css', 'js', 'image'] as const;
type File = (typeof FILES)[number];
const FILE_NAME: Record<File, string> = { css: 'CSS', js: 'JS', image: 'image' };

const PACKETS = 9;
const ROUND_TRIP = 4;

interface Arrival {
  packet: number;
  file: File;
  /** Slot in which it arrives, the second time if the first was lost. */
  slot: number;
  /** Slot in which the browser may read it. */
  read: number;
  lostAt: number | null;
}

/** HTTP/1.1 sends one file after the other. The others take turns. */
const fileOf = (protocol: Protocol, packet: number): File =>
  FILES[protocol === 'h1' ? Math.floor((packet - 1) / 3) : (packet - 1) % 3] as File;

export function run(protocol: Protocol, drop: number | null): Arrival[] {
  const again = drop === null ? Infinity : drop + ROUND_TRIP;
  const slots = Array.from({ length: PACKETS }, (_, i) => {
    const packet = i + 1;
    return packet === drop ? again : packet >= again ? packet + 1 : packet;
  });
  return slots.map((slot, i) => {
    const packet = i + 1;
    const file = fileOf(protocol, packet);
    // TCP hands over bytes in order across everything. QUIC keeps order inside each stream only.
    const mustWaitFor = slots.filter((_, n) => n <= i && (protocol !== 'h3' || fileOf(protocol, n + 1) === file));
    return { packet, file, slot, read: Math.max(...mustWaitFor), lostAt: packet === drop ? drop : null };
  });
}

export const finished = (protocol: Protocol, drop: number | null): Record<File, number> =>
  Object.fromEntries(FILES.map((file) => [file, Math.max(...run(protocol, drop).filter((a) => a.file === file).map((a) => a.read))])) as Record<File, number>;

/** Everything that is on screen once slot `now` has passed. */
function picture(drop: number | null, now: number): Patch<SceneState> {
  const chunks: Record<string, ChunkState> = {};
  const actors: Record<string, Patch<{ note: string; tone: 'ok' | 'bad' }>> = {};
  for (const protocol of PROTOCOLS) {
    const arrivals = run(protocol, drop);
    for (const { packet, file, slot, read, lostAt } of arrivals) {
      const base = { panel: protocol, row: file, label: String(packet) };
      if (lostAt !== null && lostAt <= now) chunks[`${protocol}-${packet}-lost`] = { ...base, slot: lostAt, status: 'lost' };
      if (slot <= now) chunks[`${protocol}-${packet}`] = { ...base, slot, status: read > now ? 'held' : lostAt === null ? 'ready' : 'again' };
    }
    const done = finished(protocol, drop);
    const held = arrivals.filter((a) => a.slot <= now && a.read > now).length;
    const complete = FILES.filter((file) => done[file] <= now);
    actors[protocol] =
      held > 0
        ? { note: `${held} waiting for packet ${drop}`, tone: 'bad' }
        : { note: complete.length > 0 ? `Done: ${complete.map((f) => `${FILE_NAME[f]} at ${done[f]}`).join(', ')}` : 'Nothing is complete yet', tone: null };
  }
  return { clock: now, chunks, actors };
}

const works: Step[] = [
  {
    id: 'setup',
    title: 'Three files, nine packets, three protocols',
    caption: 'A page needs a stylesheet, a script and an image. Each fits into three packets, and one packet arrives per time slot. The numbers show the order of sending.',
    set: { clock: 0, actors: { h1: { note: 'Nothing sent yet' }, h2: { note: 'Nothing sent yet' }, h3: { note: 'Nothing sent yet' } } },
  },
  {
    id: 'order',
    title: 'HTTP/1.1 goes file by file',
    caption: 'On one connection it finishes the stylesheet before it starts the script. HTTP/2 and HTTP/3 take turns, so all three files move at once. This is called multiplexing.',
    set: picture(null, 4),
  },
  {
    id: 'done',
    title: 'Without loss, all three need nine slots',
    caption: 'The amount of data is the same. In HTTP/1.1 a slow first file would hold up everything behind it. Browsers get around that by opening about six connections per site.',
    set: picture(null, 9),
  },
];

function dropTrack(drop: number, captions: { lost: string; waiting: string; again: string; end: string }): Track {
  const again = drop + ROUND_TRIP;
  const steps: Step[] = [
    { id: 'lost', title: `Packet ${drop} is lost`, caption: captions.lost, set: picture(drop, drop) },
    { id: 'waiting', title: 'Later packets arrive all the same', caption: captions.waiting, set: picture(drop, again - 1) },
    { id: 'again', title: `Packet ${drop} arrives, one round trip late`, caption: captions.again, set: picture(drop, again) },
    ...(again < PACKETS + 1 ? [{ id: 'end', title: 'The rest arrives', caption: captions.end, set: picture(drop, PACKETS + 1) }] : []),
    {
      id: 'confirm',
      title: 'See which protocol your site uses',
      caption:
        'In the browser’s network panel, turn on the Protocol column: `http/1.1`, `h2` or `h3`. The gain from HTTP/3 shows on lossy networks such as mobile. On a clean cable you will hardly notice it.',
    },
  ];
  return { id: `drop-${drop}`, label: `Drop packet ${drop}`, steps };
}

const drops: Track[] = [
  dropTrack(2, {
    lost: 'The same packet is lost in all three cases. The sender does not know it yet. It finds out about one round trip later, which is four slots here.',
    waiting:
      'TCP must hand over bytes in order. With HTTP/1.1 and HTTP/2, everything after the gap waits, whichever file it belongs to. QUIC knows the streams, so with HTTP/3 only the script has to wait.',
    again: 'The gap is closed and TCP releases everything at once. In HTTP/3 the stylesheet and the image were being read all along. That wait is head-of-line blocking.',
    end: 'The last packets come in at the same time everywhere. HTTP/3 did not send faster. It let the browser use what had already arrived.',
  }),
  dropTrack(5, {
    lost: 'The middle packet is gone. In HTTP/1.1 it belongs to the script. In the other two it is also the script, whose data is spread out over time.',
    waiting:
      'With HTTP/2, packet 7 holds the end of the stylesheet. It is here, but the browser cannot read it, because packet 5 is missing. With HTTP/3 the stylesheet is complete at slot 7 and can be used.',
    again: 'HTTP/2 can finish the stylesheet only now, at slot 9. HTTP/3 had it two slots earlier. A browser needs the stylesheet before it can draw, so the user sees the difference.',
    end: 'All files are complete. HTTP/2 removed the queue between requests. The queue inside TCP remained, and it took a new transport to remove that.',
  }),
  dropTrack(8, {
    lost: 'A loss near the end is the worst case, because little is left to send. Here one packet decides when the page is complete.',
    waiting:
      'Packet 9 completes the image in HTTP/2 and HTTP/3. In HTTP/2 it has to wait for the script’s packet 8. In HTTP/3 the image is done at slot 9. HTTP/1.1 waits too, but only the image is affected.',
    again: 'Now HTTP/2 can release the image, three slots after its last byte arrived. HTTP/3 lost time only on the script, the file that really had a gap.',
    end: '',
  }),
];

export const A8: Scene = {
  id: 'A8',
  title: 'Head-of-line blocking',
  question: 'What is head-of-line blocking?',
  views: [
    {
      id: 'streams',
      label: 'Side by side',
      stage: {
        kind: 'streams',
        slots: 13,
        rows: [
          { id: 'css', label: 'CSS' },
          { id: 'js', label: 'JS' },
          { id: 'image', label: 'Image' },
        ],
        panels: [
          { id: 'h1', name: 'HTTP/1.1', detail: 'TCP, one file after the other' },
          { id: 'h2', name: 'HTTP/2', detail: 'TCP, files take turns' },
          { id: 'h3', name: 'HTTP/3', detail: 'QUIC, each file has its own order' },
        ],
      },
      tracks: [{ id: 'works', label: 'No loss', steps: works }, ...drops],
    },
  ],
};
