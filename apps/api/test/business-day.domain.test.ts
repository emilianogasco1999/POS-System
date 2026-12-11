import { describe, expect, it } from 'vitest';
import { addDays, businessDayOf, businessDayRange } from '../src/domain/business-day.js';

describe('business day (jornada 06:00 a 06:00, hora de Argentina)', () => {
  it('range of a date runs from 06:00 ART to 06:00 ART of the next day', () => {
    const { start, end } = businessDayRange('2026-12-11');
    expect(start.toISOString()).toBe('2026-12-11T09:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-12T09:00:00.000Z');
  });

  it('a sale at 01:30 ART Saturday belongs to Friday; at 06:30 ART Saturday to Saturday', () => {
    expect(businessDayOf(new Date('2026-12-12T04:30:00Z'))).toBe('2026-12-11');
    expect(businessDayOf(new Date('2026-12-12T09:30:00Z'))).toBe('2026-12-12');
  });

  it('the 06:00 boundary belongs to the new day and 05:59 to the previous one', () => {
    expect(businessDayOf(new Date('2026-12-12T09:00:00Z'))).toBe('2026-12-12');
    expect(businessDayOf(new Date('2026-12-12T08:59:59Z'))).toBe('2026-12-11');
  });

  it('the range and the day-of function agree', () => {
    const { start, end } = businessDayRange('2026-03-01');
    expect(businessDayOf(start)).toBe('2026-03-01');
    expect(businessDayOf(new Date(end.getTime() - 1))).toBe('2026-03-01');
    expect(businessDayOf(end)).toBe('2026-03-02');
  });

  it('derives the offset from the time zone instead of hardcoding -03:00', () => {
    // Madrid is UTC+1 in winter: 06:00 local = 05:00Z.
    expect(businessDayRange('2026-12-11', 'Europe/Madrid').start.toISOString()).toBe('2026-12-11T05:00:00.000Z');
    // ...and UTC+2 in summer (DST): 06:00 local = 04:00Z.
    expect(businessDayRange('2026-07-11', 'Europe/Madrid').start.toISOString()).toBe('2026-07-11T04:00:00.000Z');
    expect(businessDayOf(new Date('2026-07-11T03:30:00Z'), 'Europe/Madrid')).toBe('2026-07-10');
  });

  it('honors a different cutoff hour', () => {
    expect(businessDayRange('2026-12-11', 'America/Argentina/Buenos_Aires', 4).start.toISOString()).toBe(
      '2026-12-11T07:00:00.000Z',
    );
    expect(businessDayOf(new Date('2026-12-12T06:59:00Z'), 'America/Argentina/Buenos_Aires', 4)).toBe('2026-12-11');
  });

  it('rejects a malformed date and adds days across month ends', () => {
    expect(() => businessDayRange('11/12/2026')).toThrow();
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});
