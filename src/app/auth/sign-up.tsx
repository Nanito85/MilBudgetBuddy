import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { useThemeColors } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth.store';

export default function SignUpScreen() {
  const router = useRouter();
  const tc = useThemeColors();
  const { signUp, loading, error, clearError, user } = useAuthStore();

  // Only bounce away for a REAL signed-in user — same reasoning as
  // sign-in.tsx. This one is the more serious side of the bug: `user` is
  // also truthy for an anonymous session (silently created by the paywall
  // for a no-registration purchase), so redirecting on that alone made
  // THIS screen — the one whose whole job is linking that anonymous
  // session to a real email/password via signUp()'s linkWithCredential —
  // completely unreachable for exactly the members it exists for. Anyone
  // who bought Pro anonymously could never create an account to protect
  // that purchase; they'd be bounced back to '/' before the form even
  // rendered.
  useEffect(() => {
    if (user && !user.isAnonymous) router.replace('/');
  }, [user, user?.isAnonymous]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [localError, setLocalError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const handleSignUp = async () => {
    setLocalError('');
    clearError();
    if (!email.trim() || !password) return;
    if (password !== confirm) {
      setLocalError("Passwords don't match.");
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters.');
      return;
    }
    await signUp(email.trim().toLowerCase(), password);
  };

  const displayError = localError || error;
  const canSubmit = !loading && email.trim().length > 0 && password.length >= 8 && confirm.length > 0;

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: tc.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>

          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.back()} style={styles.backBtn}>
            <ThemedText style={[styles.backText, { color: tc.tactical }]}>‹ Back</ThemedText>
          </Pressable>

          <View style={styles.hero}>
            <ThemedText style={[styles.eyebrow, { color: tc.tactical }]}>{'// MILBUDGETBUDDY'}</ThemedText>
            <ThemedText style={[styles.title, { color: tc.textPrimary }]}>CREATE ACCOUNT</ThemedText>
            <ThemedText style={[styles.slogan, { color: tc.tactical }]}>Your Money. Your Mission.</ThemedText>
            <ThemedText style={[styles.sub, { color: tc.textSecondary }]}>
              Your data syncs securely across all your devices. One account covers the whole family.
            </ThemedText>
          </View>

          <View style={styles.form}>
            {displayError ? (
              <View style={styles.errorBox}>
                <ThemedText style={styles.errorText}>{displayError}</ThemedText>
              </View>
            ) : null}

            <View style={styles.fieldWrap}>
              <ThemedText style={[styles.label, { color: tc.textHint }]}>EMAIL</ThemedText>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="your@email.com"
                placeholderTextColor={tc.textHint}
                autoCapitalize="none"
                keyboardType="email-address"
                returnKeyType="next"
                style={[styles.input, { backgroundColor: tc.inputBg, borderColor: tc.borderColor, color: tc.textPrimary }]}
              />
            </View>

            <View style={styles.fieldWrap}>
              <ThemedText style={[styles.label, { color: tc.textHint }]}>PASSWORD</ThemedText>
              <View style={[styles.inputRow, { backgroundColor: tc.inputBg, borderColor: tc.borderColor }]}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Min. 8 characters"
                  placeholderTextColor={tc.textHint}
                  secureTextEntry={!showPassword}
                  returnKeyType="next"
                  style={[styles.inputFlex, { color: tc.textPrimary }]}
                />
                <Pressable accessibilityRole="button" onPress={() => setShowPassword((v) => !v)} style={styles.eyeBtn} hitSlop={8}>
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={tc.textHint} />
                </Pressable>
              </View>
            </View>

            <View style={styles.fieldWrap}>
              <ThemedText style={[styles.label, { color: tc.textHint }]}>CONFIRM PASSWORD</ThemedText>
              <View style={[styles.inputRow, { backgroundColor: tc.inputBg, borderColor: tc.borderColor }]}>
                <TextInput
                  value={confirm}
                  onChangeText={setConfirm}
                  placeholder="Re-enter password"
                  placeholderTextColor={tc.textHint}
                  secureTextEntry={!showConfirm}
                  returnKeyType="done"
                  onSubmitEditing={handleSignUp}
                  style={[styles.inputFlex, { color: tc.textPrimary }]}
                />
                <Pressable accessibilityRole="button" onPress={() => setShowConfirm((v) => !v)} style={styles.eyeBtn} hitSlop={8}>
                  <Ionicons name={showConfirm ? 'eye-off-outline' : 'eye-outline'} size={20} color={tc.textHint} />
                </Pressable>
              </View>
            </View>

            <Pressable accessibilityRole="button"
              onPress={handleSignUp}
              disabled={!canSubmit}
              style={({ pressed }) => [styles.btn, !canSubmit && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}>
              <ThemedText style={styles.btnText}>
                {loading ? 'CREATING ACCOUNT...' : 'CREATE ACCOUNT'}
              </ThemedText>
            </Pressable>

            <View style={[styles.note, { backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
              <ThemedText style={[styles.noteText, { color: tc.textHint }]}>
                🔒  Your data is private and encrypted. We never share it.
              </ThemedText>
            </View>
          </View>

          <View style={styles.footer}>
            <ThemedText style={[styles.footerText, { color: tc.textSecondary }]}>Already have an account?</ThemedText>
            <Pressable accessibilityRole="button" onPress={() => router.push('/auth/sign-in' as any)}>
              <ThemedText style={[styles.footerLink, { color: tc.tactical }]}>Sign in →</ThemedText>
            </Pressable>
          </View>

        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.five, gap: Spacing.four },

  backBtn: { paddingVertical: Spacing.three, alignSelf: 'flex-start' },
  backText: { fontSize: 16, fontWeight: '600', lineHeight: 22 },

  hero: { gap: Spacing.one },
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '900', letterSpacing: 0.5, marginTop: 2 },
  slogan: { fontSize: 14, fontWeight: '700', letterSpacing: 0.3, marginTop: 2 },
  sub: { fontSize: 13, lineHeight: 19, marginTop: 4 },

  form: { gap: Spacing.three },
  errorBox: { backgroundColor: Brand.danger + '15', borderWidth: 1, borderColor: Brand.danger + '40', borderRadius: 6, padding: Spacing.two + 2 },
  errorText: { color: Brand.danger, fontSize: 13, lineHeight: 18 },

  fieldWrap: { gap: Spacing.one },
  label: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5 },
  input: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    fontSize: 16,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 6,
  },
  inputFlex: {
    flex: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    fontSize: 16,
  },
  eyeBtn: { paddingHorizontal: Spacing.two + 2 },

  btn: { backgroundColor: Brand.tactical, borderRadius: 6, padding: Spacing.three, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', letterSpacing: 1 },

  note: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, padding: Spacing.two + 2 },
  noteText: { fontSize: 12, lineHeight: 17 },

  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  footerText: { fontSize: 13 },
  footerLink: { fontSize: 13, fontWeight: '700' },
});
