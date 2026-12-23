import type { APIRoute } from 'astro';
import { CASES, QUICK } from '../data/cases';
import { GLOSSARY } from '../data/glossary';
import { plain } from '../engine/describe';
import { stepHash } from '../engine/links';
import { href } from '../lib/paths';
import { writtenLessons } from '../lib/lessons';
import { sections, type SearchDoc } from '../lib/search-docs';
import { SCENES } from '../scenes';

/** Everything the search box knows. Fetched once, when the reader opens search. */
export const GET: APIRoute = async () => {
  const docs: Omit<SearchDoc, 'id'>[] = [];
  const shown = new Set<string>();

  for (const { lesson, entry } of await writtenLessons()) {
    const url = href(`/lessons/${lesson.slug}/`);
    const place = `Lesson ${lesson.number}: ${lesson.title}`;
    docs.push({ url, title: lesson.title, place: `Lesson ${lesson.number}`, text: `${lesson.summary} ${entry.data.description}`, keywords: entry.data.keywords.join(' ') });
    for (const s of sections(entry.body ?? '')) {
      docs.push({ url: `${url}#${s.id}`, title: s.heading, place, text: s.text, keywords: '' });
    }
    for (const id of lesson.scenes) {
      const scene = SCENES[id];
      if (!scene || shown.has(id)) continue;
      shown.add(id);
      for (const view of scene.views) {
        for (const track of view.tracks) {
          track.steps.forEach((step, index) => {
            docs.push({
              url: `${url}#${stepHash(scene, { view: view.id, track: track.id, index })}`,
              title: step.title,
              place: `Animation in lesson ${lesson.number}: ${scene.title}`,
              text: plain(step.caption),
              keywords: track.label,
            });
          });
        }
      }
    }
  }

  // The answer is not in the excerpt, but the words in it find the case.
  for (const c of CASES.flatMap((group) => group.cases)) {
    docs.push({
      url: href(`/cases/#${c.id}`),
      title: c.title,
      place: 'Casebook',
      text: plain(`${c.story} ${c.shown?.output ?? ''}`),
      keywords: plain([...c.answer, c.fix, c.confirm.command].join(' ')),
    });
  }
  for (const item of QUICK) {
    docs.push({ url: href(`/cases/#quick-${item.id}`), title: plain(item.q), place: 'Quick question', text: plain(item.a), keywords: '' });
  }

  for (const [id, term] of Object.entries(GLOSSARY)) {
    docs.push({ url: href(`/glossary/#${id}`), title: term.term, place: 'Glossary', text: term.means, keywords: term.also ?? '' });
  }

  return new Response(JSON.stringify(docs.map((doc, id) => ({ id, ...doc }))), {
    headers: { 'Content-Type': 'application/json' },
  });
};
