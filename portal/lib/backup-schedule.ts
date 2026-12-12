export type BackupSchedule = 'manual'|'daily'|'weekly'|'monthly';
export type ScheduleInput = { schedule: BackupSchedule; hourUtc: number; dayOfWeek: number; dayOfMonth: number };
export function nextBackupRun(input: ScheduleInput, from = new Date()): Date | null {
 if (input.schedule === 'manual') return null;
 const hour = Math.max(0,Math.min(23,Math.trunc(input.hourUtc)));
 const next = new Date(from);
 next.setUTCMinutes(0,0,0);
 if (input.schedule === 'daily') {
  next.setUTCHours(hour);
  if (next <= from) next.setUTCDate(next.getUTCDate() + 1);
  return next;
 }
 if (input.schedule === 'weekly') {
  const target = Math.max(0,Math.min(6,Math.trunc(input.dayOfWeek)));
  next.setUTCHours(hour);
  let delta = (target - next.getUTCDay() + 7) % 7;
  if (delta === 0 && next <= from) delta = 7;
  next.setUTCDate(next.getUTCDate() + delta);
  return next;
 }
 const day = Math.max(1,Math.min(28,Math.trunc(input.dayOfMonth)));
 next.setUTCDate(1); next.setUTCHours(hour); next.setUTCDate(day);
 if (next <= from) { next.setUTCMonth(next.getUTCMonth() + 1); next.setUTCDate(1); next.setUTCDate(day); }
 return next;
}
export function retentionCutoff(days: number, from = new Date()): Date {
 return new Date(from.getTime() - Math.max(1,Math.min(3650,Math.trunc(days))) * 86_400_000);
}
export function prunePlan<T extends { createdAt: string | Date }>(items: T[], retentionDays: number, retentionCount: number, from = new Date()): T[] {
 const cutoff = retentionCutoff(retentionDays,from).getTime();
 const sorted = [...items].sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
 return sorted.filter((item,index) => index >= Math.max(1,retentionCount) || new Date(item.createdAt).getTime() < cutoff);
}
