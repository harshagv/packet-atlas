import { slug as anchor } from 'github-slugger';
import { CASES, type Case } from '../data/cases';
import { lessonBySlug } from '../data/lessons';

/** A lesson, or a section of one, as a link. Anchors are made the way Astro makes them. */
export function lessonLink([slug, section]: [string, string?]): { href: string; text: string } {
  const lesson = lessonBySlug(slug);
  const text = `Lesson ${lesson.number}: ${lesson.title}`;
  return section === undefined
    ? { href: `/lessons/${slug}/`, text }
    : { href: `/lessons/${slug}/#${anchor(section)}`, text: `${text}, “${section}”` };
}

/** The cases that send the reader to a lesson. */
export const casesFor = (slug: string): Case[] => CASES.flatMap((group) => group.cases).filter((c) => c.read.some(([to]) => to === slug));
