import Slugger from 'github-slugger';

export interface SearchDoc {
  id: number;
  url: string;
  title: string;
  /** Where the result lives, for example "Lesson 8: DNS". */
  place: string;
  text: string;
  keywords: string;
}

/** Reduces MDX to its words. Good enough for searching, never shown as is. */
export function mdxToText(source: string): string {
  return source
    .replace(/^import .*$/gm, ' ')
    .replace(/<[A-Za-z/][^>]*?\b(?:q|command|output|title)=(?:"([^"]*)"|\{`([^`]*)`\})/g, ' $1 $2 ')
    .replace(/<\/?[A-Za-z][^>]*>/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[{}[\]`*|>#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits a lesson at its headings, so a result can open the right section. Code blocks can hold lines that begin with "#". */
export function sections(body: string): { heading: string; id: string; text: string }[] {
  const slugger = new Slugger();
  const parts: { heading: string; id: string; lines: string[] }[] = [];
  let code = false;
  for (const line of body.split('\n')) {
    if (line.startsWith('```')) code = !code;
    const heading = code ? undefined : /^###? (.+)$/.exec(line)?.[1]?.trim();
    if (heading !== undefined) parts.push({ heading, id: slugger.slug(heading.replaceAll('`', '')), lines: [] });
    else parts.at(-1)?.lines.push(line);
  }
  return parts.map(({ heading, id, lines }) => ({ heading: heading.replaceAll('`', ''), id, text: mdxToText(lines.join('\n')) })).filter((s) => s.text !== '');
}
