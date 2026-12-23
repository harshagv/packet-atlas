import type { CurveState, FlagState, Patch, PlotStage, Scene, SceneState, Step } from '../engine/types';

/*
  A7: why does throughput rise and fall?

  The curve is the classic algorithm of RFC 5681: double per round trip up to a
  threshold, then add one segment per round trip, and halve after a loss. It starts at 1
  so that the doubling is visible. Real senders start at 10 (RFC 6928), and CUBIC
  (RFC 9438) climbs back faster. The example is worked out here, not measured.
*/

const RTT = 20;
const THRESHOLD = 32;
const PATH_FULL = 44;
const RWND = 52;

type Points = CurveState['points'];

/** Window after each round trip. `events` says what goes wrong, and when. */
export function windowCurve(rounds: number, rtt: number, events: Record<number, 'loss' | 'timeout'>, threshold = THRESHOLD): Points {
  const points: Points = [];
  let window = 1;
  let limit = threshold;
  for (let round = 0; round <= rounds; round += 1) {
    const event = events[round - 1];
    if (event) {
      limit = Math.max(2, Math.floor(window / 2));
      window = event === 'timeout' ? 1 : limit;
    } else if (round > 0) {
      window = window < limit ? Math.min(window * 2, limit) : window + 1;
    }
    points.push([round * rtt, window]);
  }
  return points;
}

const upTo = (points: Points, ms: number): Points => points.filter(([x]) => x <= ms);
const line = (y: number): Points => [
  [0, y],
  [800, y],
];

const NORMAL = windowCurve(40, RTT, { 17: 'loss' });
const LOSSY = windowCurve(40, RTT, { 9: 'loss', 14: 'loss', 20: 'loss', 27: 'timeout' });
const FAR = windowCurve(10, 80, {});

const main = (points: Points): CurveState => ({ label: 'Congestion window (cwnd)', look: 'main', points });
const receive = (points: Points): CurveState => ({ label: 'Receive window (rwnd)', look: 'limit', points });
const ghost: CurveState = { label: 'Before, for comparison', look: 'ghost', points: NORMAL };
const flag = (x: number, y: number, text: string, side: FlagState['side'], bad = false): FlagState => ({ x, y, text, side, ...(bad ? { tone: 'bad' as const } : {}) });

const at = (points: Points, round: number, rtt = RTT): number => points.find(([x]) => x === round * rtt)?.[1] ?? 0;
const draw = (cwnd: Points, more: Patch<SceneState> = {}): Patch<SceneState> => ({ ...more, curves: { ...more.curves, cwnd: main(cwnd) } });

const works: Step[] = [
  {
    id: 'two-limits',
    title: 'Two limits, and the lower one counts',
    caption: 'The receive window is what the receiver has room for. It says so in every packet. The congestion window is what the sender thinks the network can take. Nobody tells it. It has to find out.',
    set: draw(upTo(NORMAL, 0), { curves: { rwnd: receive(line(RWND)) } }),
  },
  {
    id: 'slow-start',
    title: 'Slow start: double every round trip',
    caption: 'For every segment confirmed, the sender may send one more. So the window doubles with each round trip: 1, 2, 4, 8, 16, 32. Real systems start at 10. The name is odd, as this is the fast part.',
    set: draw(upTo(NORMAL, 100), { flags: { a: flag(60, 8, 'doubling', 'right') } }),
  },
  {
    id: 'avoidance',
    title: 'Then carefully, one at a time',
    caption: 'At a threshold the sender becomes careful and adds one segment per round trip. It is looking for the limit without crashing into it.',
    set: draw(upTo(NORMAL, 340), { flags: { a: null, b: flag(100, THRESHOLD, 'threshold: 32', 'above') } }),
  },
  {
    id: 'loss',
    title: 'A lost packet means "too much"',
    caption: 'A queue somewhere on the path is full, and a router drops a packet. The sender notices the gap in the confirmations, sends it again, and halves its window. TCP reads loss as a message.',
    set: draw(upTo(NORMAL, 360), { flags: { b: null, c: flag(340, PATH_FULL, 'packet lost', 'right', true) } }),
  },
  {
    id: 'sawtooth',
    title: 'And it climbs again',
    caption: 'Up slowly, down by half, up again. This saw shape is normal and healthy. It is how many senders share one link without a referee. CUBIC, the default on Linux, climbs back faster.',
    set: draw(NORMAL),
  },
  {
    id: 'throughput',
    title: 'Speed is window divided by round trip',
    caption: 'A window of 33 segments of 1460 bytes, every 20 ms, is about 19 Mbit/s. A faster cable does not change that sum. A larger window or a shorter round trip does.',
    set: { flags: { c: null, d: flag(560, 32, '33 segments per 20 ms', 'below') } },
  },
];

const lossy: Step[] = [
  {
    id: 'first',
    title: 'One packet is lost early',
    caption: 'This time the path is not full. A weak Wi-Fi signal damaged the packet. The sender cannot tell the difference, so it halves the window all the same.',
    set: draw(upTo(LOSSY, 200), { curves: { rwnd: receive(line(RWND)), ghost }, flags: { a: flag(180, at(LOSSY, 9), 'lost', 'above', true) } }),
  },
  {
    id: 'again',
    title: 'More losses keep it low',
    caption: 'Each loss halves the window before it has recovered from the last one. A loss rate of one percent sounds small, but on a long path it can ruin the speed.',
    set: draw(upTo(LOSSY, 540), { flags: { b: flag(280, at(LOSSY, 14), 'lost', 'above', true), c: flag(400, at(LOSSY, 20), 'lost', 'above', true) } }),
  },
  {
    id: 'timeout',
    title: 'Silence is worse than a gap',
    caption: 'If no confirmations come at all, the sender waits for a timer and starts again from one segment. The line falls to the floor. To a user this feels like a stall.',
    set: draw(LOSSY, { flags: { d: flag(540, at(LOSSY, 27), 'timeout', 'above', true) } }),
  },
  {
    id: 'confirm',
    title: 'Look for retransmissions',
    caption: 'On Linux, `ss -ti dst 203.0.113.10` shows `cwnd`, `rtt` and `retrans` for a live connection. A small `cwnd` with a growing `retrans` count points to loss, not to a slow server.',
  },
];

const far: Step[] = [
  {
    id: 'four-times',
    title: 'Same sender, server four times further away',
    caption: 'The round trip is now 80 ms, not 20. The rules have not changed. But every step takes one round trip, so everything happens four times more slowly.',
    set: draw(upTo(FAR, 80), { curves: { rwnd: receive(line(RWND)), ghost } }),
  },
  {
    id: 'slow-ramp',
    title: 'The start alone takes 400 ms',
    caption: 'The near connection reached 32 segments after 100 ms. Short downloads are over before the window has opened, so a user far away never sees the full speed.',
    set: draw(upTo(FAR, 400), { flags: { a: flag(400, at(FAR, 5, 80), '32 segments, at last', 'above') } }),
  },
  {
    id: 'ceiling',
    title: 'Even a full window gives less',
    caption: 'If the receive window stays at 52 segments, the best possible speed is 52 × 1460 bytes per 80 ms, or 7.6 Mbit/s, on any cable. Bandwidth times round trip tells you the window you need.',
    set: draw(FAR, { flags: { a: null, b: flag(500, RWND, 'the most this window allows', 'above') } }),
  },
  {
    id: 'confirm',
    title: 'Measure the round trip first',
    caption: 'Run `ping` for the round trip and `ss -ti` for the window. To help, move the content closer with a CDN, keep connections open so the window stays large, and allow larger buffers.',
  },
];

const FULL_BUFFER: Points = [
  [0, 52],
  [200, 52],
  [200, 24],
  [400, 24],
  [400, 6],
  [600, 6],
  [600, 0],
  [800, 0],
];

const slowReader: Step[] = [
  {
    id: 'fine',
    title: 'The network is fine, the reader is busy',
    caption: 'The receiving program does something else and does not read its data. What arrives piles up in a buffer in its operating system.',
    set: draw(upTo(NORMAL, 200), { curves: { rwnd: receive(FULL_BUFFER.slice(0, 2)) } }),
  },
  {
    id: 'shrinks',
    title: 'The receiver says: less, please',
    caption: 'With every confirmation it announces how much room is left. The sender has to obey, even though its own congestion window would allow more. This is flow control.',
    set: { curves: { cwnd: main(upTo(NORMAL, 340)), rwnd: receive(FULL_BUFFER.slice(0, 6)) }, flags: { a: flag(300, 24, 'room is shrinking', 'below') } },
  },
  {
    id: 'zero',
    title: 'Window zero: stop',
    caption: 'The buffer is full. The sender waits and asks now and then whether there is room again. Nothing is lost and nothing is broken, but no data moves.',
    set: { curves: { rwnd: receive(FULL_BUFFER) }, flags: { a: null, b: flag(690, 0, 'must wait', 'above', true) } },
  },
  {
    id: 'confirm',
    title: 'Look at the receive queue',
    caption: 'On the receiving machine, `ss -tn` shows `Recv-Q`. A number that stays high means that the program is not reading. Fix the program. The network cannot help.',
  },
];

const stage: PlotStage = {
  kind: 'plot',
  x: { label: 'milliseconds', max: 800, ticks: [0, 200, 400, 600, 800] },
  y: { label: 'segments in flight', max: 60, ticks: [0, 20, 40, 60] },
};

export const A7: Scene = {
  id: 'A7',
  title: 'Flow and congestion control',
  question: 'Why does throughput rise and fall?',
  views: [
    {
      id: 'window',
      label: 'The window',
      stage,
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'loss', label: 'More packet loss', steps: lossy },
        { id: 'far', label: 'Longer round trip', steps: far },
        { id: 'slow-reader', label: 'Slow receiver', steps: slowReader },
      ],
    },
  ],
};
