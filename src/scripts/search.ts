import MiniSearch from 'minisearch';
import type { SearchDoc } from '../lib/search-docs';

const LIMIT = 12;

export function buildIndex(docs: SearchDoc[]): MiniSearch<SearchDoc> {
  const index = new MiniSearch<SearchDoc>({
    fields: ['title', 'keywords', 'text'],
    storeFields: ['url', 'title', 'place', 'text'],
    searchOptions: { boost: { title: 4, keywords: 2 }, prefix: true, fuzzy: (word) => (word.length > 4 ? 0.2 : false), combineWith: 'AND' },
  });
  index.addAll(docs);
  return index;
}

/** The part of the text around the first match. */
export function excerpt(text: string, query: string, length = 130): string {
  const first = query.trim().toLowerCase().split(/\s+/)[0] ?? '';
  const at = Math.max(0, text.toLowerCase().indexOf(first));
  const start = at < length / 2 ? 0 : text.lastIndexOf(' ', at - length / 3) + 1;
  if (start + length >= text.length) return `${start > 0 ? '… ' : ''}${text.slice(start)}`;
  const cut = text.slice(start, text.lastIndexOf(' ', start + length));
  return `${start > 0 ? '… ' : ''}${cut} …`;
}

export async function setUpSearch(dialog: HTMLDialogElement): Promise<void> {
  const input = dialog.querySelector<HTMLInputElement>('#search-input');
  const list = dialog.querySelector<HTMLUListElement>('#search-results');
  const status = dialog.querySelector<HTMLElement>('#search-status');
  if (!input || !list || !status) return;

  status.textContent = 'Loading the index…';
  let index: MiniSearch<SearchDoc>;
  try {
    const response = await fetch(dialog.dataset['index'] ?? '');
    if (!response.ok) throw new Error(String(response.status));
    index = buildIndex((await response.json()) as SearchDoc[]);
  } catch {
    status.textContent = 'The search index did not load. Close this and try again.';
    throw new Error('search index');
  }

  const show = (): void => {
    const query = input.value.trim();
    const hits = query ? index.search(query) : [];
    status.textContent = !query
      ? 'Try "TTL", "handshake" or "connection refused".'
      : hits.length === 0
        ? `Nothing found for "${query}". Check the spelling or use fewer words.`
        : `${hits.length} ${hits.length === 1 ? 'result' : 'results'}${hits.length > LIMIT ? `, best ${LIMIT} shown` : ''}`;
    list.replaceChildren(
      ...hits.slice(0, LIMIT).map((hit) => {
        const doc = hit as unknown as SearchDoc;
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = doc.url;
        for (const [name, text] of [['title', doc.title], ['place', doc.place], ['text', excerpt(doc.text, query)]] as const) {
          const line = document.createElement('span');
          line.className = `search-${name}`;
          line.textContent = text;
          link.append(line, ' ');
        }
        item.append(link);
        return item;
      }),
    );
  };

  input.addEventListener('input', show);
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const stops: HTMLElement[] = [input, ...list.querySelectorAll('a')];
    const now = stops.indexOf(document.activeElement as HTMLElement);
    const next = stops[now + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  });
  // A result on this same page changes only the hash, so close by hand.
  list.addEventListener('click', () => dialog.close());
  show();
}
