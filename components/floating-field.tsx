import { BorderRadius, Colors, Spacing, roundedFont, roundedWeight, Overline } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { caps } from '@/constants/text';
import { IconButton } from '@/components/ui/icon-button';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    KeyboardTypeOptions,
    TextInput,
    TextInputProps,
    View,
} from 'react-native';

/** Bare visual shell (border, radius, focus ring, label) — reused by the country-picker trigger. */
export function FloatingFieldShell({
    label, focused, accentColor, theme, children,
}: {
    label: string;
    focused: boolean;
    accentColor: string;
    theme: typeof Colors.light;
    children: React.ReactNode;
}) {
    return (
        <View style={{
            backgroundColor: theme.surface,
            borderWidth: 1.5,
            borderColor: focused ? accentColor : theme.border,
            borderRadius: BorderRadius.ms,
            paddingHorizontal: Spacing.md,
            paddingTop: Spacing.smd - 2,
            paddingBottom: Spacing.smd - 1,
            boxShadow: focused ? `0px 0px 8px ${accentColor}29` : undefined,
        }}>
            <ThemedText type="caption" style={{
                ...Overline,
                color: focused ? accentColor : theme.textMuted,
                marginBottom: Spacing.xxs,
            }}>
                {caps(label)}
            </ThemedText>
            {children}
        </View>
    );
}

export default function FloatingField({
    label,
    value,
    onChangeText,
    placeholder,
    keyboardType,
    autoCapitalize,
    autoCorrect,
    secureTextEntry,
    accentColor,
    error,
}: {
    label: string;
    value: string;
    onChangeText: (v: string) => void;
    placeholder?: string;
    keyboardType?: KeyboardTypeOptions;
    autoCapitalize?: TextInputProps['autoCapitalize'];
    autoCorrect?: boolean;
    secureTextEntry?: boolean;
    accentColor: string;
    error?: string;
}) {
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const [focused, setFocused] = useState(false);
    const [hidden, setHidden] = useState(!!secureTextEntry);
    const { t } = useTranslation();

    return (
        <View>
            <FloatingFieldShell label={label} focused={focused} accentColor={error ? theme.destructive : accentColor} theme={theme}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                    <TextInput
                        style={{ flex: 1, fontSize: 15, fontFamily: roundedFont('500'), fontWeight: roundedWeight('500'), color: theme.text, padding: 0 }}
                        accessibilityLabel={label}
                        maxFontSizeMultiplier={1.5}
                        value={value}
                        onChangeText={onChangeText}
                        placeholder={placeholder}
                        placeholderTextColor={theme.textMuted}
                        onFocus={() => setFocused(true)}
                        onBlur={() => setFocused(false)}
                        keyboardType={keyboardType}
                        autoCapitalize={autoCapitalize}
                        autoCorrect={autoCorrect}
                        secureTextEntry={hidden}
                    />
                    {secureTextEntry && (
                        <IconButton
                            icon={hidden ? 'eye-outline' : 'eye-off-outline'}
                            variant="plain"
                            size={28}
                            color={theme.textMuted}
                            accessibilityLabel={hidden ? t('a11yShowPassword') : t('a11yHidePassword')}
                            onPress={() => setHidden((h) => !h)}
                        />
                    )}
                </View>
            </FloatingFieldShell>
            {error ? (
                <ThemedText type="caption" style={{ fontWeight: '500', color: theme.destructive, marginTop: Spacing.xs, marginLeft: Spacing.xs }}>
                    {error}
                </ThemedText>
            ) : null}
        </View>
    );
}
