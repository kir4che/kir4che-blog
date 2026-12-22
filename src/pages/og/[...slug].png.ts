import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ImageResponse } from '@vercel/og';
import type { APIRoute, GetStaticPaths } from 'astro';

import { CONFIG, SUPPORTED_LANGUAGES } from '@/config';
import { OgImage, type OgImageProps } from '@/lib/og/OgImage';
import { getPostsMeta } from '@/lib/posts';
import { normalizeTag } from '@/lib/tags';

// build 時產生靜態圖檔：字型不必打包進 serverless function，草稿也不會有對應網址。
export const prerender = true;

const fontData = readFile(path.resolve('src/assets/og/NotoSansTC-Bold.ttf'));

export const getStaticPaths = (async () => {
  const paths = await Promise.all(
    SUPPORTED_LANGUAGES.map(async (lang) =>
      (await getPostsMeta(lang)).map((post) => ({
        params: { slug: `${lang}/${post.slug}` },
        props: {
          siteName: CONFIG.siteInfo.blog.siteName[lang],
          title: post.title,
          tags: post.tags.map((tag) => normalizeTag(tag, lang)?.name ?? tag),
        } satisfies OgImageProps,
      }))
    )
  );
  return paths.flat();
}) satisfies GetStaticPaths;

export const GET: APIRoute<OgImageProps> = async ({ props }) =>
  new ImageResponse(OgImage(props), {
    width: 1200,
    height: 630,
    fonts: [{ name: 'Noto Sans TC', data: await fontData, weight: 700, style: 'normal' }],
  });
