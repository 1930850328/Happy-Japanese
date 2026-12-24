/** 自然日按设备所在时区算：用户说的「今天」「昨天」就是当地的今天、昨天。 */
export const DAY_MS = 86_400_000

export function dayKey(time: number): string {
  const date = new Date(time)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** time 所在日往后 days 天的零点。用日历运算，夏令时也不会偏。 */
export function startOfDay(time: number, days = 0): number {
  const date = new Date(time)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime()
}

/** 一组升序日期（YYYY-MM-DD）头尾隔几天。 */
export const daySpan = (days: readonly string[]) =>
  days.length < 2 ? 0 : Math.round((Date.parse(days[days.length - 1]) - Date.parse(days[0])) / DAY_MS)

/** 两个时刻相隔几个自然日。 */
export const daysBetween = (from: number, to: number) => Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS)
