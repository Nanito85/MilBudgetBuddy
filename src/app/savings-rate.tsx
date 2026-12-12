import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TypedValue } from '@/components/TypedValue';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Spacing } from '@/constants/theme';
import { useThemeColors } from '@/hooks/use-theme';
import { useBudgetStore } from '@/store/budget.store';
import { useProfileLES } from '@/features/home/hooks/useProfileLES';

const GROWTH_RATE = 0.07;

// Years to FI: derived from savings rate using Trinity Study / FI math
// FI number = 25x annual expenses (4% rule)
function yearsToFi(annualSavings: number, annualExpenses: number, currentInvested: number): number | null {
  if (annualExpenses <= 0) return null;
  const fiNumber = annualExpenses * 25;
  // Already there, or investments alone can grow to the target with no new savings.
  if (currentInvested >= fiNumber) return 0;
  if (annualSavings <= 0 && currentInvested <= 0) return null;

  // Newton-ish approach: iterate years until portfolio reaches FI number
  let portfolio = currentInvested;
  for (let y = 1; y <= 100; y++) {
    portfolio = portfolio * (1 + GROWTH_RATE) + annualSavings;
    if (portfolio >= fiNumber) return y;
  }
  return null;
}

const fmt = (n: number) => `$${Math.round(n).toLocaleString()}`;

function Stepper({ label, value, step, min, max, onChange }: {
  label: string; value: number; step: number; min: number; max: number;
  onChange: (v: number) => void;
}) {
  const tc = useThemeColors();
  return (
    <View style={styles.stepperRow}>
      <ThemedText style={[styles.stepperLabel, { color: tc.textSecondary }]}>{label}</ThemedText>
      <View style={styles.stepperControls}>
        <Pressable accessibilityLabel="Decrease" accessibilityRole="button" hitSlop={8} style={[styles.stepBtn, { borderColor: tc.borderColor, backgroundColor: tc.background }]} onPress={() => onChange(Math.max(min, value - step))}>
          <ThemedText style={[styles.stepBtnText, { color: tc.tactical }]}>−</ThemedText>
        </Pressable>
        <TypedValue label={label} value={value} min={min} max={max} display={fmt(value)} onChange={onChange} style={[styles.stepperValue, { color: tc.textPrimary }]} />
        <Pressable accessibilityLabel="Increase" accessibilityRole="button" hitSlop={8} style={[styles.stepBtn, { borderColor: tc.borderColor, backgroundColor: tc.background }]} onPress={() => onChange(Math.min(max, value + step))}>
          <ThemedText style={[styles.stepBtnText, { color: tc.tactical }]}>+</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

// `color` here is the raw brand hue — fine for the decorative badge
// fill/border and progress-bar fill below, but NOT contrast-safe as text
// color in light mode (see BrandLightText in constants/theme.ts). colorKey
// names which useThemeColors() field to read instead for the two spots
// below that render this as actual text.
const RATE_GRADES = [
  { min: 0,  max: 10,  label: 'CRITICAL',   colorKey: 'danger'   as const, color: Brand.danger,   desc: 'Below survival threshold. Cut expenses immediately.' },
  { min: 10, max: 20,  label: 'LOW',        colorKey: 'warning'  as const, color: Brand.warning,  desc: 'Getting started. Push toward 20%.' },
  { min: 20, max: 35,  label: 'SOLID',      colorKey: 'accent'   as const, color: Brand.accent,   desc: 'On track. About 25 to 37 years to financial independence from zero.' },
  { min: 35, max: 50,  label: 'STRONG',     colorKey: 'tactical' as const, color: Brand.tactical, desc: 'Ahead of peers. Accelerate to 50%.' },
  { min: 50, max: 100, label: 'FIRE MODE',  colorKey: 'success'  as const, color: Brand.success,  desc: 'Starting from zero invested, financial independence in about 15 years or less.' },
];

// RATE_GRADES brackets are all exclusive on their upper bound, including
// the last one's max:100 — so a savings rate of exactly 100% (possible
// with $0 monthly expenses) matched no bracket via .find() and silently
// fell back to RATE_GRADES[0], labeling perfect savings "CRITICAL" in
// red. Walking ascending and keeping the last bracket whose min qualifies
// makes the top bracket effectively open-ended, so 100% lands in FIRE MODE.
function getRateGrade(pct: number) {
  let match = RATE_GRADES[0];
  for (const g of RATE_GRADES) {
    if (pct >= g.min) match = g;
  }
  return match;
}

export default function SavingsRateScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tc = useThemeColors();

  const budgetCategories = useBudgetStore((s) => s.categories);

  // Same shared engine + inputs as Home (see useProfileLES), so the
  // pre-filled "monthly income" here always matches Home's take-home.
  const breakdown = useProfileLES();

  // TSP already left the paycheck but it is savings, so add it back to income.
  // Budget categories in the "savings" group are savings too, not spending.
  const netPayFromStore = breakdown ? Math.round(breakdown.netPay + breakdown.tsp) : 0;
  const budgetTotal = useMemo(
    () => budgetCategories.filter((c) => c.group !== 'savings').reduce((sum, c) => sum + c.monthlyBudget, 0),
    [budgetCategories],
  );

  const [monthlyIncome,   setMonthlyIncome]   = useState(netPayFromStore || 2500);
  const [monthlyExpenses, setMonthlyExpenses] = useState(budgetTotal || 1500);
  // Starts at $0, not an invented $10,000 (that produced a made-up "7 yr to FI" for people who had entered nothing).
  const [invested,        setInvested]        = useState(0);

  React.useEffect(() => {
    if (netPayFromStore > 0) setMonthlyIncome(netPayFromStore);
  }, [netPayFromStore]);

  React.useEffect(() => {
    if (budgetTotal > 0) setMonthlyExpenses(budgetTotal);
  }, [budgetTotal]);

  const annualIncome   = monthlyIncome * 12;
  const annualExpenses = monthlyExpenses * 12;
  const annualSavings  = Math.max(0, annualIncome - annualExpenses);
  const savingsRate    = annualIncome > 0 ? (annualSavings / annualIncome) * 100 : 0;
  const fiNumber       = annualExpenses * 25;
  const ytfi           = yearsToFi(annualSavings, annualExpenses, invested);
  const grade          = getRateGrade(savingsRate);
  // Theme-safe TEXT color for this grade — grade.color itself stays the raw
  // brand hue for the badge fill/border and progress-bar fill below, which
  // don't carry the same text-contrast requirement.
  const gradeTextColor = tc[grade.colorKey];

  const progressToFi = fiNumber > 0 ? Math.min(1, invested / fiNumber) : 0;

  return (
    <ThemedView style={{ flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back"
          onPress={() => (router.back())}
          style={styles.back}>
          <ThemedText style={[styles.backChevron, { color: tc.primaryText }]}>‹</ThemedText>
        </Pressable>
        <ThemedText style={styles.title}>Savings Rate & FI</ThemedText>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        automaticallyAdjustKeyboardInsets
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}
        showsVerticalScrollIndicator={false}>

        {/* Hero */}
        <ThemedView type="backgroundElement" style={styles.heroBanner}>
          <ThemedText style={[styles.heroEyebrow, { color: tc.accent }]}>FINANCIAL INDEPENDENCE TRACKER</ThemedText>
          <ThemedText style={[styles.heroTitle, { color: tc.textPrimary }]}>Savings Rate Mission</ThemedText>
          <ThemedText style={[styles.heroBody, { color: tc.textSecondary }]}>
            Your savings rate determines your FI date more than any other variable. One number to rule them all.
          </ThemedText>
        </ThemedView>

        {/* Inputs */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>YOUR NUMBERS</ThemedText>
          {breakdown && (
            <View style={styles.autoFillNote}>
              <ThemedText style={[styles.autoFillText, { color: tc.tactical }]}>
                ✓ Income auto-filled from your pay profile. Expenses auto-filled from budget.
              </ThemedText>
            </View>
          )}
          {(netPayFromStore <= 0 || budgetTotal <= 0) && (
            <ThemedText type="small" themeColor="textSecondary" style={{ lineHeight: 18 }}>
              Example numbers: the income and expenses below are placeholders until you set up your pay and your budget. Adjust them to match your real situation.
            </ThemedText>
          )}
          <Stepper label="Monthly take-home income" value={monthlyIncome} step={100} min={0} max={20000} onChange={setMonthlyIncome} />
          <Stepper label="Monthly expenses" value={monthlyExpenses} step={50} min={0} max={15000} onChange={setMonthlyExpenses} />
          <Stepper label="Total invested assets" value={invested} step={1000} min={0} max={500000} onChange={setInvested} />
        </ThemedView>

        {/* Savings rate gauge */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>YOUR SAVINGS RATE</ThemedText>
          <View style={styles.rateCenter}>
            <ThemedText style={[styles.rateBig, { color: gradeTextColor }]}>
              {savingsRate.toFixed(1)}%
            </ThemedText>
            <View style={[styles.gradeBadge, { backgroundColor: grade.color + '20', borderColor: grade.color }]}>
              <ThemedText style={[styles.gradeText, { color: gradeTextColor }]}>{grade.label}</ThemedText>
            </View>
            <ThemedText style={[styles.gradeDesc, { color: tc.textSecondary }]}>{grade.desc}</ThemedText>
          </View>
          <View style={[styles.rateTrack, { backgroundColor: tc.surfaceInner }]}>
            <View style={[styles.rateFill, { width: `${Math.min(100, savingsRate)}%` as any, backgroundColor: grade.color }]} />
            {/* Markers */}
            {[10, 20, 35, 50].map((m) => (
              <View key={m} style={[styles.rateMarker, { left: `${m}%` as any, backgroundColor: tc.borderColor }]} />
            ))}
          </View>
          <View style={styles.rateMarkerLabels}>
            {[10, 20, 35, 50].map((m) => (
              <ThemedText key={m} style={[styles.rateMarkerLabel, { left: `${m}%` as any, color: tc.textMuted }]}>{m}%</ThemedText>
            ))}
          </View>
        </ThemedView>

        {/* FI Number */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>YOUR FI NUMBER (25× ANNUAL EXPENSES)</ThemedText>
          <View style={styles.fiRow}>
            <View style={[styles.fiBox, { backgroundColor: tc.background }]}>
              <ThemedText style={[styles.fiBoxLabel, { color: tc.textMuted }]}>FI TARGET</ThemedText>
              <ThemedText style={[styles.fiBoxValue, { color: tc.accent }]}>{fmt(fiNumber)}</ThemedText>
            </View>
            <View style={[styles.fiBox, { backgroundColor: tc.background }]}>
              <ThemedText style={[styles.fiBoxLabel, { color: tc.textMuted }]}>INVESTED NOW</ThemedText>
              <ThemedText style={[styles.fiBoxValue, { color: tc.tactical }]}>{fmt(invested)}</ThemedText>
            </View>
            <View style={[styles.fiBox, { backgroundColor: tc.background }]}>
              <ThemedText style={[styles.fiBoxLabel, { color: tc.textMuted }]}>YEARS TO FI</ThemedText>
              <ThemedText style={[styles.fiBoxValue, { color: ytfi === 0 ? Brand.success : tc.textPrimary }]}>
                {ytfi === 0 ? 'NOW' : ytfi !== null ? `${ytfi} yr` : '100+'}
              </ThemedText>
            </View>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: tc.surfaceInner }]}>
            <View style={[styles.progressFill, { width: `${progressToFi * 100}%` as any }]} />
          </View>
          <ThemedText style={[styles.progressLabel, { color: tc.textSecondary }]}>
            {(progressToFi * 100).toFixed(1)}% of the way to FI
          </ThemedText>
        </ThemedView>

        {/* Rate benchmarks */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>SAVINGS RATE → YEARS TO FI</ThemedText>
          {[10, 20, 30, 40, 50, 65].map((rate) => {
            const isAbove = savingsRate >= rate;
            const y = yearsToFi(rate / 100, 100000, 0);
            const years = y !== null ? `~${y} years` : '100+ years';
            return (
              <View key={rate} style={styles.benchRow}>
                <ThemedText style={[styles.benchRate, { color: tc.textSecondary }, isAbove && { color: tc.success }]}>
                  {rate}%{isAbove ? ' ✓' : ''}
                </ThemedText>
                <View style={[styles.benchBarTrack, { backgroundColor: tc.surfaceInner }]}>
                  <View style={[styles.benchBarFill, {
                    width: `${(rate / 65) * 100}%` as any,
                    backgroundColor: isAbove ? Brand.success : tc.borderColor,
                  }]} />
                </View>
                <ThemedText style={[styles.benchYears, { color: tc.textSecondary }, isAbove && { color: tc.success }]}>{years}</ThemedText>
              </View>
            );
          })}
          <ThemedText style={[styles.benchNote, { color: tc.textMuted }]}>*Assumes 7% annual return, starting from $0</ThemedText>
        </ThemedView>

        {/* Actions */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>HOW TO RAISE YOUR RATE</ThemedText>
          {[
            'Live in barracks as long as possible — free housing is the biggest lever available to junior enlisted.',
            'If you are allowed to live off-base with BAH, renting below your rate keeps the difference.',
            'If you already pay for a meal card or have meals deducted, eat in the DFAC instead of buying lunch out.',
            'If you live on post and can do without a car, dropping the payment and insurance raises your savings rate.',
            'Deploy. CZTE pay + zero expenses + SDP = years of savings in months.',
            'Auto-invest: direct deposit into TSP + Roth IRA before you can spend it.',
          ].map((tip, i) => (
            <View key={i} style={styles.tipRow}>
              <ThemedText style={[styles.tipBullet, { color: tc.accent }]}>▸</ThemedText>
              <ThemedText style={[styles.tipText, { color: tc.textSecondary }]}>{tip}</ThemedText>
            </View>
          ))}
        </ThemedView>

        <ThemedView type="backgroundElement" style={styles.disclaimer}>
          <ThemedText style={[styles.disclaimerText, { color: tc.textMuted }]}>
            FI projections assume constant 7% real return and fixed expenses. Actual results vary. The 4% rule is based on the Trinity Study (1998). Not financial advice.
          </ThemedText>
        </ThemedView>

      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  back: { width: 40, justifyContent: 'center' },
  backChevron: { fontSize: 28, fontWeight: '300', color: Brand.primary, lineHeight: 34 },
  title: { fontSize: 18, fontWeight: '700' },

  content: { paddingHorizontal: Spacing.three, gap: Spacing.two, paddingTop: Spacing.one },

  heroBanner: {
    borderRadius: 4,
    padding: Spacing.three,
    borderLeftWidth: 3,
    borderLeftColor: Brand.accent,
    gap: 4,
  },
  heroEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  heroTitle: { fontSize: 20, fontWeight: '900' },
  heroBody: { fontSize: 12, lineHeight: 18, marginTop: 4 },

  card: { borderRadius: 4, padding: Spacing.three, gap: Spacing.two },
  cardLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 2 },

  autoFillNote: {
    backgroundColor: Brand.tactical + '15',
    borderRadius: 3,
    padding: Spacing.two,
    borderLeftWidth: 2,
    borderLeftColor: Brand.tactical,
  },
  autoFillText: { fontSize: 11 },

  stepperRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepperLabel: { fontSize: 12, flex: 1 },
  stepperControls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 3,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { fontSize: 18, fontWeight: '300' },
  stepperValue: { fontSize: 13, fontWeight: '700', width: 80, textAlign: 'center', fontFamily: 'Courier New' },

  rateCenter: { alignItems: 'center', gap: Spacing.one },
  rateBig: { fontSize: 26, fontWeight: '900', fontFamily: 'Courier New' },
  gradeBadge: { borderWidth: 1, borderRadius: 3, paddingHorizontal: 10, paddingVertical: 3 },
  gradeText: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  gradeDesc: { fontSize: 11, textAlign: 'center', lineHeight: 16 },

  rateTrack: { height: 8, borderRadius: 4, overflow: 'visible', marginTop: 4 },
  rateFill: { height: '100%', borderRadius: 4 },
  rateMarker: { position: 'absolute', width: 1, height: 12, top: -2 },
  rateMarkerLabels: { position: 'relative', height: 14 },
  rateMarkerLabel: { position: 'absolute', fontSize: 10, transform: [{ translateX: -8 }] },

  fiRow: { flexDirection: 'row', gap: Spacing.two },
  fiBox: { flex: 1, alignItems: 'center', borderRadius: 4, padding: Spacing.two, gap: 4 },
  fiBoxLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  fiBoxValue: { fontSize: 14, fontWeight: '900', fontFamily: 'Courier New' },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  progressFill: { height: '100%', backgroundColor: Brand.success, borderRadius: 3 },
  progressLabel: { fontSize: 11, textAlign: 'center' },

  benchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  benchRate: { width: 40, fontSize: 11, fontWeight: '700', fontFamily: 'Courier New' },
  benchBarTrack: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  benchBarFill: { height: '100%', borderRadius: 3 },
  benchYears: { width: 72, fontSize: 11, textAlign: 'right' },
  benchNote: { fontSize: 11 },

  tipRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  tipBullet: { fontSize: 11, marginTop: 2 },
  tipText: { flex: 1, fontSize: 12, lineHeight: 18 },

  disclaimer: { borderRadius: 4, padding: Spacing.two },
  disclaimerText: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
