import { useSession } from '@/app/ctx';
import CountryPicker from '@/components/country-picker';
import { useDialog } from '@/components/app-dialog';
import { ThemedText } from '@/components/themed-text';
import { caps } from '@/constants/text';
import { Country, countryName, getCountryByCode } from '@/constants/countries';
import { FLAG_IMAGES } from '@/constants/flag-images';
import { SETTINGS_ICONS_3D } from '@/constants/icons3d';
import { IconButton } from '@/components/ui/icon-button';
import { AccentPalette, BorderRadius, Colors, Spacing, mixHex, roundedFont, roundedWeight, Overline } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemePreference, setThemePreference, useThemePreference } from '@/services/theme-preference';
import { Mascots } from '@/constants/mascots';
import { type FriendsLevel } from '@/services/mascot/rules';
import { setFriendsLevel, useFriendsLevel } from '@/services/mascot/settings';
import i18n, { resolveLanguage } from '@/services/i18n';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { logError } from '@/services/errorLog';
import { supabase } from '@/services/supabaseConfig';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    ScrollView,
    StyleSheet,
    Pressable,
    TextInput,
    View,
    type ImageSourcePropType,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// One accent per screen: Settings is purple (AccentPalette[4]).
const ACCENT = AccentPalette[4];

/* ── Section wrapper ─────────────────────────────────────────────── */

function Section({ label, children }: { label: string; children: React.ReactNode }) {
    const { colors, elevation } = useTheme();
    return (
        <View style={{ marginBottom: Spacing.lg }}>
            <ThemedText type="caption" muted accessibilityRole="header" style={{
                ...Overline,
                paddingHorizontal: Spacing.screen + Spacing.xs,
                marginBottom: Spacing.sm,
            }}>
                {caps(label)}
            </ThemedText>
            <View style={[{
                marginHorizontal: Spacing.screen,
                backgroundColor: colors.surface,
                borderRadius: BorderRadius.md,
                overflow: 'hidden',
            }]}>
                {children}
            </View>
        </View>
    );
}

/* ── Row ─────────────────────────────────────────────────────────── */

// Value line under a Row's label (display name, email, country).
function RowSubtitle({ children }: { children: React.ReactNode }) {
    return (
        <ThemedText type="subhead" muted style={{ fontWeight: '400', marginTop: Spacing.xxs }} numberOfLines={2}>
            {children}
        </ThemedText>
    );
}

// A bare clay icon (28pt, no tile) when `image` is set; else the tinted square with an Ionicon
// (admin rows). Both take the same 34pt slot so labels line up.
function IconSquare({ icon, image, color }: { icon?: keyof typeof Ionicons.glyphMap; image?: ImageSourcePropType; color: string }) {
    const { scheme, colors } = useTheme();
    if (image) {
        return (
            <View style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
                <Image source={image} style={{ width: 28, height: 28 }} contentFit="contain" accessible={false} />
            </View>
        );
    }
    return (
        <View style={{
            width: 34,
            height: 34,
            borderRadius: BorderRadius.sm,
            backgroundColor: mixHex(colors.surface, color, scheme === 'dark' ? 0.22 : 0.14),
            alignItems: 'center',
            justifyContent: 'center',
        }}>
            {icon ? <Ionicons name={icon} size={17} color={color} /> : null}
        </View>
    );
}

function Row({
    icon,
    image,
    label,
    value,
    onPress,
    destructive = false,
    last = false,
    rightSlot,
    subtitle,
}: {
    icon?: keyof typeof Ionicons.glyphMap;
    /** Clay icon (constants/icons3d SETTINGS_ICONS_3D); wins over `icon`. */
    image?: ImageSourcePropType;
    label: string;
    value?: string;
    // Shown on its own line under the label, for values too long to sit beside it.
    subtitle?: React.ReactNode;
    onPress?: () => void;
    destructive?: boolean;
    last?: boolean;
    rightSlot?: React.ReactNode;
}) {
    const { colors } = useTheme();

    return (
        <Pressable
            onPress={onPress}
            disabled={!onPress}
            accessibilityRole={onPress ? 'button' : undefined}
            accessibilityLabel={label}
            style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: Spacing.md,
                paddingVertical: Spacing.smd,
                minHeight: 56,
                borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
                gap: Spacing.smd,
                opacity: pressed ? 0.7 : 1,
            })}
        >
            <IconSquare icon={icon} image={image} color={destructive ? colors.destructive : ACCENT} />

            <View style={{ flex: 1 }}>
                <ThemedText type="callout" style={destructive ? { color: colors.destructive } : undefined} numberOfLines={1}>
                    {label}
                </ThemedText>
                {subtitle}
            </View>

            {rightSlot ?? (
                <>
                    {value && (
                        <ThemedText type="subhead" muted style={{ fontWeight: '400', maxWidth: 160 }} numberOfLines={1}>
                            {value}
                        </ThemedText>
                    )}
                    {onPress && !destructive && (
                        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                    )}
                </>
            )}
        </Pressable>
    );
}

/* ── Segmented Control ───────────────────────────────────────────── */

type SegmentOption = {
    value: string;
    label: string;
    emoji?: string;
    image?: ImageSourcePropType;
    icon?: React.ComponentProps<typeof Ionicons>['name'];
};

const LANG_OPTIONS: SegmentOption[] = [
    { value: 'en', label: 'English', image: FLAG_IMAGES.GB, emoji: '🇬🇧' },
    { value: 'el', label: 'Ελληνικά', image: FLAG_IMAGES.GR, emoji: '🇬🇷' },
];

function SegmentedControl({ options, current, onSelect }: {
    options: SegmentOption[];
    current: string;
    onSelect: (v: string) => void;
}) {
    const { colors, scheme } = useTheme();
    // Neutral grey track + slightly darker grey pill for the selected option (no accent colour).
    const track = mixHex(colors.surface, colors.text, scheme === 'dark' ? 0.06 : 0.04);
    const pill = mixHex(colors.surface, colors.text, scheme === 'dark' ? 0.16 : 0.1);

    return (
        <View style={{
            flexDirection: 'row',
            backgroundColor: track,
            borderRadius: BorderRadius.full,
            padding: Spacing.xxs,
            gap: Spacing.xxs,
        }}>
            {options.map(opt => {
                const active = current === opt.value;
                return (
                    <Pressable
                        key={opt.value}
                        onPress={() => onSelect(opt.value)}
                        accessibilityRole="button"
                        accessibilityLabel={opt.label}
                        accessibilityState={{ selected: active }}
                        style={({ pressed }) => ({
                            flex: 1,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: Spacing.xs,
                            paddingHorizontal: Spacing.sm,
                            minHeight: 36,
                            borderRadius: BorderRadius.full,
                            backgroundColor: active ? pill : 'transparent',
                            opacity: pressed ? 0.75 : 1,
                        })}
                    >
                        {opt.image
                            ? <Image source={opt.image} style={{ width: 18, height: 18 }} contentFit="contain" accessible={false} />
                            : opt.emoji && <ThemedText type="subhead">{opt.emoji}</ThemedText>}
                        {opt.icon && <Ionicons name={opt.icon} size={15} color={active ? colors.text : colors.textMuted} />}
                        <ThemedText type="footnote" style={{ fontWeight: '700', color: active ? colors.text : colors.textMuted }} numberOfLines={1}>
                            {opt.label}
                        </ThemedText>
                    </Pressable>
                );
            })}
        </View>
    );
}

// Label on its own line with the control full-width below: the options are
// too wide to share a line with the label without truncating it.
function StackedSetting({ image, label, divider, children }: {
    image: ImageSourcePropType;
    label: string;
    divider?: boolean;
    children: React.ReactNode;
}) {
    const { colors } = useTheme();
    return (
        <View style={{
            paddingHorizontal: Spacing.md,
            paddingVertical: Spacing.smd,
            ...(divider ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : {}),
        }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.smd, marginBottom: Spacing.smd }}>
                <IconSquare image={image} color={ACCENT} />
                <ThemedText type="callout" style={{ flex: 1 }} numberOfLines={1}>
                    {label}
                </ThemedText>
            </View>
            {children}
        </View>
    );
}

/* ── Main Screen ─────────────────────────────────────────────────── */

export default function SettingsScreen() {
    const { t } = useTranslation();
    const router = useRouter();
    const { user, signOut } = useSession();
    const { confirm, alert } = useDialog();
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const themePreference = useThemePreference();
    const friendsLevel = useFriendsLevel();


    // Display name editing
    const [editingName, setEditingName] = useState(false);
    const [nameValue, setNameValue] = useState('');
    const [savingName, setSavingName] = useState(false);
    const nameInputRef = useRef<TextInput>(null);

    // Account deletion
    const [deletingAccount, setDeletingAccount] = useState(false);

    useEffect(() => {
        setNameValue(user?.displayName ?? '');
    }, [user?.displayName]);

    const handleEditName = () => {
        setEditingName(true);
        setTimeout(() => nameInputRef.current?.focus(), 50);
    };

    const handleSaveName = async () => {
        const trimmed = nameValue.trim();
        if (!trimmed || !user?.uid || trimmed === user.displayName) {
            setEditingName(false);
            return;
        }
        setSavingName(true);
        try {
            const { error } = await supabase.from('users').update({ displayName: trimmed }).eq('id', user.uid);
            if (error) throw error;
        } catch (e) {
            void logError(e, 'settings/saveDisplayName');
        } finally {
            setSavingName(false);
            setEditingName(false);
        }
    };

    // Country
    const [countryPickerVisible, setCountryPickerVisible] = useState(false);
    const handleCountryChange = async (country: Country) => {
        if (!user?.uid) return;
        try {
            const { error } = await supabase.from('users').update({ country: country.code, language: country.code === 'GR' ? 'el' : 'en' }).eq('id', user.uid);
            if (error) throw error;
        } catch (e) {
            void logError(e, 'settings/updateCountry');
        }
    };

    // Language
    const currentLang = (user as any)?.language ?? 'device';
    const handleLanguageChange = async (value: string) => {
        if (!user?.uid) return;
        try {
            const { error } = await supabase.from('users').update({ language: value }).eq('id', user.uid);
            if (error) throw error;
            i18n.changeLanguage(resolveLanguage(value));
        } catch (e) {
            void logError(e, 'settings/updateLanguage');
        }
    };

    const countryData = getCountryByCode((user as any)?.country);

    const handleSignOut = async () => {
        const confirmed = await confirm({
            icon: 'log-out-outline',
            title: t('settingsSignOutConfirmTitle'),
            message: t('settingsSignOutConfirmMessage'),
            confirmLabel: t('settingsSignOut'),
            cancelLabel: t('cancel'),
        });
        if (confirmed) void signOut();
    };

    const handleDeleteAccount = async () => {
        const confirmed = await confirm({
            icon: 'trash-outline',
            title: t('settingsDeleteAccountConfirmTitle'),
            message: t('settingsDeleteAccountConfirmMessage'),
            confirmLabel: t('settingsDeleteAccount'),
            cancelLabel: t('cancel'),
            destructive: true,
        });
        if (!confirmed) return;

        setDeletingAccount(true);
        try {
            const { error } = await supabase.functions.invoke('delete-account');
            if (error) throw error;
            await signOut();
        } catch (e) {
            void logError(e, 'settings/deleteAccount');
            setDeletingAccount(false);
            await alert({
                icon: 'alert-circle-outline',
                title: t('settingsDeleteAccountError'),
                okLabel: t('dialogOk'),
            });
        }
    };

    if (!user) return null;

    return (
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.background }}>

            {/* Header */}
            <View style={{
                backgroundColor: theme.background,
                paddingBottom: Spacing.lg,
                borderBottomLeftRadius: BorderRadius.xl,
                borderBottomRightRadius: BorderRadius.xl,
                marginBottom: Spacing.lg,
            }}>
                <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: Spacing.screen,
                    paddingTop: Spacing.lg,
                    gap: Spacing.smd,
                }}>
                    <IconButton icon="arrow-back" size={40} accessibilityLabel={t('a11yBack')} onPress={() => router.back()} />
                    <ThemedText type="title2" accessibilityRole="header">
                        {t('settingsTitle')}
                    </ThemedText>
                </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Spacing.xxl }}>

                {/* Account */}
                <Section label={t('settingsAccount')}>
                    {/* Display name */}
                    <Row
                        image={SETTINGS_ICONS_3D.person}
                        label={t('settingsDisplayName')}
                        onPress={handleEditName}
                        subtitle={
                            editingName ? (
                                <TextInput
                                    ref={nameInputRef}
                                    value={nameValue}
                                    onChangeText={setNameValue}
                                    onSubmitEditing={handleSaveName}
                                    returnKeyType="done"
                                    autoCorrect={false}
                                    accessibilityLabel={t('settingsDisplayName')}
                                    maxFontSizeMultiplier={1.5}
                                    style={{
                                        fontSize: 14,
                                        color: theme.text,
                                        fontFamily: roundedFont('500'),
                                        fontWeight: roundedWeight('500'),
                                        marginTop: Spacing.xs,
                                        paddingVertical: Spacing.xxs,
                                        borderBottomWidth: 1.5,
                                        borderBottomColor: ACCENT,
                                    }}
                                />
                            ) : (
                                <RowSubtitle>{user.displayName ?? '—'}</RowSubtitle>
                            )
                        }
                        rightSlot={
                            editingName ? (
                                savingName ? (
                                    <ActivityIndicator size="small" color={ACCENT} />
                                ) : (
                                    <IconButton icon="checkmark-circle" variant="plain" size={32} color={ACCENT} accessibilityLabel={t('ratingSave')} onPress={handleSaveName} />
                                )
                            ) : (
                                <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                            )
                        }
                    />
                    {/* Email */}
                    <Row
                        image={SETTINGS_ICONS_3D.mail}
                        label={t('settingsEmail')}
                        subtitle={<RowSubtitle>{user.email ?? '—'}</RowSubtitle>}
                    />
                    {/* Country */}
                    <Row
                        image={SETTINGS_ICONS_3D.globe}
                        label={t('settingsCountry')}
                        onPress={() => setCountryPickerVisible(true)}
                        last
                        subtitle={
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                                {countryData && FLAG_IMAGES[countryData.code] ? (
                                    <Image source={FLAG_IMAGES[countryData.code]} style={{ width: 20, height: 20, marginTop: Spacing.xxs }} contentFit="contain" accessible={false} />
                                ) : null}
                                <RowSubtitle>
                                    {countryData && !FLAG_IMAGES[countryData.code] ? `${countryData.flag}  ` : ''}
                                    {(countryData ? countryName(countryData, i18n.language) : null) ?? (user as any)?.country ?? '—'}
                                </RowSubtitle>
                            </View>
                        }
                        rightSlot={<Ionicons name="chevron-forward" size={16} color={theme.textMuted} />}
                    />
                </Section>

                {/* Preferences */}
                <Section label={t('settingsPreferences')}>
                    <StackedSetting image={SETTINGS_ICONS_3D.language} label={t('settingsLanguage')}>
                        <SegmentedControl
                            options={LANG_OPTIONS}
                            current={currentLang === 'device' ? 'en' : currentLang}
                            onSelect={handleLanguageChange}
                        />
                    </StackedSetting>
                    <StackedSetting image={SETTINGS_ICONS_3D.appearance} label={t('settingsAppearance')} divider>
                        <SegmentedControl
                            options={[
                                { value: 'system', label: t('settingsThemeSystem'), icon: 'phone-portrait-outline' },
                                { value: 'light', label: t('settingsThemeLight'), icon: 'sunny-outline' },
                                { value: 'dark', label: t('settingsThemeDark'), icon: 'moon-outline' },
                            ]}
                            current={themePreference}
                            onSelect={value => setThemePreference(value as ThemePreference)}
                        />
                    </StackedSetting>
                    {/* The clay friends: how often they show up. Calm is the default. */}
                    <StackedSetting image={Mascots.circle.welcome} label={t('settingsFriends')} divider>
                        <SegmentedControl
                            options={[
                                { value: 'lively', label: t('settingsFriendsLively') },
                                { value: 'calm', label: t('settingsFriendsCalm') },
                                { value: 'off', label: t('settingsFriendsOff') },
                            ]}
                            current={friendsLevel}
                            onSelect={value => setFriendsLevel(value as FriendsLevel)}
                        />
                        <ThemedText type="footnote" muted style={{ marginTop: Spacing.sm }}>{t('settingsFriendsHint')}</ThemedText>
                    </StackedSetting>
                </Section>

                {/* Admin */}
                {(user as any)?.isAdmin && (
                    <Section label={t('settingsAdmin')}>
                        <Row
                            icon="server-outline"
                            label={t('settingsCatalogIngestion')}
                            onPress={() => router.push('/catalog-ingestion')}
                        />
                        <Row
                            icon="albums-outline"
                            label={t('settingsBookTriage')}
                            onPress={() => router.push('/book-triage')}
                        />
                        <Row
                            icon="pricetags-outline"
                            label={t('settingsBookTags')}
                            onPress={() => router.push('/book-tags-admin')}
                            last
                        />
                    </Section>
                )}

                {/* Session */}
                <Section label={t('settingsSession')}>
                    <Row
                        image={SETTINGS_ICONS_3D.signOut}
                        label={t('settingsSignOut')}
                        onPress={handleSignOut}
                        destructive
                        last
                    />
                </Section>

                {/* Delete account: a small plain link, well away from Sign out, so it
                    can't be hit by accident. It still asks for confirmation. */}
                <View style={{ alignItems: 'center', marginTop: Spacing.sm, marginBottom: Spacing.xl }}>
                    {deletingAccount ? (
                        <ActivityIndicator size="small" color={theme.textMuted} />
                    ) : (
                        <Pressable onPress={handleDeleteAccount} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('settingsDeleteAccount')}>
                            <ThemedText type="footnote" muted style={{ textDecorationLine: 'underline' }}>
                                {t('settingsDeleteAccount')}
                            </ThemedText>
                        </Pressable>
                    )}
                </View>

            </ScrollView>

            <CountryPicker
                visible={countryPickerVisible}
                onClose={() => setCountryPickerVisible(false)}
                onSelect={handleCountryChange}
                selectedCode={(user as any)?.country ?? 'GR'}
            />
        </SafeAreaView>
    );
}
