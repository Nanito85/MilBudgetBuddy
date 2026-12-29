import { hasProAccess, useEntitlementCheck } from '@/services/pro-access';
import { useUserStore } from '@/store/user.store';

/**
 * Pro access is gated on an expiration timestamp, not a boolean. Apple/Google
 * subscriptions stay active through the period already paid for even after a
 * user cancels (auto-renew just turns off) — so this check naturally re-locks
 * the moment that period ends, with no separate "revoke" step needed.
 * A store subscription that may simply have renewed while offline gets a grace
 * period: see services/pro-access.ts.
 */
export function useIsPro(): boolean {
  const proExpiresAt = useUserStore((s) => s.proExpiresAt);
  const proSource = useUserStore((s) => s.proSource);
  const checkedAt = useEntitlementCheck((s) => s.checkedAt);
  return hasProAccess({ proExpiresAt, proSource, checkedAt });
}
