import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const STORAGE_KEY = 'mbb_entitlement_checked_at';

/**
 * How long a store subscription stays unlocked past its saved expiry while the server can't be
 * reached. A renewal is only learned from the server, so a paying member at sea or in the field
 * was locked out the day it renewed. Ends as soon as the server answers.
 */
export const OFFLINE_GRACE_DAYS = 30;

/** When the server last answered an entitlement check on this phone (ms), 0 if never. */
export const useEntitlementCheck = create<{ checkedAt: number }>(() => ({ checkedAt: 0 }));

AsyncStorage.getItem(STORAGE_KEY)
  .then((raw) => {
    const saved = Number(raw) || 0;
    if (saved > useEntitlementCheck.getState().checkedAt) useEntitlementCheck.setState({ checkedAt: saved });
  })
  .catch(() => {});

export function recordEntitlementCheck(now = Date.now()) {
  useEntitlementCheck.setState({ checkedAt: now });
  AsyncStorage.setItem(STORAGE_KEY, String(now)).catch(() => {});
}

export function hasProAccess(
  p: { proExpiresAt?: string; proSource?: string; checkedAt: number },
  now = Date.now(),
): boolean {
  if (!p.proExpiresAt) return false;
  const expires = new Date(p.proExpiresAt).getTime();
  if (expires > now) return true;
  // The server has answered since the expiry and did not extend it: it really ended.
  if (p.proSource !== 'purchase' || p.checkedAt >= expires) return false;
  return now < expires + OFFLINE_GRACE_DAYS * 86_400_000;
}
