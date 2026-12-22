import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  UNLOCK_MAX_AGE,
  createUnlockToken,
  getUnlockCookieName,
  isSamePassword,
  isValidUnlockToken,
} from '@/lib/post-unlock';

const passwordArb = fc.string({ unit: 'grapheme', minLength: 1 });
const slugArb = fc.string({ unit: 'grapheme', minLength: 1 });
const nowArb = fc.integer({ min: 0, max: 4_000_000_000_000 });

describe('解鎖 cookie', () => {
  it('只在期限內有效', async () => {
    await fc.assert(
      fc.property(slugArb, passwordArb, nowArb, (slug, password, now) => {
        const token = createUnlockToken({ slug, password, now });
        const at = (ms: number) => isValidUnlockToken(token, { slug, password, now: now + ms });
        expect(at(0)).toBe(true);
        expect(at((UNLOCK_MAX_AGE - 1) * 1000)).toBe(true);
        expect(at(UNLOCK_MAX_AGE * 1000)).toBe(false);
      })
    );
  });

  it('不能用於其他文章或其他密碼，也不能竄改期限', async () => {
    await fc.assert(
      fc.property(
        slugArb,
        slugArb,
        passwordArb,
        passwordArb,
        nowArb,
        (slug, s2, password, p2, now) => {
          const token = createUnlockToken({ slug, password, now });
          const [expires, signature] = token.split('.');
          expect(isValidUnlockToken(token, { slug: s2, password, now })).toBe(s2 === slug);
          expect(isValidUnlockToken(token, { slug, password: p2, now })).toBe(p2 === password);
          expect(
            isValidUnlockToken(`${Number(expires) + 1}.${signature}`, { slug, password, now })
          ).toBe(false);
        }
      )
    );
  });

  it('拒絕任意字串、舊版固定值，以及未設定密碼的情況', async () => {
    await fc.assert(
      fc.property(fc.option(fc.string(), { nil: undefined }), (token) => {
        expect(isValidUnlockToken(token, { slug: 'a', password: 'p' })).toBe(false);
      }),
      { examples: [['1'], [undefined]] }
    );
    const token = createUnlockToken({ slug: 'a', password: '' });
    expect(isValidUnlockToken(token, { slug: 'a', password: '' })).toBe(false);
  });

  it('cookie 名稱只含合法字元，密碼比對等同字串相等', async () => {
    await fc.assert(
      fc.property(slugArb, passwordArb, passwordArb, (slug, a, b) => {
        expect(getUnlockCookieName(slug)).toMatch(/^[\w.!~*'()%-]+$/);
        expect(isSamePassword(a, b)).toBe(a === b);
        expect(isSamePassword(a, a)).toBe(true);
      })
    );
  });
});
