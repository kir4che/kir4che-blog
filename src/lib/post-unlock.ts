import { createHmac, timingSafeEqual } from 'node:crypto';

export const UNLOCK_MAX_AGE = 60 * 60 * 24;

const hmac = (key: string, data: string): Buffer => createHmac('sha256', key).update(data).digest();

/** 先雜湊成固定長度再比對，避免由回應時間推測密碼內容或長度。 */
export const isSamePassword = (input: string, password: string): boolean =>
  timingSafeEqual(hmac('compare', input), hmac('compare', password));

// cookie 名稱只允許 ASCII，slug 需先編碼。
export const getUnlockCookieName = (slug: string): string =>
  `postUnlock-${encodeURIComponent(slug)}`;

interface UnlockTokenOptions {
  slug: string;
  /** 同時作為簽章金鑰：更換密碼後，既有的解鎖 cookie 會立即失效。 */
  password: string;
  now?: number;
}

const sign = (slug: string, expires: string, password: string): string =>
  hmac(password, `post-unlock:${expires}:${slug}`).toString('hex');

export const createUnlockToken = ({
  slug,
  password,
  now = Date.now(),
}: UnlockTokenOptions): string => {
  const expires = String(Math.floor(now / 1000) + UNLOCK_MAX_AGE);
  return `${expires}.${sign(slug, expires, password)}`;
};

/** 驗證簽章與期限。期限也在簽章範圍內，使用者無法自行延長。 */
export const isValidUnlockToken = (
  token: string | undefined,
  { slug, password, now = Date.now() }: UnlockTokenOptions
): boolean => {
  const match = token?.match(/^(\d{1,12})\.([0-9a-f]{64})$/);
  if (!match || !password) return false;

  const [, expires, signature] = match;
  const expected = Buffer.from(sign(slug, expires, password), 'hex');
  return timingSafeEqual(Buffer.from(signature, 'hex'), expected) && Number(expires) * 1000 > now;
};
