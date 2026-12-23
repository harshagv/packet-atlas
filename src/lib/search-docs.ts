import { slug as slugify } from 'github-slugger';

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

/** Splits a lesson at its second-level headings, so a result can open the right section. */
export function sections(body: string): { heading: string; id: string; text: string }[] {
  return body
    .split(/^## /m)
    .slice(1)
    .map((part) => {
      const end = part.indexOf('\n');
      const heading = part.slice(0, end < 0 ? undefined : end).trim();
      return { heading, id: slugify(heading), text: mdxToText(end < 0 ? '' : part.slice(end)) };
    });
}
