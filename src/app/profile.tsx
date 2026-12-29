import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { payReminderKind } from '@/features/home/utils/payScheduleCalc';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DatePickerModal } from '@/components/DatePickerModal';
import { TacticalCard } from '@/components/TacticalCard';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Brand, Fonts, Spacing } from '@/constants/theme';
import { getCivilianStateTaxRate, getRetirementStateTaxRate, NO_INCOME_TAX_STATES, stateTaxBadge, US_STATES } from '@/data/state-tax';

import { TIPS } from '@/data/tips';
import { GradePicker } from '@/features/pcs/components/GradePicker';
import { NumberStepper } from '@/features/retirement/components/NumberStepper';
import { BranchSelector } from '@/features/profile/components/BranchSelector';
import { editStyles } from '@/features/profile/components/editStyles';
import {
  FamilySeparationSection,
  GsPaySelector,
  HousingSection,
  ReserveSection,
  RetiredPaySection,
} from '@/features/profile/components/EditPersonalSections';
import { ReserveRetireeFields, RetiredPayMathPreview, VaRatingHelper } from '@/features/profile/components/RetiredBenefitsFields';
import { retiredPayMonthly } from '@/features/home/utils/lesCalc';
import { StationPicker } from '@/features/pcs/components/StationPicker';
import { useThemeColors } from '@/hooks/use-theme';
import {
  cancelPayDayReminders,
  cancelWeeklyTip,
  requestNotificationPermissions,
  scheduleWeeklyTip,
  schedulePayDayReminders,
} from '@/services/notifications';
import { resetAllData } from '@/services/reset-local-data';
import { AddKidModal } from '@/features/kids/components/AddKidModal';
import { useKidsStore } from '@/store/kids.store';
import { useTipsStore } from '@/store/tips.store';
import { useUserStore } from '@/store/user.store';
import { KidProfile, PendingCompletion } from '@/types/kids.types';
import { Installation, getInstallationById, getInstallationByZip } from '@/data/installations';
import {
  BRANCH_LABELS,
  GuardDutyStatus,
  HousingStatus,
  MilitaryBranch,
  RankVariant,
  ReserveComponent,
  ServiceStatus,
  getRankAbbrev,
} from '@/types/user.types';
import { EditPayModal } from '@/features/home/components/EditPayModal';

import { PayGrade } from '@/data/bah-rates';
import { getDualVariants } from '@/data/rank-insignia';

const NO_TAX_NOTE = (code: string) => (NO_INCOME_TAX_STATES.has(code) ? 'No state income tax' : undefined);

const APP_VERSION = Constants.expoConfig?.version ?? '';

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatTime(hour: number, minute: number) {
  const h = hour % 12 || 12;
  const m = minute.toString().padStart(2, '0');
  return `${h}:${m} ${hour < 12 ? 'AM' : 'PM'}`;
}

function yearsFromDate(iso: string | undefined): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const ms = Date.now() - new Date(iso).getTime();
  return Math.floor(ms / (365.25 * 24 * 3600 * 1000));
}

// Years between two fixed dates — used instead of yearsFromDate for a
// retired member's YOS, which must stay frozen at whatever it was on their
// retirement date, not keep climbing every year they stay retired. YOS
// directly drives the retired-pay percentage on Home (see lesCalc.ts's
// retiredPayMultiplier), so this matters for more than just display.
function yearsBetweenDates(startIso: string | undefined, endIso: string | undefined): number | null {
  if (!startIso || !endIso || !/^\d{4}-\d{2}-\d{2}$/.test(startIso) || !/^\d{4}-\d{2}(-\d{2})?$/.test(endIso)) return null;
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.floor(ms / (365.25 * 24 * 3600 * 1000));
}

const STATUS_CHOICES: { value: ServiceStatus; label: string; emoji: string }[] = [
  { value: 'active',   label: 'ACTIVE',   emoji: '🪖' },
  { value: 'reserve',  label: 'RESERVE',  emoji: '🎖️' },
  { value: 'retired',  label: 'RETIRED',  emoji: '⭐' },
  { value: 'civilian', label: 'CIVILIAN', emoji: '💼' },
];

function SectionLabel({ text, accentColor }: { text: string; accentColor?: string }) {
  const tc = useThemeColors();
  const color = accentColor ?? tc.textMuted;
  return (
    <View style={styles.sectionLabelRow}>
      <View style={[styles.sectionDot, { backgroundColor: color }]} />
      <ThemedText type="smallBold" style={[styles.sectionLabel, { color }]}>{text}</ThemedText>
      <View style={[styles.sectionLine, { backgroundColor: tc.borderColor }]} />
    </View>
  );
}

// ── State Picker Modal ─────────────────────────────────────────────────────────

const StatePickerModal = React.memo(function StatePickerModal({ visible, selected, onSelect, onClose, retired = false, civilian = false }: {
  visible: boolean;
  selected: string | undefined;
  onSelect: (code: string) => void;
  onClose: () => void;
  // Military retirement pay exemptions are a different, generally more
  // generous list than active-duty exemptions (see state-tax.ts) — e.g.
  // Kansas and Utah fully tax active-duty pay but fully exempt retirement
  // pay. Without this, a retiree picking their state saw the active-duty
  // "NO TAX" badge / rate, which doesn't reflect what they'll actually pay.
  retired?: boolean;
  // A GS civilian's wages get no military exemption — show the wage rate.
  civilian?: boolean;
}) {
  const tc = useThemeColors();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return US_STATES.filter((s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q));
  }, [query]);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={[stateStyles.bg, { backgroundColor: tc.background }]}>
        <SafeAreaView style={stateStyles.safe}>
          <View style={stateStyles.header}>
            <ThemedText style={[stateStyles.title, { color: tc.textPrimary }]}>{'// SELECT STATE'}</ThemedText>
            <Pressable accessibilityRole="button" onPress={onClose}>
              <ThemedText style={[stateStyles.cancel, { color: tc.tactical }]}>DONE</ThemedText>
            </Pressable>
          </View>
          <View style={[stateStyles.searchWrap, { backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search state..."
              placeholderTextColor={tc.textHint}
              style={[stateStyles.search, { color: tc.textPrimary }]}
            />
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {filtered.map((s) => {
              const isSelected = selected === s.code;
              return (
                <Pressable accessibilityState={{ selected: isSelected }} accessibilityRole="button"
                  key={s.code}
                  onPress={() => { onSelect(s.code); onClose(); }}
                  style={[stateStyles.row, { borderColor: tc.borderColor }, isSelected && stateStyles.rowSelected]}>
                  <View style={stateStyles.rowLeft}>
                    <ThemedText style={[stateStyles.code, { color: tc.textMuted }, isSelected && { color: tc.accent }]}>{s.code}</ThemedText>
                    <ThemedText style={[stateStyles.name, { color: tc.textHint }, isSelected && { color: tc.textPrimary }]}>{s.name}</ThemedText>
                  </View>
                  <View style={stateStyles.rowRight}>
                    {stateTaxBadge(s.code, retired, civilian) ? (
                      <View style={stateStyles.exemptBadge}>
                        <ThemedText type="label" style={[stateStyles.exemptText, { color: tc.tactical }]}>{stateTaxBadge(s.code, retired, civilian)}</ThemedText>
                      </View>
                    ) : (
                      <ThemedText style={[stateStyles.rate, { color: tc.textMuted, fontFamily: Fonts.data }]}>
                        ~{((civilian ? getCivilianStateTaxRate(s.code) : retired ? getRetirementStateTaxRate(s.code) : s.effectiveRate) * 100).toFixed(1)}%
                      </ThemedText>
                    )}
                    {isSelected && <ThemedText style={[stateStyles.check, { color: tc.accent }]}>✓</ThemedText>}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
});

const stateStyles = StyleSheet.create({
  bg: { flex: 1 },
  safe: { flex: 1, paddingHorizontal: Spacing.three, paddingTop: Spacing.three },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.two },
  title: { fontSize: 14, fontWeight: '800', letterSpacing: 1 },
  cancel: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  searchWrap: { borderWidth: 1, borderRadius: 4, paddingHorizontal: Spacing.two, marginBottom: Spacing.two },
  search: { fontSize: 14, paddingVertical: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Spacing.two + 2, borderBottomWidth: StyleSheet.hairlineWidth },
  rowSelected: { backgroundColor: Brand.accent + '10' },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  code: { fontSize: 13, fontWeight: '800', width: 36, fontFamily: Fonts.data },
  name: { fontSize: 13 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  exemptBadge: { backgroundColor: Brand.tactical + '20', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 2 },
  exemptText: { fontSize: 7 },
  rate: { fontSize: 12 },
  check: { fontSize: 16, width: 20, textAlign: 'center' },
});

// ── Notification Time Picker ────────────────────────────────────────────────────
// Preset times rather than a full hour/minute wheel — this only controls a
// once-a-week tip reminder, so minute-level precision isn't meaningful and a
// short list of common times is faster to pick from.
const TIME_PRESETS: { hour: number; minute: number }[] = [
  { hour: 6, minute: 0 }, { hour: 7, minute: 0 }, { hour: 8, minute: 0 },
  { hour: 9, minute: 0 }, { hour: 10, minute: 0 }, { hour: 12, minute: 0 },
  { hour: 15, minute: 0 }, { hour: 18, minute: 0 }, { hour: 20, minute: 0 },
  { hour: 21, minute: 0 },
];

function TimePickerModal({ visible, selectedHour, selectedMinute, onSelect, onClose }: {
  visible: boolean;
  selectedHour: number;
  selectedMinute: number;
  onSelect: (hour: number, minute: number) => void;
  onClose: () => void;
}) {
  const tc = useThemeColors();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={[stateStyles.bg, { backgroundColor: tc.background }]}>
        <SafeAreaView style={stateStyles.safe}>
          <View style={stateStyles.header}>
            <ThemedText style={[stateStyles.title, { color: tc.textPrimary }]}>{'// REMINDER TIME'}</ThemedText>
            <Pressable accessibilityRole="button" onPress={onClose}>
              <ThemedText style={[stateStyles.cancel, { color: tc.tactical }]}>DONE</ThemedText>
            </Pressable>
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={timeStyles.hint}>
            Every Monday, at:
          </ThemedText>
          <View style={timeStyles.grid}>
            {TIME_PRESETS.map((t) => {
              const isSelected = selectedHour === t.hour && selectedMinute === t.minute;
              return (
                <Pressable accessibilityState={{ selected: isSelected }} accessibilityRole="button"
                  key={`${t.hour}-${t.minute}`}
                  onPress={() => onSelect(t.hour, t.minute)}
                  style={[timeStyles.chip, { borderColor: tc.borderColor }, isSelected && timeStyles.chipActive]}>
                  <ThemedText style={[timeStyles.chipText, { color: tc.textHint }, isSelected && [timeStyles.chipTextActive, { color: tc.accent }]]}>
                    {formatTime(t.hour, t.minute)}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const timeStyles = StyleSheet.create({
  hint: { paddingHorizontal: 2, marginBottom: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    borderWidth: 1, borderRadius: 8,
    paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2,
  },
  chipActive: { borderColor: Brand.accent, backgroundColor: Brand.accent + '15' },
  chipText: { fontSize: 14, fontWeight: '700' },
  chipTextActive: {},
});

// ── Edit Personal Modal ────────────────────────────────────────────────────────

function EditPersonalModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const tc = useThemeColors();
  const bg = tc.background; const inputBg = tc.surface; const placeholder = tc.textHint;

  const payGrade       = useUserStore((s) => s.payGrade);
  const storedVariant  = useUserStore((s) => s.rankVariant);
  const lastName       = useUserStore((s) => s.lastName);
  const nickname       = useUserStore((s) => s.nickname);
  const yos            = useUserStore((s) => s.yos);
  const mhaZip         = useUserStore((s) => s.mhaZip);
  const installName    = useUserStore((s) => s.installationName);
  const storedDutyStationId = useUserStore((s) => s.dutyStationId);
  const hasSpouse      = useUserStore((s) => s.hasSpouse);
  const numChildren    = useUserStore((s) => s.numChildren);
  const housingStatus  = useUserStore((s) => s.housingStatus);
  const stateResidence = useUserStore((s) => s.stateResidence);
  const dateOfEnlist   = useUserStore((s) => s.dateOfEnlistment);
  const dateOfRank     = useUserStore((s) => s.dateOfRank);
  const storedGsGrade  = useUserStore((s) => s.gsGrade);
  const storedGsStep   = useUserStore((s) => s.gsStep);
  const serviceStatus  = useUserStore((s) => s.serviceStatus);
  const storedDrills   = useUserStore((s) => s.drillsPerMonth);
  const storedReserveComponent = useUserStore((s) => s.reserveComponent);
  const storedGuardDutyStatus  = useUserStore((s) => s.guardDutyStatus);
  const storedGuardDutyStatusUpdatedAt = useUserStore((s) => s.guardDutyStatusUpdatedAt);
  const storedReserveOnOrders = useUserStore((s) => s.reserveOnOrders);
  const storedRetDate  = useUserStore((s) => s.retirementDate);
  const storedVaPct    = useUserStore((s) => s.vaDisabilityPercent);
  const storedRetiredFromReserve = useUserStore((s) => s.retiredFromReserve);
  const storedReservePoints = useUserStore((s) => s.reserveRetirementPoints);
  const storedSbpEnabled = useUserStore((s) => s.sbpEnabled);
  const storedSbpCoveragePct = useUserStore((s) => s.sbpCoveragePct);
  const storedGsLocality  = useUserStore((s) => s.gsLocalityKey);
  const storedAlsoGsCivilian = useUserStore((s) => s.alsoGsCivilian);
  const storedFamilySeparated  = useUserStore((s) => s.familySeparated);
  const storedDependentsMhaZip = useUserStore((s) => s.dependentsMhaZip);
  const updateProfile  = useUserStore((s) => s.updateProfile);
  const storedBranch   = useUserStore((s) => s.branch);

  // Held locally and only committed on SAVE, like every other field here --
  // writing straight to the store on tap persisted and cloud-synced the whole
  // profile for each branch change, even if the user then hit CANCEL.
  const [branch, setBranch] = useState<MilitaryBranch | undefined>(storedBranch);
  const [status, setStatus] = useState<ServiceStatus | undefined>(serviceStatus);
  const [drillsPerMonth, setDrillsPerMonth] = useState(storedDrills ?? 4);
  const [reserveComponent, setReserveComponentLocal] = useState<ReserveComponent>(storedReserveComponent ?? 'reserve');
  const [guardDutyStatus, setGuardDutyStatusLocal] = useState<GuardDutyStatus>(storedGuardDutyStatus ?? 'title32');
  // Same fallback as useProfileLESInputs: unset + Guard Title 10 = on orders.
  const [onOrders, setOnOrders] = useState(storedReserveOnOrders ?? storedGuardDutyStatus === 'title10');
  const [retirementDate, setRetDate] = useState(storedRetDate ?? '');
  const [vaPercent, setVaPercent]    = useState(storedVaPct ?? 0);
  const [showRetDatePicker, setShowRetDatePicker] = useState(false);
  const [retiredFromReserve, setRetiredFromReserve] = useState(storedRetiredFromReserve ?? false);
  const [reservePoints, setReservePoints] = useState(storedReservePoints ?? 0);
  const [sbpEnabled, setSbpEnabledLocal] = useState(storedSbpEnabled ?? false);
  const [sbpCoveragePct, setSbpCoveragePctLocal] = useState(storedSbpCoveragePct ?? 1);

  const isCivilian = branch === 'other' || status === 'civilian';
  const isReserve  = status === 'reserve';
  const isRetired  = status === 'retired';
  // Only Army and Air Force have a federal National Guard (Army National
  // Guard, Air National Guard) — Navy/Marine Corps/Coast Guard have Reserve
  // components only, so the Guard-vs-Reserve question is only meaningful here.
  const hasGuardOption = branch === 'army' || branch === 'air_force';

  const [grade, setGrade]         = useState<PayGrade>(payGrade ?? 'E5');
  const [rankVariant, setRankVariant] = useState<RankVariant>(storedVariant ?? 'default');
  const [ln, setLn]               = useState(lastName ?? '');
  const [nn, setNn]               = useState(nickname ?? '');
  const [y, setY]                 = useState(yos);
  const [yManual, setYManual]     = useState(false);
  const [station, setStation]     = useState<Installation | null>(() => getInstallationById(storedDutyStationId) ?? getInstallationByZip(mhaZip));
  const [spouse, setSpouse]       = useState(hasSpouse);
  const [children, setChildren]   = useState(numChildren);
  const [housing, setHousing]     = useState<HousingStatus>(housingStatus ?? 'off_base');
  const [state, setState]         = useState(stateResidence ?? '');
  const [enlistDate, setEnlistDate] = useState(dateOfEnlist ?? '');
  const [rankDate, setRankDate]   = useState(dateOfRank ?? '');

  // Auto-calc YOS from enlistment date unless manually overridden. For a
  // retired member this must be frozen at their retirement date, not still
  // counting up to today — see yearsBetweenDates's doc comment.
  useEffect(() => {
    if (!enlistDate || yManual) return;
    if (isRetired) {
      const calc = yearsBetweenDates(enlistDate, retirementDate);
      if (calc !== null && calc >= 0 && calc <= 40) setY(calc);
      return;
    }
    const ms = Date.now() - new Date(enlistDate).getTime();
    const calc = Math.floor(ms / (365.25 * 864e5));
    if (calc >= 0 && calc <= 40) setY(calc);
  }, [enlistDate, retirementDate, isRetired]);
  const [gsGrade, setGsGrade]     = useState(storedGsGrade ?? 7);
  const [gsStep, setGsStep]       = useState(storedGsStep ?? 1);
  const [gsLocality, setGsLocality] = useState(storedGsLocality ?? 'RUS');
  const [alsoGsCivilian, setAlsoGsCivilianLocal] = useState(storedAlsoGsCivilian ?? false);
  const [familySeparated, setFamilySeparatedLocal] = useState(storedFamilySeparated ?? false);
  const [dependentsStation, setDependentsStation] = useState<Installation | null>(
    () => getInstallationByZip(storedDependentsMhaZip),
  );
  const [showStatePicker, setShowStatePicker]   = useState(false);
  const [showEnlistPicker, setShowEnlistPicker] = useState(false);
  const [showRankPicker, setShowRankPicker]     = useState(false);

  // Re-sync every local field from the store each time the modal opens.
  // Without this, fields only ever reflect what the store held at the moment
  // this component first mounted (ProfileScreen mounts it once and just toggles
  // `visible`), so data saved later — e.g. during onboarding — would never show.
  useEffect(() => {
    if (!visible) return;
    setBranch(storedBranch);
    setStatus(serviceStatus);
    setDrillsPerMonth(storedDrills ?? 4);
    setReserveComponentLocal(storedReserveComponent ?? 'reserve');
    setGuardDutyStatusLocal(storedGuardDutyStatus ?? 'title32');
    setOnOrders(storedReserveOnOrders ?? storedGuardDutyStatus === 'title10');
    setRetDate(storedRetDate ?? '');
    setVaPercent(storedVaPct ?? 0);
    setRetiredFromReserve(storedRetiredFromReserve ?? false);
    setReservePoints(storedReservePoints ?? 0);
    setSbpEnabledLocal(storedSbpEnabled ?? false);
    setSbpCoveragePctLocal(storedSbpCoveragePct ?? 1);
    setGrade(payGrade ?? 'E5');
    setRankVariant(storedVariant ?? 'default');
    setLn(lastName ?? '');
    setNn(nickname ?? '');
    setY(yos);
    setYManual(false);
    setStation(getInstallationById(storedDutyStationId) ?? getInstallationByZip(mhaZip));
    setSpouse(hasSpouse);
    setChildren(numChildren);
    setHousing(housingStatus ?? 'off_base');
    setState(stateResidence ?? '');
    setEnlistDate(dateOfEnlist ?? '');
    setRankDate(dateOfRank ?? '');
    setGsGrade(storedGsGrade ?? 7);
    setGsStep(storedGsStep ?? 1);
    setGsLocality(storedGsLocality ?? 'RUS');
    setAlsoGsCivilianLocal(storedAlsoGsCivilian ?? false);
    setFamilySeparatedLocal(storedFamilySeparated ?? false);
    setDependentsStation(getInstallationByZip(storedDependentsMhaZip));
  }, [visible]);

  // Reset variant to default when branch or grade changes and current variant no longer applies
  useEffect(() => {
    if (!branch) return;
    const options = getDualVariants(branch, grade);
    if (!options || !options.find((o) => o.variant === rankVariant)) {
      setRankVariant('default');
    }
  }, [branch, grade]);

  const save = () => {
    Keyboard.dismiss();
    // Everything is committed in one updateProfile() call (one store update,
    // one AsyncStorage write) rather than one setter per section.
    const reserveComp = hasGuardOption ? reserveComponent : undefined;
    const resolvedGuardStatus = reserveComp === 'guard' ? guardDutyStatus : undefined;
    updateProfile({
      ...(branch ? { branch } : {}),
      ...(status ? { serviceStatus: status } : {}),
      ...(isCivilian ? { gsGrade, gsStep, gsLocalityKey: gsLocality } : {}),
      ...(isReserve ? {
        drillsPerMonth,
        reserveOnOrders: onOrders,
        reserveComponent: reserveComp,
        guardDutyStatus: resolvedGuardStatus,
        guardDutyStatusUpdatedAt: resolvedGuardStatus ? new Date().toISOString() : undefined,
      } : {}),
      // A retiree can ALSO currently be a GS civilian — retired pay, VA
      // disability, and a GS paycheck stack as three independent income
      // sources for the same person (see lesCalc.ts). Only meaningful here;
      // the pure-civilian case already sets gsGrade/gsStep above.
      ...(isRetired ? { alsoGsCivilian, gsGrade, gsStep, gsLocalityKey: gsLocality } : {}),
      // VA disability rating applies regardless of service status — this used
      // to only save when isRetired, so a non-retired member's rating was
      // silently discarded on save even after the UI let them pick one.
      retirementDate: isRetired ? (retirementDate || undefined) : undefined,
      vaDisabilityPercent: vaPercent,
      retiredFromReserve: isRetired ? retiredFromReserve : false,
      reserveRetirementPoints: isRetired && retiredFromReserve && reservePoints > 0 ? reservePoints : undefined,
      // SBP is a retiree-only election — never persist it as "on" for someone
      // who isn't retired (e.g. if they were retired earlier, un-set it, then
      // switched status back before saving).
      sbpEnabled: isRetired ? sbpEnabled : false,
      sbpCoveragePct,
      // Family separation (unaccompanied OCONUS tour, sea duty, etc.) only
      // applies to someone actually drawing active/reserve BAH — a retiree
      // or civilian has no BAH/OHA/FSA to split between two locations.
      ...(!isRetired && !isCivilian ? { familySeparated, dependentsMhaZip: dependentsStation?.mhaZip ?? '' } : {}),
      payGrade: grade,
      lastName: ln,
      nickname: nn,
      yos: y,
      mhaZip: station?.mhaZip ?? mhaZip ?? '',
      installationName: station?.name ?? installName ?? '',
      dutyStationId: station?.id ?? storedDutyStationId ?? '',
      hasSpouse: spouse,
      numChildren: children,
      housingStatus: housing,
      stateResidence: state,
      dateOfEnlistment: enlistDate,
      dateOfRank: rankDate,
      rankVariant,
    });
    onClose();
  };

  const closeStatePicker = useCallback(() => setShowStatePicker(false), []);
  const stateInfo = US_STATES.find((s) => s.code === state);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <SafeAreaView style={{ flex: 1 }}>
          <View style={[editStyles.header, { borderColor: tc.borderColor }]}>
            <Pressable accessibilityRole="button" onPress={() => { Keyboard.dismiss(); onClose(); }}>
              <ThemedText style={[editStyles.cancel, { color: tc.textMuted }]}>CANCEL</ThemedText>
            </Pressable>
            <ThemedText style={[editStyles.title, { color: tc.textPrimary }]}>🪖 PERSONAL INFO</ThemedText>
            <Pressable accessibilityRole="button" onPress={save}><ThemedText style={[editStyles.save, { color: tc.tactical }]}>SAVE</ThemedText></Pressable>
          </View>

          <ScrollView
        style={{ flex: 1 }}
            contentContainerStyle={editStyles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets>

            {/* Service Status */}
            <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>SERVICE STATUS</ThemedText>
            <View style={editStyles.gsRow}>
              {STATUS_CHOICES.map((opt) => {
                const active = status === opt.value;
                return (
                  <Pressable accessibilityState={{ selected: active }} accessibilityRole="button"
                    key={opt.value}
                    onPress={() => setStatus(opt.value)}
                    style={[editStyles.statusChip, { borderColor: tc.borderColor, backgroundColor: tc.surface }, active && editStyles.statusChipActive]}>
                    <ThemedText style={editStyles.statusChipEmoji}>{opt.emoji}</ThemedText>
                    <ThemedText style={[editStyles.statusChipText, { color: tc.textHint }, active && { color: tc.accent }]}>
                      {opt.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            {/* Branch */}
            <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>SERVICE BRANCH</ThemedText>
            <BranchSelector selected={branch} onSelect={(b: MilitaryBranch) => setBranch(b)} />

            {/* Grade — military only */}
            {!isCivilian && (
              <>
                <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>PAY GRADE</ThemedText>
                <GradePicker selected={grade} onSelect={setGrade} />
              </>
            )}

            {/* GS Grade/Step — civilian only */}
            {isCivilian && (
              <>
              <GsPaySelector gsGrade={gsGrade} gsStep={gsStep} gsLocality={gsLocality} onGradeChange={setGsGrade} onStepChange={setGsStep} onLocalityChange={setGsLocality} />
              </>
            )}

            {/* Rank Variant Picker — shown only for dual-title grades */}
            {branch && (() => {
              const variants = getDualVariants(branch, grade);
              if (!variants) return null;
              return (
                <>
                  <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>TITLE / BILLET</ThemedText>
                  <View style={editStyles.variantRow}>
                    {variants.map((opt) => {
                      const active = rankVariant === opt.variant;
                      return (
                        <Pressable accessibilityState={{ selected: active }} accessibilityRole="button"
                          key={opt.variant}
                          onPress={() => setRankVariant(opt.variant)}
                          style={[editStyles.variantChip, { borderColor: tc.borderColor }, active && editStyles.variantChipActive]}>
                          <ThemedText style={[editStyles.variantAbbrev, { color: tc.textHint }, active && { color: tc.accent }]}>{opt.abbrev}</ThemedText>
                          <ThemedText style={[editStyles.variantName, { color: tc.textHint }, active && { color: tc.textPrimary }]}>{opt.fullName}</ThemedText>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              );
            })()}

            {/* Name */}
            <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>LAST NAME</ThemedText>
            <View style={[editStyles.inputWrap, { backgroundColor: inputBg, borderColor: tc.borderColor }]}>
              <TextInput value={ln} onChangeText={setLn} placeholder="SMITH" placeholderTextColor={placeholder}
                style={[editStyles.input, { color: tc.textPrimary }]} autoCapitalize="characters" returnKeyType="next" />
            </View>

            <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>NICKNAME (OPTIONAL)</ThemedText>
            <View style={[editStyles.inputWrap, { backgroundColor: inputBg, borderColor: tc.borderColor }]}>
              <TextInput value={nn} onChangeText={setNn} placeholder="Maverick" placeholderTextColor={placeholder}
                style={[editStyles.input, { color: tc.textPrimary }]} returnKeyType="done" />
            </View>

            {/* Dates */}
            <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>DATE OF ENLISTMENT / COMMISSION</ThemedText>
            <Pressable accessibilityRole="button"
              onPress={() => setShowEnlistPicker(true)}
              style={[editStyles.inputWrap, { backgroundColor: inputBg, borderColor: tc.borderColor, flexDirection: 'row', alignItems: 'center' }]}>
              <ThemedText style={[editStyles.input, { color: enlistDate ? tc.textPrimary : placeholder, flex: 1, paddingVertical: Spacing.two + 4 }]}>
                {enlistDate ? enlistDate : 'Tap to select date'}
              </ThemedText>
              <ThemedText style={{ fontSize: 18, paddingRight: 4 }}>📅</ThemedText>
            </Pressable>
            {!!enlistDate && !isRetired && yearsFromDate(enlistDate) !== null && (
              <ThemedText style={[editStyles.dateHint, { color: tc.tactical }]}>↳ {yearsFromDate(enlistDate)} years of service (auto-calculated)</ThemedText>
            )}
            {!!enlistDate && isRetired && yearsBetweenDates(enlistDate, retirementDate) !== null && (
              <ThemedText style={[editStyles.dateHint, { color: tc.tactical }]}>↳ {yearsBetweenDates(enlistDate, retirementDate)} years of service at retirement (auto-calculated)</ThemedText>
            )}

            <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>DATE OF CURRENT RANK</ThemedText>
            <Pressable accessibilityRole="button"
              onPress={() => setShowRankPicker(true)}
              style={[editStyles.inputWrap, { backgroundColor: inputBg, borderColor: tc.borderColor, flexDirection: 'row', alignItems: 'center' }]}>
              <ThemedText style={[editStyles.input, { color: rankDate ? tc.textPrimary : placeholder, flex: 1, paddingVertical: Spacing.two + 4 }]}>
                {rankDate ? rankDate : 'Tap to select date'}
              </ThemedText>
              <ThemedText style={{ fontSize: 18, paddingRight: 4 }}>📅</ThemedText>
            </Pressable>
            {!!rankDate && yearsFromDate(rankDate) !== null && (
              <ThemedText style={[editStyles.dateHint, { color: tc.tactical }]}>↳ {yearsFromDate(rankDate)} years in grade · Used for High-3 calculator</ThemedText>
            )}

            <NumberStepper
              label={
                isRetired
                  ? enlistDate && retirementDate
                    ? 'Years of Service at Retirement (auto-calculated — tap to override)'
                    : 'Years of Service at Retirement'
                  : enlistDate
                    ? 'Years of Service (auto-calculated — tap to override)'
                    : 'Years of Service'
              }
              value={y}
              min={0}
              max={40}
              onChange={(v) => { setY(v); setYManual(true); }}
              unit="yrs"
            />
            {isRetired && (
              <ThemedText style={[editStyles.fieldHint, { color: tc.textHint, marginTop: -Spacing.two }]}>
                Determines your retired pay: 50% of High-3 average base pay at 20 years, +2.5% for every year beyond that.
              </ThemedText>
            )}

            {/* Reserve/Guard — drills per month (drives drill pay) */}
            {isReserve && (
              <>
              <ReserveSection grade={grade} y={y} drillsPerMonth={drillsPerMonth} onDrillsChange={setDrillsPerMonth} hasGuardOption={hasGuardOption} reserveComponent={reserveComponent} onReserveComponentChange={setReserveComponentLocal} guardDutyStatus={guardDutyStatus} onGuardDutyStatusChange={setGuardDutyStatusLocal} storedGuardDutyStatusUpdatedAt={storedGuardDutyStatusUpdatedAt} onOrders={onOrders} onOnOrdersChange={setOnOrders} />
              </>
            )}

            {/* Retired — retirement date */}
            {isRetired && (
              <>
                <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>MONTH & YEAR YOU RETIRED</ThemedText>
                <Pressable accessibilityRole="button"
                  onPress={() => setShowRetDatePicker(true)}
                  style={[editStyles.inputWrap, { backgroundColor: inputBg, borderColor: tc.borderColor, flexDirection: 'row', alignItems: 'center' }]}>
                  <ThemedText style={[editStyles.input, { color: retirementDate ? tc.textPrimary : placeholder, flex: 1, paddingVertical: Spacing.two + 4 }]}>
                    {retirementDate ? retirementDate : 'Tap to select date'}
                  </ThemedText>
                  <ThemedText style={{ fontSize: 18, paddingRight: 4 }}>📅</ThemedText>
                </Pressable>
                <ReserveRetireeFields
                  retiredFromReserve={retiredFromReserve} onRetiredFromReserveChange={setRetiredFromReserve}
                  points={reservePoints} onPointsChange={setReservePoints} />
                <RetiredPayMathPreview grade={grade} yos={y} entryDate={enlistDate || undefined} retirementDate={retirementDate || undefined}
                  reservePoints={retiredFromReserve ? reservePoints : undefined} />
              </>
            )}

            {/* VA Disability Rating — available regardless of service status.
                A member doesn't need to be retired to have a service-connected
                VA rating (medically separated before 20 years, still serving
                with a rating from a prior injury, etc). This used to be nested
                under isRetired, so anyone else had no way to enter one at all
                and the Home screen's VA card silently never showed for them,
                even though they may be owed real, separate compensation. */}
            <VaRatingHelper vaPercent={vaPercent} onChange={setVaPercent} spouse={spouse} childCount={children} yos={y} isRetired={isRetired}
              retiredMonthly={isRetired ? retiredPayMonthly(grade, y, enlistDate || undefined, retirementDate || undefined, retiredFromReserve ? reservePoints : undefined) : undefined} />

            {/* Retired-only settings continue below */}
            {isRetired && (
              <>
              <RetiredPaySection retiredMonthly={retiredPayMonthly(grade, y, enlistDate || undefined, retirementDate || undefined, retiredFromReserve ? reservePoints : undefined)} alsoGsCivilian={alsoGsCivilian} onAlsoGsCivilianChange={setAlsoGsCivilianLocal} gsGrade={gsGrade} gsStep={gsStep} gsLocality={gsLocality} setGsGrade={setGsGrade} setGsStep={setGsStep} setGsLocality={setGsLocality} sbpEnabled={sbpEnabled} onSbpEnabledChange={setSbpEnabledLocal} sbpCoveragePct={sbpCoveragePct} onSbpCoveragePctChange={setSbpCoveragePctLocal} />
              </>
            )}

            {/* Duty Station */}
            <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>DUTY STATION</ThemedText>
            <StationPicker label="Duty Station" selected={station} onSelect={setStation} />

            {/* State */}
            <ThemedText style={[editStyles.fieldLabel, { color: tc.textHint }]}>STATE OF RESIDENCE</ThemedText>
            <Pressable accessibilityRole="button" onPress={() => setShowStatePicker(true)} style={[editStyles.inputWrap, { backgroundColor: inputBg, borderColor: tc.borderColor, flexDirection: 'row', alignItems: 'center' }]}>
              <ThemedText style={[editStyles.input, { color: state ? tc.textPrimary : placeholder, flex: 1, paddingVertical: Spacing.two + 4 }]}>
                {stateInfo ? `${stateInfo.name} (${stateInfo.code})` : 'Tap to select state'}
              </ThemedText>
              <ThemedText style={{ color: tc.accent, fontSize: 18, paddingRight: 4 }}>›</ThemedText>
            </Pressable>
            {stateInfo && (
              <ThemedText style={[editStyles.dateHint, { color: tc.tactical }]}>
                {stateTaxBadge(stateInfo.code, isRetired, isCivilian)
                  ? `✓ ${NO_TAX_NOTE(stateInfo.code) ?? (isRetired ? 'Military retirement pay exempt' : stateInfo.note ?? 'Military pay exempt')}`
                  : `~${((isCivilian ? getCivilianStateTaxRate(stateInfo.code) : isRetired ? getRetirementStateTaxRate(stateInfo.code) : stateInfo.effectiveRate) * 100).toFixed(1)}% est. effective rate`}
              </ThemedText>
            )}

            {/* Family */}
            <View style={editStyles.toggleRow}>
              <ThemedText style={[editStyles.toggleLabel, { color: tc.textPrimary }]}>Spouse / Dependent</ThemedText>
              <Switch value={spouse} onValueChange={setSpouse} trackColor={{ true: Brand.accent }} thumbColor="#FFF" />
            </View>
            <NumberStepper label="Dependent Children" value={children} min={0} max={8} onChange={setChildren} />

            {/* Housing status */}
            <HousingSection housing={housing} onChange={setHousing} />

            {/* Family Separation — unaccompanied OCONUS tour, sea duty, etc.
                Doesn't apply to a retiree or pure civilian (no BAH/OHA/FSA to
                split), and there's no one to be separated FROM without a
                dependent — a spouse OR a child qualifies (FSA isn't
                spouse-exclusive; a single parent with legal custody of a
                child qualifies the same as a married member). This used to
                require `spouse` specifically, silently hiding this whole
                section — and the real FSA/dependents-BAH entitlement it
                represents — from single military parents. */}
            {!isRetired && !isCivilian && (spouse || children > 0) && (
              <>
              <FamilySeparationSection familySeparated={familySeparated} onFamilySeparatedChange={setFamilySeparatedLocal} dependentsStation={dependentsStation} onDependentsStationChange={setDependentsStation} />
              </>
            )}

          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>

      <StatePickerModal
        visible={showStatePicker}
        selected={state}
        onSelect={setState}
        onClose={closeStatePicker}
        retired={isRetired}
        civilian={isCivilian}
      />
      <DatePickerModal
        visible={showEnlistPicker}
        value={enlistDate}
        title="Date of Enlistment / Commission"
        notInFuture
        onConfirm={(d) => { setEnlistDate(d); setShowEnlistPicker(false); }}
        onCancel={() => setShowEnlistPicker(false)}
      />
      <DatePickerModal
        visible={showRankPicker}
        value={rankDate}
        title="Date of Current Rank"
        notInFuture
        onConfirm={(d) => { setRankDate(d); setShowRankPicker(false); }}
        onCancel={() => setShowRankPicker(false)}
      />
      <DatePickerModal
        visible={showRetDatePicker}
        value={retirementDate}
        title="Month & Year You Retired"
        onConfirm={(d) => { setRetDate(d); setShowRetDatePicker(false); }}
        onCancel={() => setShowRetDatePicker(false)}
      />
    </Modal>
  );
}



// ── Main Screen ────────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const router = useRouter();
  const tc = useThemeColors();

  const branch         = useUserStore((s) => s.branch);
  const payGrade       = useUserStore((s) => s.payGrade);
  const rankVariant    = useUserStore((s) => s.rankVariant);
  const lastName       = useUserStore((s) => s.lastName);
  const nickname       = useUserStore((s) => s.nickname);
  const greetingStyle  = useUserStore((s) => s.greetingStyle);
  const setGreetingStyle = useUserStore((s) => s.setGreetingStyle);
  const yos            = useUserStore((s) => s.yos);
  const mhaZip         = useUserStore((s) => s.mhaZip);
  const installName    = useUserStore((s) => s.installationName);
  const hasSpouse      = useUserStore((s) => s.hasSpouse);
  const numChildren    = useUserStore((s) => s.numChildren);
  const tspContribPct  = useUserStore((s) => s.tspContribPct);
  const rothTspPct     = useUserStore((s) => s.rothTspPct);
  const hasDentalFamily = useUserStore((s) => s.hasDentalFamily);
  const sglOptOut      = useUserStore((s) => s.sglOptOut);
  const stateResidence = useUserStore((s) => s.stateResidence);
  const notificationsEnabled = useUserStore((s) => s.notificationsEnabled);
  const notificationHour  = useUserStore((s) => s.notificationHour);
  const notificationMinute = useUserStore((s) => s.notificationMinute);
  const specialPays    = useUserStore((s) => s.specialPays);
  const lesOverrides   = useUserStore((s) => s.lesOverrides);
  const dateOfEnlist   = useUserStore((s) => s.dateOfEnlistment);
  const setNotifications = useUserStore((s) => s.setNotifications);
  const setNotificationTime = useUserStore((s) => s.setNotificationTime);

  const [showEditPersonal, setShowEditPersonal] = useState(false);
  const [showEditPay, setShowEditPay]           = useState(false);
  const [showAddKid, setShowAddKid]             = useState(false);
  const [showTimePicker, setShowTimePicker]     = useState(false);

  const savedTipIds = useTipsStore((s) => s.savedTipIds);
  // Was previously a bare setState({ savedTipIds: [] }) that only cleared
  // in-memory state, never AsyncStorage — cleared tips silently came back
  // on next app launch. tips.store's own resetAll() now clears both.
  const clearSaved  = () => useTipsStore.getState().resetAll();

  const kids        = useKidsStore((s) => s.kids);
  const addKid      = useKidsStore((s) => s.addKid);
  const removeKid   = useKidsStore((s) => s.removeKid);
  const approveCompletion = useKidsStore((s) => s.approveCompletion);
  const rejectCompletion  = useKidsStore((s) => s.rejectCompletion);

  useEffect(() => { useKidsStore.getState().hydrate(); }, []);

  const rankAbbrev    = getRankAbbrev(branch, payGrade, rankVariant);
  const displayName   = nickname || lastName?.toUpperCase() || 'UNNAMED';
  const totalSpecialPay = specialPays.reduce((s, p) => s + p.monthlyAmount, 0);
  // For a retired member this must NOT keep climbing every year they stay
  // retired — same reasoning as yearsBetweenDates above (used by the Personal
  // Info edit modal). `yos` is already frozen at retirement date and is what
  // actually drives the retired-pay calculation everywhere else in the app,
  // so fall back to it here instead of a continuously-recomputed enlistment
  // age that would silently disagree with the stat driving their own pay.
  // The stat shown here is the SAME years-of-service value every pay screen uses (`yos`). It used to be
  // recomputed from the enlistment date for active members, so Profile could say 5 while Home paid at 6.

  // All pending completions across all kids
  const allPending: Array<{ kid: KidProfile; completion: PendingCompletion }> = kids.flatMap((kid) =>
    (kid.pendingCompletions ?? []).map((c) => ({ kid, completion: c })),
  );

  const handleNotificationToggle = async (value: boolean) => {
    if (value) {
      const granted = await requestNotificationPermissions();
      if (!granted) { Alert.alert('Permission Required', 'Enable notifications in device settings.'); return; }
      setNotifications(true);
      scheduleWeeklyTip(notificationHour, notificationMinute);
      schedulePayDayReminders(payReminderKind(useUserStore.getState().serviceStatus, useUserStore.getState().reserveOnOrders, useUserStore.getState().isDeployed));
    } else {
      setNotifications(false);
      cancelWeeklyTip();
      cancelPayDayReminders();
    }
  };

  // Re-schedules immediately if notifications are currently on, so the new
  // time takes effect right away rather than waiting for the next
  // toggle-off/toggle-on (scheduleWeeklyTip cancels and re-registers the
  // existing scheduled notification under the hood).
  const handleTimeChange = (hour: number, minute: number) => {
    setNotificationTime(hour, minute);
    setShowTimePicker(false);
    if (notificationsEnabled) scheduleWeeklyTip(hour, minute);
  };

  const handleResetApp = () => {
    Alert.alert('Reset All App Data', 'This will permanently delete your profile, budget, goals, and all saved data, on this device and in your cloud backup.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', style: 'destructive', onPress: () => {
        Alert.alert('Final Confirmation', 'Are you absolutely sure? All data will be erased.', [
          { text: 'Go Back', style: 'cancel' },
          { text: 'Erase All Data', style: 'destructive', onPress: async () => {
            try {
              await resetAllData();
            } catch {
              Alert.alert('Reset Failed', 'Could not finish clearing your cloud backup. The data on this phone was not touched. Check your connection and try again.');
              return;
            }
            router.replace('/');
          }},
        ]);
      }},
    ]);
  };

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: BottomTabInset + Spacing.five }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag">
        <SafeAreaView>
          {router.canGoBack() && (
            <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
              <ThemedText style={[styles.backText, { color: tc.tactical }]}>‹ Back</ThemedText>
            </Pressable>
          )}
          <ThemedText type="label" style={[styles.eyebrow, { color: tc.tactical }]}>{'// PERSONNEL FILE'}</ThemedText>
          <ThemedText style={[styles.heading, { color: tc.textPrimary }]}>PROFILE</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.headingSub}>
            Your service record, pay setup, and app preferences.
          </ThemedText>
        </SafeAreaView>

        {/* ── Identity Card ─────────────────────────────────────────── */}
        <TacticalCard accentColor={Brand.accent} style={styles.identityCard}>
          <View style={styles.identityTop}>
            <View style={styles.identityLeft}>
              <ThemedText type="label" style={[styles.identityRank, { color: tc.accent }]}>{rankAbbrev || '—'}</ThemedText>
              <ThemedText style={[styles.identityName, { color: tc.textPrimary }]}>{displayName}</ThemedText>
              <ThemedText type="label" style={[styles.identityBranch, { color: tc.textMuted }]}>
                {branch ? BRANCH_LABELS[branch].toUpperCase() : 'BRANCH NOT SET'}
              </ThemedText>
            </View>
          </View>
          <View style={[styles.identityStats, { backgroundColor: tc.surfaceInner }]}>
            <View style={styles.identityStat}>
              <ThemedText style={[styles.identityStatVal, { color: tc.textPrimary, fontFamily: Fonts.data }]}>
                {yos}
              </ThemedText>
              <ThemedText type="label" style={[styles.identityStatLabel, { color: tc.textSecondary }]}>YRS SVC</ThemedText>
            </View>
            <View style={[styles.identityDivider, { backgroundColor: tc.borderColor }]} />
            <View style={styles.identityStat}>
              <ThemedText style={[styles.identityStatVal, { color: tc.textPrimary, fontFamily: Fonts.data }]}>{tspContribPct + rothTspPct}%</ThemedText>
              <ThemedText type="label" style={[styles.identityStatLabel, { color: tc.textSecondary }]}>TSP TOTAL</ThemedText>
            </View>
            <View style={[styles.identityDivider, { backgroundColor: tc.borderColor }]} />
            <View style={styles.identityStat}>
              <ThemedText style={[styles.identityStatVal, { color: tc.textPrimary, fontFamily: Fonts.data }]}>{hasSpouse ? 'W/D' : 'S'}</ThemedText>
              <ThemedText type="label" style={[styles.identityStatLabel, { color: tc.textSecondary }]}>MARITAL</ThemedText>
            </View>
            <View style={[styles.identityDivider, { backgroundColor: tc.borderColor }]} />
            <View style={styles.identityStat}>
              <ThemedText style={[styles.identityStatVal, { color: tc.textPrimary, fontFamily: Fonts.data }]}>{numChildren}</ThemedText>
              <ThemedText type="label" style={[styles.identityStatLabel, { color: tc.textSecondary }]}>DEPS</ThemedText>
            </View>
          </View>
        </TacticalCard>

        {/* ── Two Edit Tiles ─────────────────────────────────────────── */}
        <SectionLabel text="EDIT YOUR INFO" />
        <View style={styles.tilesRow}>
          {/* PERSONAL tile */}
          <Pressable accessibilityRole="button"
            onPress={() => setShowEditPersonal(true)}
            style={({ pressed }) => [styles.editTile, { borderColor: Brand.accent + '60', backgroundColor: Brand.accent + '08' }, pressed && { opacity: 0.7 }]}>
            <ThemedText style={styles.tileIcon}>🪖</ThemedText>
            <ThemedText style={[styles.tileTitle, { color: tc.accent }]}>PERSONAL</ThemedText>
            <View style={styles.tileSummary}>
              {payGrade && <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>{payGrade} · {lastName?.toUpperCase() || 'NAME NOT SET'}</ThemedText>}
              {installName ? <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]} numberOfLines={1}>{installName}</ThemedText> : mhaZip ? <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>ZIP {mhaZip}</ThemedText> : null}
              {stateResidence && <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>Residence: {stateResidence}</ThemedText>}
              {!!dateOfEnlist && <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>Enl: {dateOfEnlist}</ThemedText>}
            </View>
            <View style={[styles.tileEditBtn, { borderTopColor: tc.borderColor }]}>
              <ThemedText style={[styles.tileEditBtnText, { color: tc.accent }]}>EDIT PERSONAL ›</ThemedText>
            </View>
          </Pressable>

          {/* PAY tile */}
          <Pressable accessibilityRole="button"
            onPress={() => setShowEditPay(true)}
            style={({ pressed }) => [styles.editTile, { borderColor: Brand.tactical + '60', backgroundColor: Brand.tactical + '08' }, pressed && { opacity: 0.7 }]}>
            <ThemedText style={styles.tileIcon}>💰</ThemedText>
            <ThemedText style={[styles.tileTitle, { color: tc.tactical }]}>PAY</ThemedText>
            <View style={styles.tileSummary}>
              {tspContribPct > 0 && <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>Trad TSP {tspContribPct}%</ThemedText>}
              {rothTspPct > 0 && <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>Roth TSP {rothTspPct}%</ThemedText>}
              {tspContribPct === 0 && rothTspPct === 0 && <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>TSP 0% (set in edit)</ThemedText>}
              {totalSpecialPay > 0 && <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>+${totalSpecialPay}/mo special</ThemedText>}
              {lesOverrides.basePayOverride ? <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>Base: ${lesOverrides.basePayOverride}/mo</ThemedText> : null}
              {(hasDentalFamily || sglOptOut) && (
                <ThemedText style={[styles.tileSummaryLine, { color: tc.textSecondary }]}>
                  {[hasDentalFamily && 'Dental', sglOptOut && 'SGLI opt-out'].filter(Boolean).join(' · ')}
                </ThemedText>
              )}
            </View>
            <View style={[styles.tileEditBtn, { borderTopColor: tc.borderColor }]}>
              <ThemedText style={[styles.tileEditBtnText, { color: tc.tactical }]}>EDIT PAY ›</ThemedText>
            </View>
          </Pressable>
        </View>

        {/* ── Greeting Style ─────────────────────────────────────────── */}
        <SectionLabel text="HOME SCREEN GREETING" accentColor={Brand.primary} />
        <TacticalCard accentColor={Brand.primary} style={styles.sectionCard}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>How should we greet you on the home screen?</ThemedText>
          <View style={{ flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two }}>
            {(['nickname', 'rank'] as const).map((style) => {
              const label = style === 'nickname'
                ? `${nickname || 'Maverick'}`
                : `${rankAbbrev || 'SGT'} ${lastName?.toUpperCase() || 'SMITH'}`;
              const active = (greetingStyle ?? 'nickname') === style;
              return (
                <Pressable accessibilityState={{ selected: active }} accessibilityRole="button" key={style} onPress={() => setGreetingStyle(style)}
                  style={[styles.greetingBtn, { borderColor: tc.borderColor }, active && { borderColor: Brand.accent, backgroundColor: Brand.accent + '15' }]}>
                  <ThemedText style={[styles.greetingBtnLabel, { color: tc.textHint }, active && { color: tc.accent }]}>
                    {style === 'nickname' ? '😎 NICKNAME' : '🪖 RANK'}
                  </ThemedText>
                  <ThemedText style={[styles.greetingBtnValue, { color: tc.textPrimary }, active && { color: tc.accent }]} numberOfLines={1}>{label}</ThemedText>
                </Pressable>
              );
            })}
          </View>
        </TacticalCard>

        {/* ── Commander's Inbox ──────────────────────────────────────── */}
        {allPending.length > 0 && (
          <>
            <SectionLabel text={`COMMANDER'S INBOX — ${allPending.length} PENDING`} accentColor="#FFB300" />
            <TacticalCard accentColor="#FFB300" style={[styles.sectionCard, { borderColor: '#FFB30040' }]}>
              <ThemedText type="smallBold" style={{ color: '#FFB300', fontSize: 11, marginBottom: Spacing.one }}>
                ⏳ MISSIONS AWAITING YOUR APPROVAL
              </ThemedText>
              {allPending.map(({ kid, completion }) => (
                <View key={completion.id} style={styles.pendingRow}>
                  <View style={styles.pendingLeft}>
                    <ThemedText style={styles.pendingKid}>{kid.nickname.toUpperCase()}</ThemedText>
                    <ThemedText style={[styles.pendingChore, { color: tc.textPrimary }]}>{completion.choreName}</ThemedText>
                    <ThemedText style={[styles.pendingDate, { color: tc.textSecondary }]}>{completion.submittedDate} · +${completion.choreValue.toFixed(2)}</ThemedText>
                  </View>
                  <View style={styles.pendingActions}>
                    <Pressable accessibilityRole="button"
                      onPress={() => approveCompletion(kid.id, completion.id)}
                      style={[styles.pendingBtn, styles.pendingBtnApprove]}>
                      <ThemedText style={styles.pendingBtnApproveText}>✓ APPROVE</ThemedText>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel="Reject mission"
                      onPress={() => {
                        Alert.alert('Reject Mission', `Reject "${completion.choreName}" for ${kid.nickname}?`, [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Reject', style: 'destructive', onPress: () => rejectCompletion(kid.id, completion.id) },
                        ]);
                      }}
                      style={[styles.pendingBtn, styles.pendingBtnReject]}>
                      <ThemedText style={styles.pendingBtnRejectText}>✕</ThemedText>
                    </Pressable>
                  </View>
                </View>
              ))}
            </TacticalCard>
          </>
        )}

        {/* ── Cadet Profiles ─────────────────────────────────────────── */}
        <SectionLabel text="CADET PROFILES" accentColor={Brand.tactical} />
        <TacticalCard accentColor={Brand.tactical} style={styles.sectionCard}>
          {kids.length === 0 && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>No cadet profiles. Add a child to give them their own goals and chores app.</ThemedText>
          )}
          {kids.map((kid: KidProfile, index: number) => {
            const pendingCount = (kid.pendingCompletions ?? []).length;
            return (
              <React.Fragment key={kid.id}>
                {index > 0 && <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />}
                <Pressable accessibilityRole="button"
                  onPress={() => router.push(`/kids/${kid.id}` as any)}
                  style={({ pressed }) => [styles.kidRow, pressed && { opacity: 0.7 }]}>
                  <ThemedText style={styles.kidEmoji}>{kid.gender === 'boy' ? '🚀' : '🌸'}</ThemedText>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.one }}>
                      <ThemedText style={[styles.kidName, { color: tc.textPrimary }]}>{kid.nickname.toUpperCase()}</ThemedText>
                      {pendingCount > 0 && (
                        <View style={styles.kidBadge}>
                          <ThemedText style={styles.kidBadgeText}>{pendingCount}</ThemedText>
                        </View>
                      )}
                    </View>
                    <ThemedText type="small" themeColor="textMuted" style={styles.kidMeta}>
                      {kid.goals.length} goal{kid.goals.length !== 1 ? 's' : ''} · {kid.chores.length} mission{kid.chores.length !== 1 ? 's' : ''}
                      {pendingCount > 0 ? ` · ${pendingCount} awaiting approval` : ''}
                    </ThemedText>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Remove cadet"
                    onPress={() => Alert.alert('Remove Cadet', `Remove ${kid.nickname}'s profile?`, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => removeKid(kid.id) },
                    ])}
                    style={styles.removeKidBtn}
                    hitSlop={8}>
                    <ThemedText style={styles.removeKidBtnText}>✕</ThemedText>
                  </Pressable>
                  <ThemedText style={[styles.kidChevron, { color: tc.textHint }]}>›</ThemedText>
                </Pressable>
              </React.Fragment>
            );
          })}
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <Pressable accessibilityRole="button" onPress={() => setShowAddKid(true)} style={styles.addRowBtn}>
            <ThemedText type="label" style={[styles.addRowBtnText, { color: tc.tactical }]}>+ ENROLL NEW CADET</ThemedText>
          </Pressable>
        </TacticalCard>

        {/* ── Preferences ────────────────────────────────────────────── */}
        <SectionLabel text="PREFERENCES" accentColor={Brand.primary} />
        <TacticalCard accentColor={Brand.primary} style={styles.sectionCard}>
          <View style={styles.prefRow}>
            <Pressable accessibilityRole="button"
              disabled={!notificationsEnabled}
              onPress={() => setShowTimePicker(true)}
              style={{ flex: 1, gap: 2 }}>
              <ThemedText style={[styles.prefLabel, { color: tc.textPrimary }]}>Weekly Tip Reminder</ThemedText>
              <ThemedText type="small" themeColor="textHint" style={styles.prefValue}>
                {notificationsEnabled ? `Mondays at ${formatTime(notificationHour, notificationMinute)} — tap to change` : 'Off'}
              </ThemedText>
            </Pressable>
            <Switch value={notificationsEnabled} onValueChange={handleNotificationToggle} trackColor={{ true: Brand.accent }} thumbColor="#FFF" />
          </View>
        </TacticalCard>

        <TimePickerModal
          visible={showTimePicker}
          selectedHour={notificationHour}
          selectedMinute={notificationMinute}
          onSelect={handleTimeChange}
          onClose={() => setShowTimePicker(false)}
        />

        {/* ── Stats ──────────────────────────────────────────────────── */}
        <SectionLabel text="INTEL STATS" accentColor={Brand.accent} />
        <ThemedText type="small" themeColor="textSecondary" style={styles.intelStatsCaption}>
          Your Home screen tip rotates weekly — 58 tips means about a year before any repeat. Tap below to browse the full library, filter by topic, or read your saved tips.
        </ThemedText>
        <Pressable accessibilityRole="button" onPress={() => router.push('/tip-library' as any)} style={({ pressed }) => pressed && { opacity: 0.8 }}>
          <View style={styles.statsRow}>
            {[
              { val: savedTipIds.length, label: 'SAVED' },
              { val: TIPS.length, label: 'TOTAL TIPS' },
              { val: 6, label: 'CATEGORIES' },
            ].map((s) => (
              <TacticalCard key={s.label} accentColor={Brand.accent} style={styles.statCard}>
                <ThemedText style={[styles.statVal, { color: tc.accent }, { fontFamily: Fonts.data }]}>{s.val}</ThemedText>
                <ThemedText type="label" style={[styles.statLabel, { color: tc.textSecondary }]}>{s.label}</ThemedText>
              </TacticalCard>
            ))}
          </View>
          <ThemedText style={[styles.intelViewAll, { color: tc.accent }]}>VIEW TIP LIBRARY ›</ThemedText>
        </Pressable>

        {/* ── About ──────────────────────────────────────────────────── */}
        <SectionLabel text="ABOUT" />
        <TacticalCard accentColor={tc.borderColor} style={styles.sectionCard}>
          <View style={styles.aboutRow}>
            <ThemedText type="label" style={[styles.aboutLabel, { color: tc.textHint }]}>VERSION</ThemedText>
            <ThemedText style={[styles.aboutVal, { color: tc.textPrimary, fontFamily: Fonts.data }]}>{APP_VERSION}</ThemedText>
          </View>
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <Pressable accessibilityRole="button" onPress={() => router.push('/legal' as any)} style={styles.aboutLinkRow}>
            <ThemedText type="label" style={[styles.aboutLinkText, { color: tc.tactical }]}>PRIVACY POLICY & TERMS</ThemedText>
            <ThemedText style={[styles.aboutChevron, { color: tc.tactical }]}>›</ThemedText>
          </Pressable>
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <Pressable accessibilityRole="button" onPress={() => Alert.alert('Clear Saved Tips', 'Remove all saved tips?', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: clearSaved }])} style={styles.dangerRow}>
            <ThemedText type="label" style={styles.dangerText}>CLEAR SAVED TIPS</ThemedText>
          </Pressable>
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <Pressable accessibilityRole="button" onPress={handleResetApp} style={styles.dangerRow}>
            <ThemedText type="label" style={styles.dangerText}>RESET ALL APP DATA</ThemedText>
          </Pressable>
        </TacticalCard>

        <ThemedText type="small" themeColor="textMuted" style={styles.disclaimer}>
          MilBudgetBuddy provides financial education for military families. Not a licensed financial advisor. Consult a CFP for major decisions. Pay estimates are approximations — verify at mypay.dfas.mil.
        </ThemedText>
      </ScrollView>

      <EditPersonalModal visible={showEditPersonal} onClose={() => setShowEditPersonal(false)} />
      <EditPayModal visible={showEditPay} onClose={() => setShowEditPay(false)} />
      <AddKidModal visible={showAddKid} onClose={() => setShowAddKid(false)} onAdd={addKid} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: Spacing.three, gap: Spacing.four },
  backBtn: { alignSelf: 'flex-start', paddingVertical: Spacing.one, marginTop: Spacing.two },
  backText: { fontSize: 15, fontWeight: '600' },
  eyebrow: { fontSize: 11, marginTop: Spacing.three, letterSpacing: 1 },
  heading: { fontSize: 28, fontWeight: '900', letterSpacing: 1, marginTop: 6, marginBottom: 4 },
  headingSub: { lineHeight: 19, marginBottom: Spacing.one },

  sectionLabelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  sectionDot: { width: 7, height: 7, borderRadius: 4 },
  sectionLine: { flex: 1, height: StyleSheet.hairlineWidth },
  sectionLabel: { fontSize: 12, letterSpacing: 0.8 },

  identityCard: { gap: Spacing.three },
  identityTop: { flexDirection: 'row', alignItems: 'center' },
  identityLeft: { flex: 1, gap: 4 },
  identityRank: { fontSize: 11, letterSpacing: 0.5 },
  identityName: { fontSize: 24, fontWeight: '900', letterSpacing: 0.5 },
  identityBranch: { fontSize: 11, letterSpacing: 0.3 },
  identityStats: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, paddingVertical: Spacing.two },
  identityStat: { flex: 1, alignItems: 'center', gap: 4 },
  identityStatVal: { fontSize: 17, fontWeight: '800' },
  identityStatLabel: { fontSize: 10, letterSpacing: 0.3, textAlign: 'center' },
  identityDivider: { width: 1, height: 34 },

  // Two edit tiles
  tilesRow: { flexDirection: 'row', gap: Spacing.two },
  editTile: {
    flex: 1, borderWidth: 1.5, borderRadius: 14,
    padding: Spacing.three, gap: Spacing.two,
  },
  tileIcon: { fontSize: 26, lineHeight: 32 },
  tileTitle: { fontSize: 14, fontWeight: '900', letterSpacing: 1.2 },
  tileSummary: { flex: 1, gap: 4, minHeight: 58 },
  tileSummaryLine: { fontSize: 12, lineHeight: 16 },
  tileEditBtn: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.one + 2, marginTop: Spacing.one,
  },
  tileEditBtnText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },

  greetingBtn: { flex: 1, borderWidth: 1, borderRadius: 8, padding: Spacing.two + 2, gap: 5, alignItems: 'center' },
  greetingBtnLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  greetingBtnValue: { fontSize: 13, fontWeight: '700', textAlign: 'center' },

  sectionCard: { gap: Spacing.two },
  divider: { height: StyleSheet.hairlineWidth },
  emptyText: { fontSize: 13, lineHeight: 19, textAlign: 'center', paddingVertical: Spacing.two },

  // Pending approval inbox
  pendingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,179,0,0.15)' },
  pendingLeft: { flex: 1, gap: 3 },
  pendingKid: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5, color: '#FFB300' },
  pendingChore: { fontSize: 14, fontWeight: '700' },
  pendingDate: { fontSize: 11 },
  pendingActions: { flexDirection: 'row', gap: Spacing.one },
  pendingBtn: { borderRadius: 8, paddingHorizontal: Spacing.two, paddingVertical: Spacing.one + 2 },
  pendingBtnApprove: { backgroundColor: '#00B27A20', borderWidth: 1, borderColor: '#00B27A60' },
  pendingBtnApproveText: { fontSize: 12, fontWeight: '900', color: '#00B27A', letterSpacing: 0.3 },
  pendingBtnReject: { backgroundColor: Brand.classified + '15', borderWidth: 1, borderColor: Brand.classified + '50', width: 32, alignItems: 'center' },
  pendingBtnRejectText: { fontSize: 13, fontWeight: '900', color: Brand.classified },

  kidRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  kidEmoji: { fontSize: 24, width: 36, lineHeight: 32, textAlign: 'center' },
  kidName: { fontSize: 14, fontWeight: '800', letterSpacing: 0.3 },
  kidMeta: { fontSize: 11 },
  kidChevron: { fontSize: 20 },
  kidBadge: { backgroundColor: '#FFB300', borderRadius: 8, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  kidBadgeText: { fontSize: 10, fontWeight: '900', color: '#04080F' },
  // A fixed 24x24 circle couldn't grow with the "✕" inside it at larger
  // Settings > Text Size scales. minWidth/minHeight + padding keeps the
  // circle shape at the default size but lets it grow instead of clipping.
  removeKidBtn: { minWidth: 24, minHeight: 24, borderRadius: 12, paddingHorizontal: 3, paddingVertical: 3, backgroundColor: Brand.classified + '15', alignItems: 'center', justifyContent: 'center' },
  removeKidBtnText: { fontSize: 10, lineHeight: 13, color: Brand.classified, fontWeight: '700' },

  prefRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  prefLabel: { fontSize: 15, fontWeight: '600' },
  prefValue: { fontSize: 12 },

  intelStatsCaption: { lineHeight: 19 },
  statsRow: { flexDirection: 'row', gap: Spacing.two },
  statCard: { flex: 1, alignItems: 'center', gap: 5 },
  statVal: { fontSize: 24, fontWeight: '800' },
  statLabel: { fontSize: 11 },
  intelViewAll: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5, textAlign: 'center', marginTop: Spacing.two },

  addRowBtn: { paddingVertical: Spacing.two, alignItems: 'center' },
  addRowBtnText: { fontSize: 11 },

  aboutRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  aboutLabel: { fontSize: 11 },
  aboutVal: { fontSize: 14 },
  dangerRow: { paddingVertical: Spacing.two, alignItems: 'center' },
  dangerText: { color: Brand.classified, fontSize: 11 },
  aboutLinkRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.two, paddingHorizontal: Spacing.one },
  aboutLinkText: { flex: 1, fontSize: 11 },
  aboutChevron: { fontSize: 16, lineHeight: 22 },

  disclaimer: { textAlign: 'center', lineHeight: 16, paddingHorizontal: Spacing.two, paddingVertical: Spacing.two },
});
