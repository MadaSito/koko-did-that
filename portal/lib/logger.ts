/**
 * Structured operational logging.
 *
 * Audit events are the authoritative security record. This logger is for
 * operational telemetry that a host collector can forward to a SIEM or syslog
 * receiver. Callers must pass controlled, non-secret fields; the logger never
 * serialises request bodies, headers, cookies, tokens, email addresses or
 * database errors.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function configuredLevel(): LogLevel {
  const value = (process.env.LOG_LEVEL ?? 'info').toLowerCase();
  return value === 'debug' || value === 'warn' || value === 'error' ? value : 'info';
}

function shouldLog(level: LogLevel): boolean {
  return LEVELS[level] >= LEVELS[configuredLevel()];
}

function safeValue(value: unknown): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.length > 512 ? `${value.slice(0, 512)}…` : value;
  if (Array.isArray(value)) return value.slice(0, 20).map(safeValue);
  return undefined;
}

export function log(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  if (!shouldLog(level)) return;
  const record: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    service: 'koko-portal',
    event,
  };
  for (const [key, value] of Object.entries(fields)) {
    const safe = safeValue(value);
    if (safe !== undefined) record[key] = safe;
  }
  const line = JSON.stringify(record);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function logDebug(event: string, fields?: Record<string, unknown>): void { log('debug', event, fields); }
export function logInfo(event: string, fields?: Record<string, unknown>): void { log('info', event, fields); }
export function logWarn(event: string, fields?: Record<string, unknown>): void { log('warn', event, fields); }
export function logError(event: string, fields?: Record<string, unknown>): void { log('error', event, fields); }
