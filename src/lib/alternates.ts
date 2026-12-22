import { SUPPORTED_LANGUAGES } from '@/config';
import { getAllCategoryByPosts, getCategoryBySlug } from '@/lib/categories';
import { stripLocalePrefix } from '@/lib/paths';
import { getPostsMeta } from '@/lib/posts';
import { getTagsByPosts } from '@/lib/tags';
import type { Language, PostMeta } from '@/types';

const STATIC_SECTIONS = ['about', 'archives', 'categories', 'tags'];

// URL 的 pathname 是編碼過的，文章與標籤 slug 則是原始文字。
const decodePath = (path: string): string => {
  try {
    return decodeURIComponent(path);
  } catch {
    return path; // 格式錯誤的編碼不可能對應到任何頁面，原樣比對即可。
  }
};

/** 判斷某語系的文章集合是否會產生該路徑（不含語系前綴）的頁面。 */
export const pathExistsForPosts = (strippedPath: string, posts: PostMeta[]): boolean => {
  const [section, slug, ...rest] = strippedPath.split('/').filter(Boolean);
  if (!section) return true;
  // 分頁內容依語系各自切分，第 2 頁之後沒有對應的翻譯頁。
  if (rest.length > 0) return false;

  if (!slug)
    return STATIC_SECTIONS.includes(section) || posts.some((post) => post.slug === section);
  if (section === 'categories')
    return getCategoryBySlug(slug, getAllCategoryByPosts(posts)) !== null;
  if (section === 'tags') return getTagsByPosts(posts).some((tag) => tag.slug === slug);

  return false;
};

/** 取得某路徑實際存在的語系。hreflang 與語言選單共用，確保兩者都不會連到 404。 */
export const getPathLangs = async (pathname: string): Promise<Language[]> => {
  const path = decodePath(stripLocalePrefix(pathname));
  const checks = await Promise.all(
    SUPPORTED_LANGUAGES.map(async (lang) => pathExistsForPosts(path, await getPostsMeta(lang)))
  );
  return SUPPORTED_LANGUAGES.filter((_, i) => checks[i]);
};
