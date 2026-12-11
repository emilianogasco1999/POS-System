/**
 * Business day ("jornada") of a bar: it starts at `cutoffHour` local time and lasts 24 hours, so a
 * sale at 01:30 on Saturday still belongs to Friday's day. Pure functions, no database access.
 */

export const DEFAULT_BUSINESS_TZ = 'America/Argentina/Buenos_Aires';
export const DEFAULT_CUTOFF_HOUR = 6;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall clock of an instant in a time zone, expressed as milliseconds since the epoch as if it were UTC. */
function wallClockMs(instant: Date, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!);
}

/** The instant whose wall clock in `timeZone` reads the given local date and hour. */
function instantOfWallClock(year: number, month: number, day: number, hour: number, timeZone: string): Date {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour);
  // Two passes settle the offset even when it changes between the guess and the real instant.
  let instant = wallAsUtc - (wallClockMs(new Date(wallAsUtc), timeZone) - wallAsUtc);
  instant = wallAsUtc - (wallClockMs(new Date(instant), timeZone) - instant);
  return new Date(instant);
}

function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** UTC instants [start, end) of the business day `date` (YYYY-MM-DD, the local date it starts on). */
export function businessDayRange(
  date: string,
  timeZone: string = DEFAULT_BUSINESS_TZ,
  cutoffHour: number = DEFAULT_CUTOFF_HOUR,
): { start: Date; end: Date } {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error(`Invalid business day: ${date}`);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return {
    start: instantOfWallClock(year, month, day, cutoffHour, timeZone),
    end: instantOfWallClock(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), cutoffHour, timeZone),
  };
}

/** The business day (YYYY-MM-DD) an instant belongs to. */
export function businessDayOf(
  instant: Date,
  timeZone: string = DEFAULT_BUSINESS_TZ,
  cutoffHour: number = DEFAULT_CUTOFF_HOUR,
): string {
  return formatDate(wallClockMs(instant, timeZone) - cutoffHour * 3_600_000);
}

/** Adds (or subtracts) whole calendar days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error(`Invalid date: ${date}`);
  return formatDate(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
}
