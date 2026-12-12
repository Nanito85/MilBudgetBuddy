import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TypedValue } from '@/components/TypedValue';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Spacing } from '@/constants/theme';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  display?: string;   // shown instead of value, e.g. when value is a list index
  onChange: (val: number) => void;
}

export function NumberStepper({ label, value, min, max, step = 1, unit, display, onChange }: Props) {
  const decrement = () => onChange(Math.max(min, value - step));
  const increment = () => onChange(Math.min(max, value + step));

  return (
    <View style={styles.row}>
      <ThemedText style={styles.label}>{label}</ThemedText>
      <View style={styles.control}>
        <Pressable
          onPress={decrement}
          disabled={value <= min}
          accessibilityRole="button"
          hitSlop={4}
          accessibilityLabel={`Decrease ${label}`}
          accessibilityState={{ disabled: value <= min }}
          style={({ pressed }) => [styles.btn, pressed && styles.btnPressed, value <= min && styles.btnDisabled]}>
          <ThemedText style={styles.btnText}>−</ThemedText>
        </Pressable>
        <ThemedView type="backgroundElement" style={styles.valueBox}>
          <View style={styles.valueRow}>
            <TypedValue label={label} value={value} min={min} max={max} display={display} editable={display === undefined} onChange={onChange} style={styles.value} />
            {unit && <ThemedText themeColor="textSecondary" style={styles.unit}> {unit}</ThemedText>}
          </View>
        </ThemedView>
        <Pressable
          onPress={increment}
          disabled={value >= max}
          accessibilityRole="button"
          hitSlop={4}
          accessibilityLabel={`Increase ${label}`}
          accessibilityState={{ disabled: value >= max }}
          style={({ pressed }) => [styles.btn, pressed && styles.btnPressed, value >= max && styles.btnDisabled]}>
          <ThemedText style={styles.btnText}>+</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 15, fontWeight: '500', flex: 1 },
  control: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  btn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Brand.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPressed: { opacity: 0.7 },
  btnDisabled: { opacity: 0.3 },
  btnText: { color: '#FFFFFF', fontSize: 20, fontWeight: '400', lineHeight: 24, marginTop: -2 },
  valueBox: {
    minWidth: 72,
    height: 36,
    borderRadius: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
  },
  valueRow: { flexDirection: 'row', alignItems: 'baseline' },
  value: { fontSize: 16, fontWeight: '700' },
  unit: { fontSize: 12, fontWeight: '400' },
});
