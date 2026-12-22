import { defineCollection } from 'astro:content';
import { z } from 'zod';
import { glob } from 'astro/loaders';

const blogCollection = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog', retainBody: true }),
  schema: z.object({
    title: z.string(),
    // Short title for <title>/og:title only (search results truncate ~60 chars);
    // the full `title` stays as the on-page h1.
    seoTitle: z.string().optional(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    description: z.string(),
    tags: z.array(z.string()),
    image: z.string().optional(),
    gallery: z.array(z.object({
      src: z.string(),
      alt: z.string(),
      caption: z.string().optional(),
    })).optional(),
    // Optional FAQ pairs — rendered as FAQPage JSON-LD for SEO/AEO rich results
    faqs: z.array(z.object({ q: z.string(), a: z.string() })).optional(),
  }),
});

const blogVariantsCollection = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog-variants', retainBody: true }),
  schema: z.object({
    postSlug: z.string(),
    order: z.number(),
    label: z.string(),
    author: z.string(),
    angle: z.string().optional(),
  }),
});

export const collections = {
  blog: blogCollection,
  blogVariants: blogVariantsCollection,
};
