import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/services/firebase';
import { captureError } from '@/services/sentry';
import { merge3, same } from '@/services/sync-merge';
import { createSyncBase, createSyncTracker } from '@/services/sync-tracker';
import { useUserStore } from '@/store/user.store';
import { useBudgetStore } from '@/store/budget.store';
import { useDebtStore } from '@/store/debt.store';
import { useExpensesStore } from '@/store/expenses.store';
import { useKidsStore } from '@/store/kids.store';
import { useSavingsGoalsStore } from '@/store/savings-goals.store';
import { isDefaultNetWorth, useNetWorthStore } from '@/store/networth.store';
import { useNwSnapshotsStore } from '@/store/networth-snapshots.store';
import { useLifeEventsStore } from '@/store/life-events.store';
import { useTipsStore } from '@/store/tips.store';
import { useVaClaimsStore } from '@/store/va-claims.store';

// One active set of listeners per session (remote → local)
const listeners: Unsubscribe[] = [];
// One active set of unsubscribes per session (local → remote)
const pushUnsubs: Array<() => void> = [];
// Marks edits made after launch but before sync is running (see trackEditsUntilSync)
const earlyUnsubs: Array<() => void> = [];

// Guards against echo loops: while a remote snapshot is being applied to a
// local store, that store's own change-subscription must not immediately
// push the same data straight back up to Firestore.
const applyingRemote = new Set<string>();

export const syncTracker = createSyncTracker(AsyncStorage);
export const syncBase = createSyncBase(AsyncStorage);

// Bumped by stopSync(), so work still waiting on the network gives up
// instead of touching the stores for an account that has since signed out.
let generation = 0;

type Doc = Record<string, unknown>;

function userDoc(uid: string, collection: string) {
  return doc(db, 'users', uid, 'data', collection);
}

// Firestore's setDoc() throws SYNCHRONOUSLY (not a rejected promise) on any
// `undefined` field value anywhere in the document, including nested inside
// objects/arrays. That throw happens before setDoc() even returns, so a
// trailing `.catch()` on the call never sees it -- it surfaces as an
// unhandled, app-crashing exception instead. Optional fields are undefined
// by default for most users (lesOverrides.bahOverride/basOverride/
// basePayOverride, specialPays[].customLabel), so this was a routine crash
// waiting to happen on nearly any profile sync, not an edge case. Every
// reader of these fields already uses `!= null` / `??`, so `null` (what
// Firestore actually stores for "no value") behaves identically to
// `undefined` did -- this just needs to happen before every setDoc() call.
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = v === undefined ? null : stripUndefined(v);
    }
    return out as T;
  }
  return value;
}

// ── What syncs ────────────────────────────────────────────────────────────────
// One entry per synced store: how to read it for the cloud, how to load the
// cloud copy into it, and which changes count as an edit. A new synced store
// needs an entry here and nothing else in this file.

interface Collection {
  store: { getState: () => { hydrated: boolean }; subscribe: (fn: (state: any, prev: any) => void) => () => void };
  read: () => Doc;
  apply: (data: any) => void;
  changed: (state: any, prev: any) => boolean;
}

const COLLECTIONS: Record<string, Collection> = {
  profile: {
    store: useUserStore,
    read: () => ({ ...snapshotUser() }),
    apply: (d) => useUserStore.getState().applyRemote(d),
    // Only synced fields count: a Pro refresh must not mark the profile as
    // edited and then overwrite newer cloud settings.
    changed: (s, p) => JSON.stringify(snapshotUser(s)) !== JSON.stringify(snapshotUser(p)),
  },
  budget: {
    store: useBudgetStore,
    read: () => ({ categories: useBudgetStore.getState().categories, deletedDefaultIds: useBudgetStore.getState().deletedDefaultIds }),
    // deletedDefaultIds is missing from documents written by older app versions.
    apply: (d) => useBudgetStore.getState().applyRemote({
      categories: d.categories ?? [],
      ...(Array.isArray(d.deletedDefaultIds) ? { deletedDefaultIds: d.deletedDefaultIds } : {}),
    }),
    changed: (s, p) => s.categories !== p.categories || s.deletedDefaultIds !== p.deletedDefaultIds,
  },
  debt: {
    store: useDebtStore,
    read: () => ({ debts: useDebtStore.getState().debts, extraMonthly: useDebtStore.getState().extraMonthly }),
    apply: (d) => useDebtStore.getState().applyRemote({ debts: d.debts ?? [], extraMonthly: d.extraMonthly ?? 0 }),
    changed: (s, p) => s.debts !== p.debts || s.extraMonthly !== p.extraMonthly,
  },
  expenses: {
    store: useExpensesStore,
    read: () => ({ expenses: useExpensesStore.getState().expenses }),
    apply: (d) => useExpensesStore.getState().applyRemote({ expenses: d.expenses ?? [] }),
    changed: (s, p) => s.expenses !== p.expenses,
  },
  kids: {
    store: useKidsStore,
    read: () => ({ kids: useKidsStore.getState().kids }),
    apply: (d) => useKidsStore.getState().applyRemote({ kids: d.kids ?? [] }),
    changed: (s, p) => s.kids !== p.kids,
  },
  goals: {
    store: useSavingsGoalsStore,
    read: () => ({ goals: useSavingsGoalsStore.getState().goals }),
    apply: (d) => useSavingsGoalsStore.getState().applyRemote({ goals: d.goals ?? [] }),
    changed: (s, p) => s.goals !== p.goals,
  },
  networth: {
    store: useNetWorthStore,
    read: () => ({ entries: useNetWorthStore.getState().entries }),
    apply: (d) => useNetWorthStore.getState().applyRemote({ entries: d.entries ?? [] }),
    changed: (s, p) => s.entries !== p.entries,
  },
  nwSnapshots: {
    store: useNwSnapshotsStore,
    read: () => ({ snapshots: useNwSnapshotsStore.getState().snapshots }),
    apply: (d) => useNwSnapshotsStore.getState().applyRemote({ snapshots: d.snapshots ?? [] }),
    changed: (s, p) => s.snapshots !== p.snapshots,
  },
  lifeEvents: {
    store: useLifeEventsStore,
    read: () => ({ events: useLifeEventsStore.getState().events }),
    apply: (d) => useLifeEventsStore.getState().applyRemote({ events: d.events ?? [] }),
    changed: (s, p) => s.events !== p.events,
  },
  tips: {
    store: useTipsStore,
    read: () => ({ savedTipIds: useTipsStore.getState().savedTipIds }),
    apply: (d) => useTipsStore.getState().applyRemote({ savedTipIds: d.savedTipIds ?? [] }),
    changed: (s, p) => s.savedTipIds !== p.savedTipIds,
  },
  vaClaims: {
    store: useVaClaimsStore,
    read: () => ({ claims: useVaClaimsStore.getState().claims }),
    apply: (d) => useVaClaimsStore.getState().applyRemote({ claims: d.claims ?? [] }),
    changed: (s, p) => s.claims !== p.claims,
  },
};

const COLLECTION_KEYS = Object.keys(COLLECTIONS);

const localCopy = (key: string): Doc => stripUndefined(COLLECTIONS[key].read());

// The part of a cloud document the app itself writes. The Pro fields on the
// profile belong to the backend, so they never take part in a merge.
function appFields(data: Doc): Doc {
  const { proExpiresAt: _expires, proSource: _source, ...rest } = data;
  return rest;
}

function proFields(data: Doc | undefined): Doc {
  const pro: Doc = {};
  if (data?.proExpiresAt !== undefined) pro.proExpiresAt = data.proExpiresAt;
  if (data?.proSource !== undefined) pro.proSource = data.proSource;
  return pro;
}

const hasUserData = (profile: Doc | undefined) => Object.keys(appFields(profile ?? {})).length > 0;

// Permanently deletes every synced document for this user. Call this — and
// await it — before deleting the Firebase Auth user, since Firestore security
// rules gate these writes on the caller being that authenticated user.
//
// keepEntitlement: used by Reset All Data, where the account stays. The profile
// doc also holds the backend-written Pro fields (proExpiresAt/proSource) that
// promo-code and admin grants live in and nothing else records; deleting the
// whole doc erased that paid-for time. Security rules forbid the client from
// changing those two fields, so they're carried over unchanged (a replace that
// omits every other field) instead of deleting the doc.
export async function deleteCloudData(uid: string, opts: { keepEntitlement?: boolean } = {}) {
  stopSync();
  syncBase.reset();
  await Promise.all(COLLECTION_KEYS.map(async (c) => {
    if (c === 'profile' && opts.keepEntitlement) {
      const d = (await getDoc(userDoc(uid, c))).data();
      if (d && (d.proExpiresAt != null || d.proSource != null)) {
        const keep: Record<string, unknown> = {};
        if (d.proExpiresAt != null) keep.proExpiresAt = d.proExpiresAt;
        if (d.proSource != null) keep.proSource = d.proSource;
        await setDoc(userDoc(uid, c), keep); // no merge: drops every other field
        return;
      }
    }
    await deleteDoc(userDoc(uid, c));
  }));
}

// ── Cloud → device ────────────────────────────────────────────────────────────

// Marks a collection as "currently being written from a remote snapshot" so
// the matching local-change subscriber skips pushing it straight back.
// Zustand's subscribe listeners fire synchronously inside setState, so the
// flag only needs to survive that synchronous call.
function applyRemote(key: string, data: Doc) {
  applyingRemote.add(key);
  try {
    COLLECTIONS[key].apply(data);
  } finally {
    applyingRemote.delete(key);
  }
}

function applyCloudDoc(uid: string, key: string, data: Doc) {
  // With unconfirmed edits on the device the cloud copy waits: those edits are
  // merged with it when they upload. Pro fields still come through, since only
  // the backend writes them.
  if (syncTracker.isDirty(uid, key)) {
    if (key === 'profile') applyRemote(key, proFields(data));
    return;
  }
  const incoming = appFields(data);
  // Our own write coming back holds nothing new; re-applying it re-rendered
  // every screen reading the store after each edit.
  if (!same(incoming, localCopy(key))) applyRemote(key, data);
  else if (key === 'profile') applyRemote(key, proFields(data));
  syncBase.set(uid, key, incoming);
}

export async function pullFromCloud(uid: string): Promise<boolean> {
  const profile = await getDoc(userDoc(uid, 'profile'));
  if (!profile.exists()) return false; // No cloud data yet — first-ever login
  // The backend creates this doc with ONLY proExpiresAt/proSource when a purchase is verified.
  // Someone who buys first and creates an account later has that doc but no real data in the
  // cloud, and treating it as "has data" skipped the first upload of their budget, debts and
  // kids. Take the Pro fields, but report "no cloud data" so the caller pushes local data up.
  if (!hasUserData(profile.data())) {
    applyRemote('profile', proFields(profile.data()));
    return false;
  }
  const others = COLLECTION_KEYS.filter((key) => key !== 'profile');
  const snaps = await Promise.all(others.map((key) => getDoc(userDoc(uid, key))));
  applyCloudDoc(uid, 'profile', profile.data() as Doc);
  snaps.forEach((snap, i) => {
    if (snap.exists()) applyCloudDoc(uid, others[i], snap.data() as Doc);
  });
  return true;
}

function attachListeners(uid: string) {
  for (const key of COLLECTION_KEYS) {
    listeners.push(onSnapshot(userDoc(uid, key), (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites) return;
      // Arrived while an edit here is unconfirmed: read again once it lands,
      // or a change from the other device could go unseen.
      if (syncTracker.isDirty(uid, key)) missed.add(key);
      applyCloudDoc(uid, key, snap.data() as Doc);
    }));
  }
}

// ── Device → cloud ────────────────────────────────────────────────────────────

const PUSH_DEBOUNCE_MS = 1500;
const RETRY_MS = 30_000;
const pushTimers = new Map<string, ReturnType<typeof setTimeout>>();
const uploading = new Set<string>();
const missed = new Set<string>();

function schedulePush(uid: string, key: string, delay = PUSH_DEBOUNCE_MS) {
  const pending = pushTimers.get(key);
  if (pending) clearTimeout(pending);
  pushTimers.set(key, setTimeout(() => {
    pushTimers.delete(key);
    syncCollection(uid, key);
  }, delay));
}

// Reads the cloud copy and writes the merged result in one transaction, so
// another device's additions are kept. Needs a connection: offline it rejects
// and the collection stays marked as unconfirmed.
async function uploadMerged(uid: string, key: string) {
  const run = generation;
  const version = syncTracker.version(key);
  const sent = localCopy(key);
  const base = syncBase.get(uid, key);
  const replace = syncTracker.replaces(uid, key);
  const ref = userDoc(uid, key);

  const merged = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const remote = snap.exists() ? appFields(snap.data() as Doc) : undefined;
    const next = remote && !replace && Object.keys(remote).length > 0 ? merge3(base, sent, remote) as Doc : sent;
    tx.set(ref, stripUndefined(next), { merge: true });
    return next;
  });
  // Sync restarted meanwhile. The collection is still marked, and merging the
  // same edit again changes nothing.
  if (run !== generation) return;

  // Bring the other device's changes here, keeping anything typed while uploading.
  const current = localCopy(key);
  const next = same(current, sent) ? merged : merge3(sent, current, merged) as Doc;
  if (!same(next, current)) applyRemote(key, next);
  syncBase.set(uid, key, merged);
  syncTracker.clearReplace(key);
  syncTracker.confirm(uid, key, version);

  if (missed.delete(key) && !syncTracker.isDirty(uid, key)) {
    const snap = await getDoc(ref);
    if (run === generation && snap.exists()) applyCloudDoc(uid, key, snap.data() as Doc);
  }
}

const OFFLINE_CODES = ['unavailable', 'deadline-exceeded', 'aborted', 'cancelled'];

export async function syncCollection(uid: string, key: string) {
  if (uploading.has(key)) return schedulePush(uid, key); // one upload at a time per collection
  const run = generation;
  uploading.add(key);
  try {
    await uploadMerged(uid, key);
  } catch (err) {
    // Never crash the session over a failed sync. No signal is normal and is
    // retried; anything else (a rules denial, a document over 1 MiB) is reported.
    const offline = OFFLINE_CODES.includes((err as { code?: string })?.code ?? '') || /offline/i.test(String((err as Error)?.message));
    if (!offline) captureError(err, { where: 'firestore-sync', doc: key });
    else if (run === generation && !pushTimers.has(key)) schedulePush(uid, key, RETRY_MS);
  } finally {
    uploading.delete(key);
  }
}

function flushUnsynced(uid: string) {
  // Keys still waiting out their debounce are pushed by their own timer.
  syncTracker.dirtyKeys(uid).forEach((key) => {
    if (!pushTimers.has(key)) syncCollection(uid, key);
  });
}

// For flows that must KNOW the backup landed (sign-out wipes the device after
// it): rejects if any unconfirmed collection can't be saved.
export async function pushToCloudStrict(uid: string) {
  const keys = syncTracker.isEstablished(uid) ? syncTracker.dirtyKeys(uid) : COLLECTION_KEYS;
  await Promise.all(keys.map((key) => uploadMerged(uid, key)));
}

// Calls onEdit for every change the member makes to a synced store. Skips the
// hydrate() transition (hydrated false → true): loading the on-device copy
// from disk is not an edit, and pushing it let an older disk copy overwrite
// newer cloud data from another device.
function watchStores(onEdit: (key: string) => void) {
  return COLLECTION_KEYS.map((key) => {
    const { store, changed } = COLLECTIONS[key];
    return store.subscribe((state, prev) => {
      if (state.hydrated === prev.hydrated && !applyingRemote.has(key) && changed(state, prev)) onEdit(key);
    });
  });
}

function startAutoPush(uid: string) {
  pushUnsubs.push(...watchStores((key) => {
    // Recorded now, not when the push runs: the app may be closed before then.
    syncTracker.markDirty(uid, key);
    schedulePush(uid, key);
  }));
  earlyUnsubs.forEach((u) => u());
  earlyUnsubs.length = 0;
}

/**
 * The app opens before Firebase has restored the session, which can take a
 * minute on a weak signal. Edits made in that window are marked as unconfirmed
 * for the account this phone last synced, so the first pull can't undo them.
 */
export async function trackEditsUntilSync() {
  await Promise.all([syncTracker.load(), storesHydrated()]);
  if (pushUnsubs.length > 0 || earlyUnsubs.length > 0) return;
  earlyUnsubs.push(...watchStores((key) => {
    const uid = syncTracker.uid();
    if (uid) syncTracker.markDirty(uid, key);
  }));
}

// ── Session ───────────────────────────────────────────────────────────────────

// Anything on this phone that choosing the account's copy would replace. A
// fresh install always has the ten empty default net worth rows; counting
// those asked every member on a new phone to choose, and one answer replaced
// their account with a blank copy.
function deviceHasData() {
  return useUserStore.getState().onboarded
    || useBudgetStore.getState().categories.some((cat) => cat.monthlyBudget > 0)
    || useNetWorthStore.getState().entries.some((entry) => !isDefaultNetWorth(entry))
    || [
      useExpensesStore.getState().expenses, useDebtStore.getState().debts, useKidsStore.getState().kids,
      useSavingsGoalsStore.getState().goals, useLifeEventsStore.getState().events,
      useVaClaimsStore.getState().claims, useTipsStore.getState().savedTipIds,
    ].some((list) => list.length > 0);
}

export type CopyChoice = 'account' | 'device';

export function startSync(uid: string) {
  stopSync();
  attachListeners(uid);
  startAutoPush(uid);
}

// Sign-in / app launch: pull what is new, upload anything the cloud never
// confirmed, then keep both sides in step.
export async function beginSync(uid: string, askWhichCopy?: () => Promise<CopyChoice>) {
  stopSync();
  const run = generation;
  await Promise.all([syncTracker.load(), syncBase.load(COLLECTION_KEYS), storesHydrated()]);
  if (run !== generation) return;

  // Just signed in with data on both sides: ask before either one is replaced.
  const choosing = syncTracker.choicePending(uid);
  if (choosing) {
    let cloud: Doc | undefined;
    try {
      cloud = (await getDoc(userDoc(uid, 'profile'))).data();
    } catch {
      return; // Can't tell yet: sync nothing and try again next launch.
    }
    if (run !== generation) return;
    if (askWhichCopy && hasUserData(cloud) && deviceHasData()) {
      const choice = await askWhichCopy();
      if (run !== generation) return;
      if (choice === 'device') {
        applyRemote('profile', proFields(cloud));
        uploadEverything(uid, true);
        attachListeners(uid);
        startAutoPush(uid);
        return;
      }
    }
  }

  // On a device that has synced this account before, watch for edits right
  // away: the pull below can take a long time (or fail) on a weak signal.
  const watching = syncTracker.isEstablished(uid);
  if (watching) startAutoPush(uid);

  try {
    const hadData = await pullFromCloud(uid);
    if (run !== generation) return;
    if (hadData) syncTracker.establish(uid);
    else uploadEverything(uid, false); // First time on cloud — push local data up
  } catch {
    // Offline: carry on with the device copy. Not while the member's choice is
    // still open, or device edits would upload over the account's copy.
    if (run !== generation || choosing) return;
  }

  flushUnsynced(uid);
  attachListeners(uid);
  if (!watching) startAutoPush(uid);
}

// Marked as unconfirmed first, so closing the app or losing signal part-way
// finishes the job next launch. `replace`: the member chose this phone's copy
// over the account's, so it is not merged with it.
function uploadEverything(uid: string, replace: boolean) {
  syncTracker.establish(uid);
  COLLECTION_KEYS.forEach((key) => {
    if (replace) syncTracker.markReplace(uid, key);
    syncTracker.markDirty(uid, key);
  });
  flushUnsynced(uid);
}

export function stopSync() {
  generation++;
  listeners.forEach((u) => u());
  listeners.length = 0;
  pushUnsubs.forEach((u) => u());
  pushUnsubs.length = 0;
  pushTimers.forEach((t) => clearTimeout(t));
  pushTimers.clear();
  missed.clear();
}

// Pushing or overwriting a store before it has loaded from disk would use its
// empty defaults.
function storesHydrated() {
  const stores = COLLECTION_KEYS.map((key) => COLLECTIONS[key].store);
  return Promise.all(stores.map((store) => new Promise<void>((resolve) => {
    if (store.getState().hydrated) return resolve();
    const unsubscribe = (store.subscribe as (fn: (s: { hydrated: boolean }) => void) => () => void)((s) => {
      if (s.hydrated) {
        unsubscribe();
        resolve();
      }
    });
  })));
}

// Exposed for resetAllLocalData() (services/reset-local-data.ts) — a local-
// only reset must NOT cascade into startAutoPush's subscribers and silently
// overwrite the signed-in user's cloud data with the freshly-reset defaults
// (that file's own doc comment says this is meant to be "purely the
// on-device data wipe," and Settings' Reset All Data / Delete Account UI
// deliberately treats them as two separate actions with different scope).
// Marks every synced collection as "applying remote" for the duration of
// `fn`, the same guard startSync() already uses for incoming snapshots, so
// the auto-push listeners skip pushing the reset up.
export function withAutoPushSuppressed<T>(fn: () => T): T {
  COLLECTION_KEYS.forEach((k) => applyingRemote.add(k));
  try {
    return fn();
  } finally {
    COLLECTION_KEYS.forEach((k) => applyingRemote.delete(k));
  }
}

// ── Profile fields ────────────────────────────────────────────────────────────

function snapshotUser(s = useUserStore.getState()) {
  return {
    branch: s.branch ?? null,
    financialGoal: s.financialGoal ?? null,
    hasSeenTutorial: s.hasSeenTutorial,
    greetingStyle: s.greetingStyle,
    payGrade: s.payGrade ?? null,
    rankVariant: s.rankVariant ?? null,
    lastName: s.lastName ?? null,
    nickname: s.nickname ?? null,
    yos: s.yos,
    yosAsOf: s.yosAsOf ?? null,
    mhaZip: s.mhaZip ?? null,
    installationName: s.installationName ?? null,
    dutyStationId: s.dutyStationId ?? null,
    hasSpouse: s.hasSpouse,
    numChildren: s.numChildren,
    housingStatus: s.housingStatus,
    dateOfEnlistment: s.dateOfEnlistment ?? null,
    dateOfRank: s.dateOfRank ?? null,
    gsGrade: s.gsGrade ?? null,
    gsStep: s.gsStep ?? null,
    gsLocalityKey: s.gsLocalityKey ?? null,
    alsoGsCivilian: s.alsoGsCivilian ?? false,
    familySeparated: s.familySeparated ?? false,
    dependentsMhaZip: s.dependentsMhaZip ?? null,
    isDeployed: s.isDeployed ?? false,
    deploymentLocationId: s.deploymentLocationId ?? null,
    serviceStatus: s.serviceStatus ?? null,
    drillsPerMonth: s.drillsPerMonth ?? null,
    reserveComponent: s.reserveComponent ?? null,
    guardDutyStatus: s.guardDutyStatus ?? null,
    guardDutyStatusUpdatedAt: s.guardDutyStatusUpdatedAt ?? null,
    reserveOnOrders: s.reserveOnOrders ?? null,
    retirementDate: s.retirementDate ?? null,
    vaDisabilityPercent: s.vaDisabilityPercent ?? null,
    retiredFromReserve: s.retiredFromReserve ?? false,
    reserveRetirementPoints: s.reserveRetirementPoints ?? null,
    sbpEnabled: s.sbpEnabled ?? false,
    sbpCoveragePct: s.sbpCoveragePct ?? null,
    tspContribPct: s.tspContribPct,
    rothTspPct: s.rothTspPct,
    hasDentalFamily: s.hasDentalFamily,
    sglOptOut: s.sglOptOut,
    fsgliChoice: s.fsgliChoice ?? null,
    stateResidence: s.stateResidence ?? null,
    quickAccessIds: s.quickAccessIds,
    spouseMonthlyIncome: s.spouseMonthlyIncome,
    appTheme: s.appTheme,
    fontScale: s.fontScale,
    specialPays: s.specialPays,
    notificationsEnabled: s.notificationsEnabled,
    notificationHour: s.notificationHour,
    notificationMinute: s.notificationMinute,
    onboarded: s.onboarded,
    disclaimerAcknowledged: s.disclaimerAcknowledged,
    lesOverrides: s.lesOverrides,
    installedAt: s.installedAt ?? null,
    // proExpiresAt/proSource are deliberately NOT included here — they decide
    // Pro access, and Firestore security rules deny client writes to them on
    // this document (see firestore.rules). Only the backend (Admin SDK, which
    // bypasses rules) is allowed to set them, via /api/iap/verify or
    // /api/admin/codes/redeem. proFields() above still pulls them down from
    // Firestore normally so a purchase made on one device reaches others.
  };
}
