import { useSession } from '@/app/ctx';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { AccentPalette, BorderRadius, Colors, Spacing, roundedFont } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { logError } from '@/services/errorLog';
import { supabase } from '@/services/supabaseConfig';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    Keyboard,
    Modal,
    Platform,
    TextInput,
    TouchableOpacity,
    TouchableWithoutFeedback,
    View,
} from 'react-native';
import Animated, {
    FadeInDown,
    FadeInUp,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';

export default function FeedbackButton() {
    const { session } = useSession();
    const { t } = useTranslation();
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const accent = AccentPalette[0];

    const [modalVisible, setModalVisible] = useState(false);
    const [message, setMessage] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [failed, setFailed] = useState(false);

    const checkmarkScale = useSharedValue(0);

    useEffect(() => {
        if (submitted) {
            checkmarkScale.value = withSpring(1, { damping: 5, stiffness: 180 });
        } else {
            checkmarkScale.value = 0;
        }
    }, [submitted]);

    const checkmarkStyle = useAnimatedStyle(() => ({
        transform: [{ scale: checkmarkScale.value }],
    }));

    if (!session) return null;

    const handleSubmit = async () => {
        const trimmed = message.trim();
        if (!trimmed || submitting) return;

        setSubmitting(true);
        setFailed(false);
        try {
            const { error } = await supabase.from('feedback').insert({
                message: trimmed,
                createdAt: new Date().toISOString(),
                platform: Platform.OS,
            });
            if (error) throw error;
            setMessage('');
            setSubmitted(true);
            setTimeout(() => {
                setSubmitted(false);
                setModalVisible(false);
            }, 1800);
        } catch (error) {
            void logError(error, 'feedback-button/submit');
            setFailed(true);
        } finally {
            setSubmitting(false);
        }
    };

    const handleClose = () => {
        if (submitting) return;
        setMessage('');
        setSubmitted(false);
        setFailed(false);
        setModalVisible(false);
    };

    return (
        <>
            {/* Bare icon in the Profile header, beside settings (was a floating
                yellow circle; owner dislikes icons on coloured backgrounds). */}
            <IconButton
                icon="chatbubble-outline"
                variant="plain"
                size={40}
                color={theme.textMuted}
                accessibilityLabel={t('feedbackTitle')}
                onPress={() => setModalVisible(true)}
            />

            {/* Feedback modal */}
            <Modal
                visible={modalVisible}
                animationType="slide"
                presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
                onRequestClose={handleClose}
            >
                <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
                    <View style={{ flex: 1, backgroundColor: theme.background }}>
                        {/* Header */}
                        <View style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingHorizontal: Spacing.lg,
                            paddingTop: Platform.OS === 'ios' ? Spacing.lg : Spacing.xl,
                            paddingBottom: Spacing.md,
                            borderBottomWidth: 1,
                            borderBottomColor: theme.border,
                        }}>
                            <ThemedText type="title2" accessibilityRole="header">
                                {t('feedbackTitle')}
                            </ThemedText>
                            <TouchableOpacity
                                onPress={handleClose}
                                style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 18,
                                    backgroundColor: theme.surface,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                <Ionicons name="close" size={20} color={theme.icon} />
                            </TouchableOpacity>
                        </View>

                        {submitted ? (
                            /* Thank you state */
                            <Animated.View
                                entering={FadeInUp.duration(250)}
                                style={{
                                    flex: 1,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    paddingHorizontal: Spacing.xl,
                                }}
                            >
                                <Animated.View style={checkmarkStyle}>
                                    <Ionicons name="checkmark-circle" size={72} color={accent} />
                                </Animated.View>
                                <ThemedText type="title3" style={{ marginTop: Spacing.md }}>
                                    {t('feedbackThanks')}
                                </ThemedText>
                                <ThemedText type="subhead" muted style={{ marginTop: Spacing.xs, textAlign: 'center' }}>
                                    {t('feedbackThanksBody')}
                                </ThemedText>
                            </Animated.View>
                        ) : (
                            /* Form */
                            <Animated.View
                                entering={FadeInDown.duration(200).springify().damping(18)}
                                style={{ padding: Spacing.lg, flex: 1 }}
                            >
                                <ThemedText type="subhead" muted style={{ marginBottom: Spacing.md }}>
                                    {t('feedbackIntro')}
                                </ThemedText>

                                <TextInput
                                    style={{
                                        flex: 1,
                                        maxHeight: 200,
                                        backgroundColor: theme.surface,
                                        borderRadius: BorderRadius.md,
                                        borderWidth: 1,
                                        borderColor: theme.border,
                                        padding: Spacing.md,
                                        fontSize: 15,
                                        color: theme.text,
                                        fontFamily: roundedFont('400'),
                                        textAlignVertical: 'top',
                                    }}
                                    placeholder={t('feedbackPlaceholder')}
                                    placeholderTextColor={theme.secondary}
                                    value={message}
                                    onChangeText={setMessage}
                                    multiline
                                    autoFocus
                                />

                                {failed ? (
                                    <ThemedText type="footnote" accessibilityLiveRegion="polite" style={{ color: theme.destructive, marginTop: Spacing.sm }}>
                                        {t('feedbackFailed')}
                                    </ThemedText>
                                ) : null}

                                <TouchableOpacity
                                    onPress={handleSubmit}
                                    disabled={submitting || !message.trim()}
                                    activeOpacity={0.85}
                                    style={{
                                        backgroundColor: accent,
                                        borderRadius: BorderRadius.pill,
                                        paddingVertical: 14,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        marginTop: Spacing.lg,
                                        opacity: submitting || !message.trim() ? 0.5 : 1,
                                    }}
                                >
                                    {submitting ? (
                                        <ActivityIndicator color="#fff" size="small" />
                                    ) : (
                                        <ThemedText type="callout" style={{ color: '#fff', fontWeight: '700' }}>
                                            {t('feedbackSubmit')}
                                        </ThemedText>
                                    )}
                                </TouchableOpacity>
                            </Animated.View>
                        )}
                    </View>
                </TouchableWithoutFeedback>
            </Modal>
        </>
    );
}
