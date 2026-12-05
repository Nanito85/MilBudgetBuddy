import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { PAY_GRADES, PayGrade } from '@/data/bah-rates';
import { BASIC_PAY_DATA_YEAR, getBasicPay } from '@/data/basic-pay-rates';
import { estimateAnnualFedTax, FEDERAL_TAX_DATA_YEAR } from '@/data/federal-tax';
import { getRetirementExemptAnnual, getRetirementStateTaxRate, getStateTaxInfo, RETIREMENT_TAX_EXEMPT_STATES, stateTaxBadge, US_STATES } from '@/data/state-tax';
import { BreakEvenChart } from '@/features/retirement/components/BreakEvenChart';
import { NumberStepper } from '@/features/retirement/components/NumberStepper';
import { BRSCard, High3Card } from '@/features/retirement/components/RetirementSummaryCard';
import { calcRetirement, formatMoney, govtMatchRate } from '@/features/retirement/utils/retirementCalc';
import { GradePicker } from '@/features/pcs/components/GradePicker';
import { BottomTabInset, Brand, Spacing } from '@/constants/theme';
import { useThemeColors } from '@/hooks/use-theme';
import { monthlyCompensation } from '@/features/va/utils/vaDisabilityCalc';
import { useUserStore } from '@/store/user.store';

type RetirementSystem = 'both' | 'high3' | 'brs';

const CONTRIB_STEPS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15];
const RETURN_STEPS  = [4, 5, 6, 7, 8, 9, 10];
const VA_RATINGS    = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

export default function RetirementCalculatorScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tc = useThemeColors();

  const profilePayGrade  = useUserStore((s) => s.payGrade);
  const profileYos       = useUserStore((s) => s.yos);
  const profileDateOfRank = useUserStore((s) => s.dateOfRank);
  // This entire screen only models the two MILITARY retirement systems
  // (legacy High-3 and BRS) — 20-year cliff vesting, High-3 average basic
  // pay, TSP matched under BRS rules, CRDP/VA offset, etc. A pure civilian
  // (serviceStatus === 'civilian', never served — see lesCalc.ts's
  // isCivilianOnly) is under FERS instead: a completely different
  // three-legged structure (FERS Basic Benefit ~1%/1.1% per year of civilian
  // high-3 salary + Social Security + TSP, with its own MRA-based vesting/
  // eligibility rules) that this screen doesn't model at all. Nothing here
  // previously warned a civilian that the numbers on screen don't apply to
  // them — this app has no FERS retirement calculator yet (a real future
  // feature, out of scope for this pass), so the safest fix short of
  // building one is a clear banner rather than silently letting a civilian
  // read High-3/BRS numbers as if they were their own pension math.
  const serviceStatus = useUserStore((s) => s.serviceStatus);
  const isCivilianOnly = serviceStatus === 'civilian';

  const [grade, setGrade] = useState<PayGrade>(profilePayGrade ?? 'E7');
  // Grade the member holds today — distinct from "grade" (grade at retirement)
  // above. Without this, "Current Basic Pay" and the TSP contribution preview
  // were silently computed from the RETIREMENT grade instead of today's grade,
  // overstating both for anyone who hasn't yet reached their planned final grade.
  const [currentGrade, setCurrentGrade] = useState<PayGrade>(profilePayGrade ?? 'E5');
  const [currentAge, setCurrentAge] = useState(30);
  const [currentYOS, setCurrentYOS] = useState(profileYos || 10);
  // Pre-fill from the profile's "Date of Current Rank" (same field Profile ›
  // Personal Info collects and labels "Used for High-3 calculator") instead
  // of always defaulting to a generic 3 — that label was previously false,
  // since nothing actually read dateOfRank anywhere in the app.
  const [yearsAtGrade, setYearsAtGrade] = useState(() => {
    if (!profileDateOfRank || !/^\d{4}-\d{2}-\d{2}$/.test(profileDateOfRank)) return 3;
    const years = Math.floor((Date.now() - new Date(profileDateOfRank).getTime()) / (365.25 * 24 * 3600 * 1000));
    return years >= 0 ? Math.min(years, profileYos || 10) : 3;
  });
  // Detailed (promotion-aware) High-3 — only meaningful when yearsAtGrade < 3.
  // Defaults to one grade below `grade`; re-synced whenever `grade` changes
  // so it never silently points at a grade the member picked previously.
  const [previousGrade, setPreviousGrade] = useState<PayGrade>(() => {
    const idx = PAY_GRADES.indexOf(grade);
    return PAY_GRADES[Math.max(0, idx - 1)];
  });
  useEffect(() => {
    const idx = PAY_GRADES.indexOf(grade);
    setPreviousGrade(PAY_GRADES[Math.max(0, idx - 1)]);
  }, [grade]);
  const [retirementYOS, setRetirementYOS] = useState(20);
  // Anyone who entered service on/after 2018-01-01 is automatically BRS, so
  // start them there; everyone else may be either (2018 opt-in), so compare.
  const profileEnlisted = useUserStore((s) => s.dateOfEnlistment);
  const [system, setSystem] = useState<RetirementSystem>(
    profileEnlisted && profileEnlisted >= '2018-01-01' ? 'brs' : 'both',
  );
  // Start at the member's own TSP percent (nearest step) instead of a fixed 5%; falls back to 5%.
  const [tspContribIdx, setTspContribIdx] = useState(() => {
    const own = useUserStore.getState().tspContribPct;
    if (typeof own !== 'number' || own <= 0) return 4;
    let best = 0;
    CONTRIB_STEPS.forEach((v, i) => { if (Math.abs(v - own) < Math.abs(CONTRIB_STEPS[best] - own)) best = i; });
    return best;
  });
  const [tspReturnIdx, setTspReturnIdx] = useState(3);    // 7%
  const [vaRating, setVaRating] = useState(0);
  // Family + state pre-fill from the profile but stay editable here — the
  // state a member retires TO is often not the one they're stationed in.
  const profileHasSpouse = useUserStore((s) => s.hasSpouse);
  const profileNumChildren = useUserStore((s) => s.numChildren);
  const profileState = useUserStore((s) => s.stateResidence);
  const [married, setMarried] = useState(!!profileHasSpouse);
  const [numChildren, setNumChildren] = useState(profileNumChildren ?? 0);
  const [retireState, setRetireState] = useState<string | undefined>(profileState);
  const [stateOpen, setStateOpen] = useState(false);

  const tspContribRate = CONTRIB_STEPS[tspContribIdx] / 100;
  const tspAnnualReturn = RETURN_STEPS[tspReturnIdx] / 100;
  const gMatchPct = govtMatchRate(tspContribRate) * 100;

  const result = calcRetirement({
    grade,
    retirementYOS,
    currentAge,
    currentYOS,
    tspContribRate,
    tspAnnualReturn,
    yearsAtGrade,
    previousGrade,
  });

  const showHigh3 = system === 'both' || system === 'high3';
  const showBRS   = system === 'both' || system === 'brs';

  const currentPay = getBasicPay(currentGrade, currentYOS);

  // VA disability — same canonical rate table as the dedicated VA Disability calculator
  const vaMonthly = monthlyCompensation(vaRating, married, numChildren);
  const pensionMonthly = showHigh3 ? result.high3.monthlyPension : result.brs.monthlyPension;
  // CRDP: ≥50% rating = full pension + full VA (concurrent receipt, no offset)
  // <50% rating = retirement pay offset by VA amount; net income same as pension (VA portion is tax-free)
  const crdpEligible = vaRating >= 50;
  const combinedMonthly = crdpEligible ? pensionMonthly + vaMonthly : pensionMonthly;

  // Taxes on the pension. Under the <50% offset the waived portion of
  // retirement pay is replaced by tax-free VA comp, so only the remainder
  // is taxable. Assumes the pension is the household's only taxable income
  // (no spouse wages, no second career) — a floor, not a ceiling, on tax.
  const taxablePensionMonthly = crdpEligible || vaRating === 0
    ? pensionMonthly
    : Math.max(0, pensionMonthly - vaMonthly);
  const annualTaxable = taxablePensionMonthly * 12;
  const fedTaxMonthly = estimateAnnualFedTax(annualTaxable, married, numChildren) / 12;
  const stateRate = getRetirementStateTaxRate(retireState);
  const stateTaxMonthly = Math.max(0, taxablePensionMonthly - getRetirementExemptAnnual(retireState) / 12) * stateRate;
  const stateInfo = getStateTaxInfo(retireState);
  const stateExempt = !!retireState && RETIREMENT_TAX_EXEMPT_STATES.has(retireState);
  const afterTaxPensionMonthly = pensionMonthly - fedTaxMonthly - stateTaxMonthly;
  // VA comp is tax-free; under the offset it's already inside pensionMonthly.
  const afterTaxTotalMonthly = afterTaxPensionMonthly + (crdpEligible ? vaMonthly : 0);

  return (
    <ThemedView style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back"
          onPress={() => (router.back())}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
          <ThemedText style={styles.backChevron}>‹</ThemedText>
        </Pressable>
        <View style={styles.headerText}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.eyebrow}>
            TOOLS
          </ThemedText>
          <ThemedText style={styles.title}>Retirement Calculator</ThemedText>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: BottomTabInset + Spacing.five }]}
        showsVerticalScrollIndicator={false}>

        {isCivilianOnly && (
          <View style={[styles.section, { paddingBottom: 0 }]}>
            <View style={[styles.matchBanner, { backgroundColor: `${Brand.warning}15` }]}>
              <ThemedText type="small" style={{ color: tc.warning, fontWeight: '600' }}>
                This calculator models MILITARY retirement (High-3 / BRS) only. As a civilian GS employee you&apos;re under FERS instead — a different pension formula (≈1%–1.1% × years × civilian high-3 salary), plus Social Security and TSP, with its own eligibility rules. FERS isn&apos;t modeled in this app yet, so the numbers below don&apos;t apply to you.
              </ThemedText>
            </View>
          </View>
        )}

        {/* YOUR SERVICE */}
        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
            YOUR SERVICE
          </ThemedText>
          <ThemedView type="backgroundElement" style={styles.card}>
            <View style={styles.cardPadded}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Current Grade
              </ThemedText>
              <GradePicker selected={currentGrade} onSelect={setCurrentGrade} />
            </View>
            <View style={styles.divider} />
            <View style={styles.cardPadded}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Current Basic Pay
              </ThemedText>
              <ThemedText style={[styles.payPreview, { color: tc.primaryText }]}>
                {formatMoney(currentPay)}/mo
              </ThemedText>
            </View>
            <View style={styles.divider} />
            <View style={styles.cardPadded}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Grade at Retirement
              </ThemedText>
              <GradePicker selected={grade} onSelect={setGrade} />
            </View>
            <View style={styles.divider} />
            <View style={[styles.cardPadded, styles.stepperGroup]}>
              <NumberStepper
                label="Current age"
                value={currentAge}
                min={18}
                max={60}
                onChange={setCurrentAge}
                unit="yrs"
              />
              <NumberStepper
                label="Current years of service"
                value={currentYOS}
                min={0}
                max={39}
                onChange={(v) => {
                  setCurrentYOS(v);
                  if (retirementYOS <= v) setRetirementYOS(v + 1);
                }}
                unit="YOS"
              />
              <NumberStepper
                label={`Years at ${grade} (date of rank)`}
                value={yearsAtGrade}
                min={0}
                max={currentYOS}
                onChange={setYearsAtGrade}
                unit="yrs"
              />
              <NumberStepper
                label="Planned years at retirement"
                value={retirementYOS}
                min={Math.max(20, currentYOS + 1)}
                max={40}
                onChange={setRetirementYOS}
                unit="YOS"
              />
            </View>
            {yearsAtGrade < 3 && (
              <View style={[styles.cardPadded, { paddingTop: 0 }]}>
                <View style={[styles.matchBanner, { backgroundColor: `${Brand.warning}15` }]}>
                  <ThemedText type="small" style={{ color: tc.warning, fontWeight: '600' }}>
                    High-3 note: You&apos;ve been at {grade} for {yearsAtGrade} yr{yearsAtGrade !== 1 ? 's' : ''}, so part of your High-3 window was spent at your previous grade. Select it below for a Detailed estimate — otherwise this uses the Quick Estimate ({grade} the whole 36 months), which runs a bit high.
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: Spacing.two, marginBottom: Spacing.one }}>
                  PREVIOUS GRADE (before {grade})
                </ThemedText>
                <GradePicker selected={previousGrade} onSelect={setPreviousGrade} />
              </View>
            )}
          </ThemedView>

          {/* Quick stats */}
          <View style={styles.quickStats}>
            <ThemedView type="backgroundElement" style={styles.quickStat}>
              <ThemedText style={[styles.quickStatVal, { color: tc.primaryText }]}>
                {result.retirementAge}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Age at retirement</ThemedText>
            </ThemedView>
            <ThemedView type="backgroundElement" style={styles.quickStat}>
              <ThemedText style={[styles.quickStatVal, { color: tc.primaryText }]}>
                {result.yearsToRetirement}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Years remaining</ThemedText>
            </ThemedView>
          </View>
        </View>

        {/* RETIREMENT SYSTEM */}
        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
            RETIREMENT SYSTEM
          </ThemedText>
          <View style={styles.systemToggle}>
            {([['both','Compare Both'],['high3','High-3 Only'],['brs','BRS Only']] as [RetirementSystem, string][]).map(([val, label]) => (
              <Pressable
                key={val}
                onPress={() => setSystem(val)}
                accessibilityRole="radio"
                accessibilityState={{ selected: system === val }}
                style={[styles.systemBtn, system === val && styles.systemBtnActive]}>
                <ThemedText style={[styles.systemBtnText, system === val && styles.systemBtnTextActive]}>
                  {label}
                </ThemedText>
              </Pressable>
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.systemNote}>
            Members who joined on/after Jan 1, 2018 are automatically in BRS. Members who joined
            on/before Dec 31, 2017 are grandfathered into legacy High-3 — unless they had under 12
            years of service as of Dec 31, 2017 (or, for Reserve/Guard, under 4,320 retirement
            points) and elected to opt into BRS during the one-time enrollment window, Jan 1 – Dec
            31, 2018. That 2018 window is the only time anyone could choose BRS over High-3.
          </ThemedText>
        </View>

        {/* TSP SETTINGS (BRS) */}
        {showBRS && (
          <View style={styles.section}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
              TSP SETTINGS (BRS)
            </ThemedText>
            <ThemedView type="backgroundElement" style={styles.card}>
              <View style={[styles.cardPadded, styles.stepperGroup]}>
                {/* Contribution rate */}
                <View style={styles.sliderRow}>
                  <View style={styles.sliderLabelBlock}>
                    <ThemedText style={styles.sliderLabel}>Your contribution</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatMoney(currentPay * tspContribRate)}/mo
                    </ThemedText>
                  </View>
                  <ThemedText style={[styles.sliderValue, { color: tc.primaryText }]}>
                    {CONTRIB_STEPS[tspContribIdx]}%
                  </ThemedText>
                </View>
                <View style={styles.chipRow}>
                  {CONTRIB_STEPS.map((pct, idx) => (
                    <Pressable
                      key={pct}
                      onPress={() => setTspContribIdx(idx)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: tspContribIdx === idx }}
                      style={[styles.pctChip, tspContribIdx === idx && styles.pctChipActive]}>
                      <ThemedText style={[styles.pctChipText, tspContribIdx === idx && styles.pctChipTextActive]}>
                        {pct}%
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>

                {/* Government match */}
                <View style={[styles.matchBanner, { backgroundColor: `${Brand.success}15` }]}>
                  <ThemedText type="small" style={{ color: tc.success, fontWeight: '600' }}>
                    Gov&apos;t match: {gMatchPct.toFixed(1)}% → +{formatMoney(currentPay * govtMatchRate(tspContribRate))}/mo free money
                  </ThemedText>
                </View>

                <View style={styles.divider} />

                {/* Return rate */}
                <View style={styles.sliderRow}>
                  <View style={styles.sliderLabelBlock}>
                    <ThemedText style={styles.sliderLabel}>Expected annual return</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      S&P 500 historical avg ≈ 10% (7% inflation-adjusted)
                    </ThemedText>
                  </View>
                  <ThemedText style={[styles.sliderValue, { color: tc.primaryText }]}>
                    {RETURN_STEPS[tspReturnIdx]}%
                  </ThemedText>
                </View>
                <View style={styles.chipRow}>
                  {RETURN_STEPS.map((pct, idx) => (
                    <Pressable
                      key={pct}
                      onPress={() => setTspReturnIdx(idx)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: tspReturnIdx === idx }}
                      style={[styles.pctChip, tspReturnIdx === idx && styles.pctChipActive]}>
                      <ThemedText style={[styles.pctChipText, tspReturnIdx === idx && styles.pctChipTextActive]}>
                        {pct}%
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              </View>
            </ThemedView>
          </View>
        )}

        {/* RESULTS */}
        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
            RESULTS
          </ThemedText>

          {showHigh3 && (
            <High3Card result={result.high3} retirementAge={result.retirementAge} />
          )}

          {showBRS && (
            <BRSCard
              result={result.brs}
              retirementAge={result.retirementAge}
              monthlyDiff={result.monthlyPensionDiff}
            />
          )}

          {system === 'both' && (
            <BreakEvenChart
              retirementAge={result.retirementAge}
              breakEvenAge={result.breakEvenAge}
              breakEvenYears={result.breakEvenYearsAfterRetirement}
            />
          )}
        </View>

        {/* VA DISABILITY */}
        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
            VA DISABILITY &amp; TAXES (OPTIONAL)
          </ThemedText>
          <ThemedView type="backgroundElement" style={styles.card}>
            <View style={styles.cardPadded}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Combined VA Rating (rates from Dec 2026)
              </ThemedText>
              <View style={styles.chipRow}>
                {VA_RATINGS.map((r) => (
                  <Pressable
                    key={r}
                    onPress={() => setVaRating(r)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: vaRating === r }}
                    style={[styles.pctChip, vaRating === r && styles.pctChipActive]}>
                    <ThemedText style={[styles.pctChipText, vaRating === r && styles.pctChipTextActive]}>
                      {r}%
                    </ThemedText>
                  </Pressable>
                ))}
              </View>

              <View style={styles.divider} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Marital status
              </ThemedText>
              <View style={styles.systemToggle}>
                {([[false, 'Single'], [true, 'Married']] as [boolean, string][]).map(([val, label]) => (
                  <Pressable
                    key={label}
                    onPress={() => setMarried(val)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: married === val }}
                    style={[styles.systemBtn, married === val && styles.systemBtnActive]}>
                    <ThemedText style={[styles.systemBtnText, married === val && styles.systemBtnTextActive]}>
                      {label}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
              <NumberStepper
                label="Dependent children"
                value={numChildren}
                min={0}
                max={10}
                onChange={setNumChildren}
                unit="kids"
              />
              <ThemedText type="small" themeColor="textSecondary">
                {vaRating > 0 && vaRating < 30
                  ? 'VA pays no dependent add-on below a 30% rating. Marital status still sets your tax filing status.'
                  : 'Spouse and children raise VA pay at 30% and above, and married filing sets the tax brackets.'}
              </ThemedText>

              <View style={styles.divider} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                State you&apos;ll retire in
              </ThemedText>
              <Pressable
                onPress={() => setStateOpen((o) => !o)}
                accessibilityRole="button"
                accessibilityLabel={`State you'll retire in: ${stateInfo ? stateInfo.name : 'none selected'}`}
                accessibilityState={{ expanded: stateOpen }}
                style={[styles.dropdownBtn, stateOpen && { borderColor: Brand.primary }]}>
                <ThemedText style={styles.dropdownText}>
                  {stateInfo ? `${stateInfo.name} (${stateInfo.code})` : 'Select a state'}
                </ThemedText>
                <ThemedText style={styles.dropdownChevron}>{stateOpen ? '▲' : '▼'}</ThemedText>
              </Pressable>
              {stateOpen && (
                <ScrollView style={styles.dropdownList} nestedScrollEnabled showsVerticalScrollIndicator>
                  {US_STATES.map((s) => (
                    <Pressable
                      key={s.code}
                      onPress={() => { setRetireState(s.code); setStateOpen(false); }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: retireState === s.code }}
                      style={[styles.dropdownRow, retireState === s.code && { backgroundColor: `${Brand.primary}20` }]}>
                      <ThemedText style={[styles.dropdownText, retireState === s.code && { fontWeight: '700' }]}>
                        {s.name} ({s.code})
                      </ThemedText>
                      {stateTaxBadge(s.code, true) && (
                        <ThemedText type="small" style={{ color: tc.success, fontWeight: '600' }}>{stateTaxBadge(s.code, true)}</ThemedText>
                      )}
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {stateInfo && (
                <ThemedText type="small" themeColor="textSecondary">
                  {stateInfo.name}: {stateExempt
                    ? 'military retirement pay is not taxed by the state.'
                    : `about ${(stateRate * 100).toFixed(2)}% effective state tax on your pension (partial exemptions or age/income breaks may lower it).`}
                </ThemedText>
              )}

              <View style={styles.divider} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                ESTIMATED PENSION AFTER TAXES
              </ThemedText>
              <View style={styles.sliderRow}>
                <ThemedText style={styles.sliderLabel}>Gross pension ({showHigh3 ? 'High-3' : 'BRS'}{system === 'both' ? ', pick BRS Only to see BRS' : ''})</ThemedText>
                <ThemedText style={styles.sliderLabel}>{formatMoney(pensionMonthly)}/mo</ThemedText>
              </View>
              <View style={styles.sliderRow}>
                <ThemedText style={styles.sliderLabel}>Federal tax ({FEDERAL_TAX_DATA_YEAR}, {married ? 'married' : numChildren > 0 ? 'head of household' : 'single'})</ThemedText>
                <ThemedText style={styles.sliderLabel}>−{formatMoney(fedTaxMonthly)}/mo</ThemedText>
              </View>
              <View style={styles.sliderRow}>
                <ThemedText style={styles.sliderLabel}>State tax{retireState ? ` (${retireState})` : ' (pick a state)'}</ThemedText>
                <ThemedText style={styles.sliderLabel}>−{formatMoney(stateTaxMonthly)}/mo</ThemedText>
              </View>
              <View style={styles.sliderRow}>
                <ThemedText style={styles.sliderLabel}>Pension after tax</ThemedText>
                <ThemedText style={[styles.sliderValue, { color: tc.accent }]}>
                  {formatMoney(afterTaxPensionMonthly)}/mo
                </ThemedText>
              </View>
              {crdpEligible && (
                <View style={styles.sliderRow}>
                  <ThemedText style={styles.sliderLabel}>Pension after tax + tax-free VA</ThemedText>
                  <ThemedText style={[styles.sliderValue, { color: tc.accent }]}>
                    {formatMoney(afterTaxTotalMonthly)}/mo
                  </ThemedText>
                </View>
              )}
              <ThemedText type="small" themeColor="textSecondary">
                Assumes the pension is your only taxable income and uses the standard deduction. SBP premiums, Medicare/TRICARE fees and other income are not included.
              </ThemedText>

              {vaRating > 0 && (
                <>
                  <View style={styles.divider} />
                  <View style={styles.sliderRow}>
                    <View style={styles.sliderLabelBlock}>
                      <ThemedText style={styles.sliderLabel}>VA Compensation ({vaRating}%)</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        Tax-free monthly payment
                      </ThemedText>
                    </View>
                    <ThemedText style={[styles.sliderValue, { color: tc.tactical, fontSize: 20 }]}>
                      {formatMoney(vaMonthly)}/mo
                    </ThemedText>
                  </View>

                  <View style={[styles.matchBanner, { backgroundColor: crdpEligible ? `${Brand.success}15` : `${Brand.warning}15` }]}>
                    <ThemedText type="small" style={{ color: crdpEligible ? Brand.success : Brand.warning, fontWeight: '600' }}>
                      {crdpEligible
                        ? `✓ CRDP eligible (≥50%): Full retirement + Full VA — no offset. You receive both.`
                        : `⚠ Rating <50%: Retirement pay is offset by VA amount. Net income ≈ pension amount (but VA portion is tax-free).`}
                    </ThemedText>
                  </View>

                  <View style={styles.divider} />
                  <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                    COMBINED MONTHLY INCOME AT RETIREMENT
                  </ThemedText>
                  <View style={styles.sliderRow}>
                    <ThemedText style={styles.sliderLabel}>
                      {crdpEligible ? 'Pension + VA' : 'Net income (offset)'}
                    </ThemedText>
                    <ThemedText style={[styles.sliderValue, { color: tc.accent }]}>
                      {formatMoney(combinedMonthly)}/mo
                    </ThemedText>
                  </View>
                  {crdpEligible && (
                    <View style={styles.quickStats}>
                      <ThemedView type="backgroundElement" style={styles.quickStat}>
                        <ThemedText style={[styles.quickStatVal, { fontSize: 18, color: tc.primaryText }]}>
                          {formatMoney(pensionMonthly)}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">Pension/mo</ThemedText>
                      </ThemedView>
                      <ThemedView type="backgroundElement" style={styles.quickStat}>
                        <ThemedText style={[styles.quickStatVal, { fontSize: 18, color: tc.tactical }]}>
                          {formatMoney(vaMonthly)}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">VA comp/mo</ThemedText>
                      </ThemedView>
                      <ThemedView type="backgroundElement" style={styles.quickStat}>
                        <ThemedText style={[styles.quickStatVal, { fontSize: 18, color: tc.accent }]}>
                          {formatMoney(combinedMonthly)}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">Total/mo</ThemedText>
                      </ThemedView>
                    </View>
                  )}
                </>
              )}
            </View>
          </ThemedView>
        </View>

        {/* Disclaimer */}
        <ThemedText type="small" themeColor="textSecondary" style={styles.disclaimer}>
          Pay data is from {BASIC_PAY_DATA_YEAR} DoD tables. Projections use your current pay grade
          as a proxy for the high-3 average (assumes same grade for last 3 years). TSP projections
          assume constant monthly contributions and a fixed annual return. Actual results depend
          on promotions, grade changes, and market performance. Consult your installation&apos;s
          financial readiness office for official guidance.
        </ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
    gap: Spacing.two,
  },
  backBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  backChevron: { fontSize: 28, fontWeight: '300', lineHeight: 34 },
  headerText: { gap: 1 },
  eyebrow: { fontSize: 11, letterSpacing: 1, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: '700', lineHeight: 26 },
  pressed: { opacity: 0.6 },
  content: { paddingHorizontal: Spacing.three, gap: Spacing.three },
  section: { gap: Spacing.two },
  sectionLabel: { letterSpacing: 0.8, paddingHorizontal: Spacing.one },
  card: { borderRadius: Spacing.three, overflow: 'hidden' },
  cardPadded: { padding: Spacing.three, gap: Spacing.two + 2 },
  stepperGroup: { gap: Spacing.three },
  fieldLabel: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(128,128,128,0.2)', marginHorizontal: Spacing.three },
  payPreview: { fontSize: 20, fontWeight: '700', color: Brand.primary },
  quickStats: { flexDirection: 'row', gap: Spacing.two },
  quickStat: { flex: 1, borderRadius: Spacing.three, padding: Spacing.three, alignItems: 'center', gap: Spacing.one },
  quickStatVal: { fontSize: 26, fontWeight: '800', lineHeight: 30 },
  systemToggle: { flexDirection: 'row', gap: Spacing.two },
  systemBtn: {
    flex: 1,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
    alignItems: 'center',
    backgroundColor: 'rgba(128,128,128,0.12)',
  },
  systemBtnActive: { backgroundColor: Brand.primary },
  systemBtnText: { fontSize: 12, fontWeight: '600' },
  systemBtnTextActive: { color: '#FFFFFF' },
  systemNote: { lineHeight: 18 },
  sliderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  sliderLabelBlock: { flex: 1, gap: 2 },
  sliderLabel: { fontSize: 15, fontWeight: '500' },
  sliderValue: { fontSize: 22, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  pctChip: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one + 2,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(128,128,128,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pctChipActive: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  // Explicit lineHeight so it scales with Settings > Text Size — a bare
  // fontSize alone doesn't, so at larger sizes the pill's fixed padding
  // stopped being enough room and its rounded border clipped the letters.
  pctChipText: { fontSize: 13, lineHeight: 17, fontWeight: '500' },
  pctChipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  matchBanner: { borderRadius: Spacing.two, padding: Spacing.two },
  dropdownBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
    borderRadius: Spacing.two,
    borderWidth: 1,
    borderColor: 'rgba(128,128,128,0.25)',
  },
  dropdownChevron: { fontSize: 12, lineHeight: 16 },
  dropdownList: {
    maxHeight: 240,
    borderRadius: Spacing.two,
    borderWidth: 1,
    borderColor: 'rgba(128,128,128,0.25)',
  },
  dropdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
  },
  dropdownText: { fontSize: 15, lineHeight: 20 },
  disclaimer: {
    textAlign: 'center',
    lineHeight: 18,
    fontSize: 12,
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.two,
  },
});
