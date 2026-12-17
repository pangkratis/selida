import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { emit, MascotEventNames, type MascotEventName, type MascotEvents } from '@/services/mascot/events';
import { debugState, resetBudgets } from '@/services/mascot/scheduler';
import { setFriendsLevel, useFriendsLevel } from '@/services/mascot/settings';
import { decodedSheets, sheetBudget } from '@/services/mascot/sheet-cache';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

/** Example payloads so any event can be fired by hand. */
const SAMPLE: { [E in MascotEventName]: MascotEvents[E] } = {
    'app.opened': { cold: false },
    'screen.focused': { screen: '/' },
    'book.opened': { bookId: 'debug' },
    'book.saved': { bookId: 'debug', list: 'reading' },
    'book.completed': { bookId: 'debug' },
    'book.rated': { bookId: 'debug', rating: 5 },
    'wishlist.updated': { bookId: 'debug', added: true },
    'goal.reached': { goal: 'debug' },
    'explore.opened': {},
    'search.empty': { query: 'debug' },
    'user.idle': { screen: '/' },
    'ui.quiet': { reason: 'debug' },
    'ui.loud': { reason: 'debug' },
};

/**
 * Development only (long-press the Home greeting friend): fire any friend event, reset
 * every budget and cooldown, switch the Friends level, and see what the scheduler sees.
 * English only on purpose; it never ships to users.
 */
export function MascotDebug({ visible, onClose }: { visible: boolean; onClose: () => void }) {
    const { colors } = useTheme();
    const level = useFriendsLevel();
    const [state, setState] = useState(() => debugState());
    const [note, setNote] = useState('');

    useEffect(() => {
        if (!visible) return;
        const t = setInterval(() => setState(debugState()), 500);
        return () => clearInterval(t);
    }, [visible]);

    const fire = (name: MascotEventName) => {
        // Close first, so the friend shows on the screen underneath.
        onClose();
        setTimeout(() => emit(name, SAMPLE[name] as never), 350);
    };

    const Btn = ({ label, onPress, on }: { label: string; onPress: () => void; on?: boolean }) => (
        <Pressable onPress={onPress} style={[styles.btn, { borderColor: colors.border, backgroundColor: on ? colors.border : colors.surface }]}>
            <ThemedText type="footnote">{label}</ThemedText>
        </Pressable>
    );

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <Pressable style={styles.backdrop} onPress={onClose}>
                <Pressable style={[styles.card, { backgroundColor: colors.background, borderColor: colors.border }]} onPress={() => {}}>
                    <ScrollView contentContainerStyle={{ gap: Spacing.md }}>
                        <ThemedText type="title3">Friends debug</ThemedText>
                        <ThemedText type="footnote" muted>Fire an event (closes this panel):</ThemedText>
                        <View style={styles.wrap}>
                            {MascotEventNames.map(n => <Btn key={n} label={n} onPress={() => fire(n)} />)}
                        </View>
                        <ThemedText type="footnote" muted>Friends level:</ThemedText>
                        <View style={styles.wrap}>
                            {(['lively', 'calm', 'off'] as const).map(l => <Btn key={l} label={l} on={level === l} onPress={() => setFriendsLevel(l)} />)}
                        </View>
                        <Btn label="Reset budgets and cooldowns" onPress={() => { void resetBudgets().then(() => setNote('Reset done')); }} />
                        {note ? <ThemedText type="footnote" muted>{note}</ThemedText> : null}
                        <ThemedText type="footnote" muted>
                            {`screen ${state.screen}\nquiet [${state.quiet.join(', ')}]\nslots [${state.slots.join(', ')}]\n` +
                                `ambient ${state.ambientShown} shown${state.ambientPlaying ? ', playing' : ''}\n` +
                                `reactions ${state.reactions}, overlay ${state.overlayMoments}\n` +
                                `reduce motion ${state.reduceMotion ? 'on' : 'off'}\n` +
                                `decoded sheets ${decodedSheets().length}/${sheetBudget}: ${decodedSheets().join(', ')}`}
                        </ThemedText>
                    </ScrollView>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', padding: Spacing.lg },
    card: { maxHeight: '80%', borderRadius: 16, borderWidth: 1, padding: Spacing.lg },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
    btn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
});
