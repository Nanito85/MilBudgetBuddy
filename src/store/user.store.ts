import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { PayGrade } from '@/data/bah-rates';
import { currentYos, isoDay } from '@/utils/serviceYears';
import { FinancialGoal, FsgliChoice, GuardDutyStatus, HousingStatus, LESOverrides, MilitaryBranch, ProSource, RankVariant, ReserveComponent, ServiceStatus, SpecialPay, SpecialPayType, UserPreferences } from '@/types/user.types';

const STORAGE_KEY = 'mbb_user_prefs';

// Army posts whose original names were restored in 2025 (see
// data/installations.ts). Profiles saved before then still hold the 2023
// name as installationName; hydrate() swaps it for the current one.
const RENAMED_POSTS: Record<string, string> = {
  'Fort Liberty': 'Fort Bragg',
  'Fort Cavazos': 'Fort Hood',
  'Fort Eisenhower': 'Fort Gordon',
  'Fort Moore': 'Fort Benning',
  'Fort Novosel': 'Fort Rucker',
  'Fort Johnson': 'Fort Polk',
  'Fort Gregg-Adams': 'Fort Lee',
  'US Army Reserve Command (Fort Liberty)': 'US Army Reserve Command (Fort Bragg)',
};

function currentPostName(name: string | undefined | null): string | undefined {
  return name ? RENAMED_POSTS[name] : undefined;
}

const DEFAULTS: UserPreferences = {
  branch: undefined,
  serviceStatus: undefined,
  financialGoal: undefined,
  notificationsEnabled: false,
  notificationHour: 8,
  notificationMinute: 0,
  onboarded: false,
  disclaimerAcknowledged: false,
  hasSeenTutorial: false,
  specialPays: [],
  spouseMonthlyIncome: 0,
  payGrade: undefined,
  rankVariant: undefined,
  lastName: undefined,
  nickname: undefined,
  yos: 0,
  yosAsOf: undefined,
  mhaZip: undefined,
  installationName: undefined,
  dutyStationId: undefined,
  hasSpouse: false,
  numChildren: 0,
  housingStatus: 'off_base',
  dateOfEnlistment: undefined,
  dateOfRank: undefined,
  gsGrade: undefined,
  gsStep: undefined,
  gsLocalityKey: undefined,
  drillsPerMonth: undefined,
  reserveComponent: undefined,
  guardDutyStatus: undefined,
  guardDutyStatusUpdatedAt: undefined,
  reserveOnOrders: undefined,
  retirementDate: undefined,
  vaDisabilityPercent: undefined,
  retiredFromReserve: false,
  reserveRetirementPoints: undefined,
  sbpEnabled: false,
  sbpCoveragePct: 1,
  alsoGsCivilian: false,
  familySeparated: false,
  dependentsMhaZip: undefined,
  isDeployed: false,
  deploymentLocationId: undefined,
  tspContribPct: 0,
  rothTspPct: 0,
  hasDentalFamily: false,
  sglOptOut: false,
  fsgliChoice: undefined,
  stateResidence: undefined,
  quickAccessIds: ['budget', 'debt', 'credit', 'retirement'],
  greetingStyle: 'rank',
  appTheme: 'dark',
  fontScale: 1.0,
  lesOverrides: { extraIncome: [], extraDeductions: [] },
  proExpiresAt: undefined,
  proSource: undefined,
  installedAt: undefined,
};

interface UserState extends UserPreferences {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  applyRemote: (data: Partial<UserPreferences>) => void;
  setBranch: (branch: MilitaryBranch) => void;
  setServiceStatus: (status: ServiceStatus) => void;
  setFinancialGoal: (goal: FinancialGoal) => void;
  setRankVariant: (variant: RankVariant) => void;
  setNotifications: (enabled: boolean) => void;
  setNotificationTime: (hour: number, minute: number) => void;
  setOnboarded: () => Promise<void>;
  setDisclaimerAcknowledged: () => void;
  setHasSeenTutorial: () => void;
  setServiceInfo: (payGrade: PayGrade, lastName: string, nickname: string, yos: number, dateOfEnlistment?: string, dateOfRank?: string) => void;
  setGSInfo: (gsGrade: number, gsStep: number, lastName: string, nickname: string, dateOfEnlistment?: string, gsLocalityKey?: string) => void;
  setReserveInfo: (drillsPerMonth: number, reserveComponent?: ReserveComponent, guardDutyStatus?: GuardDutyStatus) => void;
  setRetiredInfo: (retirementDate: string | undefined, vaDisabilityPercent: number) => void;
  setSbpInfo: (sbpEnabled: boolean, sbpCoveragePct: number) => void;
  setAlsoGsCivilian: (enabled: boolean, gsGrade: number, gsStep: number, gsLocalityKey: string) => void;
  setFamilySeparation: (familySeparated: boolean, dependentsMhaZip: string) => void;
  setDeploymentStatus: (isDeployed: boolean, deploymentLocationId: string) => void;
  setLocationFamily: (mhaZip: string, hasSpouse: boolean, numChildren: number, housingStatus: HousingStatus, installationName?: string, dutyStationId?: string) => void;
  setPersonalDetails: (params: { payGrade: PayGrade; lastName: string; nickname: string; yos: number; mhaZip: string; installationName: string; dutyStationId?: string; hasSpouse: boolean; numChildren: number; housingStatus: HousingStatus; stateResidence: string; dateOfEnlistment: string; dateOfRank: string; rankVariant: RankVariant }) => void;
  updateProfile: (update: Partial<UserPreferences>) => void;
  setPayDetails: (params: { tspContribPct: number; rothTspPct: number; hasDentalFamily: boolean; sglOptOut: boolean; fsgliChoice?: FsgliChoice; spouseMonthlyIncome: number; bahOverride?: number; basOverride?: number; basePayOverride?: number }) => void;
  setStateResidence: (stateCode: string) => void;
  addSpecialPay: (type: SpecialPayType, monthlyAmount: number, customLabel?: string) => void;
  removeSpecialPay: (id: string) => void;
  setQuickAccessIds: (ids: string[]) => void;
  setGreetingStyle: (style: 'rank' | 'nickname') => void;
  setSpouseMonthlyIncome: (amount: number) => void;
  setAppTheme: (theme: 'dark' | 'light') => void;
  setFontScale: (scale: number) => void;
  setLesOverrides: (overrides: LESOverrides) => void;
  setProEntitlement: (proExpiresAt: string | undefined, proSource: ProSource | undefined) => void;
  resetAll: () => void;
}

function save(prefs: UserPreferences) {
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}

function snapshot(get: () => UserState): UserPreferences {
  const s = get();
  return {
    branch: s.branch,
    serviceStatus: s.serviceStatus,
    financialGoal: s.financialGoal,
    notificationsEnabled: s.notificationsEnabled,
    notificationHour: s.notificationHour,
    notificationMinute: s.notificationMinute,
    onboarded: s.onboarded,
    disclaimerAcknowledged: s.disclaimerAcknowledged,
    hasSeenTutorial: s.hasSeenTutorial,
    specialPays: s.specialPays,
    payGrade: s.payGrade,
    rankVariant: s.rankVariant,
    lastName: s.lastName,
    nickname: s.nickname,
    yos: s.yos,
    yosAsOf: s.yosAsOf,
    mhaZip: s.mhaZip,
    installationName: s.installationName,
    dutyStationId: s.dutyStationId,
    hasSpouse: s.hasSpouse,
    numChildren: s.numChildren,
    housingStatus: s.housingStatus,
    dateOfEnlistment: s.dateOfEnlistment,
    dateOfRank: s.dateOfRank,
    drillsPerMonth: s.drillsPerMonth,
    reserveComponent: s.reserveComponent,
    guardDutyStatus: s.guardDutyStatus,
    guardDutyStatusUpdatedAt: s.guardDutyStatusUpdatedAt,
    reserveOnOrders: s.reserveOnOrders,
    retirementDate: s.retirementDate,
    vaDisabilityPercent: s.vaDisabilityPercent,
    retiredFromReserve: s.retiredFromReserve,
    reserveRetirementPoints: s.reserveRetirementPoints,
    sbpEnabled: s.sbpEnabled,
    sbpCoveragePct: s.sbpCoveragePct,
    tspContribPct: s.tspContribPct,
    rothTspPct: s.rothTspPct,
    hasDentalFamily: s.hasDentalFamily,
    sglOptOut: s.sglOptOut,
    fsgliChoice: s.fsgliChoice,
    stateResidence: s.stateResidence,
    quickAccessIds: s.quickAccessIds,
    greetingStyle: s.greetingStyle,
    gsGrade: s.gsGrade,
    gsStep: s.gsStep,
    gsLocalityKey: s.gsLocalityKey,
    alsoGsCivilian: s.alsoGsCivilian,
    familySeparated: s.familySeparated,
    dependentsMhaZip: s.dependentsMhaZip,
    isDeployed: s.isDeployed,
    deploymentLocationId: s.deploymentLocationId,
    spouseMonthlyIncome: s.spouseMonthlyIncome,
    appTheme: s.appTheme,
    fontScale: s.fontScale,
    lesOverrides: s.lesOverrides,
    proExpiresAt: s.proExpiresAt,
    proSource: s.proSource,
    installedAt: s.installedAt,
  };
}

export const useUserStore = create<UserState>((set, get) => ({
  ...DEFAULTS,
  hydrated: false,

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      const prefs: Partial<UserPreferences> = raw ? JSON.parse(raw) : {};

      // installedAt is just a marker of when this device first ran the app.
      // The one-time migration that used to hand free Pro (to 2099) to devices
      // with saved prefs but no installedAt was removed: the paywall has been
      // live since 2026-08-20, so every active install has long since been
      // migrated, and the branch could also fire by mistake (a cloud profile
      // saved to disk before this read looks exactly like a pre-gating
      // install). Grants already stored as 'grandfather' are untouched.
      let patch: Partial<UserPreferences> = {};
      if (!prefs.installedAt) patch.installedAt = new Date().toISOString();
      const renamed = currentPostName(prefs.installationName);
      if (renamed) patch.installationName = renamed;
      // Years of service advance with the calendar (see utils/serviceYears.ts).
      // A profile saved before yosAsOf existed starts counting from today.
      if (prefs.onboarded) {
        const today = new Date();
        if (!prefs.yosAsOf) {
          patch.yosAsOf = isoDay(today);
        } else {
          const yos = currentYos(prefs.yos ?? 0, prefs.dateOfEnlistment, prefs.yosAsOf, prefs.serviceStatus, today);
          if (yos !== (prefs.yos ?? 0)) {
            patch.yos = yos;
            patch.yosAsOf = isoDay(today);
          }
        }
      }

      // The cloud profile landed while disk was being read (see applyRemote).
      // It's newer, so keep it — but Pro/install fields are device-side or
      // backend-written and may be missing from it, so fill only those gaps.
      if (get().hydrated) {
        const merged = { ...prefs, ...patch };
        const cur = get();
        const fill: Partial<UserPreferences> = {};
        if (!cur.installedAt && merged.installedAt) fill.installedAt = merged.installedAt;
        if (!cur.proExpiresAt && merged.proExpiresAt) {
          fill.proExpiresAt = merged.proExpiresAt;
          fill.proSource = merged.proSource;
        }
        set(fill);
        await save(snapshot(get));
        return;
      }

      set({ ...DEFAULTS, ...prefs, ...patch, hydrated: true });
      if (Object.keys(patch).length > 0) {
        await save(snapshot(get));
      }
    } catch {
      set({ hydrated: true });
    }
  },

  // Profile snapshot from the cloud (another device's edit), saved to disk
  // too so a later launch can't reload the older on-device profile.
  applyRemote: (data) => {
    const renamed = currentPostName(data.installationName);
    set({ ...data, ...(renamed ? { installationName: renamed } : {}), hydrated: true });
    save(snapshot(get));
  },

  setBranch: (branch) => {
    set({ branch });
    save({ ...snapshot(get), branch });
  },

  setServiceStatus: (serviceStatus) => {
    set({ serviceStatus });
    save({ ...snapshot(get), serviceStatus });
  },

  setFinancialGoal: (financialGoal) => {
    set({ financialGoal });
    save({ ...snapshot(get), financialGoal });
  },

  setRankVariant: (rankVariant) => {
    set({ rankVariant });
    save({ ...snapshot(get), rankVariant });
  },

  setNotifications: (notificationsEnabled) => {
    set({ notificationsEnabled });
    save({ ...snapshot(get), notificationsEnabled });
  },

  setNotificationTime: (notificationHour, notificationMinute) => {
    set({ notificationHour, notificationMinute });
    save({ ...snapshot(get), notificationHour, notificationMinute });
  },

  setOnboarded: async () => {
    set({ onboarded: true });
    // Awaited so the final onboarding write reliably lands before the
    // caller proceeds — this is the highest-value save in the whole
    // flow, since losing it forces the user to redo onboarding.
    await save({ ...snapshot(get), onboarded: true });
  },

  setDisclaimerAcknowledged: () => {
    set({ disclaimerAcknowledged: true });
    save({ ...snapshot(get), disclaimerAcknowledged: true });
  },

  setHasSeenTutorial: () => {
    set({ hasSeenTutorial: true });
    save({ ...snapshot(get), hasSeenTutorial: true });
  },

  setServiceInfo: (payGrade, lastName, nickname, yos, dateOfEnlistment, dateOfRank) => {
    const yosAsOf = isoDay(new Date());
    set({ payGrade, lastName, nickname, yos, yosAsOf, rankVariant: 'default', dateOfEnlistment, dateOfRank });
    save({ ...snapshot(get), payGrade, lastName, nickname, yos, yosAsOf, rankVariant: 'default', dateOfEnlistment, dateOfRank });
  },

  setGSInfo: (gsGrade, gsStep, lastName, nickname, dateOfEnlistment, gsLocalityKey) => {
    const update = { gsGrade, gsStep, lastName, nickname, dateOfEnlistment, ...(gsLocalityKey !== undefined ? { gsLocalityKey } : {}) };
    set(update);
    save({ ...snapshot(get), ...update });
  },

  // reserveComponent/guardDutyStatus are optional so existing call sites
  // (and any branch where Guard doesn't apply) can keep calling this with
  // just drillsPerMonth. guardDutyStatus is only meaningful when
  // reserveComponent === 'guard' — explicitly clearing it otherwise (rather
  // than leaving a stale value behind) matches how setLocationFamily/
  // setGSInfo already handle "only sometimes relevant" fields here.
  //
  // guardDutyStatusUpdatedAt is stamped to "now" every time a real
  // guardDutyStatus is set here — including re-saving the SAME status —
  // since a Guard member's status genuinely changes month to month and
  // re-confirming it (e.g. reopening Profile and hitting Save again) is a
  // meaningful "still accurate as of today" signal, not a no-op. Cleared
  // alongside guardDutyStatus when the member isn't Guard.
  setReserveInfo: (drillsPerMonth, reserveComponent, guardDutyStatus) => {
    const resolvedGuardDutyStatus = reserveComponent === 'guard' ? guardDutyStatus : undefined;
    const update = {
      drillsPerMonth,
      reserveComponent,
      guardDutyStatus: resolvedGuardDutyStatus,
      guardDutyStatusUpdatedAt: resolvedGuardDutyStatus ? new Date().toISOString() : undefined,
    };
    set(update);
    save({ ...snapshot(get), ...update });
  },

  setRetiredInfo: (retirementDate, vaDisabilityPercent) => {
    set({ retirementDate, vaDisabilityPercent });
    save({ ...snapshot(get), retirementDate, vaDisabilityPercent });
  },

  setSbpInfo: (sbpEnabled, sbpCoveragePct) => {
    set({ sbpEnabled, sbpCoveragePct });
    save({ ...snapshot(get), sbpEnabled, sbpCoveragePct });
  },

  // A retiree who's also currently a GS civilian employee — independent of
  // setGSInfo (which is for the pure serviceStatus === 'civilian' path and
  // also updates lastName/nickname/dateOfEnlistment, none of which apply
  // when the member is really "retired, plus a separate GS job").
  setAlsoGsCivilian: (alsoGsCivilian, gsGrade, gsStep, gsLocalityKey) => {
    set({ alsoGsCivilian, gsGrade, gsStep, gsLocalityKey });
    save({ ...snapshot(get), alsoGsCivilian, gsGrade, gsStep, gsLocalityKey });
  },

  setFamilySeparation: (familySeparated, dependentsMhaZip) => {
    set({ familySeparated, dependentsMhaZip });
    save({ ...snapshot(get), familySeparated, dependentsMhaZip });
  },

  setDeploymentStatus: (isDeployed, deploymentLocationId) => {
    set({ isDeployed, deploymentLocationId });
    save({ ...snapshot(get), isDeployed, deploymentLocationId });
  },

  setLocationFamily: (mhaZip, hasSpouse, numChildren, housingStatus, installationName, dutyStationId) => {
    const update = {
      mhaZip, hasSpouse, numChildren, housingStatus,
      ...(installationName !== undefined ? { installationName } : {}),
      ...(dutyStationId !== undefined ? { dutyStationId } : {}),
    };
    set(update);
    save({ ...snapshot(get), ...update });
  },

  setStateResidence: (stateResidence) => {
    set({ stateResidence });
    save({ ...snapshot(get), stateResidence });
  },

  addSpecialPay: (type, monthlyAmount, customLabel) => {
    const newPay: SpecialPay = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      monthlyAmount,
      customLabel,
    };
    const specialPays = [...get().specialPays, newPay];
    set({ specialPays });
    save({ ...snapshot(get), specialPays });
  },

  removeSpecialPay: (id) => {
    const specialPays = get().specialPays.filter((p) => p.id !== id);
    set({ specialPays });
    save({ ...snapshot(get), specialPays });
  },

  setQuickAccessIds: (quickAccessIds) => {
    set({ quickAccessIds });
    save({ ...snapshot(get), quickAccessIds });
  },

  setGreetingStyle: (greetingStyle) => {
    set({ greetingStyle });
    save({ ...snapshot(get), greetingStyle });
  },

  setSpouseMonthlyIncome: (spouseMonthlyIncome) => {
    set({ spouseMonthlyIncome });
    save({ ...snapshot(get), spouseMonthlyIncome });
  },

  setAppTheme: (appTheme) => {
    set({ appTheme });
    save({ ...snapshot(get), appTheme });
  },

  setFontScale: (fontScale) => {
    set({ fontScale });
    save({ ...snapshot(get), fontScale });
  },

  setLesOverrides: (lesOverrides) => {
    set({ lesOverrides });
    save({ ...snapshot(get), lesOverrides });
  },

  // Only ever called after server-side verification (real purchase) or by the
  // admin discount-code redemption flow — never trust a client-only claim of
  // Pro access. Access lasts until proExpiresAt regardless of cancellation,
  // matching how Apple/Google subscriptions actually behave.
  setProEntitlement: (proExpiresAt, proSource) => {
    set({ proExpiresAt, proSource });
    save({ ...snapshot(get), proExpiresAt, proSource });
  },

  setPersonalDetails: ({ payGrade, lastName, nickname, yos, mhaZip, installationName, dutyStationId, hasSpouse, numChildren, housingStatus, stateResidence, dateOfEnlistment, dateOfRank, rankVariant }) => {
    const update = { payGrade, lastName, nickname, yos, yosAsOf: isoDay(new Date()), mhaZip, installationName, dutyStationId, hasSpouse, numChildren, housingStatus, stateResidence, dateOfEnlistment, dateOfRank, rankVariant };
    set(update);
    save({ ...snapshot(get), ...update });
  },

  // Applies several profile fields as one set() and one AsyncStorage write,
  // instead of one of each per individual setter.
  updateProfile: (update) => {
    if ('yos' in update && !('yosAsOf' in update)) update = { ...update, yosAsOf: isoDay(new Date()) };
    set(update);
    save({ ...snapshot(get), ...update });
  },

  setPayDetails: ({ tspContribPct, rothTspPct, hasDentalFamily, sglOptOut, fsgliChoice, spouseMonthlyIncome, bahOverride, basOverride, basePayOverride }) => {
    const cur = get().lesOverrides;
    const lesOverrides = { ...cur, bahOverride, basOverride, basePayOverride };
    const update = { tspContribPct, rothTspPct, hasDentalFamily, sglOptOut, fsgliChoice: fsgliChoice ?? get().fsgliChoice, spouseMonthlyIncome, lesOverrides };
    set(update);
    save({ ...snapshot(get), ...update });
  },

  resetAll: () => {
    set({ ...DEFAULTS });
    AsyncStorage.removeItem(STORAGE_KEY);
  },
}));
