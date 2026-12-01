import { docsLoader, i18nLoader } from '@astrojs/starlight/loaders';
import { docsSchema, i18nSchema } from '@astrojs/starlight/schema';
import { defineCollection } from 'astro:content';

export const collections = {
	docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
	// Starlight's built-in Indonesian strings have no search (Pagefind)
	// texts; src/content/i18n/id.json fills them in.
	i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
};
