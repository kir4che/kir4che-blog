import * as fc from 'fast-check';

import { SUPPORTED_LANGUAGES, categoryMap, tagMap } from '@/config';
import type { PostMeta } from '@/types';

export const langArb = fc.constantFrom(...SUPPORTED_LANGUAGES);

export const slugArb = fc
  .array(fc.stringMatching(/^[a-z0-9]{1,6}$/), { minLength: 1, maxLength: 3 })
  .map((parts) => parts.join('-'));

const knownCategories = Object.values(categoryMap).flatMap((category) =>
  [category, ...Object.values(category.subcategories ?? {})].flatMap(({ slug, name }) => [
    slug,
    slug.toUpperCase(),
    ` ${name.tw} `,
    name.en!,
  ])
);

const postArb: fc.Arbitrary<PostMeta> = fc.record({
  slug: slugArb,
  lang: langArb,
  title: fc.string({ unit: 'grapheme' }),
  date: fc.constant('2026-01-01T00:00:00.000Z'),
  categories: fc.array(fc.oneof(fc.constantFrom(...knownCategories), fc.string()), {
    maxLength: 4,
  }),
  tags: fc.array(fc.oneof(fc.constantFrom(...Object.keys(tagMap)), fc.string()), { maxLength: 4 }),
  featured: fc.boolean(),
  draft: fc.constant(false),
});

export const postsArb = fc.uniqueArray(postArb, { maxLength: 12, selector: (post) => post.slug });
