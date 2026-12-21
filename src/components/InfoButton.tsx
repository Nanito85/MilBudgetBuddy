import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { INFO_CONTENT, InfoTopic } from '@/data/info-content';
import { useThemeColors } from '@/hooks/use-theme';

/** Small round "i" that opens a short what-it-is / how-to-use sheet. */
export function InfoButton({ topic }: { topic: InfoTopic }) {
  const tc = useThemeColors();
  const [open, setOpen] = useState(false);
  const info = INFO_CONTENT[topic];

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`About ${info.title}`}
        hitSlop={10}
        onPress={() => setOpen(true)}
        style={[styles.btn, { borderColor: tc.tactical }]}>
        <ThemedText style={[styles.btnText, { color: tc.tactical }]}>i</ThemedText>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: tc.surface, borderColor: tc.borderColor }]} onPress={() => {}}>
            <View style={styles.head}>
              <ThemedText style={[styles.title, { color: tc.textPrimary }]}>{info.title}</ThemedText>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => setOpen(false)}>
                <ThemedText style={{ color: tc.textMuted, fontSize: 18 }}>✕</ThemedText>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <ThemedText style={[styles.summary, { color: tc.textPrimary }]}>{info.summary}</ThemedText>
              <ThemedText type="label" style={[styles.how, { color: tc.tactical }]}>HOW TO USE IT</ThemedText>
              {info.steps.map((s, i) => (
                <View key={s.heading} style={styles.step}>
                  <View style={[styles.num, { backgroundColor: tc.tactical }]}>
                    <ThemedText style={styles.numText}>{i + 1}</ThemedText>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <ThemedText style={[styles.stepHead, { color: tc.textPrimary }]}>{s.heading}</ThemedText>
                    <ThemedText type="small" style={{ color: tc.textSecondary }}>{s.body}</ThemedText>
                  </View>
                </View>
              ))}
              {info.note ? (
                <ThemedText type="small" style={[styles.note, { color: tc.textMuted }]}>{info.note}</ThemedText>
              ) : null}
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={styles.done}>
              <ThemedText style={styles.doneText}>Got it</ThemedText>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: 13, fontWeight: '800', fontStyle: 'italic', lineHeight: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: Spacing.three },
  sheet: { borderRadius: 12, borderWidth: 1, padding: Spacing.three, maxHeight: '85%', gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '900', flex: 1 },
  summary: { fontSize: 14, lineHeight: 20, marginBottom: Spacing.two },
  how: { fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: Spacing.one },
  step: { flexDirection: 'row', gap: Spacing.two, marginBottom: Spacing.two },
  num: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  numText: { color: '#000', fontSize: 12, fontWeight: '900' },
  stepHead: { fontSize: 13, fontWeight: '700' },
  note: { marginTop: Spacing.one, fontStyle: 'italic' },
  done: { backgroundColor: Brand.tactical, borderRadius: 6, paddingVertical: Spacing.two, alignItems: 'center' },
  doneText: { color: '#000', fontSize: 14, fontWeight: '800' },
});
