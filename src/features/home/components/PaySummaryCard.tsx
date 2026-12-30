import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { TacticalCard } from '@/components/TacticalCard';
import { ThemedText } from '@/components/themed-text';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { bahYearOn } from '@/data/bah-rates';
import { BASIC_PAY_DATA_YEAR } from '@/data/basic-pay-rates';
import { FEDERAL_TAX_DATA_YEAR } from '@/data/federal-tax';
import { LIMITS_YEAR } from '@/data/annual-limits';
import { getStateTaxInfo, RETIREMENT_TAX_EXEMPT_STATES } from '@/data/state-tax';
import { FontOverride } from '@/components/font-override';
import { EditPayModal } from '@/features/home/components/EditPayModal';
import { LESBreakdown, fmtPay } from '@/features/home/utils/lesCalc';
import { useUserStore } from '@/store/user.store';
import { useThemeColors } from '@/hooks/use-theme';
import { parseAmount } from '@/utils/parseAmount';

// What the "rates out of date" notice says. Built from what the app actually
// holds for this year, so it never claims a table is missing when it isn't
// (2027 BAH, tax brackets and TSP limits switch over by date on Jan 1, while
// basic pay and BAS wait for DFAS to publish them).
export function outdatedRatesMessage(year: number): string {
  const current: string[] = [];
  if (bahYearOn() === year) current.push('BAH');
  if (FEDERAL_TAX_DATA_YEAR === year) current.push('federal tax brackets');
  if (LIMITS_YEAR === year) current.push('TSP limits');
  const pending = `This estimate still uses ${BASIC_PAY_DATA_YEAR} basic pay and BAS. The ${year} pay raise and BAS rates aren't in the app yet, and will arrive in an update once DFAS publishes them.`;
  const done = current.length
    ? ` Your ${current.length > 1 ? current.slice(0, -1).join(', ') + ' and ' + current[current.length - 1] : current[0]} ${current.length > 1 ? 'are' : 'is'} already ${year}.`
    : '';
  return `${pending}${done} Until then, your LES in myPay shows your actual pay.`;
}

// ── Row helper ────────────────────────────────────────────────────────────────

interface RowProps {
  label: string;
  value: string;
  positive?: boolean;
  negative?: boolean;
  bold?: boolean;
  indent?: boolean;
  overridden?: boolean;
  // Shows a small "ⓘ" next to the label that opens an explanatory alert —
  // for a line whose $0.00 could otherwise read as "not considered" rather
  // than "considered and came out to zero" (e.g. state tax in a no-tax or
  // retirement-exempt state).
  onInfoPress?: () => void;
}

function Row({ label, value, positive, negative, bold, indent, overridden, onInfoPress }: RowProps) {
  const tc = useThemeColors();
  const valueColor = positive ? Brand.tactical : negative ? Brand.danger : tc.textPrimary;
  return (
    <View style={[rowStyles.row, indent && rowStyles.indent]}>
      <ThemedText
        style={[
          rowStyles.label,
          { color: tc.textSecondary },
          bold && [rowStyles.labelBold, { color: tc.textPrimary }],
          indent && rowStyles.labelDim,
        ]}>
        {label}{overridden ? ' ✎' : ''}
      </ThemedText>
      {onInfoPress && (
        <Pressable accessibilityRole="button" onPress={onInfoPress} hitSlop={8}>
          <ThemedText style={[rowStyles.infoIcon, { color: tc.textMuted }]}>ⓘ</ThemedText>
        </Pressable>
      )}
      <View style={[rowStyles.dotLine, { backgroundColor: tc.borderColor }]} />
      <ThemedText style={[rowStyles.value, bold && rowStyles.valueBold, { color: valueColor }]}>
        {value}
      </ThemedText>
    </View>
  );
}

const rowStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3, gap: 4 },
  indent: { paddingLeft: Spacing.two },
  label: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5, minWidth: 120 },
  labelBold: { fontWeight: '700', fontSize: 12 },
  labelDim: { opacity: 0.7 },
  dotLine: { flex: 1, height: StyleSheet.hairlineWidth, marginBottom: 1 },
  value: { fontSize: 13, fontWeight: '700', fontFamily: Fonts.data, letterSpacing: 0.5 },
  valueBold: { fontSize: 14 },
  infoIcon: { fontSize: 12 },
});

// ── Main Card ─────────────────────────────────────────────────────────────────

interface Props {
  breakdown: LESBreakdown;
}

export function PaySummaryCard({ breakdown }: Props) {
  const tc = useThemeColors();
  const [expanded,   setExpanded]   = useState(false);
  const [spouseOpen, setSpouseOpen] = useState(false);
  const [showEdit,   setShowEdit]   = useState(false);

  const ratesOutdated       = BASIC_PAY_DATA_YEAR < new Date().getFullYear();
  const lesOverrides        = useUserStore((s) => s.lesOverrides);
  const spouseMonthlyIncome = useUserStore((s) => s.spouseMonthlyIncome);
  const setSpouseMonthlyIncome = useUserStore((s) => s.setSpouseMonthlyIncome);
  const housingStatus       = useUserStore((s) => s.housingStatus);
  const stateResidence      = useUserStore((s) => s.stateResidence);

  const bahLabel = breakdown.bahOverridden
    ? (breakdown.isOha ? 'OHA' : 'BAH')
    : breakdown.isOha
      ? `OHA${breakdown.ohaApproximate ? ' (APPROX.)' : ''}`
      : housingStatus === 'barracks'
        ? 'BAH (PARTIAL — BARRACKS)'
        : housingStatus === 'on_base_family_housing'
          ? 'BAH (ON-BASE HOUSING)'
          : 'BAH';

  const [spouseInput, setSpouseInput] = useState(
    spouseMonthlyIncome > 0 ? String(spouseMonthlyIncome) : '',
  );

  // Active duty is paid semi-monthly (1st and 15th); military retired pay is
  // a single monthly disbursement. Dividing a retiree's monthly net by 2
  // fabricated a second "paycheck" that DFAS never actually sends — this
  // drives every "per paycheck" figure below, including the quick bar.
  // Drill pay is likewise one deposit per drill weekend, not semi-monthly.
  const singleMonthlyPay   = breakdown.isRetiredPay || breakdown.isDrillPay;
  // GS civilians are paid every two weeks: 26 checks a year.
  const isCivilianPay      = breakdown.alsoGsCivilian && !breakdown.isRetiredPay;
  const payPeriodsPerMonth = singleMonthlyPay ? 1 : isCivilianPay ? 26 / 12 : 2;
  // Net shown on screen = the gross shown minus the deductions shown. Rounding the exact net on its own
  // could leave the card $1 off from its own rows (gross 635 - deductions 109 showed net 525, not 526).
  const displayNet        = Math.round(breakdown.grossPay) - Math.round(breakdown.totalDeductions);
  const perPaycheck       = displayNet / payPeriodsPerMonth;
  // Spouse income's own pay cadence isn't tracked separately (there's no
  // spouse-pay-period field in the data model) — it's still shown on the
  // active-duty semi-monthly cadence here since that's the only one this
  // app currently models for a second income.
  const spousePerPaycheck = spouseMonthlyIncome / payPeriodsPerMonth;
  const householdMonthly  = displayNet + spouseMonthlyIncome;
  const householdPerCheck = householdMonthly / payPeriodsPerMonth;
  const hasSpouseIncome   = spouseMonthlyIncome > 0;

  const stateTaxExplanation = (() => {
    const outsideInfo = getStateTaxInfo(stateResidence);
    if (breakdown.stateTax > 0) {
      const base = `Estimated state income tax on your ${breakdown.isRetiredPay ? 'retired pay' : breakdown.isDrillPay ? 'drill pay' : breakdown.alsoGsCivilian && breakdown.basePay === 0 ? 'GS pay' : 'base pay'}, based on your state of residence in Profile.`;
      return !breakdown.isRetiredPay && outsideInfo?.exemptWhenStationedOutside
        ? `${base} ${outsideInfo.name} only taxes active-duty pay while you're stationed in ${outsideInfo.name} (or your duty station isn't set). If you're stationed elsewhere, update your duty station in Profile.`
        : base;
    }
    if (!stateResidence) {
      return 'No state of residence is set in Profile, so state tax can’t be estimated. Add it in Profile › Edit Personal to see an estimate here.';
    }
    const info = getStateTaxInfo(stateResidence);
    const stateName = info?.name ?? stateResidence;
    if (breakdown.isRetiredPay && RETIREMENT_TAX_EXEMPT_STATES.has(stateResidence)) {
      return info?.effectiveRate === 0
        ? `${stateName} has no state income tax, so your retired pay isn’t taxed at the state level.`
        : `${stateName} fully exempts military retired pay from state income tax, even though it taxes other income.`;
    }
    if (!breakdown.isRetiredPay && info?.exemptWhenStationedOutside) {
      return `${stateName} doesn’t tax active-duty pay while you’re stationed outside ${stateName}.${info.note ? ` (${info.note}.)` : ''}`;
    }
    if (info?.militaryExempt) {
      return info.effectiveRate === 0
        ? `${stateName} has no state income tax.`
        : `${stateName} exempts active-duty military pay from state income tax.`;
    }
    return `${stateName} state tax on this income currently estimates to $0.`;
  })();

  const hasOverrides = !!(
    lesOverrides.bahOverride != null ||
    lesOverrides.basOverride != null ||
    lesOverrides.basePayOverride != null ||
    lesOverrides.extraIncome.length > 0 ||
    lesOverrides.extraDeductions.length > 0
  );

  function commitSpouseIncome() {
    const parsed = parseAmount(spouseInput);
    setSpouseMonthlyIncome(isNaN(parsed) ? 0 : Math.round(parsed));
  }

  return (
    <TacticalCard accentColor={Brand.accent} cornerSize={14} style={styles.card}>
      {/* Header bar */}
      <View style={[styles.headerBar, { backgroundColor: tc.surface, borderBottomColor: tc.borderColor }]}>
        <View style={styles.headerLeft}>
          <View style={styles.headerDot} />
          <ThemedText type="label" style={[styles.headerLabel, { color: tc.textHint }]}>PAY STATEMENT // EST.</ThemedText>
          {hasOverrides && (
            <View style={styles.overrideBadge}>
              <ThemedText style={[styles.overrideBadgeTxt, { color: tc.accent }]}>ADJUSTED</ThemedText>
            </View>
          )}
        </View>
        {/* Which year's pay tables this is. Turns amber once the calendar
            year has moved past them (e.g. on Jan 1 before a rate update
            ships) so last year's numbers never pass as current. */}
        <Pressable accessibilityRole="button"
          disabled={!ratesOutdated}
          onPress={() => Alert.alert('Some rates are still last year’s', outdatedRatesMessage(new Date().getFullYear()))}>
          <ThemedText type="label" style={[styles.headerLabel, { color: ratesOutdated ? tc.warning : tc.textHint }]}>
            {ratesOutdated ? `⚠ ${BASIC_PAY_DATA_YEAR} RATES` : `${BASIC_PAY_DATA_YEAR} RATES`}
          </ThemedText>
        </Pressable>
      </View>

      {/* Net pay hero */}
      <View style={styles.hero}>
        <View>
          <ThemedText type="label" style={[styles.netLabel, { color: tc.textHint }]}>
            {breakdown.isRetiredPay ? 'EST. NET (MONTHLY)' : breakdown.isDrillPay ? 'EST. NET DRILL PAY (MONTHLY)' : 'EST. NET / PAYCHECK'}
          </ThemedText>
          <ThemedText style={[styles.netAmount, { color: tc.accent }]}>{fmtPay(perPaycheck)}</ThemedText>
          {/* Retired pay is one deposit a month — repeating the same number
              as a second "/ month" line would just be confusing, not
              informative, so it's only shown for the semi-monthly schedule. */}
          {!singleMonthlyPay && (
            <ThemedText style={[styles.netMonthly, { color: tc.textHint }]}>
              {fmtPay(displayNet)}<ThemedText style={[styles.netMonthlyUnit, { color: tc.textMuted }]}> / month</ThemedText>
            </ThemedText>
          )}
        </View>
        <View style={styles.heroRight}>
          <Pressable accessibilityRole="button" onPress={() => setExpanded((v) => !v)} style={styles.expandBtn} hitSlop={12}>
            <ThemedText style={[styles.expandIcon, { color: tc.textMuted }]}>{expanded ? '▲' : '▼'}</ThemedText>
            <ThemedText type="label" style={[styles.expandLabel, { color: tc.textMuted }]}>{expanded ? 'HIDE' : 'DETAIL'}</ThemedText>
          </Pressable>
          <Pressable accessibilityRole="button"
            onPress={() => setShowEdit(true)}
            style={[styles.editLesBtn, { borderColor: tc.borderColor }, hasOverrides && styles.editLesBtnActive]}>
            <ThemedText style={[styles.editLesTxt, { color: tc.textHint }, hasOverrides && { color: tc.accent }]}>
              ✎ EDIT
            </ThemedText>
          </Pressable>
        </View>
      </View>

      {!breakdown.housingResolved && (
        <Pressable onPress={() => setShowEdit(true)} style={styles.housingWarn} accessibilityRole="button">
          <ThemedText style={[styles.housingWarnText, { color: tc.warning }]}>
            ⚠ {breakdown.isOha ? 'OHA' : 'BAH'} isn&apos;t available for your duty station, so it&apos;s shown as $0 and your take-home is too low.
            Check your duty station in Profile, or tap here to enter your {breakdown.isOha ? 'OHA' : 'BAH'} from your LES.
          </ThemedText>
        </Pressable>
      )}

      {breakdown.bahProtectedRate != null && (
        <Pressable onPress={() => setShowEdit(true)} style={styles.housingWarn} accessibilityRole="button">
          <ThemedText style={[styles.housingWarnText, { color: tc.textSecondary }]}>
            BAH here went down this year. If you have not moved and your grade and dependents are the same, you keep last
            year&apos;s {fmtPay(breakdown.bahProtectedRate)}/mo (rate protection). Tap here to enter it.
          </ThemedText>
        </Pressable>
      )}

      {breakdown.retiredFromReserve && (
        <View style={styles.housingWarn}>
          <ThemedText style={[styles.housingWarnText, { color: tc.textSecondary }]}>
            Guard and Reserve retired pay normally starts at age 60 (earlier with qualifying active service). Not drawing it
            yet? This is what it would be, not money you have now.
          </ThemedText>
        </View>
      )}

      {/* Household combined bar */}
      {hasSpouseIncome && !expanded && (
        <View style={styles.householdBar}>
          <View style={styles.householdItem}>
            <ThemedText style={[styles.householdLabel, { color: tc.textMuted }]}>YOUR CHECK</ThemedText>
            <ThemedText style={[styles.householdValue, { color: tc.accent }]}>{fmtPay(perPaycheck)}</ThemedText>
          </View>
          <ThemedText style={[styles.householdPlus, { color: tc.textMuted }]}>+</ThemedText>
          <View style={styles.householdItem}>
            <ThemedText style={[styles.householdLabel, { color: tc.textMuted }]}>SPOUSE CHECK</ThemedText>
            <ThemedText style={[styles.householdValue, { color: '#208AEF' }]}>{fmtPay(spousePerPaycheck)}</ThemedText>
          </View>
          <ThemedText style={[styles.householdPlus, { color: tc.textMuted }]}>=</ThemedText>
          <View style={styles.householdItem}>
            <ThemedText style={[styles.householdLabel, { color: tc.textMuted }]}>HOUSEHOLD</ThemedText>
            <ThemedText style={[styles.householdValue, { color: tc.success }]}>{fmtPay(householdPerCheck)}</ThemedText>
          </View>
        </View>
      )}

      {/* Quick bar */}
      {!expanded && (
        <View style={[styles.quickBar, { borderTopColor: tc.borderColor }]}>
          <View style={styles.quickItem}>
            <ThemedText type="label" style={[styles.quickLabel, { color: tc.textMuted }]}>GROSS</ThemedText>
            <ThemedText style={[styles.quickValue, { color: tc.tactical }]}>{fmtPay(breakdown.grossPay / payPeriodsPerMonth)}</ThemedText>
          </View>
          <View style={[styles.quickSep, { backgroundColor: tc.borderColor }]} />
          <View style={styles.quickItem}>
            <ThemedText type="label" style={[styles.quickLabel, { color: tc.textMuted }]}>DEDUCTIONS</ThemedText>
            <ThemedText style={[styles.quickValue, { color: Brand.danger }]}>-{fmtPay(breakdown.totalDeductions / payPeriodsPerMonth)}</ThemedText>
          </View>
          <View style={[styles.quickSep, { backgroundColor: tc.borderColor }]} />
          <View style={styles.quickItem}>
            <ThemedText type="label" style={[styles.quickLabel, { color: tc.textMuted }]}>TSP</ThemedText>
            <ThemedText style={[styles.quickValue, { color: tc.accent }]}>{fmtPay(breakdown.tsp / payPeriodsPerMonth)}</ThemedText>
          </View>
        </View>
      )}

      {/* Expanded detail */}
      {expanded && (
        <View style={styles.detail}>
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />

          <ThemedText type="label" style={[styles.sectionHead, { color: tc.tactical }]}>{'// ENTITLEMENTS (MONTHLY)'}</ThemedText>
          <Row
            label={breakdown.isRetiredPay
              ? `RETIRED PAY (${breakdown.retiredPayPct}% OF HIGH-3)`
              : breakdown.isDrillPay ? `DRILL PAY (${breakdown.drillsPerMonth} DRILLS)` : 'BASE PAY'}
            value={fmtPay(breakdown.basePay)} indent positive overridden={breakdown.basePayOverridden}
          />
          {/* A retiree draws no BAH/BAS (no active-duty housing/subsistence
              allowance) — hide these rows entirely unless manually overridden,
              rather than showing a confusing "$0" for something that
              structurally doesn't apply anymore. */}
          {(!singleMonthlyPay || breakdown.bahOverridden) && (
            <Row label={bahLabel} value={fmtPay(breakdown.bah)} indent positive overridden={breakdown.bahOverridden} />
          )}
          {(!singleMonthlyPay || breakdown.basOverridden) && (
            <Row label="BAS" value={fmtPay(breakdown.bas)} indent positive overridden={breakdown.basOverridden} />
          )}
          {breakdown.colaTracked && (
            <Row label={breakdown.colaTaxable ? 'COLA (TAXABLE)' : 'COLA'} value={fmtPay(breakdown.cola)} indent positive />
          )}
          {breakdown.isDeployed && (
            <Row label="IMMINENT DANGER PAY (IDP)" value={fmtPay(breakdown.idp)} indent positive />
          )}
          {breakdown.familySeparated && (
            <>
              <Row label="FAMILY BAH" value={fmtPay(breakdown.familyBah)} indent positive />
              <Row label="FAMILY SEP. ALLOWANCE (FSA)" value={fmtPay(breakdown.fsa)} indent positive />
            </>
          )}
          {breakdown.alsoGsCivilian && (
            <Row label="GS CIVILIAN PAY" value={fmtPay(breakdown.gsGrossMonthly)} indent positive />
          )}
          {breakdown.vaDisability > 0 && (
            <Row
              label={`VA DISABILITY (${breakdown.vaRatingPct}%, TAX-FREE)`}
              value={fmtPay(breakdown.vaDisability)}
              indent positive
              onInfoPress={() => Alert.alert('VA Disability', breakdown.vaWaiver > 0
                ? 'VA compensation is tax-free. Because retired pay and VA pay only stack (CRDP) with 20+ years and a 50%+ rating, the same amount is deducted from your retired pay (the "VA waiver") — shown under deductions.'
                : 'VA compensation is tax-free and paid on top of your other income.')}
            />
          )}
          {breakdown.specialPays > 0 && (
            <Row label="SPECIAL PAYS" value={fmtPay(breakdown.specialPays)} indent positive />
          )}
          {breakdown.extraIncomeItems.map(item => (
            <Row key={item.id} label={item.label.toUpperCase()} value={fmtPay(item.amount)} indent positive />
          ))}
          <Row label="GROSS PAY"    value={fmtPay(breakdown.grossPay)}   bold positive />

          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />

          <ThemedText type="label" style={[styles.sectionHead, { color: tc.tactical }]}>{'// DEDUCTIONS (MONTHLY)'}</ThemedText>
          <Row label="FICA (SS + MED)"  value={`-${fmtPay(breakdown.fica)}`}     indent negative />
          <Row label="FED TAX (EST.)"   value={`-${fmtPay(breakdown.fedTax)}`}   indent negative />
          {breakdown.isCzte && breakdown.czteExcluded > 0 && (
            <ThemedText type="label" style={[styles.disclaimer, { color: tc.tactical, marginTop: -Spacing.one }]}>
              ✓ COMBAT ZONE — {fmtPay(breakdown.czteExcluded)} of base pay excluded from fed/state income tax this month (FICA still applies)
            </ThemedText>
          )}
          {/* Always shown, even at $0.00 — a hidden row here used to read as
              "state tax wasn't considered" when it was actually calculated
              and came out to zero (no state selected, a no-income-tax
              state, or a state that exempts military retired pay). The info
              icon explains which of those applies instead of the member
              having to dig through their profile to find out. */}
          <Row
            label="STATE TAX (EST.)"
            value={breakdown.stateTax > 0 ? `-${fmtPay(breakdown.stateTax)}` : '$0'}
            indent negative={breakdown.stateTax > 0}
            onInfoPress={() => Alert.alert('State Tax', stateTaxExplanation)}
          />
          {/* Retired pay isn't TSP-eligible (see lesCalc.ts) — showing a
              "$0" TSP row for a retiree implies it's a live decision to
              make, when it structurally doesn't apply anymore. */}
          {(!breakdown.isRetiredPay || breakdown.tsp > 0) && (
            <>
              {breakdown.traditionalTsp > 0 && <Row label="TSP (TRADITIONAL)" value={`-${fmtPay(breakdown.traditionalTsp)}`} indent negative />}
              {breakdown.rothTsp > 0       && <Row label="TSP (ROTH)"        value={`-${fmtPay(breakdown.rothTsp)}`}        indent negative />}
              {breakdown.tsp === 0         && <Row label="TSP CONTRIB"       value="$0"                                      indent negative />}
              {breakdown.tspCapped && (
                <ThemedText type="label" style={[styles.disclaimer, { color: tc.textMuted }]}>
                  Held to the yearly IRS limit, spread over 12 months. Age 50+ catch-up is not included.
                </ThemedText>
              )}
              {breakdown.tspBrsZeroHint && (
                <ThemedText type="label" style={[styles.disclaimer, { color: tc.warning }]}>
                  Members under the Blended Retirement System are enrolled in TSP automatically, at 5% (3% if enrolled before Oct 1, 2020), unless they opted out. If yours isn&apos;t 0%, set it in Edit pay.
                </ThemedText>
              )}
              {breakdown.tspGovernment > 0 && (
                <Row
                  label="SERVICE TSP (NOT DEDUCTED)"
                  value={`+${fmtPay(breakdown.tspGovernment)}`}
                  indent
                  onInfoPress={() => Alert.alert('Service TSP contribution', 'Under the Blended Retirement System your service puts 1% of basic pay into your TSP, and after 2 years of service matches what you put in: dollar for dollar on the first 3%, then 50 cents on the dollar on the next 2%. Putting in 5% gets the full 5% from the service. This money goes into your TSP account; it is not part of your paycheck.')}
                />
              )}
            </>
          )}
          {breakdown.sgli > 0  && <Row label="SGLI"          value={`-${fmtPay(breakdown.sgli)}`}   indent negative />}
          {breakdown.fsgli > 0 && <Row label="FSGLI (SPOUSE)" value={`-${fmtPay(breakdown.fsgli)}`} indent negative />}
          {breakdown.fsgliNotSet && (
            <Row
              label="FSGLI (SPOUSE)"
              value="NOT SET"
              indent
              onInfoPress={() => Alert.alert('Spouse life insurance (FSGLI)', 'If your spouse is a civilian, they are covered for $100,000 automatically and the premium comes out of your pay: $4.00 to $40.00 a month depending on their age. A military spouse is not covered unless you enrolled them. Set it in Edit pay so your take-home is right.')}
            />
          )}
          {breakdown.sbp > 0   && (
            <Row
              label="SBP (SURVIVOR BENEFIT)"
              value={`-${fmtPay(breakdown.sbp)}`}
              indent negative
              onInfoPress={() => Alert.alert('Survivor Benefit Plan', 'You elected SBP coverage — 6.5% of your covered retired pay is deducted each month so your spouse/beneficiary can receive a 55% annuity if you die first. Change this in Profile.')}
            />
          )}
          {breakdown.vaWaiver > 0 && <Row label="VA WAIVER (OFFSET TO RETIRED PAY)" value={`-${fmtPay(breakdown.vaWaiver)}`} indent negative />}
          {breakdown.dental > 0 && <Row label="DENTAL (TDP)" value={`-${fmtPay(breakdown.dental)}`} indent negative />}
          {breakdown.fers > 0 && (
            <Row
              label={`FERS RETIREMENT (${breakdown.fersRatePct}%)`}
              value={`-${fmtPay(breakdown.fers)}`}
              indent negative
              onInfoPress={() => Alert.alert('FERS Contribution', 'Your required FERS pension contribution, taken out of every GS paycheck: 0.8% if you were hired before 2013, 3.1% if hired in 2013, 4.4% if hired in 2014 or later. Health insurance (FEHB) isn’t included — add your premium with ✎ EDIT → deductions.')}
            />
          )}
          {breakdown.extraDeductionItems.map(item => (
            <Row key={item.id} label={item.label.toUpperCase()} value={`-${fmtPay(item.amount)}`} indent negative />
          ))}
          <Row label="TOTAL DEDUCTIONS" value={`-${fmtPay(breakdown.totalDeductions)}`} bold negative />

          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />

          <Row label="MONTHLY NET"      value={fmtPay(displayNet)}   bold />
          {/* Retired pay is a single monthly deposit — there's no second
              "paycheck" to break out, so this row would just repeat
              MONTHLY NET above under a misleading "÷2" label. */}
          {!singleMonthlyPay && (
            <Row label="PER PAYCHECK (÷2)" value={fmtPay(perPaycheck)}        bold />
          )}

          {hasSpouseIncome && (
            <>
              <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
              <ThemedText type="label" style={[styles.sectionHead, { color: tc.tactical }]}>{'// HOUSEHOLD COMBINED'}</ThemedText>
              <Row label="YOUR NET/MO"        value={fmtPay(displayNet)}   indent positive />
              <Row label="SPOUSE INCOME/MO"   value={fmtPay(spouseMonthlyIncome)} indent positive />
              <Row label="HOUSEHOLD MONTHLY"  value={fmtPay(householdMonthly)}   bold positive />
              <Row label="HOUSEHOLD / CHECK"  value={fmtPay(householdPerCheck)}  bold />
            </>
          )}

          {breakdown.familySeparated && !breakdown.familyBahResolved && (
            <ThemedText type="label" style={[styles.disclaimer, { color: Brand.danger, marginTop: Spacing.one }]}>
              ⚠ FAMILY LOCATION NOT SET — SET IT IN PROFILE TO SEE THEIR ACTUAL BAH HERE
            </ThemedText>
          )}

          {breakdown.isRetiredPay && !breakdown.basePayOverridden && breakdown.retiredHigh3 > 0 && (
            <ThemedText type="label" style={[styles.disclaimer, { color: tc.textHint, marginTop: Spacing.one }]}>
              {`RETIRED PAY MATH: HIGH-3 ${fmtPay(breakdown.retiredHigh3)} × ${breakdown.retiredPayPct}% (${breakdown.retiredFromReserve ? 'RESERVE POINTS ÷ 360' : 'YEARS'} × ${(breakdown.retiredAccrualRate * 100).toFixed(1)}%)`}
              {breakdown.retiredColaFactor > 1.0001 ? ` = ${fmtPay(breakdown.retiredInitialMonthly)} AT RETIREMENT × ${breakdown.retiredColaFactor.toFixed(3)} COLAS = ${fmtPay(breakdown.basePay)}` : ` = ${fmtPay(breakdown.basePay)}`}
            </ThemedText>
          )}
          <ThemedText type="label" style={[styles.disclaimer, { color: tc.textMuted }]}>
            * ESTIMATE ONLY — VERIFY AT MYPAY.DFAS.MIL{'\n'}
            {breakdown.isRetiredPay
              ? `RETIRED PAY EXCLUDES BAH/BAS (NOT PAID TO RETIREES). ${breakdown.retiredPayFromHistory ? 'BASED ON YOUR RETIREMENT DATE: HIGH-3 FROM THAT ERA’S PAY TABLES PLUS ANNUAL RETIREE COLAS SINCE.' : 'ADD YOUR RETIREMENT DATE IN PROFILE FOR A MORE ACCURATE FIGURE.'}`
              : breakdown.isDrillPay
                ? 'DRILL PAY ONLY — NO BAH/BAS WHILE NOT ON ORDERS. ON ORDERS OR AGR? TURN IT ON IN PROFILE.'
                : hasOverrides ? '✎ SOME VALUES MANUALLY ADJUSTED FROM LES' : 'SET HOME STATE IN PROFILE FOR STATE TAX ESTIMATE'}
          </ThemedText>
        </View>
      )}

      {/* Spouse income entry */}
      <Pressable accessibilityRole="button" onPress={() => setSpouseOpen((v) => !v)} style={[styles.spouseToggle, { borderTopColor: tc.borderColor }]}>
        <ThemedText style={styles.spouseToggleIcon}>{hasSpouseIncome ? '👫' : '+'}</ThemedText>
        <ThemedText style={[styles.spouseToggleLabel, { color: tc.textHint }]}>
          {hasSpouseIncome ? `SPOUSE INCOME: ${fmtPay(spouseMonthlyIncome)}/mo` : 'ADD SPOUSE INCOME'}
        </ThemedText>
        <ThemedText style={[styles.spouseToggleChevron, { color: tc.textMuted }]}>{spouseOpen ? '▲' : '▼'}</ThemedText>
      </Pressable>

      {spouseOpen && (
        <View style={[styles.spousePanel, { borderTopColor: tc.borderColor }]}>
          <ThemedText style={styles.spousePanelLabel}>SPOUSE MONTHLY TAKE-HOME</ThemedText>
          <View style={[styles.spouseInputRow, { backgroundColor: tc.background, borderColor: tc.borderColor }]}>
            <ThemedText style={styles.spouseDollar}>$</ThemedText>
            <TextInput
              style={[styles.spouseInput, { color: tc.textPrimary }]}
              value={spouseInput}
              onChangeText={setSpouseInput}
              onBlur={commitSpouseIncome}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor={tc.textMuted}
              returnKeyType="done"
              onSubmitEditing={commitSpouseIncome}
            />
            <Pressable accessibilityRole="button" style={styles.spouseSaveBtn} onPress={() => { commitSpouseIncome(); setSpouseOpen(false); }}>
              <ThemedText style={styles.spouseSaveBtnText}>SAVE</ThemedText>
            </Pressable>
            {hasSpouseIncome && (
              <Pressable accessibilityRole="button" style={styles.spouseClearBtn} onPress={() => { setSpouseMonthlyIncome(0); setSpouseInput(''); setSpouseOpen(false); }}>
                <ThemedText style={styles.spouseClearBtnText}>CLEAR</ThemedText>
              </Pressable>
            )}
          </View>
          <ThemedText style={[styles.spousePanelNote, { color: tc.textMuted }]}>
            Enter after-tax monthly income. Used for household take-home display only.
          </ThemedText>
        </View>
      )}

      <FontOverride.Provider value={null}>
        <EditPayModal visible={showEdit} onClose={() => setShowEdit(false)} />
      </FontOverride.Provider>
    </TacticalCard>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 4 },
  headerBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.three, paddingVertical: Spacing.one + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerDot: { width: 6, height: 6, backgroundColor: Brand.accent, borderRadius: 1 },
  headerLabel: {},
  overrideBadge: {
    backgroundColor: Brand.accent + '20', borderRadius: 2,
    paddingHorizontal: 5, paddingVertical: 1,
  },
  overrideBadgeTxt: { fontSize: 7, fontWeight: '800', letterSpacing: 1 },

  hero: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.two,
  },
  netLabel: { marginBottom: 4 },
  netAmount: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5, fontFamily: Fonts.data },
  netMonthly: { fontSize: 12, fontWeight: '600', fontFamily: Fonts.data, marginTop: 2 },
  netMonthlyUnit: { fontSize: 10, fontWeight: '400' },

  heroRight: { alignItems: 'flex-end', gap: Spacing.one + 2 },
  expandBtn: { alignItems: 'center', gap: 2 },
  expandIcon: { fontSize: 14, lineHeight: 18 },
  expandLabel: { fontSize: 8 },
  editLesBtn: {
    borderWidth: 1, borderRadius: 3,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  editLesBtnActive: { borderColor: Brand.accent + '60' },
  editLesTxt: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },

  housingWarn: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  housingWarnText: { fontSize: 12, lineHeight: 17, fontWeight: '600' },

  householdBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'rgba(0,178,122,0.06)',
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Brand.success + '30',
    paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 4,
  },
  householdItem: { flex: 1, alignItems: 'center', gap: 2 },
  householdLabel: { fontSize: 7, fontWeight: '800', letterSpacing: 0.8 },
  householdValue: { fontSize: 13, fontWeight: '900', fontFamily: Fonts.data },
  householdPlus: { fontSize: 16, fontWeight: '300' },

  quickBar: {
    flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two,
  },
  quickItem: { flex: 1, alignItems: 'center', gap: 3 },
  quickSep: { width: StyleSheet.hairlineWidth },
  quickLabel: { fontSize: 8 },
  quickValue: { fontSize: 14, fontWeight: '700', fontFamily: Fonts.data },

  detail: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: 0 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.two },
  sectionHead: { marginBottom: Spacing.one, fontSize: 9 },
  disclaimer: { fontSize: 8, lineHeight: 12, marginTop: Spacing.two, letterSpacing: 0.8 },

  spouseToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
  },
  spouseToggleIcon: { fontSize: 14, lineHeight: 18 },
  spouseToggleLabel: { flex: 1, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  spouseToggleChevron: { fontSize: 10 },

  spousePanel: {
    paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(32,138,239,0.04)',
  },
  spousePanelLabel: { fontSize: 8, fontWeight: '800', letterSpacing: 1.2, color: '#208AEF', marginTop: Spacing.two },
  spouseInputRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
    borderWidth: 1,
    borderRadius: 3, paddingHorizontal: Spacing.two, paddingVertical: 6,
  },
  spouseDollar: { fontSize: 16, color: '#208AEF', fontWeight: '700' },
  spouseInput: { flex: 1, fontSize: 18, fontWeight: '700', fontFamily: Fonts.data, padding: 0 },
  spouseSaveBtn: { backgroundColor: '#208AEF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 3 },
  spouseSaveBtnText: { fontSize: 10, fontWeight: '800', color: '#fff', letterSpacing: 0.5 },
  spouseClearBtn: { borderWidth: 1, borderColor: Brand.danger, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 3 },
  spouseClearBtnText: { fontSize: 10, fontWeight: '800', color: Brand.danger, letterSpacing: 0.5 },
  spousePanelNote: { fontSize: 9, lineHeight: 13 },
});
