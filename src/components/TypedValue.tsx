import React, { useState } from 'react';
import { Pressable, StyleProp, StyleSheet, TextInput, TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme';
import { parseAmount } from '@/utils/parseAmount';

interface Props {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  label: string;          // for screen readers
  display?: string;       // shown when not editing; defaults to the number
  style?: StyleProp<TextStyle>;
  editable?: boolean;
}

/** A stepper value you can also tap and type. Unreadable input keeps the old value. */
export function TypedValue({ value, min, max, onChange, label, display, style, editable = true }: Props) {
  const tc = useThemeColors();
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    const n = parseAmount(draft);
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    setDraft(null);
  };

  if (draft !== null) {
    return (
      <TextInput
        autoFocus
        selectTextOnFocus
        value={draft}
        onChangeText={setDraft}
        onBlur={commit}
        onSubmitEditing={commit}
        keyboardType="decimal-pad"
        returnKeyType="done"
        maxLength={12}
        accessibilityLabel={label}
        style={[style, styles.input, { color: tc.textPrimary, borderColor: tc.tactical }]}
      />
    );
  }

  if (!editable) return <ThemedText style={style}>{display ?? value}</ThemedText>;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${display ?? value}. Tap to type`}
      hitSlop={8}
      onPress={() => setDraft(String(value))}>
      <ThemedText style={[style, styles.tappable]}>{display ?? value}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tappable: { textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  input: { width: 96, textAlign: 'center', borderWidth: 1, borderRadius: 4, paddingVertical: 2, paddingHorizontal: 4 },
});
