/** Reads the packed ZIP and rate strings written by scripts/bah/gen_bah.mjs. */
export interface ZipIndex { zips: Int32Array; areas: Uint16Array }

export function unpackZips(packed: string): ZipIndex {
  const z: number[] = [];
  const m: number[] = [];
  let i = 0;
  let prev = 0;
  while (i < packed.length) {
    let d: number;
    if (packed[i] === '-') {
      const end = packed.indexOf('.', i);
      d = parseInt(packed.slice(i + 1, end), 36);
      i = end + 1;
    } else {
      d = parseInt(packed[i], 36);
      i += 1;
    }
    prev += d;
    z.push(prev);
    m.push(parseInt(packed.slice(i, i + 2), 36));
    i += 2;
  }
  return { zips: Int32Array.from(z), areas: Uint16Array.from(m) };
}

/** Index of the housing area a ZIP belongs to, or -1 when DoD doesn't list the ZIP. */
export function findArea(index: ZipIndex, zip: string): number {
  if (!/^[0-9]{5}$/.test(zip)) return -1;
  const target = Number(zip);
  let lo = 0;
  let hi = index.zips.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (index.zips[mid] === target) return index.areas[mid];
    if (index.zips[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}
