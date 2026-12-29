import AsyncStorage from '@react-native-async-storage/async-storage';

import { deleteCloudData, startSync, syncBase, syncTracker, withAutoPushSuppressed } from '@/services/firestore-sync';
import { auth } from '@/services/firebase';
import { useBudgetStore } from '@/store/budget.store';
import { useDebtStore } from '@/store/debt.store';
import { useExpensesStore } from '@/store/expenses.store';
import { useKidModeStore } from '@/store/kid-mode.store';
import { useKidsStore } from '@/store/kids.store';
import { useLifeEventsStore } from '@/store/life-events.store';
import { useNetWorthStore } from '@/store/networth.store';
import { useNwSnapshotsStore } from '@/store/networth-snapshots.store';
import { useSavingsGoalsStore } from '@/store/savings-goals.store';
import { useTipsStore } from '@/store/tips.store';
import { useUserStore } from '@/store/user.store';
import { useVaClaimsStore } from '@/store/va-claims.store';

/**
 * Wipes every locally-persisted store, then AsyncStorage.clear() as a final
 * catch-all (in case a future store gets added here and someone forgets to
 * list it below — the same kind of drift-between-two-lists bug that broke
 * OHA location lookups). Used by both profile.tsx's "Reset All App Data" and
 * legal.tsx's "Delete Account" flows — previously each maintained its own
 * separate copy of this store list, which is exactly how a store added to
 * one could silently be missing from the other.
 *
 * Does NOT touch auth.store.ts (signing out / deleting the Firebase account
 * is a separate, deliberate step the caller is responsible for) — this is
 * purely the on-device data wipe.
 *
 * The store resets below are wrapped in withAutoPushSuppressed() because
 * "purely the on-device data wipe" above used to be aspirational, not real:
 * every resetAll() is a plain Zustand set(), which is exactly what
 * firestore-sync.ts's auto-push subscribers watch for — so for anyone
 * signed in, this used to silently push the freshly-emptied defaults
 * straight up to Firestore, wiping their cloud data (and every other device
 * synced to that account) too. That directly contradicted the deliberate
 * device-vs-cloud split described above and in Settings' own Delete Account
 * confirmation text ("Data stored on this device was not affected — use
 * Reset All Data above if you want to clear that too"). The suppression
 * makes that split actually true.
 */
export async function resetAllLocalData(): Promise<void> {
  // Wiped data has no pending edits, and the next account starts fresh.
  syncTracker.reset();
  syncBase.reset();
  withAutoPushSuppressed(() => {
    useUserStore.getState().resetAll();
    useTipsStore.getState().resetAll();
    useBudgetStore.getState().resetAll();
    useDebtStore.getState().resetAll();
    useNetWorthStore.getState().resetAll();
    useNwSnapshotsStore.getState().clearHistory();
    useSavingsGoalsStore.getState().resetAll();
    useExpensesStore.getState().resetAll();
    useKidsStore.getState().resetAll();
    useLifeEventsStore.getState().resetAll();
    useVaClaimsStore.getState().resetAll();
  });
  // Kid Mode's PIN is SecureStore-backed and deliberately excluded from
  // sync (per-device by design), so it doesn't need the suppression above.
  await useKidModeStore.getState().resetAll();
  // Wipe every app key EXCEPT Firebase's persisted sign-in ("firebase:authUser:...").
  // AsyncStorage.clear() removed that too, so Reset All Data silently signed the
  // member out on the next launch even though the account is meant to stay
  // signed in (see resetAllData below). Sign-out itself clears auth separately.
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => !k.startsWith('firebase:')));
}

/**
 * Full "start over" for Settings / Profile's Reset All Data. resetAllLocalData()
 * alone only clears the device, so for a signed-in account the next launch's
 * pullFromCloud() (see app/_layout.tsx) just restored everything from
 * Firestore — the reset looked like it did nothing. This deletes the cloud
 * copy FIRST and only wipes the device if that succeeded, so a failed/offline
 * attempt can't leave the device empty while the cloud data later comes back
 * (or the reverse). The account itself stays signed in; sync is restarted
 * against the now-empty cloud so the new profile is saved normally.
 *
 * Throws if the cloud delete fails (local data is left untouched).
 */
export async function resetAllData(): Promise<void> {
  // The app can be open before the session is restored; without this a signed-in
  // member's cloud copy would be skipped and come back on the next launch.
  await auth.authStateReady();
  const current = auth.currentUser;
  const uid = current?.uid;
  // Anonymous (paywall) sessions never sync; see app/_layout.tsx.
  const synced = !!current && !current.isAnonymous;
  if (uid) {
    try {
      await deleteCloudData(uid, { keepEntitlement: true }); // also stops sync listeners
    } catch (err) {
      if (synced) startSync(uid);
      throw err;
    }
  }
  await resetAllLocalData();
  if (uid && synced) {
    syncTracker.establish(uid);
    startSync(uid);
  }
}
