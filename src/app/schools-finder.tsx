import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Installation } from '@/data/installations';
import {
  getSchoolInfo,
  PCS_CHECKLIST,
  RIGHTS_DATA,
} from '@/data/schools';
import { StationPicker } from '@/features/pcs/components/StationPicker';
import { BottomTabInset, Brand, Spacing } from '@/constants/theme';
import { useThemeColors } from '@/hooks/use-theme';

const DODEA_FINDER = 'dodea.edu/schools';
const SLO_FINDER = 'dodea.edu/Partnership/schoolliaison';

function openSite(url: string) {
  Linking.openURL(`https://${url}`).catch(() => {});
}

function LinkText({ url, label }: { url: string; label?: string }) {
  const tc = useThemeColors();
  return (
    <Pressable accessibilityRole="link" hitSlop={8} onPress={() => openSite(url)}
      style={({ pressed }) => pressed && styles.pressed}>
      <ThemedText type="small" style={[styles.resourceUrl, { color: tc.primaryText }]}>
        🌐 {label ?? url}
      </ThemedText>
    </Pressable>
  );
}

// ── Expandable section ────────────────────────────────────────────────────────

function ExpandableItem({
  icon,
  title,
  body,
}: {
  icon: string;
  title: string;
  body: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable accessibilityRole="button"
      onPress={() => setOpen((v) => !v)}
      style={({ pressed }) => [styles.expandItem, pressed && styles.pressed]}>
      <View style={styles.expandHeader}>
        <ThemedText style={styles.expandIcon}>{icon}</ThemedText>
        <ThemedText style={styles.expandTitle}>{title}</ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.expandChevron}>
          {open ? '▲' : '▼'}
        </ThemedText>
      </View>
      {open && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.expandBody}>
          {body}
        </ThemedText>
      )}
    </Pressable>
  );
}

// ── Tab selector ──────────────────────────────────────────────────────────────

type Tab = 'search' | 'guide' | 'rights';

const TABS: { id: Tab; label: string }[] = [
  { id: 'search', label: 'SCHOOL LOOKUP' },
  { id: 'guide',  label: 'PCS GUIDE' },
  { id: 'rights', label: 'YOUR RIGHTS' },
];

// ── Screen ────────────────────────────────────────────────────────────────────

export default function SchoolsFinderScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tc = useThemeColors();
  const [activeTab, setActiveTab] = useState<Tab>('search');
  const [installation, setInstallation] = useState<Installation | null>(null);

  const schoolInfo = installation ? getSchoolInfo(installation.id) : null;

  return (
    <ThemedView style={styles.container}>
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back"
          onPress={() => (router.back())}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
          <ThemedText style={styles.backChevron}>‹</ThemedText>
        </Pressable>
        <View style={styles.headerText}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.eyebrow}>
            RESOURCES
          </ThemedText>
          <ThemedText style={styles.title}>Schools Finder</ThemedText>
        </View>
      </View>

      {/* ── Tab bar ────────────────────────────────────────────────────────── */}
      <View style={styles.tabBar}>
        {TABS.map((t) => (
          <Pressable accessibilityRole="button" key={t.id} onPress={() => setActiveTab(t.id)} style={styles.tabItem}>
            <ThemedText
              style={[
                styles.tabLabel,
                { color: tc.textMuted },
                activeTab === t.id && [styles.tabLabelActive, { color: tc.accent }],
              ]}>
              {t.label}
            </ThemedText>
            {activeTab === t.id && <View style={styles.tabUnderline} />}
          </Pressable>
        ))}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: BottomTabInset + Spacing.five }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">

        {/* ══ SCHOOL LOOKUP TAB ══════════════════════════════════════════════ */}
        {activeTab === 'search' && (
          <>
            <ThemedView type="backgroundElement" style={styles.blufBox}>
              <ThemedText style={[styles.blufTitle, { color: tc.accent }]}>BOTTOM LINE</ThemedText>
              <ThemedText type="small" style={{ lineHeight: 18 }}>
                Pick an installation to see nearby public school districts where we have
                them. Some installations also have on-post DoDEA schools. Always confirm
                schools and zoning with the School Liaison Officer before choosing housing.
              </ThemedText>
            </ThemedView>

            <StationPicker
              label="Select Installation"
              selected={installation}
              onSelect={setInstallation}
            />

            {/* Results */}
            {installation && (
              <View style={styles.section}>
                {/* On-post schools: never listed here, always the official finder */}
                <ThemedView type="backgroundElement" style={[styles.card, styles.cardPadded]}>
                  <ThemedText style={styles.districtName}>On-post (DoDEA) schools</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={{ lineHeight: 18 }}>
                    {installation.oconus
                      ? 'DoDEA runs schools at many overseas installations. Who can attend depends on command sponsorship and space.'
                      : 'Only some U.S. installations have DoDEA schools.'}{' '}
                    Check the official list for {installation.name}.
                  </ThemedText>
                  <LinkText url={DODEA_FINDER} label="Open the DoDEA school finder" />
                  <LinkText url={SLO_FINDER} label="Find your School Liaison Officer" />
                </ThemedView>

                {/* Local district */}
                {schoolInfo?.localDistrict && (
                  <>
                    <View style={styles.resultHeader}>
                      <View style={styles.localBadge}>
                        <ThemedText style={styles.localBadgeText}>LOCAL PUBLIC</ThemedText>
                      </View>
                    </View>
                    <ThemedView type="backgroundElement" style={[styles.card, styles.cardPadded]}>
                      <ThemedText style={styles.districtName}>
                        {schoolInfo.localDistrict}
                      </ThemedText>
                      {schoolInfo.districtUrl && <LinkText url={schoolInfo.districtUrl} />}
                    </ThemedView>
                  </>
                )}

                {/* SLO + notes */}
                {(schoolInfo?.sloNotes || schoolInfo?.notes) && (
                  <ThemedView
                    type="backgroundElement"
                    style={[styles.card, styles.cardPadded, styles.notesCard]}>
                    <ThemedText style={[styles.notesLabel, { color: tc.primaryText }]}>📌 NOTE</ThemedText>
                    <ThemedText type="small" style={{ lineHeight: 18 }}>
                      {[schoolInfo.sloNotes, schoolInfo.notes].filter(Boolean).join('\n\n')}
                    </ThemedText>
                  </ThemedView>
                )}
              </View>
            )}

            {!installation && (
              <ThemedView type="backgroundElement" style={[styles.card, styles.cardPadded, styles.noDataCard]}>
                <ThemedText style={styles.noDataIcon}>🏫</ThemedText>
                <ThemedText style={styles.noDataTitle}>Select an Installation</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center', lineHeight: 18 }}>
                  Search above to see school information and official links for your
                  installation.
                </ThemedText>
              </ThemedView>
            )}

            {/* External resources */}
            <View style={styles.section}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
                FIND MORE SCHOOLS
              </ThemedText>
              {[
                { icon: '🌐', name: 'DoDEA School Finder',      url: 'dodea.edu/schools',                  desc: 'Official DoDEA school directory' },
                { icon: '🔍', name: 'MCEC School Search',        url: 'militarychild.org',                  desc: 'Military Child Education Coalition — school search (SchoolQuest was discontinued Aug 2025 and folded in here)' },
                { icon: '🤝', name: 'MIC3 Compact',              url: 'mic3.net',                           desc: 'Military Interstate Children\'s Compact — all 50 states + DC' },
                { icon: '📞', name: 'School Liaison Officers',   url: 'dodea.edu/Partnership/schoolliaison', desc: 'Find the SLO at your installation' },
              ].map((r) => (
                <Pressable key={r.name} accessibilityRole="link" onPress={() => openSite(r.url)}
                  style={({ pressed }) => pressed && styles.pressed}>
                <ThemedView type="backgroundElement" style={[styles.card, styles.resourceRow]}>
                  <ThemedText style={styles.resourceIcon}>{r.icon}</ThemedText>
                  <View style={{ flex: 1 }}>
                    <ThemedText style={styles.resourceName}>{r.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">{r.desc}</ThemedText>
                    <ThemedText type="small" style={[styles.resourceUrl, { color: tc.primaryText }]}>{r.url}</ThemedText>
                  </View>
                </ThemedView>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {/* ══ PCS GUIDE TAB ══════════════════════════════════════════════════ */}
        {activeTab === 'guide' && (
          <>
            <ThemedView type="backgroundElement" style={styles.blufBox}>
              <ThemedText style={[styles.blufTitle, { color: tc.accent }]}>PCS WITH KIDS</ThemedText>
              <ThemedText type="small" style={{ lineHeight: 18 }}>
                School transitions are one of the hardest parts of PCS for military families.
                Follow this checklist to protect your kids&apos; academic progress and keep
                transitions smooth.
              </ThemedText>
            </ThemedView>

            {PCS_CHECKLIST.map((item) => (
              <View key={item.step} style={styles.checkItem}>
                <View style={styles.checkStepBubble}>
                  <ThemedText style={styles.checkStep}>{item.step}</ThemedText>
                </View>
                <View style={styles.checkBody}>
                  <View style={styles.checkTitleRow}>
                    <ThemedText style={styles.checkIcon}>{item.icon}</ThemedText>
                    <ThemedText style={styles.checkTitle}>{item.title}</ThemedText>
                  </View>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.checkDesc}>
                    {item.body}
                  </ThemedText>
                </View>
              </View>
            ))}

            {/* SLO callout */}
            <View style={styles.sloCallout}>
              <ThemedText style={styles.sloIcon}>📞</ThemedText>
              <View style={{ flex: 1 }}>
                <ThemedText style={[styles.sloTitle, { color: tc.primaryText }]}>School Liaison Officer (SLO)</ThemedText>
                <ThemedText type="small" style={styles.sloBody}>
                  Every major installation has a free SLO service. They know the local
                  districts inside-out, have relationships with school principals, and can
                  fast-track your child&apos;s enrollment. Always contact them first — it&apos;s a
                  free resource most families don&apos;t use.
                </ThemedText>
              </View>
            </View>
          </>
        )}

        {/* ══ RIGHTS TAB ═════════════════════════════════════════════════════ */}
        {activeTab === 'rights' && (
          <>
            <ThemedView type="backgroundElement" style={styles.blufBox}>
              <ThemedText style={[styles.blufTitle, { color: tc.accent }]}>KNOW YOUR RIGHTS</ThemedText>
              <ThemedText type="small" style={{ lineHeight: 18 }}>
                Federal law and an interstate compact help protect military children during
                PCS moves. Which protections apply depends on your situation. If a school
                refuses one, write down what happened and contact the SLO.
              </ThemedText>
            </ThemedView>

            <ThemedView type="backgroundElement" style={[styles.card, { overflow: 'hidden' }]}>
              {RIGHTS_DATA.map((item, i) => (
                <React.Fragment key={item.title}>
                  {i > 0 && <View style={styles.itemDivider} />}
                  <ExpandableItem icon={item.icon} title={item.title} body={item.body} />
                </React.Fragment>
              ))}
            </ThemedView>

            {/* Escalation path */}
            <View style={styles.section}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
                IF YOUR RIGHTS ARE VIOLATED
              </ThemedText>
              {[
                { step: '1', text: 'Document the issue in writing — date, school, what was refused.' },
                { step: '2', text: 'Contact your installation School Liaison Officer (SLO) immediately.' },
                { step: '3', text: 'If unresolved, contact the MIC3 State Commissioner for the gaining state.' },
                { step: '4', text: 'Contact your installation legal assistance office for advice.' },
                { step: '5', text: 'File a complaint with the state Department of Education if necessary.' },
              ].map((s) => (
                <ThemedView
                  key={s.step}
                  type="backgroundElement"
                  style={[styles.card, styles.escalationRow]}>
                  <View style={styles.escalationBubble}>
                    <ThemedText style={styles.escalationStep}>{s.step}</ThemedText>
                  </View>
                  <ThemedText style={styles.escalationText}>{s.text}</ThemedText>
                </ThemedView>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </ThemedView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.one,
    gap: Spacing.two,
  },
  backBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  backChevron: { fontSize: 28, fontWeight: '300', lineHeight: 34 },
  headerText: { gap: 1 },
  eyebrow: { fontSize: 11, letterSpacing: 1, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: '700', lineHeight: 26 },
  pressed: { opacity: 0.6 },

  // Tabs
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128,128,128,0.2)',
  },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: Spacing.two, position: 'relative' },
  tabLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  tabLabelActive: {},
  tabUnderline: {
    position: 'absolute',
    bottom: 0,
    left: 8,
    right: 8,
    height: 2,
    borderRadius: 1,
    backgroundColor: Brand.accent,
  },

  content: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, gap: Spacing.three },
  section: { gap: Spacing.two },
  sectionLabel: { letterSpacing: 0.8, paddingHorizontal: Spacing.one },
  card: { borderRadius: Spacing.three, overflow: 'hidden' },
  cardPadded: { padding: Spacing.three, gap: Spacing.two },
  blufBox: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.one },
  blufTitle: { fontSize: 13, fontWeight: '800', letterSpacing: 1 },

  // Results
  resultHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.one },
  // Explicit lineHeight on both badges so they scale with Settings > Text
  // Size — a bare fontSize alone doesn't, so at larger sizes the badge's
  // fixed padding stopped being enough room and its rounded border clipped
  // the letters.
  localBadge: {
    backgroundColor: '#2A9D8F22',
    borderRadius: 99,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  localBadgeText: { fontSize: 11, lineHeight: 13, fontWeight: '800', color: '#2A9D8F', letterSpacing: 0.6 },

  districtName: { fontSize: 15, fontWeight: '700' },
  notesCard: { backgroundColor: 'rgba(32,138,239,0.08)' },
  notesLabel: { fontSize: 11, fontWeight: '800', color: Brand.primary, letterSpacing: 0.5 },

  noDataCard: { alignItems: 'center', gap: Spacing.two },
  noDataIcon: { fontSize: 36, lineHeight: 44 },
  noDataTitle: { fontSize: 16, fontWeight: '700' },

  // Resources
  resourceRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: Spacing.three,
    gap: Spacing.two,
  },
  resourceIcon: { fontSize: 22, width: 32, textAlign: 'center', marginTop: 1 },
  resourceName: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  resourceUrl: { color: Brand.primary, fontSize: 11, marginTop: 2 },

  // PCS Checklist
  checkItem: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'flex-start',
  },
  // A fixed 28x28 circle couldn't grow with the number inside it at larger
  // Settings > Text Size scales. minWidth/minHeight + padding keeps the
  // circle shape at the default size but lets it grow instead of clipping.
  checkStepBubble: {
    minWidth: 28,
    minHeight: 28,
    borderRadius: 14,
    paddingHorizontal: 3,
    paddingVertical: 3,
    backgroundColor: Brand.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    flexShrink: 0,
  },
  checkStep: { fontSize: 13, lineHeight: 16, fontWeight: '800', color: '#FFF' },
  checkBody: {
    flex: 1,
    backgroundColor: 'rgba(128,128,128,0.08)',
    borderRadius: Spacing.two,
    padding: Spacing.two + 2,
    gap: 4,
  },
  checkTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  checkIcon: { fontSize: 16 },
  checkTitle: { fontSize: 14, fontWeight: '700', flex: 1 },
  checkDesc: { lineHeight: 17 },

  sloCallout: {
    flexDirection: 'row',
    gap: Spacing.two,
    backgroundColor: Brand.primary + '15',
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: Brand.primary + '40',
    padding: Spacing.three,
  },
  sloIcon: { fontSize: 24, width: 32, textAlign: 'center', marginTop: 2 },
  sloTitle: { fontSize: 14, fontWeight: '800', color: Brand.primary, marginBottom: 4 },
  sloBody: { lineHeight: 17, color: Brand.primary + 'CC' },

  // Rights
  expandItem: { padding: Spacing.three, gap: Spacing.one + 2 },
  expandHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  expandIcon: { fontSize: 18, width: 26, textAlign: 'center' },
  expandTitle: { flex: 1, fontSize: 14, fontWeight: '700' },
  expandChevron: { fontSize: 11 },
  expandBody: { lineHeight: 18, paddingLeft: 26 + Spacing.two },
  itemDivider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(128,128,128,0.2)', marginHorizontal: Spacing.three },

  // Escalation
  escalationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: Spacing.two + 2,
    gap: Spacing.two,
  },
  // A fixed 24x24 circle couldn't grow with the number inside it at larger
  // Settings > Text Size scales. minWidth/minHeight + padding keeps the
  // circle shape at the default size but lets it grow instead of clipping.
  escalationBubble: {
    minWidth: 24,
    minHeight: 24,
    borderRadius: 12,
    paddingHorizontal: 3,
    paddingVertical: 3,
    backgroundColor: '#FF6B35',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  escalationStep: { fontSize: 11, lineHeight: 14, fontWeight: '800', color: '#FFF' },
  escalationText: { flex: 1, fontSize: 13, lineHeight: 18 },
});
