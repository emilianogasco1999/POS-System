/** Argentina has no DST: Buenos Aires is a fixed UTC-3, whatever the device's own timezone. */
const BA_OFFSET_MS = 3 * 60 * 60 * 1000;

/** ISO datetime of the next "HH:MM" (Buenos Aires time), today if still ahead, tomorrow otherwise. */
export function nextOccurrenceIso(hhmm: string, now: Date = new Date()): string | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  const ba = new Date(now.getTime() - BA_OFFSET_MS);
  let target = Date.UTC(ba.getUTCFullYear(), ba.getUTCMonth(), ba.getUTCDate(), hours, minutes) + BA_OFFSET_MS;
  if (target <= now.getTime()) target += 24 * 60 * 60 * 1000;
  return new Date(target).toISOString();
}

/** "22:00" in Buenos Aires time. */
export function formatClock(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** Minutes until the planned end; negative once it has passed. */
export function minutesUntil(iso: string, now: number = Date.now()): number {
  return Math.ceil((new Date(iso).getTime() - now) / 60_000);
}
