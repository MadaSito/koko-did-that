export type PersonName = {
  firstName: string;
  lastName: string;
  preferredName: string;
  /** Derived legal/full name retained for compatibility, sorting and documents. */
  name: string;
  /** The name a person should be greeted or addressed by. */
  displayName: string;
};

type NameInput = {
  firstName?: string | null;
  lastName?: string | null;
  preferredName?: string | null;
  name?: string | null;
};

const clean = (value: unknown, max: number): string =>
  String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/**
 * Normalises the three-part person name used by customer and staff accounts.
 * Legacy callers that only send `name` are still supported: the value is split
 * into a first and last name so existing API clients keep working.
 */
export function personName(input: NameInput): PersonName | null {
  let firstName = clean(input.firstName, 50);
  let lastName = clean(input.lastName, 50);
  const preferredName = clean(input.preferredName, 50);
  const legacy = clean(input.name, 100);

  if ((!firstName || !lastName) && legacy) {
    const parts = legacy.split(' ').filter(Boolean);
    if (!firstName) firstName = parts.shift() ?? '';
    if (!lastName) lastName = parts.join(' ');
  }

  if (!firstName || !lastName) return null;
  const name = `${firstName} ${lastName}`.trim();
  return { firstName, lastName, preferredName, name, displayName: preferredName || firstName };
}

/** Used when reading existing rows that may not have been backfilled yet. */
export function storedPersonName(row: Record<string, unknown>): PersonName {
  const parsed = personName({
    firstName: row.first_name as string | undefined,
    lastName: row.last_name as string | undefined,
    preferredName: row.preferred_name as string | undefined,
    name: row.name as string | undefined,
  });
  if (parsed) return parsed;
  const fallback = clean(row.name, 100) || 'Client';
  return { firstName: fallback, lastName: '', preferredName: '', name: fallback, displayName: fallback };
}
