/**
 * The friends' event bus. Screens say what happened; they never decide whether a friend
 * shows up (the scheduler does). Tiny typed emitter, no dependency.
 */
export type MascotEvents = {
    /** Cold start, or back from the background. */
    'app.opened': { cold: boolean };
    /** A route came into view (expo-router pathname, e.g. "/", "/explore", "/book-details"). */
    'screen.focused': { screen: string };
    'book.opened': { bookId: string };
    /** Saved to (or moved to) a list. */
    'book.saved': { bookId: string; list: 'wishlist' | 'reading' | 'completed' };
    'book.completed': { bookId: string };
    'book.rated': { bookId: string; rating: number | null };
    'wishlist.updated': { bookId: string; added: boolean };
    /** Reading goal met (no goals in the app yet; the event is ready for them). */
    'goal.reached': { goal: string };
    'explore.opened': Record<string, never>;
    'search.empty': { query: string };
    /** No touches for a while on a calm screen (see rules.idleMs). */
    'user.idle': { screen: string };
    /** Something needs calm (a dialog, the rating prompt): friends leave and stay away until ui.loud. */
    'ui.quiet': { reason: string };
    'ui.loud': { reason: string };
};

export type MascotEventName = keyof MascotEvents;
export const MascotEventNames: MascotEventName[] = [
    'app.opened', 'screen.focused', 'book.opened', 'book.saved', 'book.completed', 'book.rated',
    'wishlist.updated', 'goal.reached', 'explore.opened', 'search.empty', 'user.idle', 'ui.quiet', 'ui.loud',
];

type Handler<E extends MascotEventName> = (payload: MascotEvents[E]) => void;
type AnyHandler = <E extends MascotEventName>(name: E, payload: MascotEvents[E]) => void;

const handlers = new Map<MascotEventName, Set<Handler<never>>>();
const anyHandlers = new Set<AnyHandler>();

export function emit<E extends MascotEventName>(name: E, payload: MascotEvents[E]) {
    handlers.get(name)?.forEach(h => {
        try { (h as Handler<E>)(payload); } catch (e) { if (__DEV__) console.warn('[mascot] handler failed', name, e); }
    });
    anyHandlers.forEach(h => {
        try { h(name, payload); } catch (e) { if (__DEV__) console.warn('[mascot] handler failed', name, e); }
    });
}

export function on<E extends MascotEventName>(name: E, handler: Handler<E>): () => void {
    let set = handlers.get(name);
    if (!set) handlers.set(name, (set = new Set()));
    set.add(handler as Handler<never>);
    return () => { set.delete(handler as Handler<never>); };
}

/** Every event, e.g. for the scheduler's slot routing and the debug panel. */
export function onAny(handler: AnyHandler): () => void {
    anyHandlers.add(handler);
    return () => { anyHandlers.delete(handler); };
}

/** A book moved from one list to another: emits book.saved, plus book.completed / wishlist.updated as they apply. */
export function emitListChange(bookId: string, from: string | null | undefined, to: 'wishlist' | 'reading' | 'completed') {
    if (from === 'wishlist' && to !== 'wishlist') emit('wishlist.updated', { bookId, added: false });
    emit('book.saved', { bookId, list: to });
    if (to === 'wishlist') emit('wishlist.updated', { bookId, added: true });
    if (to === 'completed') emit('book.completed', { bookId });
}
