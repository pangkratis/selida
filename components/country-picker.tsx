import { FLAG_IMAGES } from '@/constants/flag-images';
import { Image } from 'expo-image';
import { COUNTRIES, Country, countryName } from '@/constants/countries';
import { ThemedText } from '@/components/themed-text';
import { AccentPalette, BorderRadius, Colors, Spacing, roundedFont, roundedWeight } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    FlatList,
    Modal,
    Platform,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';

interface CountryPickerProps {
    visible: boolean;
    onClose: () => void;
    onSelect: (country: Country) => void;
    selectedCode?: string;
}

/** Lowercase without accents, so «ελλαδα» finds Ελλάδα. */
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function CountryPicker({ visible, onClose, onSelect, selectedCode }: CountryPickerProps) {
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const accent = AccentPalette[0];
    const [search, setSearch] = useState('');
    const { t, i18n } = useTranslation();
    const lang = i18n.language;

    const filtered = useMemo(() => {
        if (!search.trim()) return COUNTRIES;
        const term = search.toLowerCase().trim();
        return COUNTRIES.filter(
            c => fold(c.name).includes(fold(term)) || fold(c.nameEl).includes(fold(term)) || c.code.toLowerCase().includes(term)
        );
    }, [search]);

    const handleClose = () => {
        setSearch('');
        onClose();
    };

    const handleSelect = (country: Country) => {
        onSelect(country);
        handleClose();
    };

    return (
        <Modal
            visible={visible}
            animationType="slide"
            presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
            onRequestClose={handleClose}
        >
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
                        {t('countryPickerTitle')}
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

                {/* Search */}
                <View style={{
                    paddingHorizontal: Spacing.lg,
                    paddingVertical: Spacing.md,
                }}>
                    <View style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor: theme.surface,
                        borderRadius: BorderRadius.md,
                        borderWidth: 1,
                        borderColor: theme.border,
                        paddingHorizontal: Spacing.md,
                        height: 44,
                        gap: 8,
                    }}>
                        <Ionicons name="search" size={16} color={theme.secondary} />
                        <TextInput
                            style={{
                                flex: 1,
                                fontSize: 15,
                                color: theme.text,
                                fontFamily: roundedFont('400'),
                            }}
                            placeholder={t('countrySearchPlaceholder')}
                            placeholderTextColor={theme.secondary}
                            value={search}
                            onChangeText={setSearch}
                            autoCorrect={false}
                        />
                        {search.length > 0 && (
                            <TouchableOpacity onPress={() => setSearch('')}>
                                <Ionicons name="close-circle" size={16} color={theme.secondary} />
                            </TouchableOpacity>
                        )}
                    </View>
                </View>

                {/* Country List */}
                <FlatList
                    data={filtered}
                    keyExtractor={(item) => item.code}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{ paddingBottom: 40 }}
                    renderItem={({ item }) => {
                        const isSelected = item.code === selectedCode;
                        return (
                            <TouchableOpacity
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    paddingHorizontal: Spacing.lg,
                                    paddingVertical: 14,
                                    backgroundColor: isSelected ? accent + '12' : 'transparent',
                                    gap: 14,
                                }}
                                onPress={() => handleSelect(item)}
                                activeOpacity={0.7}
                            >
                                {FLAG_IMAGES[item.code] ? (
                                    <Image source={FLAG_IMAGES[item.code]} style={{ width: 30, height: 30 }} contentFit="contain" accessible={false} />
                                ) : (
                                    <Text style={{ fontSize: 24 }}>{item.flag}</Text>
                                )}
                                <Text style={{
                                    flex: 1,
                                    fontSize: 16,
                                    fontWeight: roundedWeight(isSelected ? '700' : '400'),
                                    color: isSelected ? accent : theme.text,
                                    fontFamily: roundedFont(isSelected ? '700' : '400'),
                                }}>
                                    {countryName(item, lang)}
                                </Text>
                                <Text style={{
                                    fontSize: 13,
                                    color: theme.secondary,
                                    fontFamily: roundedFont('400'),
                                }}>
                                    {item.code}
                                </Text>
                                {isSelected && (
                                    <Ionicons name="checkmark-circle" size={20} color={accent} />
                                )}
                            </TouchableOpacity>
                        );
                    }}
                    ItemSeparatorComponent={() => (
                        <View style={{
                            height: 1,
                            backgroundColor: theme.border,
                            marginLeft: Spacing.lg + 38,
                        }} />
                    )}
                />
            </View>
        </Modal>
    );
}
