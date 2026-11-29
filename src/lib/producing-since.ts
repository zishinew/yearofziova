/** The day ziova started producing, at midnight in the visitor's own calendar. */
export const PRODUCING_SINCE = { year: 2026, month: 7, day: 6 } as const;
export const PRODUCING_SINCE_TEXT = "august 6, 2026";

export type ProducingSpan = { years: number; months: number; days: number; hours: number; minutes: number; seconds: number };

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

/** Calendar years, months and days since the start, plus the time of day; null before it. */
export function producingSpan(now: Date): ProducingSpan | null {
  const { year, month, day } = PRODUCING_SINCE;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let months = (today.getFullYear() - year) * 12 + today.getMonth() - month;
  if (today.getDate() < day) months--;
  if (months < 0) return null;
  // Counted in whole calendar days, so a daylight-saving change never shows up as 23 or 25 hours.
  const days = Math.round((today.getTime() - new Date(year, month + months, day).getTime()) / 86_400_000);
  return { years: Math.floor(months / 12), months: months % 12, days, hours: now.getHours(), minutes: now.getMinutes(), seconds: now.getSeconds() };
}

/** The headline: whole years and months, e.g. "3 months" or "1 year and 2 months". */
export function producingFor(now: Date) {
  const span = producingSpan(now);
  if (!span) return "a little while";
  const said = [span.years && plural(span.years, "year"), span.months && plural(span.months, "month")].filter(Boolean);
  return said.length ? said.join(" and ") : plural(span.days, "day");
}

/** Milliseconds until the visitor's next midnight, when the headline can move on. */
export function untilTomorrow(now: Date) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}
