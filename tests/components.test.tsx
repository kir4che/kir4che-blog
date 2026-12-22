import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import * as fc from 'fast-check';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { Images } from '@/components/mdx/Images';
import { LIGHTBOX_EVENT, openLightbox } from '@/components/mdx/LightboxEvents';
import { Link } from '@/components/mdx/Link';
import youtubes from '@/data/youtubes';

describe('Images 高度（03bba94）', () => {
  const render = (height?: string | number) =>
    renderToStaticMarkup(<Images images={[{ src: '/a.webp' }]} height={height} />);

  it('數字等同 px 字串，auto 等同未設定', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 5000 }), (n) => {
        expect(render(n)).toBe(render(`${n}px`));
        expect(render(n)).toContain(`--gallery-min-height:${n}px`);
        // 未指定 maxHeight 時不可被預設的 400px 截斷。
        expect(render(n)).toContain(`--gallery-max-height:${n}px`);
      })
    );
    for (const auto of ['auto', ' AUTO ']) expect(render(auto)).toBe(render());
  });
});

describe('Link', () => {
  it('外部連結一律帶 noopener，站內連結不開新分頁', async () => {
    await fc.assert(
      fc.property(fc.webUrl(), fc.webPath({ size: 'small' }), (url, path) => {
        expect(renderToStaticMarkup(<Link href={url}>x</Link>)).toContain(
          'target="_blank" rel="noopener noreferrer"'
        );
        expect(renderToStaticMarkup(<Link href={`/${path}`}>x</Link>)).not.toContain('target=');
      })
    );
  });
});

it('燈箱事件原樣傳遞圖片與索引（92c5b9e）', async () => {
  const target = new EventTarget();
  vi.stubGlobal('window', target);
  const received: unknown[] = [];
  target.addEventListener(LIGHTBOX_EVENT, (e) => received.push((e as CustomEvent).detail));
  await fc.assert(
    fc.property(
      fc.array(fc.record({ src: fc.webUrl(), alt: fc.string() })),
      fc.nat(),
      (slides, index) => {
        openLightbox({ slides, index });
        expect(received.at(-1)).toEqual({ slides, index });
      }
    )
  );
  vi.unstubAllGlobals();
});

it('嵌入影片都使用 youtube-nocookie（b393e45）', () => {
  for (const { url } of Object.values(youtubes))
    expect(new URL(url).host).toBe('www.youtube-nocookie.com');
});

// 狀態空間有限，直接窮舉：儲存值 × 系統偏好 × 觸發時機。
describe('ThemeScript（0488eb7、6b5a856）', () => {
  const source = readFileSync('src/components/shell/ThemeScript.astro', 'utf8');
  const script = source.replace(/<\/?script[^>]*>/g, '');

  const cases = [null, 'dark', 'light', 'garbage'].flatMap((saved) =>
    [true, false].map((prefersDark) => ({ saved, prefersDark }))
  );

  it.each(cases)('saved=$saved prefersDark=$prefersDark', ({ saved, prefersDark }) => {
    const createRoot = () => {
      const classes = new Set<string>();
      const style: Record<string, string> = {};
      const classList = {
        add: (c: string) => classes.add(c),
        remove: (c: string) => classes.delete(c),
      };
      return { classes, style, classList };
    };
    const current = createRoot();
    type Listener = (event?: { newDocument: { documentElement: unknown } }) => void;
    const listeners: Record<string, Listener> = {};
    const on = (name: string, fn: Listener) => (listeners[name] = fn);
    vm.runInNewContext(script, {
      localStorage: { getItem: () => saved },
      window: { matchMedia: () => ({ matches: prefersDark }), addEventListener: on },
      document: {
        addEventListener: on,
        documentElement: current,
      },
    });

    const dark = saved === 'dark' || (saved !== 'light' && prefersDark);
    expect(current.classes.has('dark')).toBe(dark);

    // 換頁：swap 前新文件就要帶有主題，否則中間會以淺色計算樣式而閃白。
    const incoming = createRoot();
    listeners['astro:before-swap']({ newDocument: { documentElement: incoming } });
    expect(incoming.classes.has('dark')).toBe(dark);
    expect(incoming.style.colorScheme).toBe(dark ? 'dark' : 'light');

    if (dark) current.classes.clear();
    else current.classes.add('dark');
    listeners['theme-changed']();
    expect(current.classes.has('dark')).toBe(dark);
  });
});
