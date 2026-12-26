import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Eye, EyeSlash, LockKey, ShieldCheck } from 'phosphor-react-native';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { GlassCard } from '@/components/GlassCard';
import { PerytonMark } from '@/components/PerytonMark';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, fonts, radii } from '@/theme/tokens';

export default function LoginScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await signIn(email, password);
      router.replace('/(tabs)');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to sign in. Verify your credentials.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboard}
        >
          <View style={styles.hero}>
            <PerytonMark size={84} />
            <Text style={styles.wordmark}>PERYTON</Text>
            <Text style={styles.mantra}>FROM IDEA TO ALGORITHM</Text>
          </View>

          <GlassCard style={styles.card}>
            <View style={styles.cardHeader}>
              <LockKey size={18} color={colors.blueElectric} weight="duotone" />
              <Text style={styles.cardTitle}>Workspace Access</Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="founder@peryton.dev"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                style={styles.input}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword}
                  autoComplete="password"
                  style={styles.passwordInput}
                />
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  hitSlop={10}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  style={styles.eyeBtn}
                >
                  {showPassword ? (
                    <EyeSlash size={18} color={colors.textSecondary} />
                  ) : (
                    <Eye size={18} color={colors.textMuted} />
                  )}
                </Pressable>
              </View>
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Pressable
              onPress={handleSubmit}
              disabled={loading}
              style={({ pressed }) => [
                styles.button,
                pressed && styles.buttonPressed,
                loading && styles.buttonDisabled,
              ]}
            >
              {loading ? (
                <ActivityIndicator color={colors.textPrimary} />
              ) : (
                <>
                  <Text style={styles.buttonText}>Sign In</Text>
                  <ArrowRight size={18} color={colors.textPrimary} weight="bold" />
                </>
              )}
            </Pressable>
          </GlassCard>

          <View style={styles.footer}>
            <ShieldCheck size={14} color={colors.textMuted} weight="regular" />
            <Text style={styles.footerText}>JWTs encrypted in device SecureStore</Text>
            <Text style={styles.dot}>·</Text>
            <Link href="/terms" asChild>
              <Pressable>
                <Text style={styles.link}>Terms & Privacy</Text>
              </Pressable>
            </Link>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgCanvas },
  safe: { flex: 1, paddingHorizontal: 20, justifyContent: 'center' },
  keyboard: { flex: 1, justifyContent: 'center', gap: 24 },
  hero: { alignItems: 'center', gap: 8 },
  wordmark: {
    fontFamily: fonts.display,
    fontSize: 28,
    letterSpacing: 7,
    color: colors.textPrimary,
    marginTop: 6,
  },
  mantra: {
    fontFamily: fonts.tech,
    fontSize: 10,
    letterSpacing: 2.6,
    color: colors.blueElectric,
  },
  card: { width: '100%' },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  cardTitle: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 16,
    color: colors.textPrimary,
  },
  fieldGroup: { gap: 6, marginBottom: 14 },
  label: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.textSecondary,
  },
  input: {
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.textPrimary,
    backgroundColor: 'rgba(4, 6, 13, 0.65)',
    borderWidth: 1,
    borderColor: colors.glassBorderSubtle,
    borderRadius: radii.input,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(4, 6, 13, 0.65)',
    borderWidth: 1,
    borderColor: colors.glassBorderSubtle,
    borderRadius: radii.input,
    paddingLeft: 14,
    paddingRight: 10,
  },
  passwordInput: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.textPrimary,
    paddingVertical: 12,
  },
  eyeBtn: {
    padding: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.alertText,
    marginBottom: 12,
  },
  button: {
    marginTop: 4,
    backgroundColor: colors.blueAzure,
    borderRadius: radii.input,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonPressed: { transform: [{ scale: 0.98 }], opacity: 0.9 },
  buttonDisabled: { opacity: 0.6 },
  buttonText: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  footerText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted },
  dot: { color: colors.textMuted, fontSize: 12 },
  link: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.blueElectric,
  },
});
