import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

import { categoryMap, tagMap } from '@/config';
import { pathExistsForPosts } from '@/lib/alternates';
import { getAllCategoryByPosts, isPostInCategory, normalizeCategories } from '@/lib/categories';
import { getTagsByPosts } from '@/lib/tags';
import { slugify } from '@/utils/path';

import { postsArb } from './arbitraries';

vi.mock('astro:content', () => ({ getCollection: vi.fn(), render: vi.fn() }));

describe('分類', () => {
  it('不會列出沒有文章的分類，且數量不超過文章總數', async () => {
    await fc.assert(
      fc.property(postsArb, (posts) => {
        for (const category of getAllCategoryByPosts(posts)) {
          for (const { postCount } of [category, ...Object.values(category.subcategories ?? {})]) {
            expect(postCount).toBeGreaterThan(0);
            expect(postCount).toBeLessThanOrEqual(posts.length);
          }
        }
      })
    );
  });

  it('徽章數量等於分類頁實際列出的文章數', async () => {
    await fc.assert(
      fc.property(postsArb, (posts) => {
        for (const category of getAllCategoryByPosts(posts)) {
          const subs = Object.values(category.subcategories ?? {});
          const listed = posts.filter((post) =>
            [category, ...subs].some(({ name, slug }) => isPostInCategory(post, name, slug))
          );
          expect(category.postCount).toBe(listed.length);
          for (const { name, slug, postCount } of subs)
            expect(postCount).toBe(
              posts.filter((post) => isPostInCategory(post, name, slug)).length
            );
        }
      })
    );
  });

  it('正規化後不重複，且再次正規化結果不變', async () => {
    await fc.assert(
      fc.property(postsArb, (posts) => {
        for (const post of posts) {
          const slugs = normalizeCategories(post.categories).map(({ slug }) => slug);
          expect(new Set(slugs).size).toBe(slugs.length);
          expect(normalizeCategories(slugs).map(({ slug }) => slug)).toEqual(slugs);
        }
      })
    );
  });

  // 名稱與 slug 共用同一張查找表，任何碰撞都會讓分類被靜默覆蓋。
  it('設定中的名稱與 slug 都對應到唯一分類', () => {
    const all = Object.values(categoryMap).flatMap((c) => [
      c,
      ...Object.values(c.subcategories ?? {}),
    ]);
    for (const { slug, name } of all)
      for (const alias of [slug, name.tw!, name.en!])
        expect(normalizeCategories([alias]).map((c) => c.slug)).toEqual([slug]);
  });
});

describe('標籤', () => {
  it('數量等於標籤頁實際列出的文章數', async () => {
    const spelling = fc.constantFrom('CSS', 'css', ' Css ', 'Pokémon', 'pokemon', '筆記');
    await fc.assert(
      fc.property(postsArb, fc.array(fc.array(spelling)), (base, tagLists) => {
        const posts = base.map((post, i) => ({ ...post, tags: tagLists[i] ?? post.tags }));
        for (const { slug, postCount } of getTagsByPosts(posts))
          expect(postCount).toBe(
            posts.filter((post) => post.tags.some((raw) => slugify(raw) === slug)).length
          );
      })
    );
  });

  it('重音符號不影響 slug（cb61445）', async () => {
    expect(slugify('Pokémon')).toBe('pokemon');
    await fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z]{1,8}$/),
        fc.constantFrom('\u0301', '\u0308'),
        (s, mark) => {
          expect(slugify([...s].join(mark) + mark)).toBe(s);
        }
      )
    );
  });

  it('slugify 冪等且只輸出安全字元', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (value) => {
        const slug = slugify(value);
        expect(slug).toMatch(/^([a-z0-9\u4e00-\u9fff]+(-[a-z0-9\u4e00-\u9fff]+)*)?$/);
        expect(slugify(slug)).toBe(slug);
      })
    );
  });

  it('設定的 key、slug 與 slugify 結果一致', () => {
    for (const [key, { slug }] of Object.entries(tagMap)) {
      expect(slug).toBe(key);
      expect(slugify(key)).toBe(key);
    }
  });
});

describe('路徑是否存在（d240477、0de463b、472b3a4、79e3784）', () => {
  it('每個會產生的分類、標籤、文章都存在；第 2 頁之後與未知路徑則否', async () => {
    await fc.assert(
      fc.property(postsArb, (posts) => {
        const paths = [
          '/',
          '/about/',
          '/archives/',
          ...posts.map(({ slug }) => `/${slug}/`),
          ...getTagsByPosts(posts).map(({ slug }) => `/tags/${slug}/`),
          ...getAllCategoryByPosts(posts).flatMap((c) =>
            [c.slug, ...Object.keys(c.subcategories ?? {})].map((slug) => `/categories/${slug}/`)
          ),
        ];
        for (const path of paths) expect(pathExistsForPosts(path, posts), path).toBe(true);
        for (const path of [
          '/404/',
          '/page/2/',
          '/archives/2/',
          '/tags/no-such-tag/',
          '/tags/ai/2/',
        ])
          expect(pathExistsForPosts(path, posts), path).toBe(false);
      })
    );
  });

  it('沒有文章的語系不會有任何分類或標籤頁', () => {
    for (const slug of Object.keys(categoryMap))
      expect(pathExistsForPosts(`/categories/${slug}`, [])).toBe(false);
    for (const slug of Object.keys(tagMap))
      expect(pathExistsForPosts(`/tags/${slug}`, [])).toBe(false);
  });
});
