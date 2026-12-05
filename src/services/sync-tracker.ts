/**
 * Remembers, on the device, which synced collections hold edits the cloud has
 * not confirmed yet. Without it, the next launch's cloud pull replaced those
 * edits (made offline, or just before the app was closed) with the older copy.
 *
 * Only used once this device has completed a sync for the account
 * (isEstablished): on a first sign-in the cloud copy still wins, so a new
 * phone's defaults can never overwrite a member's saved data.
 *
 * Pure apart from the injected storage, so scripts/verify-sync.ts can test it.
 */
export interface TrackerStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
  removeItem(key: string): Promise<unknown>;
}

const STORAGE_KEY = 'mbb_sync_state';

export function createSyncTracker(storage: TrackerStorage) {
  let uid: string | null = null;
  // collection key -> edit counter. Present means "not confirmed in the cloud".
  let dirty: Record<string, number> = {};
  let counter = 0;

  const persist = () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ uid, dirty })).catch(() => {});
  };

  return {
    async load() {
      try {
        const raw = await storage.getItem(STORAGE_KEY);
        const saved = raw ? JSON.parse(raw) : null;
        uid = saved?.uid ?? null;
        dirty = saved?.dirty ?? {};
        counter = Math.max(counter, 0, ...Object.values(dirty));
      } catch {
        uid = null;
        dirty = {};
      }
    },
    isEstablished: (forUid: string) => uid === forUid,
    establish(forUid: string) {
      if (uid !== forUid) dirty = {};
      uid = forUid;
      persist();
    },
    markDirty(forUid: string, key: string) {
      if (uid !== forUid) return;
      dirty[key] = ++counter;
      persist();
    },
    isDirty: (forUid: string, key: string) => uid === forUid && key in dirty,
    dirtyKeys: (forUid: string) => (uid === forUid ? Object.keys(dirty) : []),
    /** Call when a write starts; pass the result to confirm() when it lands. */
    version: (key: string) => dirty[key],
    // An edit made after the write started has a newer version and stays dirty.
    confirm(forUid: string, key: string, version: number | undefined) {
      if (uid !== forUid || version === undefined || dirty[key] !== version) return;
      delete dirty[key];
      persist();
    },
    reset() {
      uid = null;
      dirty = {};
      storage.removeItem(STORAGE_KEY).catch(() => {});
    },
  };
}
