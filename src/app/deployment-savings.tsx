import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TypedValue } from '@/components/TypedValue';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Spacing } from '@/constants/theme';
import { estimateAnnualFedTax, ficaMonthly } from '@/data/federal-tax';
import { useProfileLES } from '@/features/home/hooks/useProfileLES';
import { useThemeColors } from '@/hooks/use-theme';
import { useUserStore } from '@/store/user.store';
import { IDP_MONTHLY } from '@/data/deployment-locations';

// Savings Deposit Program: 10% annual on deposits up to $10,000
const SDP_RATE = 0.10;

const fmt = (n: number) => `$${Math.round(n).toLocaleString()}`;

function Stepper({ label, value, step, min, max, onChange, unit }: {
  label: string; value: number; step: number; min: number; max: number;
  onChange: (v: number) => void; unit?: string;
}) {
  const tc = useThemeColors();
  return (
    <View style={styles.stepperRow}>
      <ThemedText style={[styles.stepperLabel, { color: tc.textSecondary }]}>{label}</ThemedText>
      <View style={styles.stepperControls}>
        <Pressable accessibilityLabel="Decrease" accessibilityRole="button" hitSlop={8} style={[styles.stepBtn, { borderColor: tc.borderColor, backgroundColor: tc.background }]} onPress={() => onChange(Math.max(min, value - step))}>
          <ThemedText style={[styles.stepBtnText, { color: tc.tactical }]}>−</ThemedText>
        </Pressable>
        <TypedValue label={label} value={value} min={min} max={max} display={unit === 'mo' ? `${value} mo` : fmt(value)} onChange={onChange} style={[styles.stepperValue, { color: tc.textPrimary }]} />
        <Pressable accessibilityLabel="Increase" accessibilityRole="button" hitSlop={8} style={[styles.stepBtn, { borderColor: tc.borderColor, backgroundColor: tc.background }]} onPress={() => onChange(Math.min(max, value + step))}>
          <ThemedText style={[styles.stepBtnText, { color: tc.tactical }]}>+</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

function Row({ label, value, bold, color, sub }: {
  label: string; value: string; bold?: boolean; color?: string; sub?: string;
}) {
  const tc = useThemeColors();
  return (
    <View style={styles.dataRow}>
      <View style={{ flex: 1 }}>
        <ThemedText style={[styles.dataLabel, { color: tc.textHint }]}>{label}</ThemedText>
        {sub && <ThemedText style={[styles.dataSub, { color: tc.textMuted }]}>{sub}</ThemedText>}
      </View>
      <ThemedText style={[styles.dataValue, { color: tc.textSecondary }, bold && { fontWeight: '700', color: color ?? tc.textPrimary }]}>
        {value}
      </ThemedText>
    </View>
  );
}

export default function DeploymentSavingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tc = useThemeColors();

  const [czte, setCzte]           = useState(true);
  const [idp,  setIdp]            = useState(true);
  const [months, setMonths]       = useState(9);
  const profileLES = useProfileLES();
  const [basePay, setBasePay]     = useState(() => Math.round(profileLES?.basePay || 2500));
  const [homeCosts, setHomeCosts] = useState(1200);
  const [goal, setGoal]           = useState(10000);

  const specialPays = useUserStore((s) => s.specialPays);
  const hasDependents = useUserStore((s) => s.hasSpouse || (s.numChildren ?? 0) > 0);

  // Hostile Fire Pay and IDP are one entitlement: with the toggle on, count the higher once.
  const hostileFire = specialPays.filter((p) => p.type === 'hostile_fire').reduce((s, p) => s + p.monthlyAmount, 0);
  const specialPaysTotal = specialPays.reduce((s, p) => s + p.monthlyAmount, 0) - (idp ? hostileFire : 0);
  const idpMonthly  = idp ? Math.max(IDP_MONTHLY, hostileFire) : 0;

  // Allowances keep coming while deployed, so they belong in income next to the
  // home expenses they pay for. None of them are taxable.
  const bah = Math.round(profileLES?.bah ?? 0);
  const bas = Math.round(profileLES?.bas ?? 0);
  const fsa = hasDependents && months > 1 ? 300 : 0;
  const taxableIncome = basePay + idpMonthly + specialPaysTotal;
  const deployIncome  = taxableIncome + bah + bas + fsa;
  const deployExpenses = homeCosts;

  // Take-home math, so deployment and home are compared on the same footing.
  // Federal income tax is estimated with the app's own bracket function (single filer). In a combat
  // zone, basic pay and IDP are excluded from income tax (enlisted; officers have a cap this screen
  // does not model), FICA is still withheld.
  const monthlyFedTax = (gross: number) => estimateAnnualFedTax(gross * 12, false, 0) / 12;
  const taxDeployed = czte ? 0 : monthlyFedTax(taxableIncome);
  const taxSavings  = czte ? monthlyFedTax(taxableIncome) : 0; // tax avoided vs. paying on the same income
  const fica = ficaMonthly(basePay); // only basic pay is FICA wages for the military

  const deployMonthlySavings = deployIncome - taxDeployed - fica - deployExpenses;
  const totalSavings = deployMonthlySavings * months;

  // SDP: only available while deployed to a combat zone; up to $10K deposited, 10% annual,
  // for months/12 of the deployment. Never negative (no deposit if there is no surplus).
  const sdpPrincipal = czte ? Math.max(0, Math.min(10000, totalSavings)) : 0;
  const sdpInterest  = sdpPrincipal * SDP_RATE * (months / 12);

  // taxSavings is already inside totalSavings (deployMonthlySavings has no tax in a combat zone);
  // it is shown only to explain where part of the surplus comes from.
  const totalWithSdp = totalSavings + sdpInterest;
  const goalPct = goal > 0 ? Math.min(1, totalWithSdp / goal) : 0;

  return (
    <ThemedView style={{ flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back"
          onPress={() => (router.back())}
          style={styles.back}>
          <ThemedText style={[styles.backChevron, { color: tc.primaryText }]}>‹</ThemedText>
        </Pressable>
        <ThemedText style={styles.title}>Deployment Savings</ThemedText>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        automaticallyAdjustKeyboardInsets
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}
        showsVerticalScrollIndicator={false}>

        {/* Hero */}
        <ThemedView type="backgroundElement" style={styles.heroBanner}>
          <ThemedText style={styles.heroEyebrow}>SERVICE MEMBER</ThemedText>
          <ThemedText style={[styles.heroTitle, { color: tc.textPrimary }]}>Deployment Wealth Builder</ThemedText>
          <ThemedText style={[styles.heroBody, { color: tc.textHint }]}>
            Deployment is your best financial opportunity. Low expenses, extra pay, tax breaks. Make it count.
          </ThemedText>
        </ThemedView>

        {/* Toggles */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>DEPLOYMENT TYPE</ThemedText>
          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <ThemedText style={[styles.toggleTitle, { color: tc.textPrimary }]}>Combat Zone (CZTE)</ThemedText>
              <ThemedText style={[styles.toggleDesc, { color: tc.textHint }]}>
                Your basic pay and imminent danger pay are excluded from federal income tax in a designated combat zone (officers have a cap). FICA still applies.
              </ThemedText>
            </View>
            <Switch
              value={czte}
              onValueChange={setCzte}
              trackColor={{ true: Brand.success }}
              thumbColor={czte ? '#fff' : '#555'}
            />
          </View>
          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <ThemedText style={[styles.toggleTitle, { color: tc.textPrimary }]}>Hostile Fire / IDP</ThemedText>
              <ThemedText style={[styles.toggleDesc, { color: tc.textHint }]}>
                Imminent Danger Pay: up to $275/month for qualifying locations.
              </ThemedText>
            </View>
            <Switch
              value={idp}
              onValueChange={setIdp}
              trackColor={{ true: Brand.success }}
              thumbColor={idp ? '#fff' : '#555'}
            />
          </View>
        </ThemedView>

        {/* Inputs */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>YOUR DEPLOYMENT NUMBERS</ThemedText>
          <Stepper label="Deployment length" value={months} step={1} min={1} max={18} onChange={setMonths} unit="mo" />
          <Stepper label="Monthly base pay" value={basePay} step={100} min={0} max={15000} onChange={setBasePay} />
          <Stepper label="Monthly expenses (back home)" value={homeCosts} step={50} min={0} max={5000} onChange={setHomeCosts} />
          <Stepper label="Savings goal" value={goal} step={1000} min={0} max={100000} onChange={setGoal} />
        </ThemedView>

        {/* Monthly breakdown */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>MONTHLY INCOME BREAKDOWN</ThemedText>
          <Row label="Base pay" value={fmt(basePay)} />
          {idp && <Row label="IDP / Hostile Fire Pay" value={fmt(idpMonthly)} color={Brand.success} />}
          {bah > 0 && <Row label="BAH (from profile)" value={fmt(bah)} />}
          {bas > 0 && <Row label="BAS (from profile)" value={fmt(bas)} />}
          {fsa > 0 && <Row label="Family Separation Allowance" value={fmt(fsa)} />}
          {specialPaysTotal > 0 && <Row label="Special pays (from profile)" value={fmt(specialPaysTotal)} />}
          {czte && <Row label="Federal tax avoided (CZTE)" value={fmt(taxSavings)} color={Brand.success} sub="estimated, already counted in your surplus" />}
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <Row label="FICA (Social Security + Medicare)" value={`−${fmt(fica)}`} />
          {!czte && <Row label="Federal income tax (estimated)" value={`−${fmt(taxDeployed)}`} sub="no combat zone exclusion" />}
          <Row label="Monthly expenses" value={`−${fmt(homeCosts)}`} />
          <Row
            label="Monthly surplus"
            value={fmt(deployMonthlySavings)}
            bold
            color={deployMonthlySavings >= 0 ? Brand.tactical : Brand.danger}
          />
        </ThemedView>

        {/* Total projection */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>DEPLOYMENT TOTAL PROJECTION ({months} MONTHS)</ThemedText>

          <View style={[styles.bigNumCard, { backgroundColor: tc.background }]}>
            <ThemedText style={[styles.bigNumLabel, { color: tc.tactical }]}>ESTIMATED SAVED</ThemedText>
            <ThemedText style={[styles.bigNum, { color: tc.tactical }]}>{fmt(totalWithSdp)}</ThemedText>
          </View>

          <Row label="Base savings (surplus × months)" value={fmt(totalSavings)} />
          {czte && <Row label="Of which federal tax avoided (CZTE)" value={fmt(taxSavings * months)} color={Brand.success} />}
          <Row
            label="SDP interest earned"
            value={fmt(sdpInterest)}
            color={Brand.accent}
            sub={`On ${fmt(sdpPrincipal)} deposit at 10% APR`}
          />
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <Row label="Total estimated saved" value={fmt(totalWithSdp)} bold color={Brand.tactical} />
        </ThemedView>

        {/* Goal tracker */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>GOAL TRACKER</ThemedText>
          <View style={styles.goalHeader}>
            <ThemedText style={[styles.goalLabel, { color: tc.textSecondary }]}>Target: {fmt(goal)}</ThemedText>
            <ThemedText style={[styles.goalPct, { color: goalPct >= 1 ? Brand.success : Brand.accent }]}>
              {Math.round(goalPct * 100)}%
            </ThemedText>
          </View>
          <View style={[styles.goalTrack, { backgroundColor: tc.surfaceInner }]}>
            <View style={[styles.goalFill, {
              width: `${Math.min(100, goalPct * 100)}%` as any,
              backgroundColor: goalPct >= 1 ? Brand.success : Brand.tactical,
            }]} />
          </View>
          {goalPct >= 1 && (
            <ThemedText style={[styles.goalAchieved, { color: tc.success }]}>🎖️ Goal achieved this deployment.</ThemedText>
          )}
          {goalPct < 1 && (
            <ThemedText style={[styles.goalGap, { color: tc.textHint }]}>
              {fmt(goal - totalWithSdp)} remaining — adjust monthly expenses or deployment length.
            </ThemedText>
          )}
        </ThemedView>

        {/* SDP explainer */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>SAVINGS DEPOSIT PROGRAM (SDP)</ThemedText>
          {[
            'Available to service members deployed to a designated combat zone.',
            'Earns 10% annual interest — guaranteed by the government. No market risk.',
            'You can deposit up to $10,000 during a single deployment.',
            'Interest accrues at 10% from deposit until 90 days after you leave the combat zone.',
            'Apply through your finance office or myPay. Start early in deployment.',
          ].map((tip, i) => (
            <View key={i} style={styles.tipRow}>
              <ThemedText style={[styles.tipBullet, { color: tc.success }]}>▸</ThemedText>
              <ThemedText style={[styles.tipText, { color: tc.textHint }]}>{tip}</ThemedText>
            </View>
          ))}
        </ThemedView>

        {/* Tax tips */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>CZTE MONEY MOVES</ThemedText>
          {[
            'Max your Roth IRA during deployment — CZTE pay does NOT count toward MAGI for Roth eligibility.',
            'Consider raising TSP. Roth stays capped at the yearly limit; only traditional tax-exempt combat pay can go above it. Earnings on those traditional dollars are taxed later.',
            'Pay down high-interest debt aggressively — you have zero expense friction.',
            'Build your 6-month emergency fund if you haven\'t already.',
          ].map((tip, i) => (
            <View key={i} style={styles.tipRow}>
              <ThemedText style={[styles.tipBullet, { color: tc.success }]}>▸</ThemedText>
              <ThemedText style={[styles.tipText, { color: tc.textHint }]}>{tip}</ThemedText>
            </View>
          ))}
        </ThemedView>

        <ThemedView type="backgroundElement" style={styles.disclaimer}>
          <ThemedText style={[styles.disclaimerText, { color: tc.textMuted }]}>
            Estimates only. Tax savings depend on your actual bracket, filing status, and deployment orders. Verify SDP eligibility with your finance office. Danger pay rates effective October 2026.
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
    borderLeftColor: '#2E7D32',
    gap: 4,
  },
  heroEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: '#4CAF50' },
  heroTitle: { fontSize: 20, fontWeight: '900' },
  heroBody: { fontSize: 12, lineHeight: 18, marginTop: 4 },

  card: { borderRadius: 4, padding: Spacing.three, gap: Spacing.two },
  cardLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 2 },

  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  toggleInfo: { flex: 1 },
  toggleTitle: { fontSize: 13, fontWeight: '700' },
  toggleDesc: { fontSize: 11, lineHeight: 15 },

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

  divider: { height: StyleSheet.hairlineWidth },

  dataRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  dataLabel: { fontSize: 12 },
  dataSub: { fontSize: 11 },
  dataValue: { fontSize: 13, fontFamily: 'Courier New' },

  bigNumCard: {
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Brand.tactical + '40',
    borderRadius: 4,
    padding: Spacing.three,
    gap: 4,
  },
  bigNumLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  bigNum: { fontSize: 26, lineHeight: 32, fontWeight: '900', fontFamily: 'Courier New' },

  goalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  goalLabel: { fontSize: 12 },
  goalPct: { fontSize: 16, fontWeight: '900', fontFamily: 'Courier New' },
  goalTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  goalFill: { height: '100%', borderRadius: 4 },
  goalAchieved: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  goalGap: { fontSize: 11 },

  tipRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  tipBullet: { fontSize: 11, marginTop: 2 },
  tipText: { flex: 1, fontSize: 12, lineHeight: 18 },

  disclaimer: { borderRadius: 4, padding: Spacing.two },
  disclaimerText: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
