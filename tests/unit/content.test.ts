import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GLOSSARY } from '~/data/glossary';
import { LESSONS, lessonBySlug, PATHS } from '~/data/lessons';
import { mdxToText, sections } from '~/lib/search-docs';
import { buildIndex, excerpt } from '~/scripts/search';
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
  it('has 23 lessons with different addresses', () => {
    expect(LESSONS).toHaveLength(23);
    expect(new Set(LESSONS.map((l) => l.slug)).size).toBe(23);
  });

  it('has the two reading paths from the brief', () => {
    expect(PATHS.software.lessons).toEqual([1, 2, 4, 6, 8, 9, 11, 13, 14, 22, 23]);
    expect(PATHS.security.lessons).toEqual([1, 2, 3, 6, 8, 10, 11, 12, 15, 16, 17, 18, 19, 20, 23]);
  });

  it('gives every glossary term a real lesson', () => {
    for (const [id, term] of Object.entries(GLOSSARY)) expect(() => lessonBySlug(term.lesson), id).not.toThrow();
  });
});

describe.each(lessons)('lesson $slug', ({ slug, text }) => {
  it('follows the template', () => {
    expect(sections(text).map((s) => s.heading)).toEqual(TEMPLATE);
  });

  it('has three to five questions', () => {
    const count = text.match(/<Check /g)?.length ?? 0;
    expect(count).toBeGreaterThanOrEqual(3);
    expect(count).toBeLessThanOrEqual(5);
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

describe('addresses in lessons and scenes', () => {
  const scenes = readdirSync(new URL('../../src/scenes/', import.meta.url)).map((f) => ({
    slug: f,
    text: readFileSync(new URL(`../../src/scenes/${f}`, import.meta.url), 'utf8'),
  }));

  // 128.0.0.0/1 is half of the address space: VPN clients use it as a route, not as a host.
  const safe = /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.|0\.0\.0\.0|169\.254\.|255\.|224\.|100\.64\.0\.0|128\.0\.0\.0$)/;

  it.each([...lessons, ...scenes])('are private or for documentation: $slug', ({ text }) => {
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

  it('cuts the text around the match', () => {
    const text = `${'word '.repeat(60)}needle ${'word '.repeat(60)}`;
    expect(excerpt(text, 'needle')).toContain('needle');
    expect(excerpt(text, 'needle')).toMatch(/^… word .* word …$/);
    expect(excerpt('short', 'x')).toBe('short');
  });
});
