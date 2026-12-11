import { dayKey } from "./model";

interface DayActivity {
  created: number;
  edited: number;
}

export interface Activity {
  readonly createdAt: string;
  readonly editHistory: readonly string[];
}

/** Creation and edit counts for one type of content in the site's time zone. */
export function activityByDay(
  items: readonly Activity[],
  timeZone: string,
): Map<string, DayActivity> {
  const days = new Map<string, DayActivity>();
  const count = (date: string, operation: keyof DayActivity) => {
    const key = dayKey(date, timeZone);
    const day = days.get(key) ?? { created: 0, edited: 0 };
    day[operation] += 1;
    days.set(key, day);
  };
  for (const item of items) {
    count(item.createdAt, "created");
    for (const edit of item.editHistory) count(edit, "edited");
  }
  return days;
}

export interface HeatmapDay extends DayActivity {
  date: string;
  /** 0 (nothing) to 4 (busiest). */
  level: number;
}

export interface Heatmap {
  /** Columns of seven days, Monday first; days after `end` are null. */
  weeks: (HeatmapDay | null)[][];
  /** Index of the first week of each month, for the labels above the grid. */
  months: { week: number; month: string }[];
  total: DayActivity;
}

function addDays(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekday(key: string): number {
  // 0 = Monday ... 6 = Sunday
  return (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function level(count: number): number {
  if (count === 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 5) return 3;
  return 4;
}

/** The last `weekCount` weeks up to and including the day `end` (`YYYY-MM-DD`). */
export function heatmap(activity: Map<string, DayActivity>, end: string, weekCount = 53): Heatmap {
  const start = addDays(end, -weekday(end) - (weekCount - 1) * 7);
  const weeks: (HeatmapDay | null)[][] = [];
  const months: { week: number; month: string }[] = [];
  const total = { created: 0, edited: 0 };
  for (let w = 0; w < weekCount; w++) {
    const week: (HeatmapDay | null)[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, w * 7 + d);
      if (date > end) {
        week.push(null);
        continue;
      }
      const day = activity.get(date) ?? { created: 0, edited: 0 };
      total.created += day.created;
      total.edited += day.edited;
      week.push({ date, ...day, level: level(day.created + day.edited) });
      if (date.endsWith("-01") || (w === 0 && d === 0)) {
        const month = date.slice(0, 7);
        if (months.at(-1)?.month !== month) months.push({ week: w, month });
      }
    }
    weeks.push(week);
  }
  return { weeks, months, total };
}

export interface CalendarDay {
  date: string;
  inMonth: boolean;
}

/** Weeks (Monday first) covering a month given as `YYYY-MM`. */
export function monthGrid(month: string): CalendarDay[][] {
  const first = `${month}-01`;
  let cursor = addDays(first, -weekday(first));
  const weeks: CalendarDay[][] = [];
  while (weeks.length === 0 || cursor.slice(0, 7) === month) {
    const week: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      week.push({ date: cursor, inMonth: cursor.slice(0, 7) === month });
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** The month before or after a `YYYY-MM`. */
export function shiftMonth(month: string, by: number): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const date = new Date(Date.UTC(year, m - 1 + by, 1));
  return date.toISOString().slice(0, 7);
}
