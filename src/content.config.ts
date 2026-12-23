import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// YAML turns 2026-12-23 into a Date. Pages want the plain text back.
const day = z.coerce.date().transform((date) => date.toISOString().slice(0, 10));

const lessons = defineCollection({
  loader: glob({ pattern: '*.mdx', base: './src/content/lessons' }),
  schema: z.object({
    /** Shown in search results and link previews. */
    description: z.string().min(50).max(170),
    minutes: z.number().int().positive(),
    /** The day someone last checked the facts against their sources. */
    checked: day,
    /** Extra words readers may search for. */
    keywords: z.array(z.string()).default([]),
    reading: z.array(z.object({ title: z.string(), url: z.url(), note: z.string() })).min(1),
  }),
});

export const collections = { lessons };
