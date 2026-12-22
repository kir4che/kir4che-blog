import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { normalizeTag } from '@/lib/tags';

// 對真實 build 產物逐頁檢查；需先執行 `pnpm build`。
const ROOT = 'dist/client';
const ORIGIN = /^https?:\/\/[^/]+/;

const files = existsSync(ROOT)
  ? readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).map((f) => f.split(path.sep).join('/'))
  : [];
const pages = files
  .filter((f) => f.endsWith('.html') && f !== 'index.html')
  .map((file) => ({ file, html: readFileSync(path.join(ROOT, file), 'utf8') }));
const fileSet = new Set(files);

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
const tags = (html: string, pattern: RegExp) => html.match(pattern) ?? [];
const exists = (url: string) => {
  const target = decodeURIComponent(url.replace(ORIGIN, '').split(/[?#]/)[0]).replace(
    /^\/|\/$/g,
    ''
  );
  return fileSet.has(target) || fileSet.has(path.posix.join(target, 'index.html'));
};

describe.skipIf(pages.length === 0)('build 產物', () => {
  it('語言選單與 hreflang 都指向存在的頁面（d240477、0de463b、3a241af）', () => {
    const dead = pages.flatMap(({ file, html }) =>
      [
        ...tags(html, /<a\b[^>]*role="menuitem(?:radio)?"[^>]*>/g),
        ...tags(html, /<link\b[^>]*hreflang=[^>]*>/g),
      ]
        .map((tag) => attr(tag, 'href')!)
        .filter((href) => !exists(href))
        .map((href) => `${file} -> ${href}`)
    );
    expect(dead).toEqual([]);
  });

  it('語言選單的目前語系連結保留在同一頁', () => {
    for (const { file, html } of pages.filter(({ file }) => file.endsWith('/index.html'))) {
      const current = tags(html, /<a\b[^>]*role="menuitemradio"[^>]*>/g).filter(
        (tag) => attr(tag, 'aria-checked') === 'true'
      );
      expect(current.length, file).toBeGreaterThan(0);
      for (const tag of current)
        expect(decodeURI(attr(tag, 'href')!).replace(/^\/|\/$/g, ''), file).toBe(
          file.replace(/\/index\.html$/, '')
        );
    }
  });

  it('每頁都有 og:image，且站內圖檔存在（d7725bc、f2de87b）', () => {
    for (const { file, html } of pages) {
      const [tag] = tags(html, /<meta property="og:image"[^>]*>/g);
      expect(exists(attr(tag ?? '', 'content') ?? 'missing'), `${file}: ${tag}`).toBe(true);
    }
  });

  it('不會把翻譯 key 直接輸出到屬性或文字（8a7fe39）', () => {
    const key = '(?:common|settings|sidebar|nav|profile|[A-Z][A-Za-z]+Page)\\.[A-Za-z_][\\w.]*';
    const rawKey = new RegExp(`="${key}"|>\\s*${key}\\s*<`, 'g');
    for (const { file, html } of pages)
      expect(tags(html.replace(/<pre[\s\S]*?<\/pre>/g, ''), rawKey), file).toEqual([]);
  });

  it('兩個語系都有的頁面，hreflang 會互相指向（3a241af）', () => {
    for (const { file, html } of pages) {
      const [lang, ...rest] = file.split('/');
      const other = lang === 'tw' ? 'en' : 'tw';
      const isPaginated = /\/\d+\/index\.html$/.test(file);
      if (rest.length === 0 || isPaginated || !fileSet.has([other, ...rest].join('/'))) continue;
      const langs = tags(html, /<link\b[^>]*hreflang=[^>]*>/g).map((tag) => attr(tag, 'hreflang')!);
      expect(langs.sort(), file).toEqual(['en-US', 'x-default', 'zh-TW']);
    }
  });

  it('JSON-LD 與頁面 meta 一致，站內網址都存在（14c0ada）', () => {
    for (const { file, html } of pages.filter(({ file }) => file !== '404.html')) {
      const canonical = attr(tags(html, /<link rel="canonical"[^>]*>/g)[0] ?? '', 'href')!;
      const origin = new URL(canonical).origin;
      const blocks = [
        ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
      ].map(([, json]) => JSON.parse(json));
      const byType = (type: string) => blocks.find((block) => block['@type'] === type);

      expect(byType('WebPage').url, file).toBe(canonical);
      expect(byType('WebPage').inLanguage, file).toBe(
        html.match(/<html[^>]*\slang="([^"]+)"/)?.[1]
      );
      const article = byType('Article');
      if (article) expect(`${article.mainEntityOfPage['@id']}/`, file).toBe(canonical);

      const urls = JSON.stringify(blocks)
        .match(/https?:\/\/[^"]+/g)!
        .filter((url) => url.startsWith(origin) && !url.includes('#'));
      for (const url of urls) {
        const { pathname } = new URL(url);
        expect(pathname, file).not.toContain('//');
        if (pathname !== '/') expect(exists(url), `${file}: ${url}`).toBe(true);
      }
    }
  });

  it('沒有任何樣式永久停用 transition（90134ef）', () => {
    for (const { file, html } of pages)
      expect(html.match(/<body[^>]*\bpreload\b/), file).toBeNull();
  });

  it('受保護文章的內文不會出現在任何靜態檔', () => {
    const base = 'src/content/blog';
    const sources = readdirSync(base, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.mdx?$/.test(f))
      .map((f) => readFileSync(path.join(base, f), 'utf8'));
    const isProtected = (source: string) => /^protected: true$/m.test(source.split(/^---\s*$/m)[1]);
    const assets = files
      .filter((f) => /\.(html|json|js|xml|txt)$/.test(f))
      .map((f) => ({ f, text: readFileSync(path.join(ROOT, f), 'utf8') }));

    for (const source of sources.filter(isProtected)) {
      const [, , ...body] = source.split(/^---\s*$/m);
      // 只比對此篇獨有的長句；簡介與公開文章共用的句子本來就會出現。
      const publicText = sources
        .map((s) => (isProtected(s) ? s.split(/^---\s*$/m)[1] : s))
        .join('\n')
        .replace(/\s+/g, ' ');
      const phrases = (body.join('').match(/[\p{L}\p{N}，、 ]{16,}/gu) ?? [])
        .map((phrase) => phrase.trim())
        .filter((phrase) => phrase.length >= 12 && !publicText.includes(phrase));
      expect(phrases.length).toBeGreaterThan(0);
      for (const { f, text } of assets)
        expect(
          phrases.filter((phrase) => text.includes(phrase)),
          f
        ).toEqual([]);
    }
  });

  it('草稿不會產生頁面或 OG 圖', () => {
    const base = 'src/content/blog';
    const drafts = readdirSync(base, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.mdx?$/.test(f))
      .filter((f) => /^draft: true$/m.test(readFileSync(path.join(base, f), 'utf8')))
      .map((f) =>
        f
          .split(path.sep)
          .join('/')
          .replace(/\.mdx?$/, '')
      );
    for (const id of drafts) {
      expect(fileSet.has(`${id}/index.html`), id).toBe(false);
      expect(fileSet.has(`og/${id}.png`), id).toBe(false);
    }
  });
});

// 讀取 TrueType cmap format 12，取得字型涵蓋的碼位範圍。
const readCoverage = (font: Buffer): ((codePoint: number) => boolean) => {
  const tables = Array.from({ length: font.readUInt16BE(4) }, (_, i) => 12 + i * 16);
  const cmap = font.readUInt32BE(
    tables.find((o) => font.toString('ascii', o, o + 4) === 'cmap')! + 8
  );
  const subtable = Array.from(
    { length: font.readUInt16BE(cmap + 2) },
    (_, i) => cmap + font.readUInt32BE(cmap + 4 + i * 8 + 4)
  ).find((o) => font.readUInt16BE(o) === 12)!;
  const groups = Array.from({ length: font.readUInt32BE(subtable + 12) }, (_, i) => {
    const o = subtable + 16 + i * 12;
    return [font.readUInt32BE(o), font.readUInt32BE(o + 4)];
  });
  return (cp) => groups.some(([start, end]) => cp >= start && cp <= end);
};

it.skipIf(pages.length === 0)('OG 字型涵蓋所有文章標題與標籤的文字（6bd5f4a）', () => {
  const covers = readCoverage(readFileSync('src/assets/og/NotoSansTC-Bold.ttf'));
  const search = files.filter((f) => f.endsWith('search.json'));
  const text = search
    .flatMap((f) => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')))
    .map((p: { title: string; tags: string[] }) =>
      [p.title, ...p.tags.map((t) => normalizeTag(t, 'tw')?.name ?? t)].join('')
    )
    .join('');
  const missing = [...new Set(text.match(/[\p{L}\p{N}\p{P}]/gu) ?? [])].filter(
    (char) => !covers(char.codePointAt(0)!)
  );
  expect(missing).toEqual([]);
});
