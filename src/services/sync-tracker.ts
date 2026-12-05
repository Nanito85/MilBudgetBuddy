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
  // Set by a typed-in sign-in, so the member is asked which copy to keep.
  // Saved, so closing the app on the question doesn't decide it silently.
  // A restored session never sets it.
  let ask = false;

  const persist = () => storage.setItem(STORAGE_KEY, JSON.stringify({ uid, dirty, ask })).catch(() => {});

  const tracker = {
    async load() {
      try {
        const raw = await storage.getItem(STORAGE_KEY);
        const saved = raw ? JSON.parse(raw) : null;
        uid = saved?.uid ?? null;
        dirty = saved?.dirty ?? {};
        ask = saved?.ask === true;
        counter = Math.max(counter, 0, ...Object.values(dirty));
      } catch {
        uid = null;
        dirty = {};
        ask = false;
      }
    },
    async requestChoice() {
      await tracker.load();
      ask = true;
      await persist();
    },
    cancelChoice() {
      ask = false;
      persist();
    },
    // A device already syncing this account has nothing to choose between.
    choicePending: (forUid: string) => ask && uid !== forUid,
    isEstablished: (forUid: string) => uid === forUid,
    establish(forUid: string) {
      if (uid !== forUid) dirty = {};
      uid = forUid;
      ask = false;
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
      ask = false;
      storage.removeItem(STORAGE_KEY).catch(() => {});
    },
  };
  return tracker;
}
