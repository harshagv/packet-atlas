import { getCollection, type CollectionEntry } from 'astro:content';
import { LESSONS, lessonBySlug, type Lesson } from '../data/lessons';

export interface WrittenLesson {
  lesson: Lesson;
  entry: CollectionEntry<'lessons'>;
}

/** The lessons that have content, in course order. */
export async function writtenLessons(): Promise<WrittenLesson[]> {
  const entries = await getCollection('lessons');
  for (const entry of entries) lessonBySlug(entry.id);
  return LESSONS.flatMap((lesson) => {
    const entry = entries.find((e) => e.id === lesson.slug);
    return entry ? [{ lesson, entry }] : [];
  });
}
