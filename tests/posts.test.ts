import * as fc from 'fast-check';
import { expect, it, vi } from 'vitest';

import { SUPPORTED_LANGUAGES } from '@/config';
import { getPathLangs } from '@/lib/alternates';
import { getPostMetaBySlug, getPostsMeta } from '@/lib/posts';

import { slugArb } from './arbitraries';

const store = vi.hoisted(() => ({ entries: [] as unknown[] }));
vi.mock('astro:content', () => ({ getCollection: async () => store.entries, render: vi.fn() }));

const entryArb = fc.record({
  lang: fc.constantFrom(...SUPPORTED_LANGUAGES, 'fr'),
  slug: fc.oneof(slugArb, fc.stringMatching(/^[\u4e00-\u9fff]{1,4}$/)),
  showUpdatedAt: fc.boolean(),
  protected: fc.boolean(),
  date: fc.date({ noInvalidDate: true }),
});

it('可用語系與各語系文章列表一致，且 metadata 不遺失（472b3a4、79e3784）', async () => {
  await fc.assert(
    fc.property(
      fc.uniqueArray(entryArb, { selector: (e) => `${e.lang}/${e.slug}`, maxLength: 10 }),
      async (entries) => {
        store.entries = entries.map(({ lang, slug, ...data }) => ({
          id: `${lang}/${slug}`,
          body: '',
          data: { title: slug, ...data },
        }));

        for (const { slug } of entries) {
          const langs = await getPathLangs(encodeURIComponent(slug));
          for (const lang of SUPPORTED_LANGUAGES) {
            const source = entries.find((e) => e.lang === lang && e.slug === slug);
            expect(langs.includes(lang)).toBe(Boolean(source));
            const meta = await getPostMetaBySlug(lang, slug);
            expect(meta?.showUpdatedAt).toBe(source?.showUpdatedAt);
          }
        }

        for (const lang of SUPPORTED_LANGUAGES) {
          const dates = (await getPostsMeta(lang)).map((p) => Date.parse(p.date));
          expect(dates).toEqual([...dates].sort((a, b) => b - a));
          const open = await getPostsMeta(lang, { includeProtected: false });
          expect(open.some((p) => p.protected)).toBe(false);
        }
      }
    )
  );
});
