import { SITE_TIME_ZONE } from '@/config';

type DateInput = string | Date | null | undefined;

// 將各種日期輸入轉為有效 Date 物件
const parseDateInput = (value: DateInput): Date | null => {
  if (!value) return null;

  let date = value instanceof Date ? value : new Date(value);

  // 處理 YYYY-MM-DD 格式
  if (typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    date = new Date(Date.UTC(y, m - 1, d));
    // 溢位的月或日（例如 13 月）會被 Date 自動進位，視為無效。
    if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  }

  return Number.isNaN(date.getTime()) ? null : date;
};

// 日期轉為 ISO 字串
export const parseToISODate = (value?: unknown): string | null => {
  const safeValue: DateInput =
    value == null || typeof value === 'string' || value instanceof Date ? value : undefined;

  return parseDateInput(safeValue)?.toISOString() ?? null;
};

const ymdFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: SITE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// 固定格式 YYYY/MM/DD（以網站時區為準）
export const formatDateYmd = (value?: DateInput) => {
  const date = parseDateInput(value);
  if (!date) return null;

  const parts = Object.fromEntries(
    ymdFormatter.formatToParts(date).map(({ type, value }) => [type, value])
  );
  return {
    display: `${parts.year}/${parts.month}/${parts.day}`,
    year: Number(parts.year),
    datetime: date.toISOString(),
  };
};
