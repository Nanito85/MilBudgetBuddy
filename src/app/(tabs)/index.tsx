import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useDebtStore } from '@/store/debt.store';
import { useSavingsGoalsStore } from '@/store/savings-goals.store';
import { BRANCH_LABELS, getRankAbbrev } from '@/types/user.types';
import { TutorialModal } from '@/components/TutorialModal';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontOverride } from '@/components/font-override';
import { useHomeFont } from '@/features/home/hooks/useHomeFont';
import { BottomTabInset, Brand, Spacing } from '@/constants/theme';
import { BudgetCard } from '@/features/home/components/BudgetCard';
import { DashboardHeader } from '@/features/home/components/DashboardHeader';
import { PayDayCountdown } from '@/features/home/components/PayDayCountdown';
import { PaySummaryCard } from '@/features/home/components/PaySummaryCard';
import { QuickActionsGrid } from '@/features/home/components/QuickActionsGrid';
import { useProfileLES } from '@/features/home/hooks/useProfileLES';
import { fmtPay } from '@/features/home/utils/lesCalc';
import { monthlyCompensation } from '@/features/va/utils/vaDisabilityCalc';
import { TipCard } from '@/features/daily-tip/components/TipCard';
import { useWeeklyTip } from '@/features/daily-tip/hooks/useWeeklyTip';
import { useBudgetStore } from '@/store/budget.store';
import { useNetWorthStore } from '@/store/networth.store';
import { calcPayoff, fmtDate as fmtPayoffDate, fmtMonths } from '@/features/debt/utils/debtCalc';
import { useUserStore } from '@/store/user.store';
import { useThemeColors } from '@/hooks/use-theme';

// ── Section header ────────────────────────────────────────────────────────────

function SectionHeader({
  label,
  accentColor,
  route,
  routeLabel,
}: {
  label: string;
  accentColor: string;
  route?: string;
  routeLabel?: string;
}) {
  const router = useRouter();
  const tc = useThemeColors();
  return (
    <View style={[shStyles.row, { borderLeftColor: accentColor }]}>
      <View style={[shStyles.dot, { backgroundColor: accentColor }]} />
      <ThemedText style={[shStyles.label, { color: accentColor }]}>{label}</ThemedText>
      <View style={[shStyles.line, { backgroundColor: tc.borderColor }]} />
      {route && routeLabel && (
        <Pressable accessibilityRole="button" onPress={() => router.push(route as any)} hitSlop={8}>
          <ThemedText style={[shStyles.action, { color: accentColor }]}>{routeLabel} ›</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

const shStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderLeftWidth: 3,
    paddingLeft: Spacing.two,
  },
  dot: { width: 6, height: 6, borderRadius: 2 },
  label: { fontSize: 14, fontWeight: '800', letterSpacing: 0.8 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  action: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
});

// ── Budget snapshot bars ──────────────────────────────────────────────────────

function BudgetSnapshotBar({
  name, emoji, amount, total,
}: {
  name: string; emoji: string; amount: number; total: number;
}) {
  const tc = useThemeColors();
  const pct = total > 0 ? Math.min(1, amount / total) : 0;
  const barColor = pct > 0.7 ? Brand.tactical : pct > 0.4 ? Brand.accent : '#2A8C6C';
  return (
    <View style={bsStyles.row}>
      <ThemedText style={bsStyles.emoji}>{emoji}</ThemedText>
      <View style={bsStyles.details}>
        <View style={bsStyles.topRow}>
          <ThemedText style={[bsStyles.name, { color: tc.textHint }]}>{name.toUpperCase()}</ThemedText>
          <ThemedText style={[bsStyles.amount, { color: tc.accent }]}>
            ${Math.round(amount).toLocaleString()}
          </ThemedText>
        </View>
        <View style={[bsStyles.track, { backgroundColor: tc.surfaceInner }]}>
          <View style={[bsStyles.fill, { width: `${pct * 100}%` as any, backgroundColor: barColor }]} />
        </View>
      </View>
    </View>
  );
}

const bsStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  emoji: { fontSize: 16, width: 24, textAlign: 'center', lineHeight: 22 },
  details: { flex: 1, gap: 4 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  amount: { fontSize: 11, fontWeight: '700', fontFamily: 'Courier New' },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
});

// ── Main screen ───────────────────────────────────────────────────────────────

export default function DashboardScreen() {
  const router = useRouter();
  const tc = useThemeColors();
  const [editProfileDismissed, setEditProfileDismissed] = React.useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const hasSeenTutorial = useUserStore((s) => s.hasSeenTutorial);
  const setHasSeenTutorial = useUserStore((s) => s.setHasSeenTutorial);
  const disclaimerAcknowledged = useUserStore((s) => s.disclaimerAcknowledged);
  const branch = useUserStore((s) => s.branch);
  const payGrade = useUserStore((s) => s.payGrade);
  const rankVariant = useUserStore((s) => s.rankVariant);
  const lastName = useUserStore((s) => s.lastName);
  const nickname = useUserStore((s) => s.nickname);
  const greetingStyle = useUserStore((s) => s.greetingStyle);
  const yos = useUserStore((s) => s.yos);
  const mhaZip = useUserStore((s) => s.mhaZip);
  const dutyStationId = useUserStore((s) => s.dutyStationId);
  const hasSpouse = useUserStore((s) => s.hasSpouse);
  const tspContribPct = useUserStore((s) => s.tspContribPct + s.rothTspPct); // traditional + Roth
  const stateResidence = useUserStore((s) => s.stateResidence);
  const installationName = useUserStore((s) => s.installationName);
  const serviceStatus    = useUserStore((s) => s.serviceStatus);
  const numChildren      = useUserStore((s) => s.numChildren);
  const drillsPerMonth   = useUserStore((s) => s.drillsPerMonth);
  const vaDisabilityPercent = useUserStore((s) => s.vaDisabilityPercent);
  const financialGoal = useUserStore((s) => s.financialGoal);
  const tip = useWeeklyTip(financialGoal);
  const breakdown = useProfileLES();

  const debtEntries   = useDebtStore((s) => s.debts);
  const debtExtraMonthly = useDebtStore((s) => s.extraMonthly);
  const savingsGoals  = useSavingsGoalsStore((s) => s.goals);
  const nwEntries     = useNetWorthStore((s) => s.entries);

  React.useEffect(() => {
    useBudgetStore.getState().hydrate();
    useDebtStore.getState().hydrate();
    useSavingsGoalsStore.getState().hydrate();
    useNetWorthStore.getState().hydrate();
  }, []);

  const totalDebt = useMemo(
    () => debtEntries.reduce((s, d) => s + d.balance, 0),
    [debtEntries],
  );
  const debtPayoff = useMemo(
    () => calcPayoff(debtEntries, debtExtraMonthly, 'avalanche'),
    [debtEntries, debtExtraMonthly],
  );

  const totalAssets = useMemo(
    () => nwEntries.filter((e) => e.category === 'asset').reduce((s, e) => s + e.amount, 0),
    [nwEntries],
  );
  const totalLiabilities = useMemo(
    () => nwEntries.filter((e) => e.category === 'liability').reduce((s, e) => s + e.amount, 0),
    [nwEntries],
  );
  const netWorthValue = totalAssets - totalLiabilities;
  const nwHasData = nwEntries.some((e) => e.amount > 0);

  // Show tutorial once disclaimer has been acknowledged and tutorial hasn't been seen
  React.useEffect(() => {
    if (disclaimerAcknowledged && !hasSeenTutorial) {
      const timer = setTimeout(() => setShowTutorial(true), 600);
      return () => clearTimeout(timer);
    }
  }, [disclaimerAcknowledged, hasSeenTutorial]);

  const budgetCategories = useBudgetStore((s) => s.categories);
  const budgetTop3 = useMemo(
    () =>
      [...budgetCategories]
        .filter((c) => c.monthlyBudget > 0)
        .sort((a, b) => b.monthlyBudget - a.monthlyBudget)
        .slice(0, 3),
    [budgetCategories],
  );
  const budgetTotal = useMemo(
    () => budgetCategories.reduce((sum, c) => sum + c.monthlyBudget, 0),
    [budgetCategories],
  );

  // ── Mission Readiness Score (0-100) ─────────────────────────────────────────
  // Retired pay isn't TSP-eligible (see lesCalc.ts) — the TSP checks below
  // were previously always included, so a retiree could never fully
  // satisfy them no matter how well-optimized everything else was, capping
  // their score and leaving two permanently-unclearable "TO-DO" items on
  // a screen meant to reflect THEIR actual financial readiness.
  const isRetired = serviceStatus === 'retired';
  const readinessChecks = useMemo(() => {
    const setCats = budgetCategories.filter((c) => c.monthlyBudget > 0).length;
    const checks = [
      { label: 'Profile complete',        done: !!(payGrade && branch && yos > 0), pts: 20 },
      { label: 'Duty station set',        done: !!(mhaZip || dutyStationId),        pts: 5  },
      { label: 'State of residence set',  done: !!stateResidence,                   pts: 5  },
      { label: 'Budget configured (3+)',  done: setCats >= 3,                        pts: 15 },
      { label: 'Budget balanced',         done: !!(breakdown && budgetTotal <= breakdown.netPay && budgetTotal > 0), pts: 10 },
      { label: 'TSP contribution set',    done: tspContribPct > 0,                  pts: 10 },
      { label: 'TSP ≥5% (full BRS match)',done: tspContribPct >= 5,                 pts: 5  },
      { label: 'Savings goal created',    done: savingsGoals.length > 0,            pts: 15 },
      { label: 'Debt entries tracked',    done: debtEntries.length > 0,             pts: 5  },
      { label: 'Income & budget linked',  done: !!(breakdown && breakdown.netPay > 0 && budgetTotal > 0), pts: 10 },
    ];
    return isRetired ? checks.filter((c) => !c.label.startsWith('TSP')) : checks;
  }, [payGrade, branch, yos, mhaZip, dutyStationId, stateResidence, budgetCategories, budgetTotal, breakdown, tspContribPct, savingsGoals, debtEntries, isRetired]);

  const readinessScore = useMemo(() => {
    if (!payGrade) return null;
    // Normalized against THIS checklist's own max (not a hardcoded 100) —
    // dropping the TSP checks above for a retiree means their applicable
    // points no longer sum to 100 on their own.
    const maxPts = readinessChecks.reduce((s, c) => s + c.pts, 0);
    const earned = readinessChecks.reduce((s, c) => s + (c.done ? c.pts : 0), 0);
    return maxPts > 0 ? Math.min(100, Math.round((earned / maxPts) * 100)) : 0;
  }, [payGrade, readinessChecks]);

  const readinessLabel = readinessScore === null ? null
    : readinessScore >= 80 ? { text: 'MISSION READY',   color: tc.success }
    : readinessScore >= 60 ? { text: 'CONDITION YELLOW', color: tc.accent }
    : readinessScore >= 40 ? { text: 'NEEDS ATTENTION',  color: '#E8961A' }
    :                        { text: 'NOT READY',         color: Brand.danger };

  const rankAbbrev = getRankAbbrev(branch, payGrade, rankVariant);

  // A member doesn't need to be retired to draw VA disability compensation
  // (medically separated before 20 years, still serving with a rating from a
  // prior injury, etc) — this used to gate on serviceStatus === 'retired',
  // so anyone else with a real rating never saw this card at all even though
  // they're owed real, separate, tax-free income.
  const vaMonthly = useMemo(() => {
    if (!vaDisabilityPercent) return null;
    return monthlyCompensation(vaDisabilityPercent, hasSpouse, numChildren);
  }, [vaDisabilityPercent, hasSpouse, numChildren]);

  const homeFont = useHomeFont();

  return (
    <FontOverride.Provider value={homeFont}>
      <ThemedView style={styles.container}>
        {/* Popups keep the system font. */}
        <FontOverride.Provider value={null}>
          <TutorialModal
            visible={showTutorial}
            onDismiss={() => {
              setShowTutorial(false);
              setHasSeenTutorial();
            }}
          />
        </FontOverride.Provider>
        <DashboardHeader
          branch={branch}
          payGrade={payGrade}
          rankVariant={rankVariant}
          lastName={lastName}
          nickname={nickname}
          greetingStyle={greetingStyle}
        />

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: BottomTabInset + Spacing.five }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">

          {/* ── PERSONNEL PROFILE CARD ───────────────────────────────── */}
          {payGrade ? (
            <Pressable accessibilityRole="button"
              onPress={() => router.push('/profile' as any)}
              style={({ pressed }) => [styles.personnelCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }, pressed && { opacity: 0.85 }]}>
              <View style={styles.personnelLeft}>
                <ThemedText style={[styles.personnelRank, { color: tc.accent }]}>{rankAbbrev || payGrade}</ThemedText>
                <ThemedText style={[styles.personnelName, { color: tc.textPrimary }]}>{lastName?.toUpperCase() || nickname?.toUpperCase() || 'SERVICEMEMBER'}</ThemedText>
                <ThemedText style={[styles.personnelBranch, { color: tc.textHint }]}>
                  {branch ? BRANCH_LABELS[branch] : '—'}{serviceStatus ? ` · ${serviceStatus.toUpperCase()}` : ''}
                </ThemedText>
              </View>
              <View style={styles.personnelRight}>
                <View style={styles.personnelStat}>
                  <ThemedText style={[styles.personnelStatVal, { color: tc.textPrimary }]}>{yos}</ThemedText>
                  <ThemedText style={[styles.personnelStatLabel, { color: tc.textMuted }]}>YOS</ThemedText>
                </View>
                {numChildren > 0 && (
                  <View style={styles.personnelStat}>
                    <ThemedText style={[styles.personnelStatVal, { color: tc.textPrimary }]}>{numChildren}</ThemedText>
                    <ThemedText style={[styles.personnelStatLabel, { color: tc.textMuted }]}>DEPS</ThemedText>
                  </View>
                )}
                <View style={styles.personnelEditBtn}>
                  <ThemedText style={[styles.personnelEditText, { color: tc.tactical }]}>EDIT ›</ThemedText>
                </View>
              </View>
              {installationName ? (
                <View style={styles.personnelStation}>
                  <ThemedText style={[styles.personnelStationText, { color: tc.textMuted }]}>📍 {installationName}</ThemedText>
                </View>
              ) : null}
            </Pressable>
          ) : (
            !editProfileDismissed && serviceStatus !== 'civilian' && (
              <View style={styles.editProfileRow}>
                <Pressable accessibilityRole="button"
                  onPress={() => router.push('/profile' as any)}
                  style={({ pressed }) => [styles.editProfileChip, { backgroundColor: tc.surfaceInner, borderColor: tc.borderColor }, pressed && { opacity: 0.75 }]}>
                  <ThemedText style={[styles.editProfileText, { color: tc.textSecondary }]}>✏️  Set Up Profile</ThemedText>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={() => setEditProfileDismissed(true)} hitSlop={10} style={styles.editProfileClose}>
                  <ThemedText style={[styles.editProfileCloseText, { color: tc.textMuted }]}>✕</ThemedText>
                </Pressable>
              </View>
            )
          )}

          {/* ── PAY STATEMENT ─────────────────────────────────────────── */}
          <View style={styles.section}>
            <SectionHeader
              label={breakdown?.isRetiredPay ? 'RETIRED PAY' : breakdown?.isDrillPay ? 'DRILL PAY ESTIMATE' : 'PAYCHECK ESTIMATE'}
              accentColor={Brand.accent}
              route="/pay-chart"
              routeLabel="PAY CHART"
            />
            {breakdown ? (
              <>
                <PaySummaryCard breakdown={breakdown} />
                {/* Drill pay posts a few days after each drill weekend, not on
                    the 1st/15th schedule, so the countdown doesn't apply. */}
                {!breakdown.isDrillPay && (
                  <PayDayCountdown netPay={breakdown.netPay} isRetired={breakdown.isRetiredPay} isCivilian={serviceStatus === 'civilian'} />
                )}
              </>
            ) : (
              <Pressable accessibilityRole="button"
                onPress={() => router.push('/profile' as any)}
                style={({ pressed }) => [styles.setupPrompt, { backgroundColor: tc.surface }, pressed && { opacity: 0.8 }]}>
                <View style={styles.setupLeft}>
                  <ThemedText style={styles.setupIcon}>🪖</ThemedText>
                </View>
                <View style={styles.setupRight}>
                  <ThemedText type="label" style={[styles.setupTitle, { color: tc.accent }]}>SET UP YOUR PROFILE</ThemedText>
                  <ThemedText type="small" style={[styles.setupBody, { color: tc.textSecondary }]}>
                    Enter your rank and duty station to see your personalized pay breakdown.
                  </ThemedText>
                  <View style={styles.setupCta}>
                    <ThemedText style={styles.setupCtaText}>COMPLETE PROFILE →</ThemedText>
                  </View>
                </View>
              </Pressable>
            )}
          </View>

          {/* ── RESERVE/GUARD PAY MODE ─────────────────────────────────── */}
          {/* The pay statement above already IS the drill pay (or the full
              active-duty pay when on orders) — this only says which one, and
              where to switch it. It used to be a second, separate drill-pay
              card shown under a full-time paycheck. */}
          {serviceStatus === 'reserve' && breakdown && (
            <Pressable
              onPress={() => router.push('/profile' as any)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.statusPayCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }, pressed && { opacity: 0.85 }]}>
              <View style={{ flex: 1 }}>
                <ThemedText type="label" style={[styles.statusPayLabel, { color: tc.textMuted }]}>
                  {breakdown.isDrillPay ? 'SHOWING DRILL PAY ONLY' : 'SHOWING FULL-TIME PAY (ON ORDERS)'}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.statusPayNote}>
                  {breakdown.isDrillPay
                    ? `${drillsPerMonth ?? 4} drills/mo at your grade & YOS. On orders, ADOS or AGR? Turn on "On active orders" in Profile to see full-time pay. ›`
                    : 'Back to drilling only? Turn off "On active orders" in Profile. ›'}
                </ThemedText>
              </View>
            </Pressable>
          )}

          {/* ── VA DISABILITY (any service status with a rating set) ──── */}
          {vaMonthly !== null && (
            <View style={styles.section}>
              <SectionHeader label="VA DISABILITY" accentColor={Brand.tactical} />
              <View style={[styles.statusPayCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
                <View style={{ flex: 1 }}>
                  <ThemedText type="label" style={[styles.statusPayLabel, { color: tc.textMuted }]}>
                    EST. MONTHLY VA COMPENSATION ({vaDisabilityPercent}%)
                  </ThemedText>
                  <ThemedText style={[styles.statusPayValue, { color: tc.tactical }]}>{fmtPay(vaMonthly)}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.statusPayNote}>
                    Estimate only — verify current rates at va.gov.{' '}
                    {serviceStatus === 'retired'
                      // CRDP (Concurrent Retirement and Disability Pay) only
                      // applies to someone actually drawing retired pay. A VA
                      // rating of 50%+ gets this fully in addition to retired
                      // pay above, no offset. Below 50%, VA law requires
                      // waiving an equal amount of retired pay to receive this
                      // — it's not simply additive to the RETIRED PAY card
                      // above, even though the two cards sit right next to
                      // each other on this screen. Same rule the Retirement
                      // Calculator's CRDP section already explains in more
                      // depth — this just makes sure nobody adds the two
                      // card totals together and gets a number too high.
                      ? ((vaDisabilityPercent ?? 0) >= 50 && yos >= 20
                          ? 'You qualify for CRDP — this is included in your estimated net pay above, in addition to your retired pay.'
                          : 'Below the 50% / 20-year CRDP threshold, this amount is deducted from your retired pay (VA waiver) — your estimated net above reflects both.')
                      : serviceStatus === 'active' || (serviceStatus === 'reserve' && !breakdown?.isDrillPay)
                        ? 'VA compensation is not paid while on active duty or active orders, so it is not counted in your pay above.'
                        : serviceStatus === 'reserve'
                          ? 'This is tax-free and included in your estimated net pay above. You cannot keep both VA pay and drill pay for the same days, so the VA may take some back.'
                          : 'This is tax-free income and is included in your estimated net pay above.'}
                  </ThemedText>
                </View>
              </View>
            </View>
          )}

          {/* ── BUDGET OPS ────────────────────────────────────────────── */}
          {breakdown && (
            <View style={styles.section}>
              <SectionHeader
                label="BUDGET OPS"
                accentColor={Brand.tactical}
                route="/budget"
                routeLabel="MANAGE"
              />
              <BudgetCard netPay={breakdown.netPay} />
              {budgetTop3.length > 0 && (
                <Pressable accessibilityRole="button"
                  onPress={() => router.push('/budget' as any)}
                  style={[styles.budgetSnapshot, { backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
                  <View style={styles.budgetBars}>
                    {budgetTop3.map((cat) => (
                      <BudgetSnapshotBar
                        key={cat.id}
                        name={cat.name}
                        emoji={cat.emoji}
                        amount={cat.monthlyBudget}
                        total={budgetTotal}
                      />
                    ))}
                  </View>
                  <ThemedText type="label" style={[styles.budgetTapHint, { color: tc.tactical }]}>
                    TAP TO LOG EXPENSES ›
                  </ThemedText>
                </Pressable>
              )}
            </View>
          )}

          {/* ── DEBT PAYOFF ──────────────────────────────────────────── */}
          <View style={styles.section}>
            <SectionHeader
              label="DEBT PAYOFF"
              accentColor="#E74C3C"
              route="/debt-payoff"
              routeLabel="PLAN"
            />
            <Pressable accessibilityRole="button"
              onPress={() => router.push('/debt-payoff' as any)}
              style={({ pressed }) => [styles.statusPayCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }, pressed && { opacity: 0.85 }]}>
              {debtEntries.length === 0 ? (
                <View style={{ flex: 1 }}>
                  <ThemedText type="label" style={[styles.statusPayLabel, { color: tc.textMuted }]}>NO DEBTS TRACKED</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.statusPayNote}>
                    Tap to add your debts and build a payoff plan.
                  </ThemedText>
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  <ThemedText type="label" style={[styles.statusPayLabel, { color: tc.textMuted }]}>TOTAL DEBT BALANCE</ThemedText>
                  <ThemedText style={[styles.statusPayValue, { color: '#E74C3C' }]}>${Math.round(totalDebt).toLocaleString()}</ThemedText>
                  {debtPayoff && debtPayoff.stuck.length > 0 && (
                    <ThemedText type="small" style={[styles.statusPayNote, { color: tc.warning }]}>
                      At your current payments {debtPayoff.stuck.length === 1 ? 'one debt' : `${debtPayoff.stuck.length} debts`} will never be paid off, because interest is higher than the payment. Tap to fix your plan.
                    </ThemedText>
                  )}
                  {debtPayoff && debtPayoff.stuck.length === 0 && (
                    <ThemedText type="small" themeColor="textSecondary" style={styles.statusPayNote}>
                      Debt-free in {fmtMonths(debtPayoff.totalMonths)} (by {fmtPayoffDate(debtPayoff.payoffDate)}) at ${Math.round(debtPayoff.monthlyCost).toLocaleString()}/mo
                    </ThemedText>
                  )}
                </View>
              )}
            </Pressable>
          </View>

          {/* ── NET WORTH ────────────────────────────────────────────── */}
          <View style={styles.section}>
            <SectionHeader
              label="NET WORTH"
              accentColor={Brand.success}
              route="/net-worth"
              routeLabel="TRACK"
            />
            <Pressable accessibilityRole="button"
              onPress={() => router.push('/net-worth' as any)}
              style={({ pressed }) => [styles.statusPayCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }, pressed && { opacity: 0.85 }]}>
              {!nwHasData ? (
                <View style={{ flex: 1 }}>
                  <ThemedText type="label" style={[styles.statusPayLabel, { color: tc.textMuted }]}>NOT TRACKED YET</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.statusPayNote}>
                    Tap to log your assets and debts and see your net worth.
                  </ThemedText>
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  <ThemedText type="label" style={[styles.statusPayLabel, { color: tc.textMuted }]}>NET WORTH</ThemedText>
                  <ThemedText style={[styles.statusPayValue, { color: netWorthValue >= 0 ? Brand.success : '#E74C3C' }]}>
                    {netWorthValue < 0 ? '-' : ''}${Math.abs(Math.round(netWorthValue)).toLocaleString()}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.statusPayNote}>
                    Assets ${Math.round(totalAssets).toLocaleString()} · Liabilities ${Math.round(totalLiabilities).toLocaleString()}
                  </ThemedText>
                </View>
              )}
            </Pressable>
          </View>

          {/* ── QUICK ACCESS ─────────────────────────────────────────── */}
          <View style={styles.section}>
            <SectionHeader
              label="QUICK ACCESS"
              accentColor="#208AEF"
              route="/tools"
              routeLabel="ALL TOOLS"
            />
            <QuickActionsGrid />
          </View>

          {/* ── INTEL BRIEF ──────────────────────────────────────────── */}
          <View style={styles.section}>
            <SectionHeader
              label="INTEL BRIEF"
              accentColor={Brand.success}
              route="/tip-library"
              routeLabel="ALL TIPS"
            />
            <ThemedText type="small" themeColor="textMuted" style={styles.intelCaption}>
              A new tip every week — tap to read more or browse the full library.
            </ThemedText>
            <Pressable accessibilityRole="button" onPress={() => router.push(`/tip/${tip.id}` as any)}>
              <TipCard tip={tip} />
            </Pressable>
          </View>

          {/* ── MISSION READINESS SCORE ──────────────────────────────── */}
          {readinessScore !== null && readinessLabel && (
            <View style={[styles.readinessCard, { backgroundColor: tc.surface, borderColor: readinessLabel.color + '40' }]}>
              {/* Score + bar */}
              <View style={styles.readinessTop}>
                <View style={styles.readinessLeft}>
                  <ThemedText style={[styles.readinessEyebrow, { color: tc.textMuted }]}>{'// FINANCIAL READINESS'}</ThemedText>
                  <View style={styles.readinessScoreRow}>
                    <ThemedText style={[styles.readinessScore, { color: readinessLabel.color }]}>{readinessScore}</ThemedText>
                    <ThemedText style={[styles.readinessScoreMax, { color: tc.textMuted }]}>/100</ThemedText>
                  </View>
                  <ThemedText style={[styles.readinessLabel, { color: readinessLabel.color }]}>{readinessLabel.text}</ThemedText>
                </View>
                <View style={styles.readinessBarWrap}>
                  <View style={[styles.readinessTrack, { backgroundColor: tc.surfaceInner }]}>
                    <View style={[styles.readinessFill, { height: `${readinessScore}%` as any, backgroundColor: readinessLabel.color }]} />
                  </View>
                </View>
              </View>
              {/* Steps to 100 — show uncompleted items */}
              {readinessScore < 100 && (
                <View style={[styles.readinessSteps, { borderTopColor: tc.borderColor }]}>
                  <ThemedText style={[styles.readinessStepsTitle, { color: tc.textMuted }]}>STEPS TO REACH 100</ThemedText>
                  {readinessChecks.filter((c) => !c.done).map((c) => (
                    <Pressable accessibilityRole="button"
                      key={c.label}
                      onPress={() => router.push('/profile' as any)}
                      style={styles.readinessStep}>
                      <ThemedText style={[styles.readinessStepIcon, { color: tc.textMuted }]}>○</ThemedText>
                      <ThemedText style={[styles.readinessStepLabel, { color: tc.textSecondary }]}>{c.label}</ThemedText>
                      <ThemedText style={[styles.readinessStepPts, { color: tc.accent }]}>+{c.pts}</ThemedText>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}

        </ScrollView>
      </ThemedView>
    </FontOverride.Provider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
    paddingTop: Spacing.two,
  },

  // Each section is visually grouped
  section: {
    gap: Spacing.two,
  },

  intelCaption: { lineHeight: 17, marginTop: -4 },

  statusPayCard: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: Spacing.three,
  },
  statusPayLabel: { fontSize: 10, letterSpacing: 0.8, marginBottom: 4 },
  statusPayValue: { fontSize: 24, fontWeight: '900', letterSpacing: -0.3, fontFamily: 'Courier New', marginBottom: 4 },
  statusPayNote: { lineHeight: 16 },

  setupPrompt: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Brand.accent + '50',
    borderRadius: 4,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  setupLeft: { width: 32, alignItems: 'center', paddingTop: 2 },
  setupRight: { flex: 1, gap: 6 },
  setupIcon: { fontSize: 22 },
  setupTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  setupBody: { fontSize: 12, lineHeight: 18 },
  setupCta: {
    alignSelf: 'flex-start',
    backgroundColor: Brand.accent,
    borderRadius: 4,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
    marginTop: 2,
  },
  setupCtaText: { color: '#000', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },

  // Personnel card
  personnelCard: {
    borderWidth: 1,
    borderRadius: 8,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  personnelLeft: { flex: 1, gap: 2 },
  personnelRank: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  personnelName: { fontSize: 18, fontWeight: '900', letterSpacing: 0.3 },
  personnelBranch: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  personnelRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  personnelStat: { alignItems: 'center', gap: 1 },
  personnelStatVal: { fontSize: 18, fontWeight: '900' },
  personnelStatLabel: { fontSize: 8, fontWeight: '800', letterSpacing: 0.5 },
  personnelEditBtn: {
    backgroundColor: Brand.tactical + '20',
    borderRadius: 4,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
  },
  personnelEditText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  personnelStation: { width: '100%', marginTop: -Spacing.one },
  personnelStationText: { fontSize: 10, fontWeight: '600' },

  // Readiness score
  readinessCard: {
    borderWidth: 1,
    borderRadius: 8,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  readinessTop: { flexDirection: 'row', alignItems: 'stretch', gap: Spacing.three },
  readinessLeft: { flex: 1, gap: 4, justifyContent: 'center' },
  readinessEyebrow: { fontSize: 8, fontWeight: '800', letterSpacing: 1 },
  readinessScoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 2 },
  readinessScore: { fontSize: 40, fontWeight: '900', lineHeight: 44 },
  readinessScoreMax: { fontSize: 14, fontWeight: '600' },
  readinessLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  readinessBarWrap: { width: 12, justifyContent: 'center' },
  readinessTrack: {
    width: 12, height: 80,
    borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end',
  },
  readinessFill: { width: '100%', borderRadius: 6 },
  readinessSteps: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two, gap: Spacing.one + 2,
  },
  readinessStepsTitle: { fontSize: 8, fontWeight: '800', letterSpacing: 1, marginBottom: 2 },
  readinessStep: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
  readinessStepIcon: { fontSize: 10, width: 14 },
  readinessStepLabel: { flex: 1, fontSize: 11 },
  readinessStepPts: { fontSize: 10, fontWeight: '800' },

  editProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.one,
  },
  editProfileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 7,
  },
  // Explicit lineHeight so it scales correctly with the app's Text Size
  // setting (Settings > Text Size) — a bare fontSize alone doesn't, so at
  // larger sizes the pill's fixed padding stopped being enough room and its
  // rounded border started overlapping the letters.
  editProfileText: { fontSize: 11, lineHeight: 15, fontWeight: '700', letterSpacing: 0.3 },
  editProfileClose: { padding: 4 },
  editProfileCloseText: { fontSize: 11, fontWeight: '700' },

  budgetSnapshot: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 4,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  budgetBars: { gap: Spacing.two },
  budgetTapHint: { fontSize: 10, textAlign: 'right', marginTop: 2 },
});
