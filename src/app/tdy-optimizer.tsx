import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LinkedText } from '@/components/LinkedText';
import { TypedValue } from '@/components/TypedValue';
import { BranchRegNote } from '@/components/BranchRegNote';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Spacing } from '@/constants/theme';
import { INSTALLATIONS } from '@/data/installations';
import { parseAmount } from '@/utils/parseAmount';
import { CONUS_DESTINATIONS, GSA_YEAR, lookupPerDiemByZip, PerDiemDestination, PerDiemResult, STANDARD_LODGING, STANDARD_MEALS, STANDARD_TOTAL } from '@/data/gsa-per-diem';
import { OconusLocation, OCONUS_LOCATIONS } from '@/data/per-diem-rates';
import { NON_FOREIGN_OCONUS_AREAS } from '@/data/nonforeign-oconus-rates';
import { useThemeColors } from '@/hooks/use-theme';

// TDY to Hawaii/Alaska uses the DoD non-foreign OCONUS per diem schedule, not the GSA CONUS
// table (which doesn't cover HI/AK at all) — folded into the OCONUS search list here so a
// city search finds a real rate instead of silently falling back to the CONUS standard rate.
const HI_AK_OCONUS: OconusLocation[] = NON_FOREIGN_OCONUS_AREAS.map((a) => ({
  id: a.id,
  name: a.name,
  area: a.state === 'HI' ? 'Hawaii' : 'Alaska',
  country: 'United States',
  countryCode: 'USA',
  lodging: a.lodging,
  meals: a.meals,
  total: a.total,
}));

type Mode = 'conus' | 'oconus';

interface SelectedRate {
  label: string;
  location: string;
  lodging: number;
  meals: number;
  total: number;
  isStandard?: boolean;
  isOconus?: boolean;
}

const fmt    = (n: number) => `$${Math.round(n).toLocaleString()}`;
const fmtDay = (n: number) => `$${Math.round(n).toFixed(0)}`;

function destToRate(d: PerDiemDestination): SelectedRate {
  return { label: `${d.city}, ${d.state}`, location: d.county ? `${d.county} County, ${d.state}` : d.state, lodging: d.maxLodging, meals: d.meals, total: d.total };
}
function oconusToRate(l: OconusLocation): SelectedRate {
  return { label: l.name, location: l.area + ', ' + l.country, lodging: l.lodging, meals: l.meals, total: l.total, isOconus: true };
}
function zipResultToRate(r: PerDiemResult, zip: string): SelectedRate {
  return {
    label: r.isStandard ? `Standard Rate (ZIP ${zip})` : `${r.city}, ${r.state}`,
    location: r.isStandard ? 'Federal standard rate — applies to most US locations' : (r.county ? `${r.county} County, ${r.state}` : r.state),
    lodging: r.lodging,
    meals: r.meals,
    total: r.total,
    isStandard: r.isStandard,
  };
}

export default function TdyOptimizerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tc = useThemeColors();

  const [mode, setMode]                 = useState<Mode>('conus');
  const [zipInput, setZipInput]         = useState('');
  const [citySearch, setCitySearch]     = useState('');
  const [selected, setSelected]         = useState<SelectedRate>({ label: 'Standard Rate', location: 'Federal standard CONUS rate', lodging: STANDARD_LODGING, meals: STANDARD_MEALS, total: STANDARD_TOTAL, isStandard: true });
  const [days, setDays]                 = useState(14);
  const [lodgingInput, setLodgingInput] = useState('');
  const [foodInput, setFoodInput]       = useState('');

  // ZIP lookup — triggers on 5-digit entry
  const outsideGsa = /^(00[6-9]|96[789]|99[5-9])/.test(zipInput) && zipInput.length === 5;

  const zipResult = useMemo(() => {
    if (zipInput.length === 5 && /^\d{5}$/.test(zipInput)) {
      // Hawaii, Alaska, Guam, Puerto Rico and the Virgin Islands are not in the
      // GSA table, so they must not fall through to the mainland standard rate.
      if (outsideGsa || zipInput === '00000') return null;
      return lookupPerDiemByZip(zipInput);
    }
    return null;
  }, [zipInput]);

  // City search results
  const conusResults = useMemo(() => {
    if (!citySearch.trim()) return CONUS_DESTINATIONS.slice(0, 20);
    const q = citySearch.toLowerCase();
    return CONUS_DESTINATIONS.filter(
      (d) => d.city.toLowerCase().includes(q) || d.state.toLowerCase().includes(q) || d.county.toLowerCase().includes(q),
    ).slice(0, 20);
  }, [citySearch]);

  const oconusResults = useMemo(() => {
    const all = [...OCONUS_LOCATIONS, ...HI_AK_OCONUS];
    if (!citySearch.trim()) return all.slice(0, 20);
    const q = citySearch.toLowerCase();
    return all.filter(
      (l) => l.name.toLowerCase().includes(q) || l.area.toLowerCase().includes(q) || l.country.toLowerCase().includes(q),
    ).slice(0, 20);
  }, [citySearch]);

  // Mainland installations, priced by their ZIP, so a base name finds its rate.
  const baseResults = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    if (q.length < 3) return [];
    return INSTALLATIONS.filter((i) => !i.oconus && !i.nonForeignOconus && i.name.toLowerCase().includes(q)).slice(0, 8);
  }, [citySearch]);

  const authorizedLodging = selected.lodging;
  const authorizedMie     = selected.meals;
  const authorizedTotal   = selected.total;

  // Lodging under standard (non-flat-rate, <30-day) CONUS/OCONUS per diem is
  // reimbursed at ACTUAL cost, not to exceed the authorized max — spending
  // less on a hotel just means a smaller reimbursement, not money you get
  // to keep. Only M&IE is paid as a true flat rate regardless of actual
  // spending, so it's the only genuinely "pocketable" savings here. This
  // screen previously counted underspent lodging the same as M&IE savings
  // and told every user "you keep the difference" on the whole per diem —
  // that's real JTR-contradicting financial misinformation on a real
  // financial-planning screen, not a rounding quirk. (Members on a 30+ day
  // TDY under an approved flat-rate per diem ARE paid lodging as a flat
  // amount and can keep a lodging underspend — but that's the exception,
  // not the default this screen was applying to every trip length.)
  const enteredLodging  = parseAmount(lodgingInput) || 0;
  const effectiveLodging = enteredLodging > 0 ? enteredLodging : authorizedLodging;
  // Lodging is paid per NIGHT (days - 1), and M&IE is 75% on the first and last day of travel, so a
  // trip is not simply (daily total) x (days). Long-TDY reductions are not modeled.
  const nights           = Math.max(0, days - 1);
  const mieDayEquivalents = days <= 1 ? 0.75 : (days - 2) + 2 * 0.75;
  const lodgingPaid      = Math.min(effectiveLodging, authorizedLodging) * nights;
  const overCap          = Math.max(0, effectiveLodging - authorizedLodging) * nights;
  const miePaid          = authorizedMie * mieDayEquivalents;
  const reimbursement    = lodgingPaid + miePaid;
  const foodPerDay       = parseAmount(foodInput);
  const foodLeft         = Number.isFinite(foodPerDay) ? miePaid - foodPerDay * days : null;

  function Stepper({ value, step, min, max, onChange }: { value: number; step: number; min: number; max: number; onChange: (v: number) => void }) {
    return (
      <View style={styles.inlineStepperControls}>
        <Pressable accessibilityLabel="Decrease" accessibilityRole="button" hitSlop={8} style={[styles.stepBtn, { backgroundColor: tc.background, borderColor: tc.borderColor }]} onPress={() => onChange(Math.max(min, value - step))}>
          <ThemedText style={[styles.stepBtnText, { color: tc.tactical }]}>−</ThemedText>
        </Pressable>
        <TypedValue label="Trip length in days" value={value} min={min} max={max} display={`${value} days`} onChange={(v) => onChange(Math.round(v))} style={[styles.stepperValue, { color: tc.textPrimary }]} />
        <Pressable accessibilityLabel="Increase" accessibilityRole="button" hitSlop={8} style={[styles.stepBtn, { backgroundColor: tc.background, borderColor: tc.borderColor }]} onPress={() => onChange(Math.min(max, value + step))}>
          <ThemedText style={[styles.stepBtnText, { color: tc.tactical }]}>+</ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ThemedView style={{ flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.back}>
          <ThemedText style={[styles.backChevron, { color: tc.primaryText }]}>‹</ThemedText>
        </Pressable>
        <ThemedText style={styles.title}>TDY Per Diem</ThemedText>
        <View style={{ width: 40 }} />
      </View>

      {/* Without an explicit flex:1 here, this ScrollView only sized itself
          to its own content instead of properly bounding to the remaining
          screen space below the header — fine for short content, but a
          fuller result set just overflowed past the bottom of the screen
          instead of being scrollable. */}
      <ScrollView
        automaticallyAdjustKeyboardInsets
        style={styles.list}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">

        {/* Hero */}
        <ThemedView type="backgroundElement" style={styles.heroBanner}>
          <ThemedText style={[styles.heroEyebrow, { color: tc.accent }]}>TDY OPTIMIZER</ThemedText>
          <ThemedText style={[styles.heroTitle, { color: tc.textPrimary }]}>Temporary Duty (TDY) Per Diem</ThemedText>
          <ThemedText style={[styles.heroBody, { color: tc.textHint }]}>
            M&IE is a flat rate — spend less on food and the difference is yours to keep. Lodging is reimbursed at your actual cost (up to the authorized max), so a cheaper hotel isn&apos;t extra pay, just a smaller reimbursement. Lodging shown is the highest rate of the year, so your travel month may be lower. If government dining is directed or meals are provided, your M&IE is reduced.
          </ThemedText>
        </ThemedView>

        {/* Mode tabs */}
        <View style={[styles.tabRow, { borderColor: tc.borderColor }]}>
          {(['conus', 'oconus'] as Mode[]).map((m) => (
            <Pressable accessibilityState={{ selected: mode === m }} accessibilityRole="button" key={m} onPress={() => { setMode(m); setCitySearch(''); setZipInput(''); }} style={[styles.tab, { backgroundColor: tc.background }, mode === m && styles.tabActive]}>
              <ThemedText style={[styles.tabText, { color: tc.textHint }, mode === m && styles.tabTextActive]}>
                {m === 'conus' ? 'CONUS' : 'OCONUS'}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {/* Location picker */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>TDY LOCATION</ThemedText>

          {mode === 'conus' && (
            <>
              {/* ZIP lookup */}
              <View style={styles.zipRow}>
                <TextInput
                  style={[styles.searchInput, { flex: 1, backgroundColor: tc.inputBg, borderColor: tc.borderColor, color: tc.textPrimary }]}
                  value={zipInput}
                  onChangeText={(t) => setZipInput(t.replace(/\D/g, '').slice(0, 5))}
                  placeholder="Enter ZIP code for instant lookup..."
                  placeholderTextColor={tc.textMuted}
                  keyboardType="number-pad"
                  maxLength={5}
                />
                {zipResult && (
                  <Pressable accessibilityRole="button"
                    style={styles.zipApplyBtn}
                    onPress={() => { setSelected(zipResultToRate(zipResult, zipInput)); Keyboard.dismiss(); }}>
                    <ThemedText style={styles.zipApplyText}>USE</ThemedText>
                  </Pressable>
                )}
              </View>

              {outsideGsa && (
                <ThemedText style={[styles.zipPreviewRate, { color: tc.warning }]}>
                  Hawaii, Alaska and U.S. territories use different rates. Open the OCONUS tab and search by name.
                </ThemedText>
              )}

              {zipResult && (
                <View style={[styles.zipPreview, { backgroundColor: tc.background }]}>
                  <ThemedText style={[styles.zipPreviewCity, { color: tc.tactical }]}>{zipResult.isStandard ? 'Federal Standard Rate' : `${zipResult.city}, ${zipResult.state}`}</ThemedText>
                  <ThemedText style={[styles.zipPreviewRate, { color: tc.textHint }]}>{fmtDay(zipResult.total)}/day • Lodging {fmtDay(zipResult.lodging)} + M&IE {fmtDay(zipResult.meals)}</ThemedText>
                </View>
              )}

              <View style={styles.dividerRow}>
                <View style={[styles.dividerLine, { backgroundColor: tc.borderColor }]} />
                <ThemedText style={[styles.dividerText, { color: tc.textMuted }]}>OR SEARCH BY CITY</ThemedText>
                <View style={[styles.dividerLine, { backgroundColor: tc.borderColor }]} />
              </View>

              <TextInput
                style={[styles.searchInput, { backgroundColor: tc.inputBg, borderColor: tc.borderColor, color: tc.textPrimary }]}
                value={citySearch}
                onChangeText={setCitySearch}
                placeholder="Base, city, county, or state..."
                placeholderTextColor={tc.textMuted}
              />
              {/* flexGrow/flexShrink: 0 — same fix as reserves.tsx's Reserve
                  Hub tab bar, which visibly overflowed to cover half the
                  screen without an explicit height constraint on the
                  ScrollView's own style (a style prop with only a margin,
                  like this one previously had, isn't enough on its own). */}
              {baseResults.length > 0 && (
                <View style={[styles.chipRow, { flexWrap: 'wrap' }]}>
                  {baseResults.map((i) => (
                    <Pressable accessibilityRole="button" key={i.id}
                      onPress={() => { setSelected({ ...zipResultToRate(lookupPerDiemByZip(i.mhaZip), i.mhaZip), label: i.name }); setCitySearch(''); Keyboard.dismiss(); }}
                      style={[styles.locChip, { backgroundColor: tc.background, borderColor: tc.tactical }]}>
                      <ThemedText style={[styles.locChipText, { color: tc.textHint }]}>{i.name}</ThemedText>
                    </Pressable>
                  ))}
                </View>
              )}
              <ThemedText style={[styles.cardNote, { color: tc.textMuted }]}>Showing up to 20 matches. Type more to narrow the list.</ThemedText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -Spacing.three, flexGrow: 0, flexShrink: 0 }}>
                <View style={[styles.chipRow, { paddingHorizontal: Spacing.three }]}>
                  {conusResults.map((d) => (
                    <Pressable accessibilityState={{ selected: selected.label === `${d.city}, ${d.state}` }} accessibilityRole="button" key={d.did} onPress={() => { setSelected(destToRate(d)); setCitySearch(''); Keyboard.dismiss(); }} style={[styles.locChip, { backgroundColor: tc.background, borderColor: tc.borderColor }, selected.label === `${d.city}, ${d.state}` && styles.locChipSelected]}>
                      <ThemedText style={[styles.locChipText, { color: tc.textHint }, selected.label === `${d.city}, ${d.state}` && [styles.locChipTextSelected, { color: tc.tactical }]]}>{d.city}, {d.state}</ThemedText>
                      <ThemedText style={[styles.locChipRate, { color: tc.textMuted }, selected.label === `${d.city}, ${d.state}` && { color: tc.accent }]}>{fmtDay(d.total)}/day</ThemedText>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </>
          )}

          {mode === 'oconus' && (
            <>
              <TextInput
                style={[styles.searchInput, { backgroundColor: tc.inputBg, borderColor: tc.borderColor, color: tc.textPrimary }]}
                value={citySearch}
                onChangeText={setCitySearch}
                placeholder="Installation, city, or country..."
                placeholderTextColor={tc.textMuted}
              />
              {/* flexGrow/flexShrink: 0 — same fix as reserves.tsx's Reserve
                  Hub tab bar, which visibly overflowed to cover half the
                  screen without an explicit height constraint on the
                  ScrollView's own style (a style prop with only a margin,
                  like this one previously had, isn't enough on its own). */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -Spacing.three, flexGrow: 0, flexShrink: 0 }}>
                <View style={[styles.chipRow, { paddingHorizontal: Spacing.three }]}>
                  {oconusResults.map((l) => (
                    <Pressable accessibilityState={{ selected: selected.label === l.name }} accessibilityRole="button" key={l.id} onPress={() => { setSelected(oconusToRate(l)); setCitySearch(''); Keyboard.dismiss(); }} style={[styles.locChip, { backgroundColor: tc.background, borderColor: tc.borderColor }, selected.label === l.name && styles.locChipSelected]}>
                      <ThemedText style={[styles.locChipText, { color: tc.textHint }, selected.label === l.name && [styles.locChipTextSelected, { color: tc.tactical }]]}>{l.name}</ThemedText>
                      <ThemedText style={[styles.locChipRate, { color: tc.textMuted }, selected.label === l.name && { color: tc.accent }]}>{fmtDay(l.total)}/day</ThemedText>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </>
          )}

          <View style={styles.selectedInfo}>
            <ThemedText style={[styles.selectedName, { color: tc.textPrimary }]}>{selected.label}</ThemedText>
            <ThemedText style={[styles.selectedArea, { color: tc.textHint }]}>{selected.location}</ThemedText>
            {selected.isStandard && <ThemedText style={[styles.standardBadge, { color: tc.accent }]}>FEDERAL STANDARD RATE</ThemedText>}
            {selected.isOconus && <ThemedText style={styles.oconusBadge}>OCONUS — verify at travel.dod.mil</ThemedText>}
          </View>
        </ThemedView>

        {/* Days */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>TDY DURATION</ThemedText>
          <View style={styles.daysRow}>
            <ThemedText style={[styles.stepperLabel, { color: tc.textSecondary }]}>Number of days</ThemedText>
            <Stepper value={days} step={1} min={1} max={365} onChange={setDays} />
          </View>
        </ThemedView>

        {/* Authorized rates */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>AUTHORIZED PER DIEM — {selected.label.toUpperCase()}</ThemedText>
          <View style={styles.rateGrid}>
            <View style={[styles.rateBox, { backgroundColor: tc.background }]}>
              <ThemedText style={[styles.rateBoxLabel, { color: tc.textMuted }]}>LODGING</ThemedText>
              <ThemedText style={[styles.rateBoxValue, { color: '#208AEF' }]}>{fmtDay(authorizedLodging)}/day</ThemedText>
            </View>
            <View style={[styles.rateBox, { backgroundColor: tc.background }]}>
              <ThemedText style={[styles.rateBoxLabel, { color: tc.textMuted }]}>M&IE</ThemedText>
              <ThemedText style={[styles.rateBoxValue, { color: tc.accent }]}>{fmtDay(authorizedMie)}/day</ThemedText>
            </View>
            <View style={[styles.rateBox, { backgroundColor: tc.background }]}>
              <ThemedText style={[styles.rateBoxLabel, { color: tc.textMuted }]}>TOTAL/DAY</ThemedText>
              <ThemedText style={[styles.rateBoxValue, { color: tc.tactical }]}>{fmtDay(authorizedTotal)}/day</ThemedText>
            </View>
          </View>
          <ThemedText style={[styles.rateNote, { color: tc.textMuted }]}>
            GSA FY{GSA_YEAR} rates. {selected.isOconus ? 'OCONUS — verify with DefenseTravel.' : 'CONUS rate.'}
          </ThemedText>
        </ThemedView>

        {/* Actual spend */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>YOUR ACTUAL SPEND</ThemedText>

          <View style={styles.actualRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText style={[styles.stepperLabel, { color: tc.textSecondary }]}>Actual lodging/night</ThemedText>
              <ThemedText style={[styles.cardNote, { marginTop: 0, color: tc.textMuted }]}>Authorized: {fmtDay(authorizedLodging)}/night</ThemedText>
            </View>
            <TextInput
              style={[styles.lodgingInput, { backgroundColor: tc.inputBg, borderColor: tc.borderColor, color: tc.textPrimary }]}
              value={lodgingInput}
              onChangeText={(t) => setLodgingInput(t.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder={`${authorizedLodging}`}
              placeholderTextColor={tc.textMuted}
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
            />
          </View>

          {overCap > 0 && (
            <ThemedText style={[styles.cardNote, { color: tc.warning }]}>
              Over the lodging limit: about {fmt(overCap)} would come out of your pocket unless a higher rate is approved in advance.
            </ThemedText>
          )}

          <View style={[styles.actualRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tc.borderColor, paddingTop: Spacing.two }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText style={[styles.stepperLabel, { color: tc.textSecondary }]}>Your food cost per day</ThemedText>
              <ThemedText style={[styles.cardNote, { color: tc.textMuted }]}>Optional. Shows what is left of your meal money.</ThemedText>
            </View>
            <TextInput
              accessibilityLabel="Your food cost per day"
              style={[styles.lodgingInput, { backgroundColor: tc.inputBg, borderColor: tc.borderColor, color: tc.textPrimary }]}
              value={foodInput}
              onChangeText={(t) => setFoodInput(t.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="$"
              placeholderTextColor={tc.textMuted}
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
            />
          </View>
        </ThemedView>

        {/* Results */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>YOUR TRIP — {days} DAYS, {nights} NIGHTS</ThemedText>

          <View style={[styles.bigSavingsBox, { backgroundColor: tc.background }]}>
            <ThemedText style={[styles.bigSavingsLabel, { color: tc.success }]}>ESTIMATED REIMBURSEMENT</ThemedText>
            <ThemedText style={[styles.bigSavings, { color: tc.textPrimary }]}>{fmt(reimbursement)}</ThemedText>
            <ThemedText style={[styles.bigSavingsSub, { color: tc.textHint }]}>Lodging and meals. Airfare, mileage, and lodging tax are separate.</ThemedText>
          </View>

          <View style={[styles.divider, { backgroundColor: tc.borderColor }]} />
          <View style={styles.dataRow}>
            <ThemedText style={[styles.dataLabel, { color: tc.textHint }]}>Lodging ({nights} nights, actual cost up to limit)</ThemedText>
            <ThemedText style={[styles.dataValue, { color: tc.textSecondary }]}>{fmt(lodgingPaid)}</ThemedText>
          </View>
          <View style={styles.dataRow}>
            <ThemedText style={[styles.dataLabel, { color: tc.textHint }]}>Meals & incidentals (75% first and last day)</ThemedText>
            <ThemedText style={[styles.dataValue, { color: tc.textSecondary }]}>{fmt(miePaid)}</ThemedText>
          </View>
          {foodLeft !== null && (
            <View style={styles.dataRow}>
              <ThemedText style={[styles.dataLabel, { color: tc.textHint }]}>{foodLeft >= 0 ? 'Meal money left over' : 'Food costs above meal money'}</ThemedText>
              <ThemedText style={[styles.dataValue, { color: foodLeft >= 0 ? tc.success : tc.warning }]}>{fmt(Math.abs(foodLeft))}</ThemedText>
            </View>
          )}
        </ThemedView>

        {/* Tips */}
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText style={[styles.cardLabel, { color: tc.tactical }]}>PER DIEM OPTIMIZATION TIPS</ThemedText>
          {[
            'M&IE means meals and incidental expenses. It is a flat rate, so money you do not spend on food stays with you.',
            'Cheaper lodging lowers your out-of-pocket cost, but doesn\'t pad your paycheck — you\'re reimbursed actual lodging expense (up to the authorized max), not a flat amount.',
            'Day 1 and last day of TDY: you receive 75% of M&IE on travel days.',
            'Government card: use it for lodging to avoid out-of-pocket float.',
            'Look up a mainland US ZIP code. Check gsa.gov for the exact rate in your travel month.',
            'DTMO site: verify exact OCONUS rates at defensetravel.dod.mil before travel.',
          ].map((tip, i) => (
            <View key={i} style={styles.tipRow}>
              <ThemedText style={[styles.tipBullet, { color: tc.accent }]}>▸</ThemedText>
              <LinkedText style={[styles.tipText, { color: tc.textHint }]}>{tip}</LinkedText>
            </View>
          ))}
        </ThemedView>

        <ThemedView type="backgroundElement" style={styles.disclaimer}>
          <ThemedText style={[styles.disclaimerText, { color: tc.textMuted }]}>
            CONUS rates: GSA FY{GSA_YEAR}. OCONUS and Hawaii/Alaska rates: DoD DTMO, October 2026. Always verify official rates before travel at gsa.gov or defensetravel.dod.mil.
          </ThemedText>
        </ThemedView>

        <BranchRegNote />

      </ScrollView>
    </ThemedView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  back: { width: 40, justifyContent: 'center' },
  backChevron: { fontSize: 28, fontWeight: '300', color: Brand.primary, lineHeight: 34 },
  title: { fontSize: 18, fontWeight: '700' },
  list: { flex: 1 },
  content: { paddingHorizontal: Spacing.three, gap: Spacing.two, paddingTop: Spacing.one },

  heroBanner: { borderRadius: 4, padding: Spacing.three, borderLeftWidth: 3, borderLeftColor: Brand.accent, gap: 4 },
  heroEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  heroTitle: { fontSize: 20, fontWeight: '900' },
  heroBody: { fontSize: 12, lineHeight: 18, marginTop: 4 },

  tabRow: { flexDirection: 'row', borderRadius: 4, overflow: 'hidden', borderWidth: 1 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  tabActive: { backgroundColor: Brand.tactical },
  tabText: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  tabTextActive: { color: '#000' },

  card: { borderRadius: 4, padding: Spacing.three, gap: Spacing.two },
  cardLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 2 },
  cardNote: { fontSize: 11, lineHeight: 15 },

  zipRow: { flexDirection: 'row', gap: Spacing.one, alignItems: 'center' },
  zipApplyBtn: { backgroundColor: Brand.tactical, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 3 },
  zipApplyText: { fontSize: 11, fontWeight: '800', color: '#000' },
  zipPreview: { borderRadius: 3, padding: Spacing.two, gap: 2, borderWidth: 1, borderColor: Brand.tactical + '60' },
  zipPreviewCity: { fontSize: 13, fontWeight: '700' },
  zipPreviewRate: { fontSize: 11 },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },

  searchInput: { borderWidth: 1, borderRadius: 3, paddingHorizontal: Spacing.two, paddingVertical: 8, fontSize: 13 },

  chipRow: { flexDirection: 'row', gap: 8 },
  locChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 3, borderWidth: 1, gap: 2 },
  locChipSelected: { borderColor: Brand.tactical, backgroundColor: Brand.tactical + '20' },
  locChipText: { fontSize: 11, fontWeight: '700' },
  locChipTextSelected: {},
  locChipRate: { fontSize: 11 },

  selectedInfo: { gap: 2 },
  selectedName: { fontSize: 13, fontWeight: '700' },
  selectedArea: { fontSize: 11 },
  standardBadge: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 2 },
  oconusBadge: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: Brand.danger, marginTop: 2 },

  daysRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepperLabel: { fontSize: 12, flex: 1 },
  inlineStepperControls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepBtn: { width: 30, height: 30, borderRadius: 3, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepBtnText: { fontSize: 18, fontWeight: '300' },
  stepperValue: { fontSize: 13, fontWeight: '700', width: 75, textAlign: 'center', fontFamily: 'Courier New' },

  rateGrid: { flexDirection: 'row', gap: Spacing.two },
  rateBox: { flex: 1, alignItems: 'center', gap: 4, borderRadius: 3, padding: Spacing.two },
  rateBoxLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  rateBoxValue: { fontSize: 16, fontWeight: '900', fontFamily: 'Courier New' },
  rateNote: { fontSize: 11 },

  actualRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  lodgingInput: { borderWidth: 1, borderRadius: 4, paddingHorizontal: Spacing.two, paddingVertical: 8, fontSize: 15, fontWeight: '700', width: 90, textAlign: 'right', fontFamily: 'Courier New' },

  kToggle: { flexDirection: 'row', gap: Spacing.one },
  kToggleBtn: { paddingHorizontal: Spacing.two, paddingVertical: 5, borderRadius: 6, backgroundColor: 'rgba(128,128,128,0.1)', minWidth: 44, alignItems: 'center' },
  kToggleBtnActive: { backgroundColor: Brand.tactical },
  kToggleTxt: { fontSize: 12, fontWeight: '700' },
  kToggleTxtActive: { color: '#000' },

  bigSavingsBox: { alignItems: 'center', borderWidth: 1, borderColor: Brand.success + '40', borderRadius: 4, padding: Spacing.three, gap: 4 },
  bigSavingsLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  bigSavings: { fontSize: 26, fontWeight: '900', fontFamily: 'Courier New' },
  bigSavingsSub: { fontSize: 11, textAlign: 'center' },

  divider: { height: StyleSheet.hairlineWidth },
  dataRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dataLabel: { fontSize: 12, flex: 1 },
  dataValue: { fontSize: 13, fontFamily: 'Courier New' },

  tipRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  tipBullet: { fontSize: 11, marginTop: 2 },
  tipText: { flex: 1, fontSize: 12, lineHeight: 18 },

  disclaimer: { borderRadius: 4, padding: Spacing.two },
  disclaimerText: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
