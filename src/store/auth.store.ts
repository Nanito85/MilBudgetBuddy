import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import { create } from 'zustand';

import { trackSignup } from '@/services/analytics';
import { auth } from '@/services/firebase';
import { deleteCloudData, pushToCloudStrict, startSync, stopSync, syncTracker } from '@/services/firestore-sync';
import { resetAllLocalData } from '@/services/reset-local-data';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:3000';

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  initialized: boolean;
  init: () => () => void;
  signUp: (email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  // password: re-entered by the member; the server refuses to delete unless
  // they authenticated in the last 5 minutes.
  deleteAccount: (password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<boolean>;
  clearError: () => void;
  // Returns the current Firebase user, silently creating an anonymous one
  // (no UI, no personal info collected) if nobody is signed in yet. Exists
  // so purchase verification (which needs an ID token — see
  // services/iap.ts) never has to force a real sign-up/sign-in screen in
  // front of the user first — Apple Guideline 5.1.1(v) explicitly prohibits
  // requiring registration before an IAP purchase that isn't itself
  // account-based content. An anonymous session can be upgraded to a real
  // account later (Settings > Sign In) without losing the same uid, which
  // is what actually keeps the purchase's entitlement record intact.
  ensureSignedIn: () => Promise<User>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: false,
  error: null,
  initialized: false,

  init: () => {
    const unsub = onAuthStateChanged(auth, (user) => {
      set({ user, initialized: true });
    });
    return unsub;
  },

  signUp: async (email, password) => {
    set({ loading: true, error: null });
    try {
      // If the current session is an anonymous one (created silently by the
      // paywall for a no-registration-required purchase — see
      // ensureSignedIn), LINK the new email/password credential to it
      // instead of creating an unrelated account. Linking keeps the same
      // uid, which is what the purchase's entitlement record (see
      // milbudgetbuddy-api's /api/iap/verify) is actually keyed to — a
      // plain createUserWithEmailAndPassword here would silently orphan
      // that purchase on the old anonymous uid, exactly the "lost my
      // purchase after signing up" failure this whole flow exists to avoid.
      // The app opens before the saved session is restored: wait for it, or a
      // purchase made anonymously would be left behind on the old session.
      await auth.authStateReady();
      if (auth.currentUser?.isAnonymous) {
        await linkWithCredential(auth.currentUser, EmailAuthProvider.credential(email, password));
        // linkWithCredential is a known gap in the Firebase JS SDK:
        // onAuthStateChanged does NOT reliably fire after it (auth.currentUser
        // itself updates immediately, but the listener that normally keeps
        // this store's `user` in sync often silently doesn't re-fire — see
        // firebase/firebase-js-sdk#4227). Without this, the store would keep
        // reporting the stale (still isAnonymous: true) user indefinitely
        // after a successful link — sign-up.tsx's redirect would never fire,
        // and Settings would keep showing "SIGN IN TO SYNC" forever even
        // though the account is actually linked. Set it explicitly instead
        // of trusting the listener for this one path.
        set({ user: auth.currentUser });
      } else {
        await createUserWithEmailAndPassword(auth, email, password);
      }
      // Reached only on success (both calls above throw on failure).
      trackSignup();
    } catch (e: any) {
      set({ error: friendlyError(e.code) });
    } finally {
      set({ loading: false });
    }
  },

  signIn: async (email, password) => {
    set({ loading: true, error: null });
    try {
      // Before the call: sync starts as soon as Firebase reports the user.
      await syncTracker.requestChoice();
      await signInWithEmailAndPassword(auth, email, password);
    } catch (e: any) {
      syncTracker.cancelChoice();
      set({ error: friendlyError(e.code) });
    } finally {
      set({ loading: false });
    }
  },

  signOut: async () => {
    const current = auth.currentUser;
    const realAccount = !!current && !current.isAnonymous;
    // Signing out before choosing which copy to keep: nothing has synced, so
    // leave both the account and this phone exactly as they are.
    if (realAccount && syncTracker.choicePending(current.uid)) {
      syncTracker.cancelChoice();
      stopSync();
      await signOut(auth);
      set({ user: null });
      return;
    }
    if (realAccount) {
      // Back up the latest edits first (auto-push is debounced and stopSync
      // below would drop a pending one). If the backup can't be confirmed,
      // keep the user signed in rather than wipe unsynced data.
      const outcome = await Promise.race([
        pushToCloudStrict(current.uid).then(() => 'ok' as const, () => 'failed' as const),
        new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 5000)),
      ]);
      if (outcome !== 'ok') {
        throw new Error('Could not back up your latest changes. Check your connection and try again.');
      }
    }
    stopSync();
    await signOut(auth);
    // The previous account's data must not stay on the device: the next
    // account to sign in would otherwise inherit it (and, with no cloud data
    // of its own, upload it). Everything is already in the cloud copy.
    if (realAccount) await resetAllLocalData();
    set({ user: null });
  },

  deleteAccount: async (password) => {
    const current = auth.currentUser;
    if (!current) return;
    if (!current.email) throw new Error('This account has no email to confirm with.');
    // Re-authenticate first (also refreshes the token's auth_time, which the
    // server checks). Nothing is stopped or deleted if the password is wrong.
    try {
      await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, password));
    } catch (e: any) {
      throw new Error(e?.code === 'auth/wrong-password' || e?.code === 'auth/invalid-credential' ? 'Incorrect password.' : friendlyError(e?.code));
    }
    // Preferred: the server purges everything tied to this account (synced
    // data, purchase/platform records, analytics, feedback) and deletes the
    // Auth user itself, so there's no requires-recent-login failure halfway.
    try {
      stopSync();
      const token = await current.getIdToken(true);
      const res = await fetch(`${API_BASE}/api/account/delete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await signOut(auth).catch(() => {});
        set({ user: null });
        return;
      }
    } catch {
      // Server unreachable — fall back to the client-side delete below.
    }
    // Fallback: delete synced Firestore data first — once the auth user is
    // gone, security rules would no longer allow this client to touch it.
    try {
      await deleteCloudData(current.uid);
      await deleteUser(current);
    } catch (e) {
      // Still signed in, so keep syncing (it used to stay off until a restart).
      if (syncTracker.isEstablished(current.uid)) startSync(current.uid);
      throw e;
    }
    set({ user: null });
  },

  resetPassword: async (email) => {
    set({ loading: true, error: null });
    try {
      await sendPasswordResetEmail(auth, email);
      set({ loading: false });
      return true;
    } catch (e: any) {
      // sign-in.tsx's own success alert deliberately says "If an account
      // exists for that email..." specifically so a reset request never
      // confirms whether an email is registered. auth/user-not-found
      // (thrown when the project doesn't have Firebase's Email Enumeration
      // Protection enabled) directly undid that by surfacing "No account
      // found with that email" on the error path — letting anyone check
      // which emails are registered members just by trying this form.
      // Treat it as success instead, matching Firebase's own recommended
      // enumeration-safe handling.
      if (e.code === 'auth/user-not-found') {
        set({ loading: false });
        return true;
      }
      set({ error: friendlyResetError(e.code), loading: false });
      return false;
    }
  },

  clearError: () => set({ error: null }),

  ensureSignedIn: async () => {
    await auth.authStateReady(); // or a second session could replace the saved one
    if (auth.currentUser) return auth.currentUser;
    const cred = await signInAnonymously(auth);
    // onAuthStateChanged (init(), above) will also fire and set this, but
    // that's async on its own timer — set it here too so a caller awaiting
    // ensureSignedIn() can immediately trust useAuthStore.getState().user.
    set({ user: cred.user });
    return cred.user;
  },
}));

function friendlyError(code: string): string {
  switch (code) {
    case 'auth/email-already-in-use':   return 'That email is already registered. Try signing in.';
    case 'auth/invalid-email':          return 'Enter a valid email address.';
    case 'auth/weak-password':          return 'Password must be at least 8 characters.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':     return 'Incorrect email or password.';
    case 'auth/too-many-requests':      return 'Too many attempts. Try again in a few minutes.';
    case 'auth/network-request-failed': return 'No internet connection. Check your network.';
    default:                            return 'Something went wrong. Try again.';
  }
}

function friendlyResetError(code: string): string {
  switch (code) {
    // auth/user-not-found is deliberately not handled here — resetPassword()
    // above intercepts it and reports success instead, so an email's
    // registration status is never revealed. See that comment for why.
    case 'auth/invalid-email':          return 'Enter a valid email address.';
    case 'auth/too-many-requests':      return 'Too many attempts. Try again in a few minutes.';
    case 'auth/network-request-failed': return 'No internet connection. Check your network.';
    default:                            return 'Something went wrong. Try again.';
  }
}
