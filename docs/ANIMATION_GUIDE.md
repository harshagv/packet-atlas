# How to add an animation

An animation is a data file. The engine draws it, moves it, and gives it controls, step links, a header inspector and a text version. You should not need to touch `src/engine`.

## The idea

A **scene** answers one question. It has one or more **views**. A view has a **stage**, which is the fixed drawing, and one or more **tracks**. The first track shows everything working. Every other track is a "Break it" case. A track is a list of **steps**.

A step has a title, a caption, and `set`: the changes it makes to the state. The state at step n is the result of applying the changes of steps 0 to n in order. Nothing else feeds into it. That is why going back, jumping and scrubbing always give the same picture.

`set` works like a JSON Merge Patch (RFC 7396). Name only what changes. `null` removes something.

## Add one in five steps

1. Create `src/scenes/A99-my-topic.ts` and export a `Scene`. Copy the shape of a finished scene that uses the same stage (see below). The [types](../src/engine/types.ts) explain each field. [shared.ts](../src/scenes/shared.ts) has helpers for headers and safe MAC addresses.
2. Add it to [src/scenes/index.ts](../src/scenes/index.ts).
3. Put `<SceneFigure id="A99" />` in the lesson.
4. Run `npm run test:unit`. Every scene in the index is tested without more work from you.
5. Run `npm run dev`. Look at every step at 390 px and at 1440 px, in both themes.

```ts
{
  id: 'switch-learns',            // part of the link: a2.lan.works.switch-learns
  title: 'The switch learns a port',
  caption: 'The frame came in on port 1, so the sender must be behind port 1.',
  focus: { actors: ['switch'], packet: 'frame' },
  set: {
    packets: { frame: { at: 'switch' } },
    tables: { mac: { rows: { a: { cells: ['00:00:5e:00:53:0a', '1'] } } } },
  },
}
```

## Choose a stage

| Stage | Use it for | Example |
| --- | --- | --- |
| `layers` | One packet that gains, loses or changes headers as it passes devices | A1, one packet; A18 |
| `map` | Things in places, links between them, tables that fill up | A2, A9, A25, A27, A28 |
| `sequence` | Who sends what to whom, over time | A1, full timeline; A6, one connection |
| `bits` | The 32 bits of an address, as a block or against a route table | A4, A5 |
| `plot` | One value over time | A7 |
| `streams` | The same packets in several panels, to compare who waits | A8 |
| `gauges` | Several limits side by side, and which one is full | A19 |
| `waterfall` | One request, step by step, and how long each step took | A26 |
| `wrap` | One packet drawn large, with every header and its size, on its way through a tunnel | A20; A23, between hosts |

Positions are given twice, as `{ wide, narrow }`. The wide drawing is used when the stage has at least 840 px. The narrow one is a layout of its own, about 358 units across. It is not a smaller copy.

### Good to know

- **Where packets rest (`map`).** Give each place on the edge of a box. The engine moves the packet out, so that it touches the box and hides no text.
- **Packets that fail (`map`).** `lost` stops on the way. `dropped` arrives and is thrown away. `forged` carries a lie. Choose the true one: it tells the reader where to look.
- **Tables that appear later (`map`).** `optional: true` draws nothing until the table has a row.
- **States beside the lanes (`sequence`).** `states: true` leaves room outside two lanes, for names such as `TIME-WAIT`.
- **A line across all lanes (`sequence`).** A mark with `rule: true` says that something holds for everybody from that moment, such as "Encrypted from here on".
- **Short stories (`sequence`).** A track can set its own `rows`, so that a case with three messages does not leave an empty drawing.
- **A prefix the reader can move (`bits`).** `adjustable: true` adds a slider and a handle on the drawing. The steps stay as they are.
- **A packet inside a packet.** `headers` is the original packet. `outer` holds the headers that a tunnel has put around it. Remove them with `outer: null`. The inspector and the text version then say "Wrapped in". In `map`, the packet gets a second ring. A header that encrypts but is not TLS, such as ESP, goes under `tls` with `code: 'ENC'`.
- **Sizes (`wrap`).** Every header needs `bytes`. The bar adds them up and compares them with `mtu`. An Ethernet header on the very outside is not counted, because an MTU does not count it either. Show exactly one packet.
- **Loads (`gauges`).** `loads` gives each gauge its `users`, its `attack`, and `shield: true` when the defence is on. The engine works out how many users still get an answer: the fullest gauge decides. Say in the caption that the numbers are invented.
- **Times (`waterfall`).** `timers` gives each step only the moment at which it ended (`at`, in milliseconds, the way `curl -w` counts), and `trip` for the part of it that is one round trip. Where a bar begins, how long it is and how far the axis goes are worked out. Use times that you measured. `tone: 'bad'` marks the step that takes too long.
- **Names of cases.** All "Break it" cases of a scene stand in one row, whichever view they belong to. Give each its own name. A test checks this.
- **Curves (`plot`).** Compute the points in the scene file with a small function, and say in the caption that the numbers are simplified. One axis each way, never two.

If none of these fits, add a new stage in `src/engine/stages`. That is a change to the engine, so discuss it first.

## Rules

- **One step, one idea.** The caption says what happened and why it matters. At most 330 characters.
- **The caption is enough.** Someone who cannot see the picture should still learn the point.
- **Colour means a layer.** L7 blue, TLS purple, L4 green, L3 orange, L2 teal. Red means broken. Nothing else has a colour. Every colour comes with a label, a pattern or an icon.
- **Safe addresses.** 00:00:5e:00:53:00 to :ff for MAC addresses. `example.com`, 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24 and 2001:db8::/32 for public ones. RFC 1918 for private ones.
- **A broken case ends with proof.** Its last step names the command that confirms the cause.
- **Keep ids stable.** People link to them.

## What the engine does for you

- Play, pause, previous, next, restart, speed, scrubber, and the arrow, Home and End keys.
- Nothing in a lesson plays by itself. Playing stops when the drawing leaves the screen.
- With `prefers-reduced-motion`, steps change at once and nothing glides.
- The whole scene is also in the page as text. Readers without JavaScript get that text and the first picture.

## What the tests check

- Each step has a title and a caption, and refers only to things that exist.
- Each step draws in both layouts, and so does the point halfway to the next one.
- Going forward, going back and jumping give the same state.
- In a browser at 390 px and 1440 px: no text overlaps, leaves its box or the drawing, or is hidden by a packet, and none is smaller than 11 px.

They cannot tell you whether the drawing is clear. Look at it.

## The drawing at the top of the home page

The five maps are not a scene. They introduce the site, so they have their own small files: [atlas.ts](../src/lib/atlas.ts) holds the places, the story and the geometry as pure functions, [Atlas.astro](../src/components/Atlas.astro) draws them, and [home.ts](../src/scripts/home.ts) moves them.

This is the only drawing that plays by itself. It may do that because nothing in it can be missed: the scroll journey further down tells the same story with full captions. It has a pause button, it stops when it leaves the screen, and with `prefers-reduced-motion` it stands still and shows every stage at once. The tests compare it with A1: the same devices read the same layers, and there is no TLS after the load balancer.

## Colours

The five layer colours were picked by a search, not by eye. In the light theme every pair stays apart for readers with protanopia and deuteranopia (smallest difference 11.3, target 8). In the dark theme the smallest is 10.2. The values are in [tokens.css](../src/styles/tokens.css). If you change one, check all pairs again.
