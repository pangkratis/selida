// app/(auth)/signup.tsx
import { FLAG_IMAGES } from '@/constants/flag-images';
import AuthBackgroundCircles from '@/components/auth-background-circles';
import CountryPicker from '@/components/country-picker';
import FloatingField, { FloatingFieldShell } from '@/components/floating-field';
import { Country, countryName, getCountryByCode } from '@/constants/countries';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { AccentPalette, BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { logEvent } from '@/services/analytics';
import { logError } from '@/services/errorLog';
import { GoogleSignInCancelledError, signInWithGoogle } from '@/services/socialAuth';
import { supabase } from '@/services/supabaseConfig';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import LegalNotice from '@/components/legal-notice';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

function getPasswordStrength(password: string): { score: number; labelKey: string; color: string } | null {
  if (!password) return null;
  let score = 0;
  if (password.length >= 8) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;

  if (score <= 1) return { score, labelKey: 'signupPasswordWeak', color: 'error' };
  if (score <= 2) return { score, labelKey: 'signupPasswordMedium', color: 'warning' };
  return { score, labelKey: 'signupPasswordStrong', color: 'success' };
}

export default function SignUpScreen() {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [selectedCountry, setSelectedCountry] = useState('GR');
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const router = useRouter();
  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];
  const accent = AccentPalette[1];

  const strength = useMemo(() => getPasswordStrength(password), [password]);
  const strengthColor = strength ? theme[strength.color as 'error' | 'warning' | 'success'] : theme.border;

  const handleSignUp = async () => {
    setAuthError(null);
    if (!email || !password || !displayName) {
      setAuthError(t('signupMissingMsg'));
      // Counted separately from signup_failed: this is our own form
      // validation, not the auth service rejecting them.
      logEvent('signup_failed', 'signup', { reason: 'missing_fields' });
      return;
    }
    setIsLoading(true);
    try {
      logEvent('signup_started', 'signup');
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      const userId = data.user?.id;
      if (!userId) throw new Error('No user ID returned from signup');

      const { error: profileError } = await supabase.rpc('create_user_profile', {
        p_id: userId,
        p_email: email,
        p_display_name: displayName,
        p_language: selectedCountry === 'GR' ? 'el' : 'en',
        p_country: selectedCountry,
        p_catalog_preference: selectedCountry === 'GR' ? 'greek' : 'international',
      });
      if (profileError) throw profileError;

      logEvent('signup_completed', 'signup', { country: selectedCountry });

      router.replace('/onboarding');
    } catch (error: any) {
      setAuthError(error.message);
      // The message, not the credentials — it distinguishes "email already
      // registered" from a genuine outage, which is the useful split.
      logEvent('signup_failed', 'signup', { reason: error?.message ?? 'unknown' });
      void logError(error, 'signup/handleSignUp');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsGoogleLoading(true);
    try {
      logEvent('signup_started', 'google');
      await signInWithGoogle();
      logEvent('signup_completed', 'google');
      router.replace('/onboarding');
    } catch (error: any) {
      // Closing the browser isn't an error worth surfacing or reporting —
      // it's just the user changing their mind.
      if (error instanceof GoogleSignInCancelledError) return;
      setAuthError(error.message);
      logEvent('signup_failed', 'google', { reason: error?.message ?? 'unknown' });
      void logError(error, 'signup/handleGoogleSignIn');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AuthBackgroundCircles theme={theme} />
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, padding: Spacing.lg, justifyContent: 'center' }}
            keyboardShouldPersistTaps="handled"
          >
            {/* Back button, pinned top-left */}
            <IconButton
              icon="arrow-back"
              size={40}
              accessibilityLabel={t('a11yBack')}
              onPress={() => router.back()}
              style={{ position: 'absolute', top: 0, left: 0, zIndex: 1 }}
            />

            <View>
              {/* Wordmark */}
              <View style={{ alignItems: 'center', marginBottom: Spacing.xl }}>
                <Image
                  source={require('../../assets/images/selida-mark.png')}
                  style={{ width: 76, height: 76 * (600 / 1040) }}
                  contentFit="contain"
                  accessibilityIgnoresInvertColors
                />
                <ThemedText type="title1" style={{ fontWeight: '700', marginTop: Spacing.sm }}>
                  Selida
                </ThemedText>
              </View>

              {/* Headline */}
              <ThemedText type="display" accessibilityRole="header">
                {t('signupTitle')}
              </ThemedText>
              <ThemedText type="subhead" muted style={{ marginTop: Spacing.sm }}>
                {t('signupTagline')}
              </ThemedText>

              {/* Fields */}
              <View style={{ marginTop: Spacing.lg, gap: Spacing.smd }}>
                <FloatingField
                  label={t('signupDisplayName')}
                  value={displayName}
                  onChangeText={(v) => { setDisplayName(v); setAuthError(null); }}
                  placeholder={t('signupNamePlaceholder')}
                  autoCapitalize="words"
                  accentColor={accent}
                />
                <FloatingField
                  label={t('signupEmail')}
                  value={email}
                  onChangeText={(v) => { setEmail(v); setAuthError(null); }}
                  placeholder="your@email.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  accentColor={accent}
                />
                <View>
                  <FloatingField
                    label={t('signupPassword')}
                    value={password}
                    onChangeText={(v) => { setPassword(v); setAuthError(null); }}
                    placeholder="••••••••"
                    secureTextEntry
                    accentColor={accent}
                  />
                  {strength && (
                    <View style={{ marginTop: Spacing.sm, paddingHorizontal: Spacing.xxs }}>
                      <View style={{ flexDirection: 'row', gap: Spacing.xs }}>
                        {[0, 1, 2, 3].map((i) => (
                          <View
                            key={i}
                            style={{
                              flex: 1,
                              height: 4,
                              borderRadius: BorderRadius.full,
                              backgroundColor: i < strength.score ? strengthColor : theme.border,
                            }}
                          />
                        ))}
                      </View>
                      <ThemedText type="caption" style={{ color: strengthColor, marginTop: Spacing.xs }}>
                        {t(strength.labelKey)}
                      </ThemedText>
                    </View>
                  )}
                </View>

                <Pressable onPress={() => setCountryPickerVisible(true)} accessibilityRole="button" accessibilityLabel={t('signupCountry')}>
                  <FloatingFieldShell label={t('signupCountry')} focused={false} accentColor={accent} theme={theme}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.smd }}>
                      {selectedCountry && FLAG_IMAGES[selectedCountry] ? (
                        <Image source={FLAG_IMAGES[selectedCountry]} style={{ width: 26, height: 26 }} contentFit="contain" accessible={false} />
                      ) : (
                        <ThemedText type="title3">{getCountryByCode(selectedCountry)?.flag ?? ''}</ThemedText>
                      )}
                      <ThemedText type="callout" style={{ flex: 1, fontWeight: '500' }}>
                        {(() => { const c = getCountryByCode(selectedCountry); return c ? countryName(c, i18n.language) : t('countryPickerTitle'); })()}
                      </ThemedText>
                      <Ionicons name="chevron-down" size={16} color={theme.textMuted} />
                    </View>
                  </FloatingFieldShell>
                </Pressable>
              </View>

              {authError ? (
                <ThemedText type="footnote" accessibilityLiveRegion="polite" style={{ color: theme.destructive, marginTop: Spacing.md, textAlign: 'center' }}>
                  {authError}
                </ThemedText>
              ) : null}

              <Button
                label={isLoading ? t('signupLoading') : t('signupButton')}
                color={accent}
                fullWidth
                loading={isLoading}
                onPress={handleSignUp}
                style={{ marginTop: Spacing.lg }}
              />

              {/* Divider */}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: Spacing.lg }}>
                <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: theme.border }} />
                <ThemedText type="footnote" muted style={{ marginHorizontal: Spacing.sm }}>
                  {t('authOr')}
                </ThemedText>
                <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: theme.border }} />
              </View>

              <Button
                label={isGoogleLoading ? t('authGoogleLoading') : t('authGoogleButton')}
                icon="logo-google"
                variant="secondary"
                fullWidth
                disabled={isGoogleLoading || isLoading}
                onPress={handleGoogleSignIn}
                style={{ marginTop: Spacing.lg }}
              />

              {/* Login Link */}
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: Spacing.lg }}>
                <ThemedText type="subhead" muted>
                  {t('signupHaveAccount')}{' '}
                </ThemedText>
                <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="link">
                  <ThemedText type="subhead" style={{ fontWeight: '700', color: accent }}>
                    {t('signupLogin')}
                  </ThemedText>
                </Pressable>
              </View>

              {/* Legal line last, under the account switch link. */}
              <LegalNotice style={{ marginTop: Spacing.lg }} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <CountryPicker
        visible={countryPickerVisible}
        onClose={() => setCountryPickerVisible(false)}
        onSelect={(country: Country) => setSelectedCountry(country.code)}
        selectedCode={selectedCountry}
      />
    </View>
  );
}
