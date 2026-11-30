import { DATE_DAYS, DATE_MONTHS_SHORT } from '../constants';

export const formatMatchDateValue = (d: Date): string =>
  `${DATE_DAYS[d.getDay()]}, ${DATE_MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;

export const parseMatchDateValue = (str: string): Date | null => {
  if (!str || typeof str !== 'string') return null;
  const trimmed = str.trim();
  if (!trimmed) return null;

  const iso = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (!Number.isNaN(d.getTime())) return d;
  }

  const m = trimmed.match(/^(?:([A-Za-z]{3}),?\s+)?([A-Za-z]{3,9})\s+(\d{1,2})(?:,?\s+(\d{4}))?$/);
  if (m) {
    const wdStr = m[1] ? m[1].slice(0, 3).toLowerCase() : null;
    const monIdx = DATE_MONTHS_SHORT.findIndex((x) => x.toLowerCase() === m[2].slice(0, 3).toLowerCase());
    const dayNum = Number(m[3]);
    if (monIdx >= 0 && dayNum >= 1 && dayNum <= 31) {
      if (m[4]) {
        const explicit = new Date(Number(m[4]), monIdx, dayNum);
        if (!Number.isNaN(explicit.getTime()) && explicit.getMonth() === monIdx) return explicit;
      }
      const baseYear = new Date().getFullYear();
      if (wdStr) {
        for (const yr of [baseYear, baseYear + 1, baseYear - 1]) {
          const cand = new Date(yr, monIdx, dayNum);
          if (cand.getMonth() === monIdx && DATE_DAYS[cand.getDay()].toLowerCase() === wdStr) {
            return cand;
          }
        }
      }
      const fallback = new Date(baseYear, monIdx, dayNum);
      if (fallback.getMonth() === monIdx) return fallback;
    }
  }
  return null;
};
