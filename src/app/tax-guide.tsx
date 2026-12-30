import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LinkedText } from '@/components/LinkedText';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { LIMITS_YEAR, TSP_CATCHUP_50, TSP_ELECTIVE_LIMIT, TSP_SUPER_CATCHUP_60_63, usd } from '@/data/annual-limits';
import { Brand, Spacing } from '@/constants/theme';
import { NO_INCOME_TAX_STATES, US_STATES } from '@/data/state-tax';
import { useThemeColors } from '@/hooks/use-theme';

// Built from the app's own state data so this guide can never disagree with the pay calculators.
const STATE_GROUPS = (() => {
  const named = (f: (s: (typeof US_STATES)[number]) => boolean) => US_STATES.filter(f).map((s) => s.name);
  const noTax = (s: (typeof US_STATES)[number]) => NO_INCOME_TAX_STATES.has(s.code);
  return {
    noTax: named(noTax),
    fullyExempt: named((s) => !noTax(s) && s.militaryExempt && !s.exemptWhenStationedOutside),
    outsideOnly: named((s) => !noTax(s) && !!s.exemptWhenStationedOutside),
    taxed: named((s) => !noTax(s) && !s.militaryExempt && !s.exemptWhenStationedOutside),
  };
})();

interface TaxSection {
  id: string;
  icon: string;
  title: string;
  summary: string;
  body: string;
  tip?: string;
}

const SECTIONS: TaxSection[] = [
  {
    id: 'czte',
    icon: '🪖',
    title: 'Combat Zone Tax Exclusion (CZTE)',
    summary: 'Basic pay earned while serving in a designated combat zone is fully excluded from federal income tax.',
    body:
      'Enlisted members and warrant officers: 100% of basic pay earned in a CZ month is excluded. Officers: capped at the highest enlisted pay plus special pays (e.g., hostile fire pay).\n\n' +
      'A month counts if you serve even one day in the combat zone. Hospitalization from CZ wounds also qualifies.\n\n' +
      'CURRENT COMBAT ZONES AND AREAS TREATED THE SAME (examples):\n' +
      '• Arabian Peninsula area: Iraq, Kuwait, Saudi Arabia, Oman, Bahrain, Qatar, UAE and nearby waters\n' +
      '• Direct support areas, including Jordan and Lebanon\n' +
      '• Afghanistan area and its support areas, including Djibouti and Yemen\n' +
      '• Kosovo area\n' +
      '• Sinai Peninsula\n' +
      '• Kenya, Mali, Burkina Faso and Chad (from July 2025)\n' +
      'Check irs.gov for the current list.\n\n' +
      'TAX-FREE PAYS DURING CZ SERVICE:\n' +
      '• Basic pay (enlisted: 100% | officers: capped)\n' +
      '• SRB / reenlistment bonuses earned during CZ month\n' +
      '• Imminent Danger Pay ($275/mo) or Hostile Fire Pay ($450/mo)\n' +
      '• TSP contributions: can contribute to Roth TSP from tax-free combat pay — powerful because the gains come out tax-free too',
    tip: 'If you contribute to Roth TSP from combat zone pay, those contributions AND their earnings are never taxed. Maximize Roth TSP contributions in CZ months.',
  },
  {
    id: 'state',
    icon: '🏛️',
    title: 'State Income Tax Exemptions',
    summary: `${STATE_GROUPS.noTax.length} states have no income tax and ${STATE_GROUPS.fullyExempt.length} more fully exempt active-duty pay. Others tax it, exempt it only while you are stationed elsewhere, or exempt part of it.`,
    body:
      'STATES WITH NO INCOME TAX (all residents benefit):\n' +
      STATE_GROUPS.noTax.join(', ') + '\n\n' +
      'STATES THAT FULLY EXEMPT ACTIVE DUTY MILITARY PAY (they still tax most other income):\n' +
      STATE_GROUPS.fullyExempt.join(', ') + '\n\n' +
      'STATES THAT EXEMPT ACTIVE DUTY PAY ONLY WHILE YOU ARE STATIONED OUTSIDE THE STATE:\n' +
      STATE_GROUPS.outsideOnly.join(', ') + '\n\n' +
      'STATES THAT TAX ACTIVE DUTY PAY (some exclude part of it, for example a set dollar amount of Guard/Reserve pay or combat zone pay; check your state):\n' +
      STATE_GROUPS.taxed.join(', ') + '\n\n' +
      'These lists come from the same state data the pay calculators use. State rules change; confirm with your state tax authority.\n\n' +
      'SCRA HOME STATE RULE:\n' +
      'Under SCRA §4001, you can maintain your state of domicile (home of record) for tax purposes regardless of where you are stationed. If your home state has no income tax, you can file there even while stationed in a high-tax state.',
    tip: 'Your state of domicile is where you intend to return after the military — not necessarily where you are stationed. Choosing a no-income-tax state as your domicile (if legitimate) can save thousands per year.',
  },
  {
    id: 'miltax',
    icon: '💻',
    title: 'MilTax — Free Federal and State Filing',
    summary: 'MilTax is the Department of Defense\'s free tax preparation and filing software, available to all active duty and most reserve members.',
    body:
      'MilTax is provided by Military OneSource and uses H&R Block tax software at no cost.\n\n' +
      'WHO CAN USE IT:\n' +
      '• Active duty service members\n' +
      '• National Guard and Reserve members (any activation status)\n' +
      '• Retired or honorably discharged members within 365 days of their end date\n' +
      '• Eligible family members\n\n' +
      'WHAT IT COVERS:\n' +
      '• Federal returns: all major forms (1040, Schedule A, D, etc.)\n' +
      '• State returns: up to three state returns at no cost\n' +
      '• Military-specific fields: combat pay exclusion, SGLI, BAH, BAS\n' +
      '• E-filing included\n\n' +
      'OTHER FREE OPTIONS:\n' +
      '• VITA (Volunteer Income Tax Assistance): in-person help on base, free\n' +
      '• IRS Free File: if AGI is $89,000 or under\n' +
      '• JAG / Legal Assistance: can review returns and advise',
    tip: 'Use MilTax if you have combat zone income, SGLI, or multiple state filings — standard commercial software often mishandles these military-specific items.',
  },
  {
    id: 'moving',
    icon: '🚚',
    title: 'PCS Move Deductions and Exclusions',
    summary: 'Service members can deduct unreimbursed PCS moving expenses. Government-paid moves are excluded from income.',
    body:
      'WHAT\'S EXCLUDED FROM INCOME:\n' +
      '• Government-funded HHG shipment: not taxable income\n' +
      '• DPS/GTC travel reimbursements for PCS: not taxable\n' +
      '• Advance Pay (MIHA/MIAP): not income\n\n' +
      'TAX BREAK FOR CIVILIAN SPOUSES:\n' +
      'Under the Military Spouses Residency Relief Act (MSRRA), a military spouse can maintain their state of domicile even when accompanying the service member to a new duty station. This means no state income tax in the new state if they maintain their original state domicile.\n\n' +
      'DITY/PPM MOVE TAX TREATMENT:\n' +
      '• The PPM incentive payment is taxable only to the extent it is more than your allowable moving expenses.\n' +
      '• Turn in receipts (rental truck, fuel, packing materials, tolls) with your PPM claim so less of the payment is taxed.\n\n' +
      'FORM 3903:\n' +
      'Active-duty members moving on PCS orders can still deduct qualified moving expenses that were not reimbursed. Meals and house-hunting do not count. Do not deduct the same expense twice.',
    tip: 'Track all out-of-pocket PCS expenses with receipts. Anything not reimbursed by the government may be deductible on Form 3903.',
  },
  {
    id: 'bah_bas',
    icon: '🏠',
    title: 'BAH and BAS Are Tax-Free',
    summary: 'Basic Allowance for Housing and Basic Allowance for Subsistence are not subject to federal or state income tax.',
    body:
      'WHAT\'S NOT TAXED:\n' +
      '• BAH (all types: with/without dependents, partial, OHA)\n' +
      '• BAS (both enlisted and officer rates)\n' +
      '• COLA (Cost of Living Allowance) — Alaska, Hawaii, OCONUS\n' +
      '• Clothing allowance\n' +
      '• Family separation allowance (FSA)\n\n' +
      'WHAT IS TAXABLE:\n' +
      '• Basic pay\n' +
      '• Hostile Fire / Imminent Danger Pay (tax-free only for combat zone months)\n' +
      '• Special pays (flight pay, sub pay, jump pay, ACIP, etc.)\n' +
      '• Reenlistment bonuses / SRB (unless earned in a CZ month)\n' +
      '• PPM/DITY incentive pay\n\n' +
      'WHY THIS MATTERS FOR FILING:\n' +
      'Your W-2 (DFAS) shows only taxable wages in Box 1. BAH and BAS are excluded. This is why military members\' W-2 Box 1 is often much lower than their total compensation.',
    tip: 'When applying for a mortgage or other loan, use your total compensation (basic pay + BAH + BAS + special pays) for qualification — lenders familiar with VA loans understand this.',
  },
  {
    id: 'sgli',
    icon: '🛡️',
    title: 'SGLI / VGLI Tax Treatment',
    summary: 'SGLI premiums come out of your pay every month. Death benefits are generally tax-free to beneficiaries.',
    body:
      'SGLI PREMIUMS:\n' +
      '• Deducted from your pay every month and shown on your LES.\n' +
      '• Do not count on them lowering your taxable income: MilBudgetBuddy treats SGLI as a deduction taken after tax. Compare Box 1 of your W-2 with your LES, or ask your finance office, to see how yours was reported.\n\n' +
      'SGLI DEATH BENEFIT:\n' +
      '• Up to $500,000 paid to beneficiaries (increased from $400,000 effective March 1, 2023).\n' +
      '• Generally not subject to federal income tax (IRC §101).\n' +
      '• Interest earned on the benefit after death is taxable.\n\n' +
      'VGLI (after separation):\n' +
      '• Premiums are billed to you directly instead of coming out of military pay.\n' +
      '• Death benefit still tax-free to beneficiaries.\n\n' +
      'TRAUMATIC SGLI (TSGLI):\n' +
      '• Payments for qualifying traumatic injuries are also excluded from gross income.',
    tip: 'Name beneficiaries carefully — SGLI proceeds pass outside your estate and are not controlled by your will. Update beneficiaries after marriage, divorce, or birth of a child.',
  },
  {
    id: 'extensions',
    icon: '📅',
    title: 'Tax Filing Extensions for Combat Zone',
    summary: 'Deployment to a combat zone automatically extends your IRS filing and payment deadlines.',
    body:
      'AUTOMATIC EXTENSION (IRC §7508):\n' +
      '• All IRS deadlines (filing, payment, audits, collection) are extended by the number of days in the combat zone PLUS 180 days.\n' +
      '• No form required — the extension is automatic.\n' +
      '• Applies to the service member AND their spouse (if filing jointly).\n' +
      '• No interest or penalty during the extension period.\n\n' +
      'EXAMPLE:\n' +
      'Deployed Jan 1 – Sep 30 (273 days in CZ). Extension = 273 + 180 = 453 days from April 15 deadline.\n\n' +
      'HOSPITALIZATION EXTENSION:\n' +
      'If hospitalized as a result of CZ service, the extension continues through the hospitalization period (up to 5 years for continuous hospitalization).\n\n' +
      'STATE EXTENSIONS:\n' +
      'Most states mirror the federal CZ extension — check with your state tax agency or JAG.',
    tip: 'Even with an extension, consider filing as soon as you return — if you\'re owed a refund, you won\'t receive it until you file. Extensions only apply to the deadline, not the refund.',
  },
  {
    id: 'tsp_tax',
    icon: '📊',
    title: 'TSP Tax Strategy',
    summary: 'Traditional TSP reduces taxable income now. Roth TSP grows tax-free. Combat zone Roth contributions are especially powerful.',
    body:
      'TRADITIONAL TSP:\n' +
      '• Contributions reduce your current taxable income (pre-tax).\n' +
      '• Withdrawals in retirement are taxed as ordinary income.\n' +
      '• Good when you expect to be in a lower tax bracket in retirement.\n\n' +
      'ROTH TSP:\n' +
      '• Contributions are after-tax — no upfront tax break.\n' +
      '• Qualified withdrawals in retirement are completely tax-free.\n' +
      '• Good for junior enlisted (low tax bracket now) and combat zone deployments.\n\n' +
      'COMBAT ZONE ROTH STRATEGY:\n' +
      'When contributing to Roth TSP from combat zone tax-excluded pay:\n' +
      '• The contribution is never taxed (excluded from income).\n' +
      '• The growth and qualified withdrawals are also tax-free.\n' +
      '• Result: truly tax-free money from input to output.\n\n' +
      `${LIMITS_YEAR} CONTRIBUTION LIMITS:\n` +
      `• Under 50: ${usd(TSP_ELECTIVE_LIMIT)}/year\n` +
      `• Age 50–59 & 64+: ${usd(TSP_ELECTIVE_LIMIT + TSP_CATCHUP_50)}/year (+${usd(TSP_CATCHUP_50)} catch-up)\n` +
      `• Age 60–63: ${usd(TSP_ELECTIVE_LIMIT + TSP_SUPER_CATCHUP_60_63)}/year (+${usd(TSP_SUPER_CATCHUP_60_63)} super catch-up, SECURE 2.0)`,
    tip: `If deploying to a combat zone: maximize Roth TSP contributions. It's the most tax-advantaged investing opportunity available — potentially ${usd(TSP_ELECTIVE_LIMIT)} in permanently tax-free growth per deployment.`,
  },
];

function SectionCard({ section }: { section: TaxSection }) {
  const [expanded, setExpanded] = useState(false);
  const tc = useThemeColors();
  return (
    <Pressable accessibilityRole="button"
      onPress={() => setExpanded((v) => !v)}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: tc.surface, borderColor: tc.borderColor },
        pressed && { opacity: 0.85 },
      ]}>
      <View style={styles.cardHeader}>
        <ThemedText style={styles.cardIcon}>{section.icon}</ThemedText>
        <View style={styles.cardMeta}>
          <ThemedText style={[styles.cardTitle, { color: tc.textPrimary }]}>{section.title.toUpperCase()}</ThemedText>
          <ThemedText style={[styles.cardSummary, { color: tc.textHint }]}>{section.summary}</ThemedText>
        </View>
        <ThemedText style={[styles.chevron, { color: tc.tactical }]}>{expanded ? '∧' : '∨'}</ThemedText>
      </View>
      {expanded && (
        <View style={styles.cardBody}>
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <LinkedText style={[styles.bodyText, { color: tc.textSecondary }]}>{section.body}</LinkedText>
          {section.tip && (
            <View style={styles.tipBox}>
              <ThemedText style={[styles.tipLabel, { color: tc.accent }]}>⚡ PRO TIP</ThemedText>
              <ThemedText style={[styles.tipText, { color: tc.textPrimary }]}>{section.tip}</ThemedText>
            </View>
          )}
        </View>
      )}
    </Pressable>
  );
}

export default function TaxGuideScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tc = useThemeColors();

  return (
    <ThemedView style={{ flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back"
          onPress={() => (router.back())}
          style={styles.back}>
          <ThemedText style={[styles.backChevron, { color: tc.primaryText }]}>‹</ThemedText>
        </Pressable>
        <ThemedText style={styles.title}>Military Tax Guide</ThemedText>
        <View style={{ width: 40 }} />
      </View>

      {/* Without an explicit flex:1 here, this ScrollView only sized itself
          to its own content instead of properly bounding to the remaining
          screen space below the header — the full guide just overflowed
          past the bottom of the screen instead of being scrollable. */}
      <ScrollView
        style={styles.list}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}
        showsVerticalScrollIndicator={false}>

        <ThemedView type="backgroundElement" style={styles.heroBanner}>
          <ThemedText style={[styles.heroEyebrow, { color: tc.accent }]}>{LIMITS_YEAR} MILITARY TAX REFERENCE</ThemedText>
          <ThemedText style={[styles.heroTitle, { color: tc.textPrimary }]}>Tax-Free. Tax-Deferred. Tax-Smart.</ThemedText>
          <ThemedText style={[styles.heroBody, { color: tc.textHint }]}>
            Military compensation has more tax advantages than almost any other profession. Understanding them is worth thousands of dollars a year.
          </ThemedText>
        </ThemedView>

        <View style={styles.sectionRow}>
          <View style={[styles.sectionLine, { backgroundColor: tc.borderColor }]} />
          <ThemedText style={[styles.sectionLabel, { color: tc.textMuted }]}>TAP TO EXPAND</ThemedText>
          <View style={[styles.sectionLine, { backgroundColor: tc.borderColor }]} />
        </View>

        {SECTIONS.map((s) => <SectionCard key={s.id} section={s} />)}

        <ThemedView type="backgroundElement" style={styles.resourceBox}>
          <ThemedText style={[styles.resourceTitle, { color: tc.textPrimary }]}>📞 Free Tax Help</ThemedText>
          <LinkedText style={[styles.resourceItem, { color: tc.textHint }]}>• MilTax (H&R Block): militaryonesource.mil/miltax</LinkedText>
          <LinkedText style={[styles.resourceItem, { color: tc.textHint }]}>• VITA on-base: search &quot;VITA site&quot; on IRS.gov</LinkedText>
          <ThemedText style={[styles.resourceItem, { color: tc.textHint }]}>• JAG / Legal Assistance: installation legal office</ThemedText>
          <LinkedText style={[styles.resourceItem, { color: tc.textHint }]}>• IRS military page: irs.gov/military</LinkedText>
        </ThemedView>

        <ThemedView type="backgroundElement" style={styles.disclaimer}>
          <ThemedText style={[styles.disclaimerTitle, { color: tc.warning }]}>⚠ Not Tax Advice</ThemedText>
          <ThemedText style={[styles.disclaimerText, { color: tc.textHint }]}>
            This guide is for general informational purposes only. Tax laws change annually. Your situation may differ based on state of domicile, filing status, and other factors. For specific guidance, use MilTax, consult VITA, or see a JAG legal assistance officer.
          </ThemedText>
        </ThemedView>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.three, paddingBottom: Spacing.two,
  },
  back: { width: 40, justifyContent: 'center' },
  backChevron: { fontSize: 28, fontWeight: '300', color: Brand.primary, lineHeight: 34 },
  title: { fontSize: 18, fontWeight: '700' },

  list: { flex: 1 },
  content: { paddingHorizontal: Spacing.three, gap: Spacing.two, paddingTop: Spacing.one },

  heroBanner: { borderRadius: 4, padding: Spacing.three, borderLeftWidth: 3, borderLeftColor: Brand.accent, gap: 4 },
  heroEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  heroTitle: { fontSize: 20, fontWeight: '900' },
  heroBody: { fontSize: 12, lineHeight: 18, marginTop: 4 },

  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  sectionLine: { flex: 1, height: 1 },
  sectionLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },

  card: { borderWidth: 1, borderRadius: 4 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.three, gap: Spacing.two },
  cardIcon: { fontSize: 22, width: 32, textAlign: 'center' },
  cardMeta: { flex: 1, gap: 3 },
  cardTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  cardSummary: { fontSize: 11, lineHeight: 16 },
  chevron: { fontSize: 14, width: 16, textAlign: 'center' },

  cardBody: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.two },
  divider: { height: 1 },
  bodyText: { fontSize: 12, lineHeight: 19 },
  tipBox: { backgroundColor: Brand.accent + '15', borderRadius: 4, padding: Spacing.two, gap: 4, borderLeftWidth: 2, borderLeftColor: Brand.accent },
  tipLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  tipText: { fontSize: 12, lineHeight: 18 },

  resourceBox: { borderRadius: 4, padding: Spacing.three, gap: 6 },
  resourceTitle: { fontSize: 13, fontWeight: '700', marginBottom: 2 },
  resourceItem: { fontSize: 11, lineHeight: 17 },

  disclaimer: { borderRadius: 4, padding: Spacing.three, borderLeftWidth: 3, borderLeftColor: Brand.warning, gap: 6 },
  disclaimerTitle: { fontSize: 12, fontWeight: '700' },
  disclaimerText: { fontSize: 11, lineHeight: 17 },
});
