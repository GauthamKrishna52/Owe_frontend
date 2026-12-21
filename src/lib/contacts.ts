import type { ContactMatch } from './api';

export type Contact = { name: string; number: string };
export type Person = Pick<ContactMatch, 'id' | 'name' | 'username'> & { alias?: string };

// Keep in step with PhoneLookup.normalize so duplicate formats use one lookup.
export function normalizePhone(input: string) {
  if (input.length > 40) return;
  let value = input.replace(/[\s().-]/g, '');
  if (/^0?[6-9]\d{9}$/.test(value)) return '+91' + value.slice(-10);
  if (/^91[6-9]\d{9}$/.test(value)) return '+' + value;
  value = value.replace(/^00/, '+');
  if (value.startsWith('+91') && !/^\+91[6-9]\d{9}$/.test(value)) return;
  if (/^\+[1-9]\d{7,14}$/.test(value)) return value;
}

export async function matchPeople(rows: Contact[], lookup: (numbers: string[]) => Promise<ContactMatch[]>,
  active: () => boolean) {
  const names = new Map<string, string>();
  for (const row of rows) {
    const number = normalizePhone(row.number);
    if (number && !names.get(number)) names.set(number, row.name.trim());
  }
  const numbers = [...names.keys()];
  const people = new Map<string, Person>();
  for (let i = 0; i < numbers.length && active(); i += 500) {
    const batch = numbers.slice(i, i + 500);
    for (const { index, id, name, username } of await lookup(batch)) {
      if (batch[index] && !people.has(id)) people.set(id, { id, name, username, alias: names.get(batch[index]) });
    }
  }
  return [...people.values()].sort((a, b) => (a.alias || a.name).localeCompare(b.alias || b.name));
}

export function searchSaved(people: Person[], query: string) {
  const term = query.trim().toLowerCase();
  return term ? people.filter(p => p.alias?.toLowerCase().includes(term)) : [];
}
