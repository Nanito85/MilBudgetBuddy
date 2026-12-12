import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Spacing } from '@/constants/theme';
import { useThemeColors } from '@/hooks/use-theme';
import { useUserStore } from '@/store/user.store';
import {
  combinedRating,
  bilateralGroup,
  combineVaRatings,
  monthlyCompensation,
  monthlyCompensationDetailed,
  RatingInput,
  VALID_RATINGS,
  VA_RATES_ALONE,
  VaDependentsDetailed,
} from '@/features/va/utils/vaDisabilityCalc';

type Limb = NonNullable<RatingInput['limb']>;
const LIMB_OPTIONS: { value: Limb; label: string }[] = [
  { value: 'left_arm',  label: 'Left Arm' },
  { value: 'right_arm', label: 'Right Arm' },
  { value: 'left_leg',  label: 'Left Leg' },
  { value: 'right_leg', label: 'Right Leg' },
];

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function fmtDollar(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}

type Tab = 'calculator' | 'rates';

function TabBtn({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const tc = useThemeColors();
  return (
    <Pressable accessibilityState={{ selected: active }} accessibilityRole="button"
      onPress={onPress}
      style={[styles.tabBtn, { borderColor: tc.borderColor }, active && styles.tabBtnActive]}>
      <ThemedText
        style={[styles.tabBtnText, { color: tc.textMuted }, active && styles.tabBtnTextActive]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function RatingPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const tc = useThemeColors();
  return (
    <View style={styles.ratingPicker}>
      {VALID_RATINGS.map((r) => (
        <Pressable accessibilityState={{ selected: value === r }} accessibilityRole="button"
          key={r}
          onPress={() => onChange(r)}
          style={[styles.ratingChip, { borderColor: tc.borderColor }, value === r && styles.ratingChipActive]}>
          <ThemedText
            style={[styles.ratingChipText, { color: tc.textHint }, value === r && styles.ratingChipTextActive]}>
            {r}%
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

export default function VaDisabilityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tc = useThemeColors();

  const [tab, setTab] = useState<Tab>('calculator');
  const [ratings, setRatings] = useState<RatingInput[]>([{ id: uid(), pct: 50 }]);
  // Start from the profile's family so the dollar amount matches the member's real situation.
  const [hasSpouse, setHasSpouse] = useState(() => useUserStore.getState().hasSpouse);
  const [numChildren, setNumChildren] = useState(() => useUserStore.getState().numChildren ?? 0);
  // "Additional VA Dependents / Special Circumstances" — progressive
  // disclosure, off by default so the common case (spouse + regular kids)
  // stays a simple calculator. See monthlyCompensationDetailed.
  const [showAdvancedDeps, setShowAdvancedDeps] = useState(false);
  const [spouseAidAttendance, setSpouseAidAttendance] = useState(false);
  const [numSchoolChildren, setNumSchoolChildren] = useState(0);
  const [numDependentParents, setNumDependentParents] = useState<0 | 1 | 2>(0);

  const combined = useMemo(() => combinedRating(ratings), [ratings]);
  const hasAdvancedDeps = spouseAidAttendance || numSchoolChildren > 0 || numDependentParents > 0;
  const detailedBreakdown = useMemo(
    () => monthlyCompensationDetailed(combined.rounded, {
      hasSpouse, spouseAidAttendance, numChildren, numSchoolChildren, numDependentParents,
    } as VaDependentsDetailed),
    [combined.rounded, hasSpouse, spouseAidAttendance, numChildren, numSchoolChildren, numDependentParents],
  );
  // Only pulls in the advanced fields once the member actually set one —
  // otherwise this matches monthlyCompensation() exactly (same numbers,
  // same 5 other call sites' behavior untouched).
  const monthly = hasAdvancedDeps
    ? detailedBreakdown.total
    : monthlyCompensation(combined.rounded, hasSpouse, numChildren);

  const addRating = () => {
    if (ratings.length >= 10) return;
    setRatings((prev) => [...prev, { id: uid(), pct: 10 }]);
  };

  const removeRating = (id: string) => {
    if (ratings.length <= 1) return;
    setRatings((prev) => prev.filter((r) => r.id !== id));
  };

  const updateRating = (id: string, pct: number) => {
    setRatings((prev) => prev.map((r) => (r.id === id ? { ...r, pct } : r)));
  };

  const updateLimb = (id: string, limb: Limb | undefined) => {
    setRatings((prev) => prev.map((r) => (r.id === id ? { ...r, limb } : r)));
  };

  const ratingColor = combined.rounded >= 70 ? Brand.danger
    : combined.rounded >= 50 ? Brand.warning
    : combined.rounded >= 30 ? Brand.accent
    : Brand.tactical;

  return (
    <ThemedView style={{ flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back"
          onPress={() => (router.back())}
          style={styles.back}>
          <ThemedText style={[styles.backChevron, { color: tc.primaryText }]}>‹</ThemedText>
        </Pressable>
        <ThemedText style={styles.title}>VA Disability</ThemedText>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.tabBar}>
        <TabBtn label="CALCULATOR"  active={tab === 'calculator'} onPress={() => setTab('calculator')} />
        <TabBtn label="RATE TABLE"  active={tab === 'rates'}      onPress={() => setTab('rates')} />
      </View>

      <Pressable accessibilityRole="button" onPress={() => router.push('/va-claims-tracker' as any)} style={styles.relatedToolRow}>
        <ThemedText style={[styles.relatedToolText, { color: tc.textSecondary }]}>
          Already filed? Track its stage and appeal deadline in the VA Claims & Appeals Tracker
        </ThemedText>
        <ThemedText style={[styles.relatedToolChevron, { color: tc.accent }]}>›</ThemedText>
      </Pressable>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}
        showsVerticalScrollIndicator={false}>

        {/* ── CALCULATOR TAB ── */}
        {tab === 'calculator' && (
          <>
            {/* Rating inputs */}
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText style={[styles.cardLabel, { color: tc.textHint }]}>SERVICE-CONNECTED RATINGS</ThemedText>
              <ThemedText style={[styles.cardHint, { color: tc.textMuted }]}>
                Add each separate disability rating. The VA uses the &quot;whole person&quot; method — ratings don&apos;t simply add up.
              </ThemedText>

              {ratings.map((r, i) => (
                <View key={r.id} style={styles.ratingBlock}>
                  <View style={styles.ratingRow}>
                    <ThemedText style={[styles.ratingIndex, { color: tc.textHint }]}>#{i + 1}</ThemedText>
                    <View style={styles.ratingPickerWrap}>
                      <RatingPicker value={r.pct} onChange={(v) => updateRating(r.id, v)} />
                    </View>
                    {ratings.length > 1 && (
                      <Pressable accessibilityRole="button" accessibilityLabel="Remove rating"
                        onPress={() => Alert.alert('Remove', `Remove rating #${i + 1}?`, [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Remove', style: 'destructive', onPress: () => removeRating(r.id) },
                        ])}
                        style={styles.removeBtn}>
                        <ThemedText style={styles.removeBtnText}>✕</ThemedText>
                      </Pressable>
                    )}
                  </View>
                  {/* Optional — only needed for the bilateral factor (38 CFR
                      §4.26), which applies when at least one rating affects
                      a left extremity AND at least one affects a right
                      extremity (arm or leg, any combination). Left unset,
                      this rating is treated as not limb-specific. */}
                  <View style={styles.limbRow}>
                    <ThemedText style={[styles.limbLabel, { color: tc.textMuted }]}>LIMB (OPTIONAL — BONUS NEEDS BOTH ARMS OR BOTH LEGS):</ThemedText>
                    <View style={styles.limbChips}>
                      <Pressable accessibilityRole="button"
                        onPress={() => updateLimb(r.id, undefined)}
                        style={[styles.limbChip, { borderColor: tc.borderColor }, !r.limb && styles.limbChipActive]}>
                        <ThemedText style={[styles.limbChipText, { color: tc.textHint }, !r.limb && styles.limbChipTextActive]}>N/A</ThemedText>
                      </Pressable>
                      {LIMB_OPTIONS.map((opt) => (
                        <Pressable accessibilityState={{ selected: r.limb === opt.value }} accessibilityRole="button"
                          key={opt.value}
                          onPress={() => updateLimb(r.id, opt.value)}
                          style={[styles.limbChip, { borderColor: tc.borderColor }, r.limb === opt.value && styles.limbChipActive]}>
                          <ThemedText style={[styles.limbChipText, { color: tc.textHint }, r.limb === opt.value && styles.limbChipTextActive]}>
                            {opt.label}
                          </ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                </View>
              ))}

              {ratings.length < 10 && (
                <Pressable accessibilityRole="button" onPress={addRating} style={[styles.addRatingBtn, { borderColor: tc.borderColor }]}>
                  <ThemedText style={[styles.addRatingText, { color: tc.tactical }]}>＋ Add Another Rating</ThemedText>
                </Pressable>
              )}
            </ThemedView>

            {/* Combined result */}
            <ThemedView type="backgroundElement" style={[styles.resultCard, { borderLeftColor: ratingColor }]}>
              <ThemedText style={[styles.resultEyebrow, { color: tc.textHint }]}>COMBINED RATING</ThemedText>
              <View style={styles.resultRow}>
                <View>
                  <ThemedText style={[styles.resultExact, { color: tc.textHint }]}>
                    {combined.exact}% combined
                  </ThemedText>
                  <ThemedText style={[styles.resultRounded, { color: ratingColor }]}>
                    {combined.rounded}% rounded
                  </ThemedText>
                </View>
                <View style={styles.resultRight}>
                  <ThemedText style={[styles.resultMonthlyLabel, { color: tc.textHint }]}>MONTHLY COMP.</ThemedText>
                  <ThemedText style={[styles.resultMonthly, { color: ratingColor }]}>
                    {fmtDollar(monthly)}
                  </ThemedText>
                  <ThemedText style={[styles.resultAnnual, { color: tc.textHint }]}>
                    {fmtDollar(monthly * 12)}/yr
                  </ThemedText>
                </View>
              </View>

              {/* Save this rating to the profile so the Pay Statement uses it. */}
              <Pressable accessibilityRole="button"
                onPress={() => {
                  useUserStore.getState().updateProfile({ vaDisabilityPercent: combined.rounded });
                  Alert.alert('Saved', `${combined.rounded}% is now your VA rating in your profile.`);
                }}
                style={{ marginTop: Spacing.two, backgroundColor: Brand.accent, borderRadius: 8, paddingVertical: Spacing.two, alignItems: 'center' }}>
                <ThemedText style={{ color: '#FFF', fontWeight: '700' }}>Use {combined.rounded}% in my profile</ThemedText>
              </Pressable>

              {/* Bilateral factor banner (38 CFR §4.26) — only when the
                  member has at least one left-limb AND one right-limb
                  rating. Plain-English explanation, not the regulation
                  text, since most members won't know this rule exists. */}
              {combined.bilateralApplied && (
                <View style={[styles.bilateralBanner, { backgroundColor: `${Brand.tactical}15` }]}>
                  <ThemedText style={{ color: tc.tactical, fontWeight: '700', fontSize: 12 }}>
                    ✓ Bilateral factor applied
                  </ThemedText>
                  <ThemedText type="small" style={{ color: tc.textSecondary, marginTop: 2 }}>
                    You have ratings on both arms or both legs. The VA combines those first, then adds a 10% bonus (+{combined.bilateralBonus}% here) before combining with your other ratings — it&apos;s required by regulation, not optional, and gives you a slightly higher combined rating than simply combining every rating in one pass.
                  </ThemedText>
                </View>
              )}

              {/* Step-by-step breakdown */}
              <View style={[styles.breakdownBox, { backgroundColor: tc.background }]}>
                <ThemedText style={[styles.breakdownTitle, { color: tc.textMuted }]}>HOW THE VA CALCULATED THIS</ThemedText>
                {(() => {
                  function walkThrough(items: RatingInput[], startLabel: string) {
                    const sorted = [...items].sort((a, b) => b.pct - a.pct);
                    // Same rule as combinedRating(): combine two at a time, round to a whole number each step.
                    let total = 0;
                    return sorted.map((r, i) => {
                      const before = total;
                      total = i === 0 ? r.pct : Math.round(before + (100 - before) * (r.pct / 100));
                      return (
                        <ThemedText key={r.id} style={[styles.breakdownStep, { color: tc.textHint }]}>
                          {i === 0 ? `Start with ${r.pct}% (of ${startLabel})` : `${r.pct}% of the ${100 - before}% still unrated = ${total - before}% more`}
                          {` → ${total}% total`}
                        </ThemedText>
                      );
                    });
                  }

                  if (!combined.bilateralApplied) {
                    return walkThrough(ratings, '100%');
                  }

                  const limbRatings = bilateralGroup(ratings);
                  const otherRatings = ratings.filter((r) => !limbRatings.includes(r));
                  // Recompute the bilateral subtotal the same way combinedRating()
                  // did internally, purely so this walkthrough can show it.
                  const limbSubtotalExact = combineVaRatings(limbRatings.map((r) => r.pct));
                  const bilateralValue = Math.min(100, Math.round(limbSubtotalExact * 1.1));

                  return (
                    <>
                      <ThemedText style={[styles.breakdownStep, { color: tc.tactical, fontWeight: '700' }]}>
                        Step 1 — combine your paired (both arms or both legs) ratings:
                      </ThemedText>
                      {walkThrough(limbRatings, '100%')}
                      <ThemedText style={[styles.breakdownStep, { color: tc.tactical }]}>
                        {limbSubtotalExact}% + 10% bilateral factor = {bilateralValue}% (treated as one disability)
                      </ThemedText>
                      <ThemedText style={[styles.breakdownStep, { color: tc.tactical, fontWeight: '700', marginTop: 4 }]}>
                        Step 2 — combine that with your other ratings:
                      </ThemedText>
                      {walkThrough(
                        [...otherRatings, { id: '__bilateral__', pct: bilateralValue }],
                        '100%',
                      )}
                    </>
                  );
                })()}
                <ThemedText style={[styles.breakdownStep, { color: tc.textHint }]}>
                  {combined.exact}% → rounds to <ThemedText style={{ fontWeight: '800', color: ratingColor }}>{combined.rounded}%</ThemedText>
                </ThemedText>
              </View>
            </ThemedView>

            {/* Dependents */}
            {combined.rounded >= 30 && (
              <ThemedView type="backgroundElement" style={styles.card}>
                <ThemedText style={[styles.cardLabel, { color: tc.textHint }]}>DEPENDENTS (30%+ ONLY)</ThemedText>

                <View style={styles.toggleRow}>
                  <ThemedText style={[styles.toggleLabel, { color: tc.textPrimary }]}>Spouse</ThemedText>
                  <Pressable accessibilityRole="button"
                    onPress={() => setHasSpouse((v) => !v)}
                    style={[styles.toggle, { borderColor: tc.borderColor }, hasSpouse && styles.toggleActive]}>
                    <ThemedText style={[styles.toggleText, { color: tc.textHint }, hasSpouse && styles.toggleTextActive]}>
                      {hasSpouse ? 'YES' : 'NO'}
                    </ThemedText>
                  </Pressable>
                </View>

                <View style={styles.toggleRow}>
                  <ThemedText style={[styles.toggleLabel, { color: tc.textPrimary }]}>Children ({numChildren})</ThemedText>
                  <View style={styles.childCounter}>
                    <Pressable accessibilityLabel="Decrease" accessibilityRole="button"
                      onPress={() => setNumChildren((v) => Math.max(0, v - 1))}
                      style={[styles.counterBtn, { borderColor: tc.borderColor }]}>
                      <ThemedText style={[styles.counterBtnText, { color: tc.textPrimary }]}>−</ThemedText>
                    </Pressable>
                    <ThemedText style={[styles.counterVal, { color: tc.textPrimary }]}>{numChildren}</ThemedText>
                    <Pressable accessibilityLabel="Increase" accessibilityRole="button"
                      onPress={() => setNumChildren((v) => Math.min(10, v + 1))}
                      style={[styles.counterBtn, { borderColor: tc.borderColor }]}>
                      <ThemedText style={[styles.counterBtnText, { color: tc.textPrimary }]}>+</ThemedText>
                    </Pressable>
                  </View>
                </View>

                {/* Progressive disclosure — kept collapsed by default so the
                    common case (spouse + regular kids) stays a simple
                    calculator. Expands to spouse Aid & Attendance, school-age
                    (18-23) children, and dependent parent(s) — each a real,
                    separate VA add-on this app didn't account for before. */}
                <Pressable accessibilityRole="button" onPress={() => setShowAdvancedDeps((v) => !v)} style={styles.advancedDepsToggle}>
                  <ThemedText style={[styles.advancedDepsToggleText, { color: tc.tactical }]}>
                    {showAdvancedDeps ? '▾' : '▸'} Additional VA Dependents / Special Circumstances
                  </ThemedText>
                </Pressable>

                {showAdvancedDeps && (
                  <View style={{ gap: Spacing.two }}>
                    {hasSpouse && (
                      <View style={styles.toggleRow}>
                        <View style={{ flex: 1 }}>
                          <ThemedText style={[styles.toggleLabel, { color: tc.textPrimary }]}>Spouse needs Aid & Attendance</ThemedText>
                          <ThemedText type="small" style={{ color: tc.textHint }}>Housebound or needs regular help — a separate VA add-on</ThemedText>
                        </View>
                        <Pressable accessibilityRole="button"
                          onPress={() => setSpouseAidAttendance((v) => !v)}
                          style={[styles.toggle, { borderColor: tc.borderColor }, spouseAidAttendance && styles.toggleActive]}>
                          <ThemedText style={[styles.toggleText, { color: tc.textHint }, spouseAidAttendance && styles.toggleTextActive]}>
                            {spouseAidAttendance ? 'YES' : 'NO'}
                          </ThemedText>
                        </Pressable>
                      </View>
                    )}

                    <View style={styles.toggleRow}>
                      <View style={{ flex: 1 }}>
                        <ThemedText style={[styles.toggleLabel, { color: tc.textPrimary }]}>School children 18-23 ({numSchoolChildren})</ThemedText>
                        <ThemedText type="small" style={{ color: tc.textHint }}>In a VA-qualifying school program — a higher add-on than a regular child</ThemedText>
                      </View>
                      <View style={styles.childCounter}>
                        <Pressable accessibilityLabel="Decrease" accessibilityRole="button"
                          onPress={() => setNumSchoolChildren((v) => Math.max(0, v - 1))}
                          style={[styles.counterBtn, { borderColor: tc.borderColor }]}>
                          <ThemedText style={[styles.counterBtnText, { color: tc.textPrimary }]}>−</ThemedText>
                        </Pressable>
                        <ThemedText style={[styles.counterVal, { color: tc.textPrimary }]}>{numSchoolChildren}</ThemedText>
                        <Pressable accessibilityLabel="Increase" accessibilityRole="button"
                          onPress={() => setNumSchoolChildren((v) => Math.min(10, v + 1))}
                          style={[styles.counterBtn, { borderColor: tc.borderColor }]}>
                          <ThemedText style={[styles.counterBtnText, { color: tc.textPrimary }]}>+</ThemedText>
                        </Pressable>
                      </View>
                    </View>

                    <View style={styles.toggleRow}>
                      <ThemedText style={[styles.toggleLabel, { color: tc.textPrimary }]}>Dependent parent(s)</ThemedText>
                      <View style={styles.childCounter}>
                        {([0, 1, 2] as const).map((n) => (
                          <Pressable accessibilityState={{ selected: numDependentParents === n }} accessibilityRole="button"
                            key={n}
                            onPress={() => setNumDependentParents(n)}
                            style={[styles.counterBtn, { borderColor: tc.borderColor, width: 32 }, numDependentParents === n && styles.toggleActive]}>
                            <ThemedText style={[styles.counterBtnText, { color: tc.textPrimary }, numDependentParents === n && { color: '#000' }]}>{n}</ThemedText>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  </View>
                )}

                {(hasSpouse || numChildren > 0 || hasAdvancedDeps) && (
                  <View style={[styles.depResult, { borderTopColor: tc.borderColor }]}>
                    <ThemedText style={[styles.depResultLabel, { color: tc.textHint }]}>Monthly with dependents</ThemedText>
                    <ThemedText style={[styles.depResultVal, { color: ratingColor }]}>
                      {fmtDollar(monthly)}
                    </ThemedText>
                  </View>
                )}

                {hasAdvancedDeps && (
                  <View style={[styles.breakdownBox, { backgroundColor: tc.background }]}>
                    <ThemedText style={[styles.breakdownTitle, { color: tc.textMuted }]}>HOW THIS WAS CALCULATED</ThemedText>
                    <ThemedText style={[styles.breakdownStep, { color: tc.textHint }]}>Base ({combined.rounded}%, no dependents): {fmtDollar(detailedBreakdown.base)}</ThemedText>
                    {detailedBreakdown.spouseAdd > 0 && <ThemedText style={[styles.breakdownStep, { color: tc.textHint }]}>+ Spouse: {fmtDollar(detailedBreakdown.spouseAdd)}</ThemedText>}
                    {detailedBreakdown.spouseAaAdd > 0 && <ThemedText style={[styles.breakdownStep, { color: tc.textHint }]}>+ Spouse Aid & Attendance: {fmtDollar(detailedBreakdown.spouseAaAdd)}</ThemedText>}
                    {detailedBreakdown.childrenAdd > 0 && <ThemedText style={[styles.breakdownStep, { color: tc.textHint }]}>+ Children ({numChildren}): {fmtDollar(detailedBreakdown.childrenAdd)}</ThemedText>}
                    {detailedBreakdown.schoolChildrenAdd > 0 && <ThemedText style={[styles.breakdownStep, { color: tc.textHint }]}>+ School children ({numSchoolChildren}): {fmtDollar(detailedBreakdown.schoolChildrenAdd)}</ThemedText>}
                    {detailedBreakdown.parentsAdd > 0 && <ThemedText style={[styles.breakdownStep, { color: tc.textHint }]}>+ Dependent parent(s) ({numDependentParents}): {fmtDollar(detailedBreakdown.parentsAdd)}</ThemedText>}
                    <ThemedText style={[styles.breakdownStep, { color: ratingColor, fontWeight: '800' }]}>= Total: {fmtDollar(detailedBreakdown.total)}/mo</ThemedText>
                  </View>
                )}
              </ThemedView>
            )}

            <ThemedView type="backgroundElement" style={styles.noteCard}>
              <ThemedText style={[styles.noteText, { color: tc.textMuted }]}>
                Rates include the 3.6% COLA, effective Dec 1, 2026. Actual VA compensation depends on official C&P exam findings, VA rating decisions, and individual circumstances. File claims at va.gov or through a VSO. Tax-free for disability compensation.
              </ThemedText>
            </ThemedView>
          </>
        )}

        {/* ── RATE TABLE TAB ── */}
        {tab === 'rates' && (
          <>
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText style={[styles.cardLabel, { color: tc.textHint }]}>VA DISABILITY RATES FROM DEC 2026 — VETERAN ALONE</ThemedText>
              <ThemedText style={[styles.cardHint, { color: tc.textMuted }]}>Effective December 1, 2026. Tax-free.</ThemedText>

              {Object.entries(VA_RATES_ALONE).map(([rStr, monthly]) => {
                const r = parseInt(rStr);
                const color = r >= 70 ? Brand.danger : r >= 50 ? Brand.warning : r >= 30 ? Brand.accent : tc.textHint;
                return (
                  <View key={r} style={styles.rateRow}>
                    <View style={[styles.rateChip, { backgroundColor: color + '20' }]}>
                      <ThemedText style={[styles.rateChipText, { color }]}>{r}%</ThemedText>
                    </View>
                    <ThemedText style={[styles.rateMonthly, { color: tc.textPrimary }]}>{fmtDollar(monthly)}/mo</ThemedText>
                    <ThemedText style={[styles.rateAnnual, { color: tc.textHint }]}>{fmtDollar(monthly * 12)}/yr</ThemedText>
                  </View>
                );
              })}
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.noteCard}>
              <ThemedText style={[styles.cardLabel, { color: tc.textHint }]}>DEPENDENT ADDITIONS (30%+)</ThemedText>
              <ThemedText style={[styles.noteText, { color: tc.textMuted }]}>
                At 30% or higher, your monthly compensation increases for dependents:{'\n'}
                {'\n'}• Spouse adds ~$65–$220/mo depending on rating.
                {'\n'}• Each child adds ~$32–$109/mo.
                {'\n'}• Dependent rates increase with each 10% step.
                {'\n'}{'\n'}Rates shown are for veteran alone. Use the Calculator tab to see your specific amount with dependents.
              </ThemedText>
            </ThemedView>

            <ThemedView type="backgroundElement" style={[styles.noteCard, { borderLeftWidth: 3, borderLeftColor: Brand.tactical }]}>
              <ThemedText style={[styles.cardLabel, { color: tc.textHint }]}>100% TDIU</ThemedText>
              <ThemedText style={[styles.noteText, { color: tc.textMuted }]}>
                Total Disability based on Individual Unemployability (TDIU) pays at the 100% rate even if your combined rating is less than 100%, if you cannot secure substantially gainful employment due to service-connected disabilities. Requires 60%+ single rating, or 70%+ combined with one disability at 40%+.
              </ThemedText>
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.noteCard}>
              <ThemedText style={[styles.cardLabel, { color: tc.textHint }]}>SPECIAL MONTHLY COMPENSATION</ThemedText>
              <ThemedText style={[styles.noteText, { color: tc.textMuted }]}>
                SMC provides additional compensation for specific conditions like loss of use of a limb, blindness, deafness, or the need for regular aid and attendance. SMC rates can significantly exceed the standard 100% rate. Ask your VSO about SMC eligibility.
              </ThemedText>
            </ThemedView>
          </>
        )}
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

  tabBar: { flexDirection: 'row', paddingHorizontal: Spacing.three, gap: Spacing.one, marginBottom: Spacing.two },
  tabBtn: { flex: 1, paddingVertical: Spacing.one + 2, borderRadius: 4, borderWidth: 1, borderColor: Brand.border, alignItems: 'center' },
  tabBtnActive: { backgroundColor: Brand.danger, borderColor: Brand.danger },
  tabBtnText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  tabBtnTextActive: { color: '#fff' },

  relatedToolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
    gap: Spacing.two,
  },
  relatedToolText: { fontSize: 11, flex: 1, lineHeight: 15 },
  relatedToolChevron: { fontSize: 16, fontWeight: '700' },

  content: { paddingHorizontal: Spacing.three, gap: Spacing.two },

  card: { borderRadius: 4, padding: Spacing.three, gap: Spacing.two },
  cardLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  cardHint: { fontSize: 11, lineHeight: 16 },

  ratingBlock: { gap: 4, marginBottom: Spacing.one, paddingBottom: Spacing.one, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Brand.border },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  ratingIndex: { fontSize: 11, fontWeight: '700', width: 22 },
  ratingPickerWrap: { flex: 1 },
  ratingPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  ratingChip: { paddingHorizontal: Spacing.two, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: Brand.border },
  ratingChipActive: { backgroundColor: Brand.danger, borderColor: Brand.danger },
  ratingChipText: { fontSize: 11, fontWeight: '700' },
  ratingChipTextActive: { color: '#fff' },
  removeBtn: { padding: 6 },
  removeBtnText: { fontSize: 14, color: Brand.danger },

  limbRow: { paddingLeft: 30, gap: 4 },
  limbLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
  limbChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  limbChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1 },
  limbChipActive: { backgroundColor: Brand.tactical, borderColor: Brand.tactical },
  limbChipText: { fontSize: 11, fontWeight: '700' },
  limbChipTextActive: { color: '#fff' },

  addRatingBtn: { alignSelf: 'center', paddingVertical: Spacing.one + 2, paddingHorizontal: Spacing.three, borderRadius: 4, borderWidth: 1, borderStyle: 'dashed', borderColor: Brand.border },
  addRatingText: { fontSize: 12, fontWeight: '600' },

  resultCard: { borderRadius: 4, padding: Spacing.three, gap: Spacing.two, borderLeftWidth: 3 },
  resultEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  resultExact: { fontSize: 14 },
  resultRounded: { fontSize: 26, fontWeight: '900' },
  resultRight: { alignItems: 'flex-end', gap: 2 },
  resultMonthlyLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  resultMonthly: { fontSize: 26, fontWeight: '900' },
  resultAnnual: { fontSize: 11 },

  bilateralBanner: { borderRadius: 4, padding: Spacing.two, marginTop: 2 },
  breakdownBox: { borderRadius: 4, padding: Spacing.two, gap: 4 },
  breakdownTitle: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginBottom: 4 },
  breakdownStep: { fontSize: 11, lineHeight: 17 },

  advancedDepsToggle: { paddingVertical: 4 },
  advancedDepsToggleText: { fontSize: 11, fontWeight: '700' },

  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggleLabel: { fontSize: 13 },
  toggle: { paddingHorizontal: Spacing.two, paddingVertical: 6, borderRadius: 4, borderWidth: 1, borderColor: Brand.border },
  toggleActive: { backgroundColor: Brand.tactical, borderColor: Brand.tactical },
  toggleText: { fontSize: 11, fontWeight: '700' },
  toggleTextActive: { color: '#000' },

  childCounter: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  counterBtn: { width: 32, height: 32, borderRadius: 4, borderWidth: 1, borderColor: Brand.border, alignItems: 'center', justifyContent: 'center' },
  counterBtnText: { fontSize: 18, fontWeight: '300' },
  counterVal: { fontSize: 16, fontWeight: '700', minWidth: 24, textAlign: 'center' },

  depResult: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: Brand.border, paddingTop: Spacing.two },
  depResultLabel: { fontSize: 12 },
  depResultVal: { fontSize: 18, fontWeight: '800' },

  rateRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 4 },
  rateChip: { width: 48, borderRadius: 4, paddingVertical: 4, alignItems: 'center' },
  rateChipText: { fontSize: 12, fontWeight: '800' },
  rateMonthly: { flex: 1, fontSize: 13, fontWeight: '700' },
  rateAnnual: { fontSize: 11 },

  noteCard: { borderRadius: 4, padding: Spacing.three, gap: 6 },
  noteText: { fontSize: 11, lineHeight: 17 },
});
