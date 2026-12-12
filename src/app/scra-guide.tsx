import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LinkedText } from '@/components/LinkedText';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Spacing } from '@/constants/theme';
import { useThemeColors } from '@/hooks/use-theme';

interface Protection {
  id: string;
  icon: string;
  title: string;
  summary: string;
  details: string;
  action: string;
}

const PROTECTIONS: Protection[] = [
  {
    id: 'interest',
    icon: '📉',
    title: '6% Interest Rate Cap',
    summary: 'Debts you had before active duty can be capped at 6% interest.',
    details:
      'Under 50 USC §3937, debt you took on before your current active duty (credit cards, car loans, student loans, mortgages) is capped at 6% interest per year while you serve. For mortgages the cap lasts 1 more year after service.\n\n' +
      '• Ask in writing and include a copy of your orders. You have until 180 days after service ends, and the cap reaches back to the start of your service.\n' +
      '• The lender must forgive interest above 6%. It cannot add it back later.\n' +
      '• Debt taken out during active duty is not covered.\n' +
      '• A lender can ask a court to lift the cap if your service has not materially affected your ability to pay.\n' +
      '• Joint debts with your spouse are covered.',
    action: 'Send written notice + copy of orders to each lender. You can also use the CFPB Servicemembers Civil Relief Act request letter template at consumerfinance.gov.',
  },
  {
    id: 'mortgage',
    icon: '🏠',
    title: 'Mortgage Foreclosure Protection',
    summary: 'Foreclosure on a pre-service mortgage needs a court order, during service and for 1 year after.',
    details:
      'Under 50 USC §3953, for a mortgage you took out before active duty:\n\n' +
      '• A foreclosure or forced sale is not valid without a court order (or your written waiver) during service and for 1 year after.\n' +
      '• A court can pause the case or adjust the payments if military service materially affected your ability to pay.\n' +
      '• It covers mortgaged property you owned before service, not only your primary home.',
    action: 'Contact a JAG attorney or military legal assistance office if facing foreclosure. Do not ignore lender notices — seek help immediately.',
  },
  {
    id: 'eviction',
    icon: '🔑',
    title: 'Eviction Protection',
    summary: 'A landlord needs a court order to evict you or your dependents while you are on active duty.',
    details:
      'Under 50 USC §3951, a landlord must get a court order to evict you or your dependents from your home during active duty if monthly rent is at or below the limit ($10,542.60 in 2026, adjusted yearly).\n\n' +
      '• If military service materially affects your ability to pay, you can ask the court to pause the eviction. The pause is 90 days unless the court sets it longer or shorter.\n' +
      '• It does not cancel the rent you owe.',
    action: 'If you get an eviction notice, contact your installation legal assistance office right away. They can help you ask the court for a pause.',
  },
  {
    id: 'lease',
    icon: '🚗',
    title: 'Lease Termination (Home & Vehicle)',
    summary: 'Qualifying orders let you end a home lease or a vehicle lease early.',
    details:
      'Under 50 USC §3955:\n\n' +
      'HOME LEASES: You may end a lease if you signed it before entering military service, or if during service you receive PCS orders (any distance, including separation or retirement orders) or deployment orders of 90 days or more.\n' +
      '• Give written notice with a copy of your orders.\n' +
      '• With monthly rent, the lease ends 30 days after the next rent due date that follows your notice.\n\n' +
      'VEHICLE LEASES: You may end a lease if:\n' +
      '• you signed it before service and are called to active duty for 180 days or more, or\n' +
      '• during service you get PCS orders from the continental US to a place outside it (or from Alaska, Hawaii or another non-continental location to somewhere outside it), or\n' +
      '• during service you get deployment orders of 180 days or more.\n' +
      'You must RETURN THE VEHICLE within 15 days of delivering your notice, or the lease does not end.\n\n' +
      'No early termination fee may be charged. You can still owe past-due amounts, taxes, title and registration fees, and excess wear or mileage. This does not apply to car purchase loans.',
    action: 'Deliver written notice and your orders to the landlord or lease company, by certified mail or another way you can prove. For a vehicle, return it within 15 days and get a receipt.',
  },
  {
    id: 'credit',
    icon: '📊',
    title: 'Credit & Default Protections',
    summary: 'Using your SCRA rights cannot by itself be held against your credit.',
    details:
      'Under 50 USC §3919, asking for or receiving an SCRA pause or reduction cannot by itself be the reason a creditor or insurer:\n' +
      '• decides you are unable to pay,\n' +
      '• denies credit or changes your credit terms,\n' +
      '• reports you negatively to a credit bureau, or\n' +
      '• refuses you insurance.\n\n' +
      'ACTIVE DUTY ALERT: You can place a free 1-year active duty alert on your credit report (all 3 bureaus). This requires creditors to verify your identity before issuing new credit.\n\n' +
      'FREE CREDIT FREEZE: Since 2018 anyone can freeze their credit reports for free with Equifax, Experian, and TransUnion (a freeze stops new accounts from being opened in your name).',
    action: 'Place an active duty alert by calling any one of the three major bureaus — they must notify the others. Visit AnnualCreditReport.com for free reports.',
  },
  {
    id: 'taxes',
    icon: '🗓️',
    title: 'Tax Filing Deadline Extensions',
    summary: 'Combat zone service extends IRS deadlines. Duty overseas gives 2 extra months to file.',
    details:
      'Combat zone (26 USC §7508):\n' +
      '• Service in a combat zone, a qualified hazardous duty area or a designated contingency operation postpones IRS deadlines for that time plus at least 180 days.\n' +
      '• Related hospitalization also extends deadlines.\n' +
      '• No interest or penalty builds up during the extension.\n\n' +
      'Overseas, not in a combat zone:\n' +
      '• You get an automatic 2-month extension to file (to June 15). Interest still builds on any tax you owe.\n\n' +
      'State rules vary. Check your state.',
    action: 'Notify your tax preparer of any CZ/QHDA service. Write "COMBAT ZONE" or the specific zone name on the top of paper returns. Use MilTax (Military OneSource) for free filing.',
  },
  {
    id: 'storage',
    icon: '🔒',
    title: 'Storage Lien Protection',
    summary: 'Your stored property cannot be sold for unpaid fees without a court order, during service and 90 days after.',
    details:
      'Under 50 USC §3958, someone holding a lien on your property (such as a storage company):\n\n' +
      '• Cannot enforce it (sell or auction your property) during active duty or for 90 days after without a court order.\n' +
      '• A court can pause the case or adjust what you owe if military service materially affects your ability to pay.\n' +
      '• Applies to vehicles, household goods and other stored property.',
    action: 'If a storage company threatens to auction your property, contact legal assistance immediately. Provide proof of active duty status to the facility and the court if needed.',
  },
  {
    id: 'default',
    icon: '⚖️',
    title: 'Default Judgment Protection',
    summary: 'A court cannot simply rule against you because military duty kept you away.',
    details:
      'Under 50 USC §3931 and §3932:\n\n' +
      '• If you have not appeared, the court cannot enter a default judgment until it appoints an attorney for you (not necessarily a military one).\n' +
      '• If you know about the case, you can ask for a pause of at least 90 days. Include a letter explaining how duty keeps you away and when you can appear, plus a letter from your commander saying leave is not authorized.\n' +
      '• The right to ask for a pause lasts during service and 90 days after.',
    action: 'If you are served with a lawsuit, contact your installation legal assistance office immediately. Do not ignore it.',
  },
];

function ProtectionCard({ item }: { item: Protection }) {
  const tc = useThemeColors();
  const [expanded, setExpanded] = useState(false);
  return (
    <Pressable accessibilityRole="button"
      onPress={() => setExpanded((v) => !v)}
      style={({ pressed }) => [styles.card, { backgroundColor: tc.surface, borderColor: tc.borderColor }, pressed && { opacity: 0.85 }]}>
      <View style={styles.cardHeader}>
        <ThemedText style={styles.cardIcon}>{item.icon}</ThemedText>
        <View style={styles.cardMeta}>
          <ThemedText style={[styles.cardTitle, { color: tc.textPrimary }]}>{item.title.toUpperCase()}</ThemedText>
          <ThemedText style={[styles.cardSummary, { color: tc.textHint }]}>{item.summary}</ThemedText>
        </View>
        <ThemedText style={[styles.chevron, { color: tc.tactical }]}>{expanded ? '∧' : '∨'}</ThemedText>
      </View>
      {expanded && (
        <View style={styles.cardBody}>
          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <LinkedText style={[styles.details, { color: tc.textSecondary }]}>{item.details}</LinkedText>
          <View style={styles.actionBox}>
            <ThemedText style={[styles.actionLabel, { color: tc.tactical }]}>⚡ WHAT TO DO</ThemedText>
            <ThemedText style={[styles.actionText, { color: tc.textPrimary }]}>{item.action}</ThemedText>
          </View>
        </View>
      )}
    </Pressable>
  );
}

export default function ScraGuideScreen() {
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
        <ThemedText style={styles.title}>SCRA Guide</ThemedText>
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
          <ThemedText style={[styles.heroEyebrow, { color: tc.tactical }]}>SERVICEMEMBERS CIVIL RELIEF ACT</ThemedText>
          <ThemedText style={[styles.heroTitle, { color: tc.textPrimary }]}>Know Your Rights</ThemedText>
          <ThemedText style={[styles.heroBody, { color: tc.textHint }]}>
            The SCRA (50 USC Chapter 50) gives you legal and financial protections as soon as you go on active duty, but most of them have to be claimed: you must notify the lender, landlord or creditor in writing and send a copy of your orders.
          </ThemedText>
        </ThemedView>

        <View style={styles.sectionLabelRow}>
          <View style={[styles.sectionLine, { backgroundColor: tc.borderColor }]} />
          <ThemedText style={[styles.sectionLabel, { color: tc.textMuted }]}>PROTECTIONS — TAP TO EXPAND</ThemedText>
          <View style={[styles.sectionLine, { backgroundColor: tc.borderColor }]} />
        </View>

        {PROTECTIONS.map((p) => (
          <ProtectionCard key={p.id} item={p} />
        ))}

        <ThemedView type="backgroundElement" style={styles.disclaimer}>
          <ThemedText style={[styles.disclaimerTitle, { color: tc.warning }]}>⚠ Important Notice</ThemedText>
          <ThemedText style={[styles.disclaimerText, { color: tc.textHint }]}>
            This guide is for general information only and is not legal advice. Specific protections depend on individual circumstances, the type of debt, and state law. Always consult a JAG attorney or your installation&apos;s legal assistance office for your specific situation. JAG legal assistance is FREE for active duty service members and their families.
          </ThemedText>
        </ThemedView>

        <ThemedView type="backgroundElement" style={styles.resourceBox}>
          <ThemedText style={[styles.resourceTitle, { color: tc.textPrimary }]}>📞 Free Resources</ThemedText>
          <ThemedText style={[styles.resourceItem, { color: tc.textHint }]}>• JAG / Legal Assistance Office — installation-based, free</ThemedText>
          <LinkedText style={[styles.resourceItem, { color: tc.textHint }]}>• Military OneSource — 800-342-9647 (24/7)</LinkedText>
          <LinkedText style={[styles.resourceItem, { color: tc.textHint }]}>• CFPB Servicemember Affairs — consumerfinance.gov/servicemembers</LinkedText>
          <LinkedText style={[styles.resourceItem, { color: tc.textHint }]}>• DoD SCRA portal — scra.dmdc.osd.mil (verify status for lenders)</LinkedText>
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

  list: { flex: 1 },
  content: { paddingHorizontal: Spacing.three, gap: Spacing.two, paddingTop: Spacing.one },

  heroBanner: {
    borderRadius: 4,
    padding: Spacing.three,
    borderLeftWidth: 3,
    borderLeftColor: Brand.tactical,
    gap: 4,
    marginBottom: Spacing.one,
  },
  heroEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  heroTitle: { fontSize: 22, fontWeight: '900' },
  heroBody: { fontSize: 12, lineHeight: 18, marginTop: 4 },

  sectionLabelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  sectionLine: { flex: 1, height: 1 },
  sectionLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },

  card: {
    borderWidth: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.three,
    gap: Spacing.two,
  },
  cardIcon: { fontSize: 22, width: 32, textAlign: 'center' },
  cardMeta: { flex: 1, gap: 3 },
  cardTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  cardSummary: { fontSize: 11, lineHeight: 16 },
  chevron: { fontSize: 14, width: 16, textAlign: 'center' },

  cardBody: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.two },
  divider: { height: 1 },
  details: { fontSize: 12, lineHeight: 19 },
  actionBox: {
    backgroundColor: Brand.tactical + '15',
    borderRadius: 4,
    padding: Spacing.two,
    gap: 4,
    borderLeftWidth: 2,
    borderLeftColor: Brand.tactical,
  },
  actionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  actionText: { fontSize: 12, lineHeight: 18 },

  disclaimer: {
    borderRadius: 4,
    padding: Spacing.three,
    borderLeftWidth: 3,
    borderLeftColor: Brand.warning,
    gap: 6,
    marginTop: Spacing.two,
  },
  disclaimerTitle: { fontSize: 12, fontWeight: '700' },
  disclaimerText: { fontSize: 11, lineHeight: 17 },

  resourceBox: {
    borderRadius: 4,
    padding: Spacing.three,
    gap: 6,
  },
  resourceTitle: { fontSize: 13, fontWeight: '700', marginBottom: 2 },
  resourceItem: { fontSize: 11, lineHeight: 17 },
});
