import { load, loadMarks, save, saveMarks } from './store';

const $ = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const root = document.documentElement;

/* Theme: light unless the reader chooses dark. */
const theme = $<HTMLButtonElement>('theme');
const showTheme = (): void => theme?.setAttribute('aria-pressed', String(root.dataset['theme'] === 'dark'));
theme?.addEventListener('click', () => {
  const next = root.dataset['theme'] === 'dark' ? 'light' : 'dark';
  root.dataset['theme'] = next;
  save('theme', next);
  showTheme();
});
showTheme();

/* Search: the library and the index load the first time it opens. */
const dialog = $<HTMLDialogElement>('search');
let ready: Promise<void> | undefined;
const openSearch = (): void => {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  $('search-input')?.focus();
  ready ??= import('./search')
    .then((m) => m.setUpSearch(dialog))
    .catch(() => {
      ready = undefined;
    });
};
$('open-search')?.addEventListener('click', openSearch);
$('close-search')?.addEventListener('click', () => dialog?.close());
dialog?.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});
document.addEventListener('keydown', (event) => {
  const typing = (event.target as HTMLElement).closest('input, textarea, select, [contenteditable]');
  const slash = event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey;
  const palette = event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey);
  if (!slash && !palette) return;
  event.preventDefault();
  openSearch();
});

/* Copy buttons. */
document.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]');
  if (!button) return;
  const say = (text: string): void => {
    button.textContent = text;
    setTimeout(() => (button.textContent = 'Copy'), 1800);
  };
  navigator.clipboard.writeText(button.dataset['copy'] ?? '').then(
    () => say('Copied'),
    () => say('Select it by hand'),
  );
});

/* Definitions on hover and focus. Without this script they are links to the glossary. */
const tip = $('tip');
if (tip) {
  let owner: HTMLElement | null = null;
  let timer = 0;
  const hide = (): void => {
    clearTimeout(timer);
    owner?.removeAttribute('aria-describedby');
    owner = null;
    tip.hidden = true;
  };
  const place = (link: HTMLElement): void => {
    const at = link.getClientRects()[0] ?? link.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const above = at.top - box.height - 8;
    tip.style.left = `${Math.max(12, Math.min(at.left, innerWidth - box.width - 12))}px`;
    tip.style.top = `${above > 60 ? above : at.bottom + 8}px`;
  };
  const show = (link: HTMLElement): void => {
    clearTimeout(timer);
    if (owner === link) return;
    hide();
    owner = link;
    tip.textContent = link.dataset['def'] ?? '';
    tip.hidden = false;
    link.setAttribute('aria-describedby', 'tip');
    place(link);
  };
  const term = (event: Event): HTMLElement | null => (event.target as HTMLElement).closest<HTMLElement>('.term');
  document.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse') return;
    const link = term(event);
    if (link) show(link);
    else if ((event.target as HTMLElement).closest('#tip')) clearTimeout(timer);
    else if (owner) {
      clearTimeout(timer);
      timer = window.setTimeout(hide, 180);
    }
  });
  document.addEventListener('focusin', (event) => {
    const link = term(event);
    if (link?.matches(':focus-visible')) show(link);
    else hide();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });
  // Moving to a term with Tab often scrolls the page. The definition has to follow it.
  const onScroll = (): void => {
    if (!owner) return;
    if (owner === document.activeElement) place(owner);
    else hide();
  };
  addEventListener('scroll', onScroll, { passive: true });
}

/* The text version of each animation. */
for (const button of document.querySelectorAll<HTMLButtonElement>('.transcript-toggle')) {
  button.addEventListener('click', () => {
    const open = button.parentElement?.classList.toggle('open') ?? false;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Hide the text version' : 'Read this animation as text';
  });
}

/* Links to a step. The player only loads near the screen, so bring its figure there. */
const showStep = (): void => {
  const id = /^#(a\d+)\./.exec(location.hash)?.[1];
  if (id) $(id)?.scrollIntoView({ block: 'start', behavior: 'instant' });
};
showStep();
addEventListener('hashchange', showStep);

/* Progress. */
const done = loadMarks('done');
const mark = $<HTMLButtonElement>('mark-done');
const showDone = (): void => {
  for (const item of document.querySelectorAll<HTMLElement>('[data-lesson]')) {
    const slug = item.dataset['lesson'] ?? '';
    item.classList.toggle('done', done.has(slug));
    const flag = item.querySelector<HTMLElement>('.done-flag');
    if (flag) flag.hidden = !done.has(slug);
  }
  if (mark) {
    const is = done.has(mark.value);
    mark.setAttribute('aria-pressed', String(is));
    mark.textContent = is ? 'Done. Mark as not done' : 'Mark this lesson as done';
  }
};
mark?.addEventListener('click', () => {
  if (!done.delete(mark.value)) done.add(mark.value);
  saveMarks('done', done);
  showDone();
});
showDone();

/* The casebook: which cases are solved, and one at random. */
const random = $<HTMLButtonElement>('random-case');
if (random) {
  const cases = [...document.querySelectorAll<HTMLElement>('[data-case]')];
  const solved = loadMarks('solved');
  const show = (): void => {
    let count = 0;
    for (const item of cases) {
      const is = solved.has(item.id);
      if (is) count += 1;
      const flag = item.querySelector<HTMLElement>('.done-flag');
      if (flag) flag.hidden = !is;
      const button = item.querySelector<HTMLButtonElement>('.case-solve');
      button?.setAttribute('aria-pressed', String(is));
      if (button) button.textContent = is ? 'Solved. Mark as not solved' : 'Mark as solved';
    }
    const status = $('solved-count');
    if (status) status.textContent = `${count} of ${cases.length} solved`;
  };
  document.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.case-solve');
    if (!button) return;
    if (!solved.delete(button.value)) solved.add(button.value);
    saveMarks('solved', solved);
    show();
  });
  random.addEventListener('click', () => {
    const here = location.hash.slice(1);
    const open = cases.filter((item) => !solved.has(item.id) && item.id !== here);
    const pick = (open.length > 0 ? open : cases)[Math.floor(Math.random() * (open.length || cases.length))];
    if (!pick) return;
    location.hash = pick.id;
    // Screen readers and the Tab key continue from the case, not from the button.
    const title = pick.querySelector('h3');
    title?.setAttribute('tabindex', '-1');
    title?.focus({ preventScroll: true });
  });
  show();
}

/* The glossary: show only the terms that contain what was typed. */
const find = $<HTMLInputElement>('glossary-filter');
if (find) {
  const terms = [...document.querySelectorAll<HTMLElement>('[data-find]')];
  const groups = [...document.querySelectorAll<HTMLElement>('.glossary section')];
  const show = (): void => {
    const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const item of terms) {
      item.hidden = !words.every((word) => item.dataset['find']?.includes(word));
      if (!item.hidden) count += 1;
    }
    for (const group of groups) group.hidden = !group.querySelector('[data-find]:not([hidden])');
    const status = $('glossary-count');
    if (status) status.textContent = count === 0 ? 'No term contains this' : `${count} ${count === 1 ? 'term' : 'terms'}`;
  };
  find.addEventListener('input', show);
  // A link to a term that is filtered out would lead nowhere.
  addEventListener('hashchange', () => {
    if (!find.value) return;
    find.value = '';
    show();
    $(location.hash.slice(1))?.scrollIntoView();
  });
  if (find.value) show();
}

/* A link to a question opens it. */
const openTarget = (): void => {
  const target = location.hash.length > 1 ? $(decodeURIComponent(location.hash.slice(1))) : null;
  if (target instanceof HTMLDetailsElement) target.open = true;
};
openTarget();
addEventListener('hashchange', openTarget);

/* The contents page: one path, one layer, or everything. A link can ask for either. */
const filters = document.querySelector<HTMLFormElement>('#filters');
if (filters) {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-paths]')];
  const parts = [...document.querySelectorAll<HTMLElement>('.part')];
  const count = $('filter-count');
  const apply = (): void => {
    const data = new FormData(filters);
    const path = String(data.get('path') ?? '');
    const layer = String(data.get('layer') ?? '');
    let shown = 0;
    for (const row of rows) {
      const fits =
        (!path || row.dataset['paths']?.split(' ').includes(path)) && (!layer || row.dataset['layers']?.split(' ').includes(layer));
      row.hidden = !fits;
      if (fits) shown += 1;
    }
    for (const part of parts) part.hidden = !part.querySelector('[data-paths]:not([hidden])');
    if (count) count.textContent = shown === rows.length ? `All ${shown} lessons` : `${shown} of ${rows.length} lessons`;
  };
  const asked = new URLSearchParams(location.search);
  const pick = (name: string, value: string | null | undefined): void => {
    const radio = value ? filters.querySelector<HTMLInputElement>(`input[name="${name}"][value="${CSS.escape(value)}"]`) : null;
    if (radio) radio.checked = true;
  };
  pick('layer', asked.get('layer'));
  // Someone who follows a link to one layer wants all of it, not only what is on their route.
  if (!asked.has('layer')) pick('path', asked.get('path') ?? load('path'));
  if (asked.has('path')) save('path', String(new FormData(filters).get('path') ?? ''));
  filters.addEventListener('change', () => {
    save('path', String(new FormData(filters).get('path') ?? ''));
    // What the link asked for no longer holds, and a reload should not bring it back.
    if (location.search) history.replaceState(null, '', location.pathname);
    apply();
  });
  apply();
}

/* Offline copy. Only in a real build, where the worker exists. */
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/sw.js`).catch(() => {
      // The site works without it.
    });
  });
}
