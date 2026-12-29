import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { localISODate } from '@/utils/formatDate';
import { Chore, ChoreFrequency, Goal, KidGender, KidProfile, PendingCompletion } from '@/types/kids.types';

const STORAGE_KEY = 'mbb_kids';

interface KidsState {
  kids: KidProfile[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  applyRemote: (data: Pick<KidsState, 'kids'>) => void;
  addKid: (nickname: string, gender: KidGender) => void;
  updateKid: (kidId: string, nickname: string, gender: KidGender) => void;
  removeKid: (kidId: string) => void;
  addGoal: (kidId: string, name: string, emoji: string, targetAmount: number) => void;
  updateGoalProgress: (kidId: string, goalId: string, amount: number) => void;
  removeGoal: (kidId: string, goalId: string) => void;
  updateGoal: (kidId: string, goalId: string, name: string, emoji: string, targetAmount: number, currentAmount: number) => void;
  addChore: (kidId: string, name: string, value: number, frequency: ChoreFrequency) => void;
  completeChore: (kidId: string, choreId: string, goalId?: string) => void;
  uncompleteChore: (kidId: string, choreId: string, goalId?: string) => void;
  removeChore: (kidId: string, choreId: string) => void;
  submitChoreForApproval: (kidId: string, choreId: string, goalId?: string) => void;
  approveCompletion: (kidId: string, completionId: string) => void;
  rejectCompletion: (kidId: string, completionId: string) => void;
  resetAll: () => void;
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function today() {
  return localISODate();
}

function weekStart(date: string): string {
  const d = new Date(date + 'T00:00:00Z');
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (day === 0 ? 6 : day - 1));
  return d.toISOString().slice(0, 10);
}

// Exported so every screen that needs "is this chore already done/pending
// this period" (KidModeScreen, ChoresList) shares one implementation instead
// of each reimplementing it — two of the three previously had, which had
// silently diverged (see periodKey below and the git history of this file).
export function getCompletedDateInPeriod(dates: string[], frequency: ChoreFrequency): string | null {
  const t = today();
  switch (frequency) {
    case 'daily': return dates.includes(t) ? t : null;
    case 'weekly': { const ws = weekStart(t); return dates.find((d) => weekStart(d) === ws) ?? null; }
    case 'monthly': return dates.find((d) => d.slice(0, 7) === t.slice(0, 7)) ?? null;
  }
}

// Maps a date to the key identifying which period (day/week/month) it falls
// in, for the given frequency — used to detect "already pending this period"
// below, and reusable anywhere else that needs the same period grouping.
function periodKey(date: string, frequency: ChoreFrequency): string {
  switch (frequency) {
    case 'daily': return date;
    case 'weekly': return weekStart(date);
    case 'monthly': return date.slice(0, 7);
  }
}

function saveKids(kids: KidProfile[]) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(kids));
}

export const useKidsStore = create<KidsState>((set, get) => ({
  kids: [],
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      // Cloud data from another device landed while disk was being read —
      // it's newer than this on-device copy, so don't overwrite it.
      if (get().hydrated) return;
      const parsed: KidProfile[] = raw ? JSON.parse(raw) : [];
      // Migrate: ensure pendingCompletions exists on all kids
      const kids = parsed.map((k) => ({ ...k, pendingCompletions: k.pendingCompletions ?? [] }));
      set({ kids, hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },

  // A snapshot from the cloud (another device's edit). Saved to disk too:
  // applying it in memory only let the next hydrate() reload the older
  // on-device copy and auto-push that stale copy back over the cloud.
  applyRemote: (data) => {
    set({ ...data, hydrated: true });
    saveKids(data.kids);
  },

  addKid: (nickname, gender) => {
    const kid: KidProfile = { id: uid(), nickname, gender, goals: [], chores: [], pendingCompletions: [] };
    const kids = [...get().kids, kid];
    set({ kids });
    saveKids(kids);
  },

  updateKid: (kidId, nickname, gender) => {
    const trimmed = nickname.trim();
    if (!trimmed) return;
    const kids = get().kids.map((k) =>
      k.id === kidId ? { ...k, nickname: trimmed, gender } : k,
    );
    set({ kids });
    saveKids(kids);
  },

  removeKid: (kidId) => {
    const kids = get().kids.filter((k) => k.id !== kidId);
    set({ kids });
    saveKids(kids);
  },

  addGoal: (kidId, name, emoji, targetAmount) => {
    const goal: Goal = { id: uid(), name, emoji, targetAmount, currentAmount: 0 };
    const kids = get().kids.map((k) =>
      k.id === kidId ? { ...k, goals: [...k.goals, goal] } : k,
    );
    set({ kids });
    saveKids(kids);
  },

  updateGoalProgress: (kidId, goalId, amount) => {
    const kids = get().kids.map((k) => {
      if (k.id !== kidId) return k;
      return {
        ...k,
        goals: k.goals.map((g) =>
          g.id === goalId
            ? { ...g, currentAmount: Math.min(g.targetAmount, Math.max(0, g.currentAmount + amount)) }
            : g,
        ),
      };
    });
    set({ kids });
    saveKids(kids);
  },

  updateGoal: (kidId, goalId, name, emoji, targetAmount, currentAmount) => {
    const kids = get().kids.map((k) => {
      if (k.id !== kidId) return k;
      return {
        ...k,
        goals: k.goals.map((g) =>
          g.id === goalId
            // Was missing the lower-bound clamp updateGoalProgress already
            // has above -- the Edit Goal form's "amount saved" field doesn't
            // filter input, so a negative number here would produce a
            // negative progress bar and an inflated "amount left to go".
            ? { ...g, name, emoji, targetAmount, currentAmount: Math.min(Math.max(0, currentAmount), targetAmount) }
            : g,
        ),
      };
    });
    set({ kids });
    saveKids(kids);
  },

  removeGoal: (kidId, goalId) => {
    const kids = get().kids.map((k) =>
      k.id === kidId ? { ...k, goals: k.goals.filter((g) => g.id !== goalId) } : k,
    );
    set({ kids });
    saveKids(kids);
  },

  addChore: (kidId, name, value, frequency) => {
    const chore: Chore = { id: uid(), name, value, frequency, completedDates: [] };
    const kids = get().kids.map((k) =>
      k.id === kidId ? { ...k, chores: [...k.chores, chore] } : k,
    );
    set({ kids });
    saveKids(kids);
  },

  completeChore: (kidId, choreId, goalId) => {
    const date = today();
    const kids = get().kids.map((k) => {
      if (k.id !== kidId) return k;
      const chore = k.chores.find((c) => c.id === choreId);
      if (!chore) return k;
      const freq = chore.frequency ?? 'daily';
      if (getCompletedDateInPeriod(chore.completedDates, freq) !== null) return k;
      const updatedChores = k.chores.map((c) =>
        c.id === choreId ? { ...c, completedDates: [...c.completedDates, date] } : c,
      );
      const updatedGoals = k.goals.map((g) =>
        g.id === goalId
          ? { ...g, currentAmount: Math.min(g.targetAmount, g.currentAmount + chore.value) }
          : g,
      );
      return { ...k, chores: updatedChores, goals: updatedGoals };
    });
    set({ kids });
    saveKids(kids);
  },

  uncompleteChore: (kidId, choreId, goalId) => {
    const kids = get().kids.map((k) => {
      if (k.id !== kidId) return k;
      const chore = k.chores.find((c) => c.id === choreId);
      if (!chore) return k;
      const dateToRemove = getCompletedDateInPeriod(chore.completedDates, chore.frequency ?? 'daily');
      if (!dateToRemove) return k;
      const updatedChores = k.chores.map((c) =>
        c.id === choreId
          ? { ...c, completedDates: c.completedDates.filter((d) => d !== dateToRemove) }
          : c,
      );
      const updatedGoals = goalId
        ? k.goals.map((g) =>
            g.id === goalId
              ? { ...g, currentAmount: Math.max(0, g.currentAmount - chore.value) }
              : g,
          )
        : k.goals;
      return { ...k, chores: updatedChores, goals: updatedGoals };
    });
    set({ kids });
    saveKids(kids);
  },

  removeChore: (kidId, choreId) => {
    const kids = get().kids.map((k) =>
      k.id === kidId
        ? {
            ...k,
            chores: k.chores.filter((c) => c.id !== choreId),
            // Also drop any pending approval requests for this chore —
            // approveCompletion treats these as stale and no longer pays
            // out for them, but leaving them in the queue would still show
            // a parent a confusing "approve this" entry for a chore that no
            // longer exists.
            pendingCompletions: (k.pendingCompletions ?? []).filter((p) => p.choreId !== choreId),
          }
        : k,
    );
    set({ kids });
    saveKids(kids);
  },

  submitChoreForApproval: (kidId, choreId, goalId) => {
    const date = today();
    const kids = get().kids.map((k) => {
      if (k.id !== kidId) return k;
      const chore = k.chores.find((c) => c.id === choreId);
      if (!chore) return k;
      const freq = chore.frequency ?? 'daily';
      // Already pending or done THIS PERIOD — skip. This used to only check
      // submittedDate === today, which only blocked re-submitting on the
      // same day. For a weekly/monthly chore, a kid could submit Monday
      // (pending, unapproved), then submit again Tuesday, Wednesday... each
      // creating a separate pending completion for the same chore instance.
      // If a parent later approved more than one of those, the kid would be
      // credited multiple times for a chore that should only pay out once
      // per period.
      const currentPeriod = periodKey(date, freq);
      const alreadyPending = (k.pendingCompletions ?? []).some(
        (p) => p.choreId === choreId && periodKey(p.submittedDate, freq) === currentPeriod,
      );
      if (alreadyPending) return k;
      if (getCompletedDateInPeriod(chore.completedDates, freq) !== null) return k;
      const pending: PendingCompletion = {
        id: uid(),
        choreId,
        choreName: chore.name,
        choreValue: chore.value,
        goalId,
        submittedDate: date,
      };
      return { ...k, pendingCompletions: [...(k.pendingCompletions ?? []), pending] };
    });
    set({ kids });
    saveKids(kids);
  },

  approveCompletion: (kidId, completionId) => {
    const kids = get().kids.map((k) => {
      if (k.id !== kidId) return k;
      const pending = (k.pendingCompletions ?? []).find((p) => p.id === completionId);
      if (!pending) return k;

      const chore = k.chores.find((c) => c.id === pending.choreId);
      // Two ways this pending request can go stale before it's approved:
      // (1) the chore was already completed for this period through the
      // OTHER completion path (a parent directly completing it on the kid
      // detail screen) — completeChore and submitChoreForApproval both
      // already guard against double-completion within the same period,
      // but this method never had that same check, so approving it would
      // pay the kid a second time for the same chore instance; (2) the
      // chore itself was deleted (removeChore) while this request sat
      // unapproved — PendingCompletion snapshots choreName/choreValue at
      // submit time specifically so the approval queue keeps displaying
      // something sensible, which means a parent would have no visual cue
      // the chore is gone and could approve a payout for a chore that no
      // longer exists. Both cases: clear the stale request instead of
      // crediting.
      const stale = !chore
        || chore.completedDates.some((d) => periodKey(d, chore.frequency ?? 'daily') === periodKey(pending.submittedDate, chore.frequency ?? 'daily'));
      if (stale) {
        return { ...k, pendingCompletions: (k.pendingCompletions ?? []).filter((p) => p.id !== completionId) };
      }

      // Counts for the day the kid did it, not the day it was approved: approving
      // late used to fill today's slot and drop the second of two waiting days.
      const updatedChores = k.chores.map((c) =>
        c.id === pending.choreId ? { ...c, completedDates: [...c.completedDates, pending.submittedDate] } : c,
      );
      // Credit goal if set
      const updatedGoals = k.goals.map((g) =>
        g.id === pending.goalId
          ? { ...g, currentAmount: Math.min(g.targetAmount, g.currentAmount + pending.choreValue) }
          : g,
      );
      return {
        ...k,
        chores: updatedChores,
        goals: updatedGoals,
        pendingCompletions: (k.pendingCompletions ?? []).filter((p) => p.id !== completionId),
      };
    });
    set({ kids });
    saveKids(kids);
  },

  rejectCompletion: (kidId, completionId) => {
    const kids = get().kids.map((k) =>
      k.id === kidId
        ? { ...k, pendingCompletions: (k.pendingCompletions ?? []).filter((p) => p.id !== completionId) }
        : k,
    );
    set({ kids });
    saveKids(kids);
  },

  resetAll: () => {
    set({ kids: [] });
    AsyncStorage.removeItem(STORAGE_KEY);
  },
}));
