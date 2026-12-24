import { readdirSync, readFileSync } from 'node:fs';
import { slug as anchor } from 'github-slugger';
import { describe, expect, it } from 'vitest';
import { CASE_COUNT, CASES, QUICK } from '~/data/cases';
import { GLOSSARY } from '~/data/glossary';
import { LESSONS, lessonBySlug, PATHS } from '~/data/lessons';
import { mdxToText, sections } from '~/lib/search-docs';
import { buildIndex, excerpt, lookUp } from '~/scripts/search';
import { SCENES } from '~/scenes';

const TEMPLATE = [
  'In one minute',
  'Animation',
  'How it works',
  'For software engineers',
  'For security engineers',
  'Try it',
  'When it breaks',
  'Check yourself',
];

const folder = new URL('../../src/content/lessons/', import.meta.url);
const lessons = readdirSync(folder)
  .filter((f) => f.endsWith('.mdx'))
  .map((f) => ({ slug: f.replace('.mdx', ''), text: readFileSync(new URL(f, folder), 'utf8') }));

describe('the course', () => {
  it('has 25 lessons with different addresses', () => {
    expect(LESSONS).toHaveLength(25);
    expect(new Set(LESSONS.map((l) => l.slug)).size).toBe(25);
  });

  it('has the two reading paths from the brief, and AWS for security engineers', () => {
    expect(PATHS.software.lessons).toEqual([1, 2, 4, 6, 8, 9, 11, 13, 14, 22, 25]);
    expect(PATHS.security.lessons).toEqual([1, 2, 3, 6, 8, 10, 11, 12, 15, 16, 17, 18, 19, 20, 23, 24, 25]);
  });

  it('gives every glossary term a real lesson', () => {
    for (const [id, term] of Object.entries(GLOSSARY)) expect(() => lessonBySlug(term.lesson), id).not.toThrow();
  });
});

describe.each(lessons)('lesson $slug', ({ slug, text }) => {
  it('follows the template', () => {
    expect([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual(TEMPLATE);
  });

  it('has three to five questions', () => {
    const count = text.match(/<Check /g)?.length ?? 0;
    expect(count).toBeGreaterThanOrEqual(3);
    expect(count).toBeLessThanOrEqual(5);
  });

  it('writes links in Markdown, so that they also work below /packet-atlas/', () => {
    expect(text.match(/<a\s[^>]*href=["{]/g) ?? []).toEqual([]);
  });

  it('shows only animations that belong to it', () => {
    const shown = [...text.matchAll(/<SceneFigure id="(\w+)"/g)].map((m) => m[1] ?? '');
    expect(shown.length).toBeGreaterThan(0);
    for (const id of shown) {
      expect(SCENES[id], id).toBeDefined();
      expect(lessonBySlug(slug).scenes).toContain(id);
    }
  });
});

describe('the casebook', () => {
  const cases = CASES.flatMap((group) => group.cases);
  const reads = [...cases.flatMap((c) => c.read.map((to) => [c.id, ...to] as const)), ...QUICK.map((q) => [q.id, ...q.read] as const)];

  it('has every scenario and question of the brief', () => {
    expect(CASE_COUNT).toBe(34);
    expect(cases).toHaveLength(34);
    expect(CASES.find((g) => g.id === 'security')?.cases).toHaveLength(8);
    expect(QUICK).toHaveLength(22);
  });

  it('gives each one an address of its own', () => {
    const ids = [...CASES.map((g) => g.id), ...cases.map((c) => c.id), ...QUICK.map((q) => `quick-${q.id}`), 'quick'];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  });

  it.each(cases)('$id has hints, an answer, a command that proves it, and a lesson', (c) => {
    expect(c.hints.length).toBeGreaterThanOrEqual(2);
    expect(c.answer.length).toBeGreaterThan(0);
    expect(c.confirm.command).not.toBe('');
    expect(c.confirm.means).not.toBe('');
    expect(c.read.length).toBeGreaterThan(0);
  });

  it.each(reads)('%s links to a section that exists: %s %s', (_, slug, section) => {
    const lesson = lessons.find((l) => l.slug === slug);
    expect(lesson).toBeDefined();
    if (section !== undefined) expect(sections(lesson?.text ?? '').map((s) => s.id)).toContain(anchor(section));
  });

  it('is linked from the last lesson with the right number of cases', () => {
    const text = lessons.find((l) => l.slug === 'practice')?.text ?? '';
    expect(text).toContain(`has ${CASE_COUNT} cases`);
    for (const [, id = ''] of text.matchAll(/\/cases\/#([a-z0-9-]+)/g)) expect(cases.map((c) => c.id)).toContain(id);
  });
});

describe('addresses in lessons, cases and scenes', () => {
  const data = ['data/cases.ts', 'data/faults.ts', 'components/Atlas.astro'].map((f) => ({ slug: f, text: readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8') }));
  const scenes = readdirSync(new URL('../../src/scenes/', import.meta.url)).map((f) => ({
    slug: f,
    text: readFileSync(new URL(`../../src/scenes/${f}`, import.meta.url), 'utf8'),
  }));

  // 128.0.0.0/1 is half of the address space: VPN clients use it as a route, not as a host.
  const safe = /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.|0\.0\.0\.0|169\.254\.|255\.|224\.|100\.64\.0\.0|128\.0\.0\.0$)/;

  it.each([...lessons, ...scenes, ...data])('are private or for documentation: $slug', ({ text }) => {
    const addresses = text.match(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g) ?? [];
    expect(addresses.filter((a) => !safe.test(a))).toEqual([]);
  });
});

describe('search', () => {
  it('reduces MDX to words', () => {
    expect(mdxToText('A <Term id="ttl-dns">TTL</Term> is in `dig` output. [Read](/x/) **now**')).toBe('A TTL is in dig output. Read now');
    expect(mdxToText('<Check q="Why a cache?">\nSpeed.\n</Check>')).toContain('Why a cache?');
  });

  it('finds words, beginnings of words and small typing errors', () => {
    const docs = [
      { id: 0, url: '/a', title: 'TTL (DNS)', place: '', text: 'How long an answer may be kept.', keywords: 'time to live' },
      { id: 1, url: '/b', title: 'Handshake', place: '', text: 'SYN, SYN-ACK, ACK.', keywords: '' },
    ];
    const index = buildIndex(docs);
    expect(index.search('ttl')[0]?.id).toBe(0);
    expect(index.search('hand')[0]?.id).toBe(1);
    expect(index.search('handshkae')[0]?.id).toBe(1);
    expect(index.search('zebra')).toEqual([]);
  });

  it('ignores small words, puts exact names first, and falls back to some of the words', () => {
    const doc = (id: number, title: string, text: string) => ({ id, url: `/${id}`, title, place: '', text, keywords: '' });
    const index = buildIndex([doc(0, 'Someone puts a PC in the wrong VLAN', 'vlan vlan vlan'), doc(1, 'VLAN', 'One switch, split into several.'), doc(2, 'Routing', 'Between networks.')]);
    expect(lookUp(index, 'vlan')[0]?.id).toBe(1);
    expect(lookUp(index, 'what is routing')[0]?.id).toBe(2);
    expect(lookUp(index, 'routing zebra')[0]?.id).toBe(2);
    expect(lookUp(index, 'zebra')).toEqual([]);
  });

  it('splits a lesson at its headings, and numbers headings that come twice', () => {
    const parts = sections('Intro\n## How it works\n### The `ttl` field\nCounts down.\n```bash\n## not a heading\n```\n## Try it\nOne.\n### Try it\nTwo.');
    expect(parts.map((s) => s.id)).toEqual(['the-ttl-field', 'try-it', 'try-it-1']);
    expect(parts[0]?.heading).toBe('The ttl field');
    expect(parts[0]?.text).toContain('not a heading');
  });

  it('cuts the text around the match', () => {
    const text = `${'word '.repeat(60)}needle ${'word '.repeat(60)}`;
    expect(excerpt(text, 'needle')).toContain('needle');
    expect(excerpt(text, 'needle')).toMatch(/^… word .* word …$/);
    expect(excerpt('short', 'x')).toBe('short');
  });
});
