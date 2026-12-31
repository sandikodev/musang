import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const docs = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/docs" }),
  schema: z.object({
    title: z.string(),
    keywords: z.string(),
    excerpt: z.string(),
    order: z.number(),
  }),
});

const komunitas = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/komunitas" }),
  schema: z.object({
    title: z.string(),
    shortTitle: z.string(),
    emoji: z.string(),
    intro: z.string(),
    order: z.number(),
  }),
});

const fitur = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/fitur" }),
  schema: z.object({
    title: z.string(),
    icon: z.string(),
    order: z.number(),
  }),
});

const platform = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/platform" }),
  schema: z.object({
    title: z.string(),
    order: z.number(),
  }),
});

export const collections = { docs, komunitas, fitur, platform };
