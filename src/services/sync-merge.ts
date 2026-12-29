/**
 * Three-way merge for synced data. `base` is the last cloud copy this device saw, `local` is what is
 * on the device, `remote` is what the cloud holds now. Whatever only one side changed is kept from
 * that side; when both changed the same field, the device being saved wins.
 *
 * Each list used to be uploaded whole, so two phones on one account (e.g. spouses) could erase each
 * other's entries. Knowing the base is also what separates "deleted here" from "added there".
 *
 * Pure: tested by scripts/verify-sync.ts. undefined and null are treated as the same "no value",
 * because Firestore stores undefined as null.
 */
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);

export function same(a: unknown, b: unknown): boolean {
  if (a === b || (a == null && b == null)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (isObj(a) && isObj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
  return false;
}

/** What identifies a list item: its id, the month for a net worth snapshot, or a plain value itself. */
function keyOf(item: unknown): string | null {
  if (typeof item === 'string' || typeof item === 'number') return String(item);
  if (!isObj(item)) return null;
  if (typeof item.id === 'string') return item.id;
  if (typeof item.date === 'string' && 'netWorth' in item) return item.date.slice(0, 7);
  return null;
}

function mergeLists(base: unknown[], local: unknown[], remote: unknown[]): unknown[] {
  if ([...base, ...local, ...remote].some((item) => keyOf(item) === null)) return local;
  const index = (list: unknown[]) => new Map(list.map((item) => [keyOf(item) as string, item]));
  const inBase = index(base);
  const inLocal = index(local);
  const inRemote = index(remote);

  const out: Array<[string, unknown]> = [];
  for (const [key, item] of inLocal) {
    if (inRemote.has(key)) {
      // A snapshot's totals belong together, so it is never mixed field by field.
      const whole = isObj(item) && 'netWorth' in item;
      const [b, r] = [inBase.get(key), inRemote.get(key)];
      out.push([key, whole ? (same(b, item) ? r : item) : merge3(b, item, r)]);
    } else if (!inBase.has(key) || !same(inBase.get(key), item)) {
      out.push([key, item]); // new here, or edited here after the other device deleted it
    }
  }
  // Items added elsewhere go in front of the item they preceded there (expenses are newest first).
  const remoteKeys = [...inRemote.keys()];
  for (let i = remoteKeys.length - 1; i >= 0; i--) {
    const key = remoteKeys[i];
    if (inLocal.has(key) || inBase.has(key)) continue;
    const at = out.findIndex(([k]) => k === remoteKeys[i + 1]);
    out.splice(at < 0 ? out.length : at, 0, [key, inRemote.get(key)]);
  }
  return out.map(([, item]) => item);
}

export function merge3(base: unknown, local: unknown, remote: unknown): unknown {
  if (same(local, remote)) return local;
  if (base !== undefined || remote === undefined) {
    if (same(base, remote)) return local;
    if (same(base, local)) return remote;
  }
  if (base === undefined && local == null) return remote;
  if (Array.isArray(local) && Array.isArray(remote)) return mergeLists(Array.isArray(base) ? base : [], local, remote);
  if (isObj(local) && isObj(remote)) {
    const from = isObj(base) ? base : {};
    const out: Obj = {};
    for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const value = key in local ? merge3(from[key], local[key], remote[key])
        : key in from ? undefined : remote[key];
      if (value !== undefined) out[key] = value;
    }
    return out;
  }
  return local;
}
