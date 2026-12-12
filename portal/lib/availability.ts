export type Window = { startTime: string; endTime: string };
export type Slot = { start: string; end: string };
export const STANDARD_INTERVALS = [10, 15, 30, 60, 90, 120, 180] as const;
export function timeToMinutes(value: string): number {
 const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(value);
 if (!match) return NaN;
 const hours = Number(match[1]), minutes = Number(match[2]);
 return hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60 ? hours * 60 + minutes : NaN;
}
export function minutesToTime(value: number): string { return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`; }
export function generateSlots(window: Window, intervalMinutes: number, durationMinutes: number): Slot[] {
 const start = timeToMinutes(window.startTime), end = timeToMinutes(window.endTime), interval = Math.round(intervalMinutes), duration = Math.round(durationMinutes);
 if (!Number.isFinite(start) || !Number.isFinite(end) || interval < 5 || interval > 480 || duration < 5 || end <= start) return [];
 const slots: Slot[] = [];
 for (let cursor = start; cursor + duration <= end; cursor += interval) slots.push({ start: minutesToTime(cursor), end: minutesToTime(cursor + duration) });
 return slots;
}
export function zonedDateTime(date: string, time: string, timeZone: string): Date {
 const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date), timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
 if (!dateMatch || !timeMatch) return new Date(NaN);
 const [year, month, day] = [Number(dateMatch[1]), Number(dateMatch[2]), Number(dateMatch[3])];
 const [hour, minute] = [Number(timeMatch[1]), Number(timeMatch[2])];
 const guess = Date.UTC(year, month - 1, day, hour, minute);
 try {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(guess));
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  const represented = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(guess - (represented - guess));
 } catch { return new Date(guess); }
}
export function dayBounds(date: string, timeZone: string): { start: Date; end: Date } {
 const start = zonedDateTime(date, '00:00', timeZone);
 const next = new Date(`${date}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
 const nextDate = next.toISOString().slice(0, 10);
 return { start, end: zonedDateTime(nextDate, '00:00', timeZone) };
}
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean { return aStart < bEnd && aEnd > bStart; }
export function depositCents(priceCents: number, required: boolean, type: 'percentage'|'fixed', value: number): number {
 if (!required || priceCents <= 0) return 0;
 const raw = type === 'percentage' ? Math.round(priceCents * Math.min(100, Math.max(0, value)) / 100) : Math.round(Math.max(0, value) * 100);
 return Math.min(priceCents, Math.max(0, raw));
}
