import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LANGUAGE, LANGUAGE_TO_LOCALE_MAP, SUPPORTED_LANGUAGES } from '@/config';
import en from '@/i18n/en.json';
import tw from '@/i18n/tw.json';
import { createTranslator } from '@/lib/i18n';
import { paginate } from '@/lib/pagination';
import { stripLocalePrefix, swapLocaleInPath, withLocalePrefix } from '@/lib/paths';
import { getSeoConfig, toJsonLd } from '@/lib/seo';
import { formatDateYmd, parseToISODate } from '@/utils/date';
import { resolveUpdatedAt, toStringArray } from '@/utils/post-meta';

import type { Language } from '@/types';

import { langArb, slugArb } from './arbitraries';

const pathArb = fc.array(slugArb, { maxLength: 3 }).map((parts) => `/${parts.join('/')}`);

describe('paths', () => {
  it('加上再移除語系前綴會得到原路徑，切換語系可還原', async () => {
    await fc.assert(
      fc.property(pathArb, langArb, langArb, (path, a, b) => {
        const localized = withLocalePrefix(path, a);
        expect(stripLocalePrefix(localized)).toBe(path);
        expect(swapLocaleInPath(swapLocaleInPath(localized, b), a)).toBe(localized);
      })
    );
  });
});

describe('SEO', () => {
  // 首頁網址以斜線結尾，其餘沿用傳入的路徑。
  const toPathname = (path: string, lang: Language) =>
    path === '/' ? `/${lang}/` : withLocalePrefix(path, lang);
  const availableArb = fc.subarray([...SUPPORTED_LANGUAGES], { minLength: 1 });

  it('canonical 沒有重複斜線且固定在自己的語系下', async () => {
    await fc.assert(
      fc.property(pathArb, langArb, fc.constantFrom('', '/', '//'), (path, lang, tail) => {
        const { canonical } = getSeoConfig({
          siteUrl: new URL(`https://example.com${tail}`),
          lang,
          url: withLocalePrefix(path, lang),
        });
        expect(canonical).toBe(`https://example.com${toPathname(path, lang)}`);
        expect(new URL(canonical).pathname).not.toContain('//');
      })
    );
  });

  it('hreflang 只列出存在的語系，且同組頁面彼此一致（3a241af）', async () => {
    await fc.assert(
      fc.property(pathArb, availableArb, (path, availableLangs) => {
        const groups = availableLangs.map(
          (lang) =>
            getSeoConfig({
              siteUrl: new URL('https://example.com'),
              lang,
              url: withLocalePrefix(path, lang),
              availableLangs,
            }).alternates
        );
        for (const group of groups) expect(group).toEqual(groups[0]);
        expect(Object.keys(groups[0]).sort()).toEqual(
          [...availableLangs.map((l) => LANGUAGE_TO_LOCALE_MAP[l]), 'x-default'].sort()
        );
        if (availableLangs.includes(DEFAULT_LANGUAGE))
          expect(groups[0]['x-default']).toBe(
            `https://example.com${toPathname(path, DEFAULT_LANGUAGE)}`
          );
      })
    );
  });

  it('JSON-LD 無法跳出 script 標籤，且內容不變', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        const data = { headline: `${a}</script><!--${b}` };
        expect(toJsonLd(data)).not.toContain('<');
        expect(JSON.parse(toJsonLd(data))).toEqual(data);
      })
    );
  });
});

describe('i18n（8a7fe39、2889022）', () => {
  const leaves = (value: object, prefix = ''): string[] =>
    Object.entries(value).flatMap(([key, child]) =>
      typeof child === 'object' ? leaves(child, `${prefix}${key}.`) : [`${prefix}${key}`]
    );

  it('兩個語系的 key 完全相同', () => {
    expect(leaves(en).sort()).toEqual(leaves(tw).sort());
  });

  it('任意 key 都回傳字串，缺漏時回傳 key 本身', async () => {
    await fc.assert(
      fc.property(langArb, fc.string(), (lang, key) => {
        expect(typeof createTranslator(lang)(key)).toBe('string');
        expect(createTranslator(lang, 'missing')(key)).toBe(`missing.${key}`);
      })
    );
  });
});

describe('paginate', () => {
  it('各頁依序串接後等於原陣列，且只有空清單會出現空頁', async () => {
    await fc.assert(
      fc.property(fc.array(fc.nat()), fc.integer({ min: 1, max: 30 }), (items, perPage) => {
        const { totalPages } = paginate(items, 1, perPage);
        const pages = Array.from(
          { length: totalPages },
          (_, i) => paginate(items, i + 1, perPage).items
        );
        expect(pages.flat()).toEqual(items);
        if (items.length > 0) expect(pages.every((page) => page.length > 0)).toBe(true);
      })
    );
  });
});

describe('輸入正規化（a9cda44）', () => {
  it('任意輸入都不會拋錯，只留下非空字串', async () => {
    await fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(toStringArray(value).every((s) => s.trim().length > 0)).toBe(true);
        const updatedAt = resolveUpdatedAt(value);
        if (updatedAt) expect(Number.isNaN(updatedAt.getTime())).toBe(false);
        parseToISODate(value);
      })
    );
  });

  it('顯示日期固定為台灣時區，不受執行環境影響', async () => {
    const original = process.env.TZ;
    await fc.assert(
      fc.property(
        fc.date({ min: new Date(0), max: new Date('2100-01-01'), noInvalidDate: true }),
        fc.constantFrom('UTC', 'America/New_York', 'Asia/Taipei', 'Pacific/Kiritimati'),
        (date, tz) => {
          process.env.TZ = tz;
          const taipei = new Date(date.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
          // 台灣在 1974、1975、1979 年有日光節約時間，僅比對之後的日期。
          if (date.getUTCFullYear() >= 1980)
            expect(formatDateYmd(date)?.display).toBe(taipei.replaceAll('-', '/'));
        }
      )
    );
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  it('YYYY-MM-DD 只接受真實日期，且顯示同一天', async () => {
    const pad = (n: number) => String(n).padStart(2, '0');
    await fc.assert(
      fc.property(
        fc.integer({ min: 1900, max: 2100 }),
        fc.integer({ min: 0, max: 99 }),
        fc.integer({ min: 0, max: 99 }),
        (y, m, d) => {
          const daysInMonth = m >= 1 && m <= 12 ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 0;
          const valid = d >= 1 && d <= daysInMonth;
          const result = formatDateYmd(`${y}-${pad(m)}-${pad(d)}`);
          expect(result?.display ?? null).toBe(valid ? `${y}/${pad(m)}/${pad(d)}` : null);
        }
      ),
      {
        examples: [
          [2026, 13, 1],
          [2026, 2, 29],
          [2024, 2, 29],
        ],
      }
    );
  });
});
