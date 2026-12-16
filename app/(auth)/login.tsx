// app/(auth)/login.tsx
import AuthBackgroundCircles from '@/components/auth-background-circles';
import FloatingField from '@/components/floating-field';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { AccentPalette, BorderRadius, Colors, Elevation, Spacing, roundedFont } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { logEvent } from '@/services/analytics';
import { logError } from '@/services/errorLog';
import { GoogleSignInCancelledError, signInWithGoogle } from '@/services/socialAuth';
import { supabase } from '@/services/supabaseConfig';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import LegalNotice from '@/components/legal-notice';
import { useTranslation } from 'react-i18next';
import {
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
    const { t } = useTranslation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isGoogleLoading, setIsGoogleLoading] = useState(false);
    const [authError, setAuthError] = useState<string | null>(null);
    const [resetVisible, setResetVisible] = useState(false);
    const [resetEmail, setResetEmail] = useState('');
    const [resetSending, setResetSending] = useState(false);
    const router = useRouter();
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const accent = AccentPalette[1];

    const handleLogin = async () => {
        setAuthError(null);
        if (!email || !password) {
            setAuthError(t('loginMissingMsg'));
            return;
        }
        setIsLoading(true);
        try {
            logEvent('login_started', 'login');
            const { error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw error;
            logEvent('login_completed', 'login');
            router.replace('/');
        } catch (error: any) {
            setAuthError(error.message);
            // A cluster of these on one device is someone locked out —
            // a support signal, not just a metric.
            logEvent('login_failed', 'login', { reason: error?.message ?? 'unknown' });
        } finally {
            setIsLoading(false);
        }
    };

    const handleGoogleSignIn = async () => {
        setAuthError(null);
        setIsGoogleLoading(true);
        try {
            logEvent('login_started', 'google');
            await signInWithGoogle();
            logEvent('login_completed', 'google');
            router.replace('/');
        } catch (error: any) {
            // Closing the browser isn't an error the user needs to see or
            // that's worth reporting — it's just changing their mind.
            if (error instanceof GoogleSignInCancelledError) return;
            setAuthError(error.message);
            logEvent('login_failed', 'google', { reason: error?.message ?? 'unknown' });
            void logError(error, 'login/handleGoogleSignIn');
        } finally {
            setIsGoogleLoading(false);
        }
    };

    const openReset = () => {
        setResetEmail(email);
        setResetVisible(true);
    };

    const sendResetEmail = async () => {
        if (!resetEmail) {
            Alert.alert(t('loginResetTitle'), t('loginResetMissing'));
            return;
        }
        setResetSending(true);
        try {
            const { error } = await supabase.auth.resetPasswordForEmail(resetEmail);
            if (error) throw error;
            setResetVisible(false);
            Alert.alert(t('loginResetTitle'), t('loginResetSuccess'));
        } catch (error: any) {
            Alert.alert(t('loginFailedTitle'), error.message);
        } finally {
            setResetSending(false);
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
                                {t('loginTitle')}
                            </ThemedText>
                            <ThemedText type="subhead" muted style={{ marginTop: Spacing.sm }}>
                                {t('loginTagline')}
                            </ThemedText>

                            {/* Fields */}
                            <View style={{ marginTop: Spacing.xl, gap: Spacing.smd }}>
                                <FloatingField
                                    label={t('loginEmail')}
                                    value={email}
                                    onChangeText={(v) => { setEmail(v); setAuthError(null); }}
                                    placeholder="your@email.com"
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    accentColor={accent}
                                />
                                <FloatingField
                                    label={t('loginPassword')}
                                    value={password}
                                    onChangeText={(v) => { setPassword(v); setAuthError(null); }}
                                    placeholder="••••••••"
                                    secureTextEntry
                                    accentColor={accent}
                                />
                            </View>

                            <Pressable onPress={openReset} hitSlop={10} accessibilityRole="button" style={{ alignSelf: 'flex-end', marginTop: Spacing.sm }}>
                                <ThemedText type="footnote" muted style={{ fontWeight: '600' }}>
                                    {t('loginForgotPassword')}
                                </ThemedText>
                            </Pressable>

                            {authError ? (
                                <ThemedText type="footnote" accessibilityLiveRegion="polite" style={{ color: theme.destructive, marginTop: Spacing.md, textAlign: 'center' }}>
                                    {authError}
                                </ThemedText>
                            ) : null}

                            <Button
                                label={isLoading ? t('loginLoading') : t('loginButton')}
                                color={accent}
                                fullWidth
                                loading={isLoading}
                                onPress={handleLogin}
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

                            {/* Sign Up Link */}
                            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: Spacing.lg }}>
                                <ThemedText type="subhead" muted>
                                    {t('loginNoAccount')}{' '}
                                </ThemedText>
                                <Pressable onPress={() => router.push('/signup')} hitSlop={10} accessibilityRole="link">
                                    <ThemedText type="subhead" style={{ fontWeight: '700', color: accent }}>
                                        {t('loginCreate')}
                                    </ThemedText>
                                </Pressable>
                            </View>

                            {/* Legal line last, under the account switch link. */}
                            <LegalNotice style={{ marginTop: Spacing.lg }} />
                        </View>
                    </ScrollView>
                </KeyboardAvoidingView>
            </SafeAreaView>

            {/* ── Reset password modal ─────────────────────────────── */}
            <Modal visible={resetVisible} transparent animationType="fade" onRequestClose={() => setResetVisible(false)}>
                <Pressable
                    style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.45)', alignItems: 'center', justifyContent: 'center', padding: Spacing.xl }}
                    onPress={() => setResetVisible(false)}
                >
                    <Pressable onPress={() => {}} style={{ width: '100%' }}>
                        <View style={[{
                            backgroundColor: theme.surface,
                            borderRadius: BorderRadius.xl,
                            padding: Spacing.lg,
                        }, Elevation[colorScheme].floating]}>
                            <ThemedText type="title3" accessibilityRole="header">
                                {t('loginResetTitle')}
                            </ThemedText>
                            <ThemedText type="footnote" muted style={{ marginTop: Spacing.xs, marginBottom: Spacing.md }}>
                                {t('loginResetSubtitle')}
                            </ThemedText>
                            <TextInput
                                style={{
                                    height: 48,
                                    borderWidth: 1.5,
                                    borderColor: theme.border,
                                    borderRadius: BorderRadius.ms,
                                    paddingHorizontal: Spacing.md,
                                    fontSize: 15,
                                    fontFamily: roundedFont('400'),
                                    backgroundColor: theme.background,
                                    color: theme.text,
                                }}
                                placeholder="your@email.com"
                                placeholderTextColor={theme.textMuted}
                                accessibilityLabel={t('loginEmail')}
                                maxFontSizeMultiplier={1.5}
                                value={resetEmail}
                                onChangeText={setResetEmail}
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                            />
                            <View style={{ flexDirection: 'row', gap: Spacing.smd, marginTop: Spacing.lg }}>
                                <Button label={t('cancel')} variant="secondary" size="md" onPress={() => setResetVisible(false)} style={{ flex: 1 }} />
                                <Button label={t('loginResetSend')} color={accent} size="md" loading={resetSending} onPress={sendResetEmail} style={{ flex: 1 }} />
                            </View>
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>
        </View>
    );
}
