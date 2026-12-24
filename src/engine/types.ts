/**
 * A scene is plain data. It holds no functions, so it can be passed to an island
 * as props, printed as text, and tested without a browser.
 *
 * Read docs/ANIMATION_GUIDE.md before adding one.
 */

/** Layers that own a colour, from the top of the stack down. */
export const LAYER_IDS = ['l7', 'tls', 'l4', 'l3', 'l2'] as const;
export type LayerId = (typeof LAYER_IDS)[number];

/** A value for each of the two layouts: wide (desktop) and narrow (phone). */
export interface Dual<T> {
  wide: T;
  narrow: T;
}
export type LayoutName = keyof Dual<unknown>;

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  w: number;
  h: number;
}

/* ------------------------------------------------------------------ state */

/** One protocol header (or the data itself) carried by a packet. */
export interface HeaderState {
  /** Full name for the inspector, for example "IPv4". */
  name: string;
  /** Short name drawn on the packet, for example "IP". */
  short: string;
  /** The one value worth reading at a glance. Seven characters at most. */
  line?: string;
  /** Replaces `line` in the wide layout. Sixteen characters at most. */
  detail?: string;
  /** Second value for the wide layout, beside the short name. Seven at most. */
  tag?: string;
  /** Shown in the inspector, in this order. */
  fields: Record<string, string>;
  /** Shown in the inspector in place of the layer's code. ESP has the colour of encryption, but it is not TLS. */
  code?: string;
  /** The bytes are here, but whoever holds the packet cannot read them. */
  sealed?: boolean;
  /** The layer is deliberately missing. Drawn as an empty, dashed cell. */
  absent?: boolean;
  /** Its size in the packet. A wrap stage needs it for every header. */
  bytes?: number;
}

export type Headers = Partial<Record<LayerId, HeaderState>>;

export interface PacketState {
  /** What it is, for the inspector heading: "DNS query". */
  name: string;
  /** Where it is: an actor id (layers stage) or a place id (map stage). */
  at: string;
  /** Where it sets off from in the step that creates it (map stage). */
  from?: string;
  /** Text on the token in map scenes. Four characters at most. */
  tag?: string;
  layer?: LayerId;
  /** `lost` never arrives. `dropped` arrives and is thrown away. `forged` carries a lie. */
  status?: 'lost' | 'dropped' | 'forged';
  headers: Headers;
  /** What a tunnel has put around it. The headers above are then inside. */
  outer?: Headers;
}

export interface ActorState {
  /** One line under the name that changes as the scene runs. */
  note?: string;
  tone?: 'ok' | 'bad';
}

export interface LinkState {
  blocked?: boolean;
}

export interface TableRow {
  cells: string[];
  /** Simulated second at which the row expires. Drives a live TTL countdown. */
  expires?: number;
  tone?: 'hit' | 'bad';
}

export interface TableState {
  rows: Record<string, TableRow>;
}

/** An arrow in a sequence stage. Vertical positions are in rows. */
export interface MessageState {
  from: string;
  to: string;
  at: number;
  /** Rows it takes to arrive. */
  takes: number;
  label: string;
  layer: LayerId;
  /** Never arrives. */
  lost?: boolean;
  /** Small note where it sets off, such as "+3 s". Five characters at most. */
  tick?: string;
  headers: Headers;
}

/** A named stretch of time in a sequence stage, such as "TCP 40 ms". */
export interface SpanState {
  label: string;
  value?: string;
  layer: LayerId;
  from: number;
  to: number;
  tone?: 'bad';
}

/** Something that happens inside one machine in a sequence stage. */
export interface MarkState {
  lane: string;
  at: number;
  text: string;
  tone?: 'ok' | 'bad';
  /** The state a machine enters, such as "SYN-SENT". Drawn outside its lane. */
  state?: boolean;
  /** Holds for everybody from this moment. Drawn as a line across all lanes. */
  rule?: boolean;
}

export const BLOCK_ROWS = ['address', 'mask', 'network', 'last'] as const;
export type BlockRow = (typeof BLOCK_ROWS)[number];

/** One IPv4 block in a bits stage. Everything else on screen is worked out from it. */
export interface BlockState {
  address?: string;
  prefix?: number;
  show?: BlockRow[];
  /** Adds the counts and the host range. */
  facts?: boolean;
}

/** A route compared with the address in a bits stage. */
export interface RouteState {
  cidr: string;
  via: string;
  /** Bits compared so far. */
  checked?: number;
  best?: boolean;
}

/** A line in a plot stage. New points at the end are drawn as the line grows. */
export interface CurveState {
  label: string;
  points: [x: number, y: number][];
  look: 'main' | 'limit' | 'ghost';
}

/** A labelled point in a plot stage. */
export interface FlagState {
  x: number;
  y: number;
  text: string;
  side: 'left' | 'right' | 'above' | 'below';
  tone?: 'bad';
}

/** One packet in a streams stage, in the slot in which it arrives. */
export interface ChunkState {
  panel: string;
  row: string;
  slot: number;
  label: string;
  status: 'ready' | 'held' | 'lost' | 'again';
}

/** What arrives at one gauge, in its own unit. */
export interface LoadState {
  users: number;
  attack: number;
  /** The defence in front of this gauge is on. */
  shield?: boolean;
}

/** One line of `curl -w` in a waterfall stage. */
export interface TimerState {
  /** Milliseconds from the start of the request to the end of this step. */
  at: number;
  /** The part of the step that is one round trip through the network. */
  trip?: number;
  tone?: 'bad';
}

export interface SceneState {
  /** Simulated seconds since the scene began. */
  clock: number;
  actors: Record<string, ActorState>;
  links: Record<string, LinkState>;
  packets: Record<string, PacketState>;
  tables: Record<string, TableState>;
  messages: Record<string, MessageState>;
  spans: Record<string, SpanState>;
  marks: Record<string, MarkState>;
  block: BlockState;
  routes: Record<string, RouteState>;
  curves: Record<string, CurveState>;
  flags: Record<string, FlagState>;
  chunks: Record<string, ChunkState>;
  loads: Record<string, LoadState>;
  timers: Record<string, TimerState>;
}

/**
 * A JSON Merge Patch (RFC 7396): keys you name are changed, `null` removes a key,
 * and arrays are replaced whole.
 */
export type Patch<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: Patch<T[K]> | null | undefined }
    : T;

/* ----------------------------------------------------------------- stages */

export type IconName =
  | 'laptop'
  | 'browser'
  | 'chip'
  | 'switch'
  | 'router'
  | 'internet'
  | 'balancer'
  | 'server'
  | 'resolver'
  | 'nameserver';

/** Devices in a row, layers in bands. Shows who can read what. */
export interface LayersStage {
  kind: 'layers';
  actors: {
    id: string;
    name: string;
    /** Address or role, drawn small under the name. */
    detail: string;
    icon: IconName;
    /** The layers this device can read. Sets how tall it is drawn. */
    reads: LayerId[];
  }[];
}

/** Boxes joined by links. Shows who talks to whom. */
export interface MapStage {
  kind: 'map';
  size: Dual<{ w: number; h: number }>;
  groups?: { id: string; name: string; box: Dual<Box> }[];
  actors: {
    id: string;
    name: string;
    role?: string;
    icon: IconName;
    box: Dual<Box>;
    /** Fixed facts about the actor, one per line. */
    knows?: string[];
  }[];
  /** Points where a packet can rest. */
  places: Record<string, Dual<Point>>;
  links: { id: string; from: string; to: string; label?: string }[];
  tables?: {
    id: string;
    title: string;
    columns: string[];
    /** Column widths as fractions that add up to 1. */
    widths: Dual<number[]>;
    box: Dual<Box>;
    /** How many rows fit. */
    capacity: number;
    empty: string;
    /** Draw nothing until it has a row. */
    optional?: boolean;
  }[];
}

/** Lanes with time running down. Shows order and round trips. */
export interface SequenceStage {
  kind: 'sequence';
  lanes: { id: string; name: string; detail?: string; icon: IconName }[];
  rows: number;
  /** Leaves room outside the two lanes for the state of each machine. */
  states?: boolean;
}

/** The 32 bits of an address. Shows a block, or an address against a route table. */
export interface BitsStage {
  kind: 'bits';
  mode: 'block' | 'routes';
  /** The reader can move the prefix. */
  adjustable?: boolean;
}

/** One value over time. One axis each way, never two. */
export interface PlotStage {
  kind: 'plot';
  x: { label: string; max: number; ticks: number[] };
  y: { label: string; max: number; ticks: number[] };
}

/** The same packets in several panels, one row per stream. */
export interface StreamsStage {
  kind: 'streams';
  panels: { id: string; name: string; detail: string }[];
  rows: { id: string; label: string }[];
  slots: number;
}

/** Things that can run out, in the order in which a request meets them. */
export interface GaugesStage {
  kind: 'gauges';
  gauges: {
    id: string;
    name: string;
    /** What is being counted, in a few words. */
    counts: string;
    unit: string;
    limit: number;
    layer: LayerId;
    /** The defence that protects this one. */
    shield: string;
  }[];
}

/** One packet drawn large, header by header, on its way through a tunnel. */
export interface WrapStage {
  kind: 'wrap';
  stops: { id: string; name: string; detail: string; icon: IconName }[];
  /** The largest packet that fits on the way, in bytes. */
  mtu: number;
}

/** The steps of one request, one below the other, on one line of time. */
export interface WaterfallStage {
  kind: 'waterfall';
  /** In the order in which they happen. Each begins where the one before it ends. */
  phases: { id: string; name: string; timer: string; layer: LayerId }[];
}

export type Stage = LayersStage | MapStage | SequenceStage | BitsStage | PlotStage | StreamsStage | GaugesStage | WrapStage | WaterfallStage;

/* ------------------------------------------------------------------ scene */

export interface Focus {
  actors?: string[];
  /** Layers being read or changed right now. */
  layers?: LayerId[];
  /** Packet or message the inspector opens on. */
  packet?: string;
}

export interface Step {
  /** Used in links, so keep it stable once published. */
  id: string;
  title: string;
  /** One to three short sentences. `Backticks` mark code. */
  caption: string;
  focus?: Focus;
  set?: Patch<SceneState>;
}

export interface Track {
  id: string;
  /** Text on the "Break it" switch. */
  label: string;
  steps: Step[];
  /** For a sequence stage: a short story needs fewer rows than the stage has. */
  rows?: number;
}

export interface View {
  id: string;
  label: string;
  stage: Stage;
  /** The first track is the working case. The rest are the "break it" cases. */
  tracks: [Track, ...Track[]];
}

export interface Scene {
  /** A1 to A28. */
  id: string;
  title: string;
  /** The one question this animation answers. */
  question: string;
  views: [View, ...View[]];
}

/** Position in a scene. */
export interface Cursor {
  view: string;
  track: string;
  index: number;
}
