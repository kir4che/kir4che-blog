import { CONFIG, DEFAULT_LANGUAGE, LANGUAGE_TO_LOCALE_MAP, SUPPORTED_LANGUAGES } from '@/config';
import { stripLocalePrefix, withLocalePrefix } from '@/lib/paths';
import type { Language } from '@/types';
import { ensurePathname } from '@/utils/path';

const getLocalizedValue = (
  map: Partial<Record<Language, string>>,
  lang: Language,
  defaultLang: Language = DEFAULT_LANGUAGE
): string | undefined => map[lang] ?? map[defaultLang];

interface SeoConfigOptions {
  siteUrl: URL;
  lang: Language;
  url?: URL | string;
  /** 此頁實際存在的語系；hreflang 只能指向真的有產生的頁面。 */
  availableLangs?: readonly Language[];
}

/** 序列化 JSON-LD。跳脫 `<`，避免標題含 `</script>` 時提前結束 script 標籤。 */
export const toJsonLd = (data: unknown): string => JSON.stringify(data).replace(/</g, '\\u003c');

/** 集中產生 meta、canonical 與 hreflang，讓同一組語系頁面互相指向且不會不一致。 */
export const getSeoConfig = ({
  siteUrl,
  lang,
  url,
  availableLangs = SUPPORTED_LANGUAGES,
}: SeoConfigOptions) => {
  const siteOrigin = siteUrl.toString().replace(/\/+$/, '');
  const blogTitle = getLocalizedValue(CONFIG.siteInfo.blog.title, lang) ?? CONFIG.siteInfo.name;
  const blogDescription =
    getLocalizedValue(CONFIG.siteInfo.blog.description, lang) ?? 'kir4che Blog';
  const blogSiteName =
    getLocalizedValue(CONFIG.siteInfo.blog.siteName, lang) ?? CONFIG.siteInfo.name;

  const rawPathname = typeof url === 'string' ? url : url?.pathname;
  const strippedPath = stripLocalePrefix(ensurePathname(rawPathname));
  // 首頁需保留結尾斜線（/tw/），與 sitemap 及實際網址一致。
  const toUrl = (l: Language) =>
    `${siteOrigin}${withLocalePrefix(strippedPath, l)}${strippedPath === '/' ? '/' : ''}`;
  const canonicalUrl = toUrl(lang);

  const localeToUrl: Record<string, string> = {};
  const openGraphLocaleAlternates: string[] = [];

  for (const languageKey of availableLangs) {
    const localeValue = LANGUAGE_TO_LOCALE_MAP[languageKey];
    localeToUrl[localeValue] = toUrl(languageKey);
    if (languageKey !== lang) openGraphLocaleAlternates.push(localeValue);
  }

  // 同一組語系頁面的 x-default 必須一致，優先指向預設語系。
  const xDefaultUrl = localeToUrl[LANGUAGE_TO_LOCALE_MAP[DEFAULT_LANGUAGE]] ?? canonicalUrl;

  const baseImage: {
    url: string;
    alt: string;
    width: number;
    height: number;
    type?: string;
  } = {
    url: `${siteOrigin}/images/default-og.jpg`,
    alt: blogTitle,
    width: 1200,
    height: 630,
  };

  const alternates: Record<string, string> =
    availableLangs.length > 0 ? { ...localeToUrl, 'x-default': xDefaultUrl } : {};

  return {
    title: {
      default: blogTitle,
      template: `%s | ${blogTitle}`,
    },
    description: blogDescription,
    siteName: blogSiteName,
    canonical: canonicalUrl,
    alternates,
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      title: blogTitle,
      description: blogDescription,
      siteName: blogSiteName,
      locale: LANGUAGE_TO_LOCALE_MAP[lang],
      ...(openGraphLocaleAlternates.length ? { localeAlternates: openGraphLocaleAlternates } : {}),
      images: [baseImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: blogTitle,
      description: blogDescription,
      images: [baseImage.url],
    },
    robots: 'index,follow',
    verification: {
      google: import.meta.env.GOOGLE_SITE_VERIFICATION,
    },
    icons: {
      icon: '/favicon.ico',
      shortcut: '/favicon.ico',
      apple: '/favicon.ico',
    },
  };
};
