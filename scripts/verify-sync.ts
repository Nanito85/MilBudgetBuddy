/**
 * Cloud sync tests: the real merge, tracker and firestore-sync code against an in-memory Firestore.
 * Run with: npx tsx scripts/verify-sync.ts
 * Each simulated phone is a separate process-like copy of the app modules with its own storage.
 */
import Module from 'node:module';
import path from 'node:path';

let pass = 0;
let fail = 0;
function check(cond: boolean, label: string, detail?: unknown) {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, detail ?? ''); }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

// ── Fake cloud ────────────────────────────────────────────────────────────────
type Doc = Record<string, any>;
interface Phone { storage: Map<string, string>; online: boolean; readOnly?: boolean; listeners: Set<{ path: string; fn: (s: any) => void }> }
const cloud = new Map<string, Doc>();
const phones = new Set<Phone>();
const snapOf = (p: string) => ({
  exists: () => cloud.has(p), data: () => clone(cloud.get(p)), metadata: { hasPendingWrites: false },
});
function commit(p: string, data: Doc, merge: boolean) {
  cloud.set(p, clone(merge ? { ...cloud.get(p), ...data } : data));
  for (const phone of phones) if (phone.online) for (const l of phone.listeners) if (l.path === p) setTimeout(() => l.fn(snapOf(p)), 0);
}
const offline = () => Object.assign(new Error('client is offline'), { code: 'unavailable' });

function fakeFirestore(phone: Phone) {
  const need = () => { if (!phone.online) throw offline(); };
  return {
    doc: (_db: unknown, ...parts: string[]) => ({ id: parts[parts.length - 1], path: parts.join('/') }),
    getDoc: async (r: any) => { need(); return snapOf(r.path); },
    setDoc: async (r: any, d: Doc, o?: any) => { need(); commit(r.path, d, !!o?.merge); },
    deleteDoc: async (r: any) => { need(); cloud.delete(r.path); },
    onSnapshot: (r: any, fn: any) => {
      const l = { path: r.path, fn };
      phone.listeners.add(l);
      if (phone.online) setTimeout(() => fn(snapOf(r.path)), 0);
      return () => phone.listeners.delete(l);
    },
    runTransaction: async (_db: unknown, fn: any) => {
      need();
      if (phone.readOnly) throw offline();
      const writes: Array<[string, Doc]> = [];
      const out = await fn({ get: async (r: any) => snapOf(r.path), set: (r: any, d: Doc) => writes.push([r.path, d]) });
      need();
      writes.forEach(([p, d]) => commit(p, d, true));
      return out;
    },
    getFirestore: () => ({}),
  };
}

// Loads a fresh copy of the app's sync code wired to one phone.
let active: Phone;
const load = (Module as any)._load;
(Module as any)._load = function (request: string, ...rest: any[]) {
  if (request.includes('async-storage')) {
    const { storage } = active;
    return { __esModule: true, default: {
      getItem: async (k: string) => storage.get(k) ?? null,
      setItem: async (k: string, v: string) => { storage.set(k, v); },
      removeItem: async (k: string) => { storage.delete(k); },
    } };
  }
  if (request === 'firebase/firestore') return fakeFirestore(active);
  if (request.endsWith('services/firebase')) return { db: {}, auth: {} };
  if (request.endsWith('services/sentry')) return { captureError: (e: unknown) => { fail++; console.log('  ✗ reported error', e); } };
  if (request === 'react-native') return { Platform: { OS: 'ios' } };
  return load.call(this, request, ...rest);
};
const srcDir = path.resolve(__dirname, '../src');
const STORES = ['user', 'budget', 'debt', 'expenses', 'kids', 'savings-goals', 'networth', 'networth-snapshots', 'life-events', 'tips', 'va-claims'];

async function launch(storage = new Map<string, string>(), online = true) {
  const phone: Phone = { storage, online, listeners: new Set() };
  phones.add(phone);
  active = phone;
  Object.keys(require.cache).filter((k) => k.startsWith(srcDir)).forEach((k) => delete require.cache[k]);
  const sync = require('@/services/firestore-sync');
  const s = Object.fromEntries(STORES.map((n) => {
    const m = require(`@/store/${n}.store`);
    return [n, Object.values(m).find((v: any) => typeof v?.getState === 'function')];
  })) as Record<string, any>;
  await Promise.all(STORES.map((n) => s[n].getState().hydrate()));
  return { phone, sync, s, close: () => { sync.stopSync(); phones.delete(phone); } };
}
const SAVE = 1700; // a little over the upload delay
const notes = (p: any) => p.s.expenses.getState().expenses.map((e: any) => e.note).join(',');
const cloudNotes = (uid: string) => (cloud.get(`users/${uid}/data/expenses`)?.expenses ?? []).map((e: any) => e.note).join(',');

async function main() {
  const { merge3, same } = require('@/services/sync-merge');
  console.log('[Merge]');
  const a = { id: 'a', v: 1 }; const b = { id: 'b', v: 1 }; const c = { id: 'c', v: 1 };
  check(same(merge3([a], [b, a], [c, a]).map((x: any) => x.id).sort(), ['a', 'b', 'c']), 'Additions from both sides are kept');
  check(same(merge3([a, b], [a], [a, b, c]), [a, c]), 'Deleted here stays deleted, added there is kept');
  check(same(merge3([a, b], [a, b, c], [b]), [b, c]), 'Deleted there is removed here');
  check(same(merge3([a, b], [{ ...a, v: 2 }, b], [b]), [{ ...a, v: 2 }, b]), 'An edit here outlives a delete there');
  check(same(merge3([{ id: 'k', x: 1, y: 1 }], [{ id: 'k', x: 2, y: 1 }], [{ id: 'k', x: 1, y: 3 }]), [{ id: 'k', x: 2, y: 3 }]), 'Different fields of one item combine');
  check(same(merge3(undefined, [a], [b]).map((x: any) => x.id).sort(), ['a', 'b']), 'With no known base nothing is dropped');
  check(merge3({ z: null }, { z: null }, { z: 5 }).z === 5 && same({ z: undefined }, { z: null }), 'null and undefined are the same "no value"');
  check(same(merge3(['1'], ['1', '2'], ['1', '3']).sort(), ['1', '2', '3']), 'Plain lists (chore dates, saved tips) combine');
  const snap = (n: number) => ({ date: '2026-12-01', assets: n, liabilities: 0, netWorth: n });
  check(same(merge3([snap(1)], [snap(2)], [snap(3)]), [snap(2)]), 'A net worth snapshot is never mixed');

  console.log('[New phone]');
  {
    const p1 = await launch();
    p1.s.expenses.getState().addExpense('groceries', 50, 'milk');
    await p1.sync.beginSync('u1');
    await wait(50);
    check(cloudNotes('u1') === 'milk', 'First sign-in uploads the phone', cloudNotes('u1'));
    p1.close();
    const p2 = await launch();
    let asked = 0;
    await p2.sync.syncTracker.requestChoice();
    await p2.sync.beginSync('u1', async () => { asked++; return 'device'; });
    await wait(50);
    check(asked === 0, 'A blank new phone is not asked which data to keep');
    check(notes(p2) === 'milk' && cloudNotes('u1') === 'milk', 'It gets the account data and does not overwrite it');
    p2.close();
    const p3 = await launch();
    p3.s.networth.getState().updateEntry('checking', 900);
    p3.s.expenses.getState().addExpense('fuel', 5, 'gas');
    await p3.sync.syncTracker.requestChoice();
    await p3.sync.beginSync('u1', async () => { asked++; return 'device'; });
    await wait(50);
    check(asked === 1, 'A phone with real data is asked');
    check(cloudNotes('u1') === 'gas', "Choosing the phone's data replaces the account's instead of merging", cloudNotes('u1'));
    p3.close();
  }

  console.log('[Two phones, one account]');
  {
    const p1 = await launch(); await p1.sync.beginSync('u2'); await wait(50);
    const p2 = await launch(); await p2.sync.beginSync('u2'); await wait(50);
    p1.s.expenses.getState().addExpense('groceries', 1, 'one');
    p2.s.expenses.getState().addExpense('groceries', 2, 'two');
    await wait(SAVE + 300);
    check(cloudNotes('u2').split(',').sort().join() === 'one,two', 'Entries added at the same moment are both saved', cloudNotes('u2'));
    check(notes(p1) === notes(p2) && notes(p1).split(',').length === 2, 'Both phones show both', [notes(p1), notes(p2)]);

    p1.phone.online = false; // p1 loses signal, keeps editing, app is closed
    p1.s.expenses.getState().addExpense('groceries', 3, 'offline');
    await wait(SAVE);
    p1.close();
    const two = p2.s.expenses.getState().expenses.find((e: any) => e.note === 'two');
    p2.s.expenses.getState().removeExpense(two.id);
    p2.s.expenses.getState().addExpense('groceries', 4, 'later');
    await wait(SAVE + 200);
    const again = await launch(p1.phone.storage);
    await again.sync.beginSync('u2'); await wait(100);
    check(cloudNotes('u2').split(',').sort().join() === 'later,offline,one', 'Offline edit merges in; the delete is not undone', cloudNotes('u2'));
    check(notes(again).split(',').length === 3 && notes(p2).split(',').length === 3, 'Both phones agree afterwards');

    p2.s.budget.getState().removeCategory('music');
    await wait(SAVE + 200);
    check(!again.s.budget.getState().categories.some((x: any) => x.id === 'music') && again.s.budget.getState().deletedDefaultIds.includes('music'),
      'A deleted built-in category stays deleted on the other phone');
    p2.close(); again.close();
  }

  console.log('[App opens before the session is restored]');
  {
    const p1 = await launch(); await p1.sync.beginSync('u3'); await wait(50); p1.close();
    const p2 = await launch(p1.phone.storage);
    await p2.sync.trackEditsUntilSync();
    p2.s.expenses.getState().addExpense('groceries', 7, 'early');
    await wait(20);
    await p2.sync.beginSync('u3'); await wait(100);
    check(notes(p2) === 'early' && cloudNotes('u3') === 'early', 'An edit made before sign-in is restored survives and uploads', [notes(p2), cloudNotes('u3')]);
    p2.s.expenses.getState().addExpense('groceries', 8, 'last');
    await p2.sync.pushToCloudStrict('u3');
    check(cloudNotes('u3') === 'last,early', 'Sign-out backup saves an edit still waiting to upload', cloudNotes('u3'));
    p2.phone.online = false;
    p2.s.expenses.getState().addExpense('groceries', 9, 'nosignal');
    check(await p2.sync.pushToCloudStrict('u3').then(() => false, () => true), 'Sign-out backup fails, not silently, without signal');
    p2.close();
  }

  console.log('[Interrupted first upload]');
  {
    const p1 = await launch();
    p1.s.expenses.getState().addExpense('groceries', 1, 'first');
    p1.phone.readOnly = true; // signal drops after the first read: nothing uploads
    await p1.sync.beginSync('u4'); await wait(50);
    check(!cloud.has('users/u4/data/expenses'), '(nothing reached the cloud)');
    const st = p1.phone.storage; p1.close();
    const p2 = await launch(st); await p2.sync.beginSync('u4'); await wait(100);
    check(cloudNotes('u4') === 'first', 'Lists the cloud never confirmed upload on the next launch');
    p2.close();
  }

  console.log('[Pro fields]');
  {
    cloud.set('users/u5/data/profile', { proExpiresAt: '2027-06-01T00:00:00Z', proSource: 'purchase' });
    const p1 = await launch(); await p1.sync.beginSync('u5'); await wait(50);
    p1.s.user.getState().setNickname?.('Ace');
    await wait(SAVE + 100);
    check(cloud.get('users/u5/data/profile')?.proExpiresAt === '2027-06-01T00:00:00Z', 'Uploading the profile leaves the Pro fields alone');
    check(p1.s.user.getState().proExpiresAt === '2027-06-01T00:00:00Z', 'Pro reaches the phone');
    p1.close();
  }

  console.log('[Kids chores and Pro access]');
  {
    const p = await launch();
    const K = p.s.kids; const kid = () => K.getState().kids[0];
    K.getState().addKid('A', 'boy');
    K.getState().addGoal(kid().id, 'bike', 'b', 100);
    K.getState().addChore(kid().id, 'dishes', 5, 'daily');
    const RealDate = Date; let now = new RealDate(2026, 11, 28, 20).getTime();
    globalThis.Date = class extends RealDate {
      constructor(...x: any[]) { if (x.length) super(...(x as [any])); else super(now); }
      static now() { return now; }
    } as DateConstructor;
    K.getState().submitChoreForApproval(kid().id, kid().chores[0].id, kid().goals[0].id);
    now += 86_400_000;
    K.getState().submitChoreForApproval(kid().id, kid().chores[0].id, kid().goals[0].id);
    for (const q of [...kid().pendingCompletions]) K.getState().approveCompletion(kid().id, q.id);
    globalThis.Date = RealDate;
    check(kid().goals[0].currentAmount === 10 && kid().chores[0].completedDates.join() === '2026-12-28,2026-12-29', 'Two days approved together pay for both days');

    active = p.phone;
    const { hasProAccess, OFFLINE_GRACE_DAYS } = require('@/services/pro-access');
    const day = 86_400_000; const exp = RealDate.UTC(2027, 0, 10); const proExpiresAt = new RealDate(exp).toISOString();
    const pro = (proSource: string, checkedAt: number, t: number) => hasProAccess({ proExpiresAt, proSource, checkedAt }, t);
    check(pro('purchase', 0, exp - day), 'Pro before the expiry date');
    check(pro('purchase', exp - 5 * day, exp + 10 * day), 'Subscriber offline since before the renewal keeps Pro');
    check(!pro('purchase', exp + day, exp + 2 * day), 'Locked once the server confirms it ended');
    check(!pro('purchase', 0, exp + (OFFLINE_GRACE_DAYS + 1) * day), 'The offline grace runs out');
    check(!pro('admin_code', 0, exp + day), 'Gifted access gets no grace');
    check(!hasProAccess({ checkedAt: 0 }), 'Never subscribed: no access');
    p.close();
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
