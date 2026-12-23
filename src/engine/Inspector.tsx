import { LAYERS } from './layers';
import { changedFields } from './state';
import { LAYER_IDS, type Headers, type SceneState } from './types';

interface Carrier {
  name: string;
  headers: Headers;
  outer?: Headers | undefined;
}

const find = (state: SceneState | undefined, id: string): Carrier | undefined => {
  const packet = state?.packets[id];
  if (packet) return { name: packet.name, headers: packet.headers, outer: packet.outer };
  const message = state?.messages[id];
  return message && { name: message.label, headers: message.headers };
};

/** The packet to open on: the one the step is about, or the newest there is. */
export function defaultPacket(state: SceneState, before: SceneState | undefined, wanted?: string): string | undefined {
  if (wanted) return wanted;
  const packets = Object.keys(state.packets);
  const messages = Object.keys(state.messages);
  return (
    packets.find((id) => !before?.packets[id]) ??
    messages.findLast((id) => !before?.messages[id]) ??
    packets.at(-1) ??
    messages.at(-1)
  );
}

function Blocks({ headers, old }: { headers: Headers; old: Headers | undefined }) {
  return (
    <>
      {LAYER_IDS.map((layer) => {
        const header = headers[layer];
        if (!header) return null;
        const changed = changedFields(old?.[layer]?.fields, header.fields);
        return (
          <div key={layer} class={`header-block l-${layer}${header.absent ? ' absent' : ''}`}>
            <p class="header-name">
              <span class="chip">{header.code ?? LAYERS[layer].code}</span> {header.name}
              {header.sealed ? <span class="header-flag">encrypted</span> : null}
            </p>
            <dl>
              {Object.entries(header.fields).map(([name, value]) => (
                <div key={name} class={name in changed ? 'field changed' : 'field'}>
                  <dt>{name}</dt>
                  <dd>
                    {value}
                    {changed[name] ? (
                      <span class="was">
                        {' '}
                        was <s>{changed[name]}</s>
                      </span>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
    </>
  );
}

interface Props {
  id: string | undefined;
  state: SceneState;
  before: SceneState | undefined;
  open: boolean;
  onToggle: () => void;
  bodyId: string;
}

export function Inspector({ id, state, before, open, onToggle, bodyId }: Props) {
  const carrier = id ? find(state, id) : undefined;
  const old = id ? find(before, id) : undefined;
  return (
    <section class={`inspector${open ? ' open' : ''}`} aria-label="Packet inspector">
      <button type="button" class="inspector-toggle needs-js" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span>Inspect the headers</span>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>
      <div class="inspector-body" id={bodyId}>
        <h4 class="inspector-title">{carrier ? carrier.name : 'No packet at this step'}</h4>
        {carrier ? <Blocks headers={carrier.headers} old={old?.headers} /> : null}
        {carrier?.outer ? (
          <>
            <h5 class="inspector-outer">Wrapped in</h5>
            <Blocks headers={carrier.outer} old={old?.outer} />
          </>
        ) : null}
      </div>
    </section>
  );
}
