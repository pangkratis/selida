import { emit } from '@/services/mascot/events';
import { useEffect, useSyncExternalStore } from 'react';
import { logError } from './errorLog';
import { supabase } from './supabaseConfig';

/** A book's average across all its editions, and the signed-in reader's own rating (migration 46). */
export type BookRating = { count: number; average: number | null; mine: number | null };

/** Averages are shown only from this many ratings up — one or two say little. */
export const MIN_RATINGS_TO_SHOW = 3;

export async function fetchBookRating(bookId: string): Promise<BookRating> {
    const { data, error } = await supabase.rpc('get_book_rating', { p_book_id: bookId });
    if (error) throw error;
    const d = (data ?? {}) as Partial<BookRating>;
    return { count: Number(d.count ?? 0), average: d.average ?? null, mine: d.mine ?? null };
}

/** Saves (or clears, with null) the reader's rating for a book in their list. */
export async function setMyRating(userId: string, bookId: string, rating: number | null): Promise<void> {
    const { error } = await supabase
        .from('readingList')
        .update({ rating })
        .eq('userId', userId)
        .eq('bookId', bookId);
    if (error) throw error;
    clearShelfRatingCache();
    emit('book.rated', { bookId, rating });
}

/* ── Shelf ratings: batched, cached ───────────────────────────────────────── */
// Every shelf on Home asks for its books' averages; the ids are collected for one
// tick and fetched in a single get_book_ratings call (migration 47), which returns
// only books with >= MIN_RATINGS_TO_SHOW ratings (editions merged). Answers,
// including "no average", are cached for 10 minutes like the shelf pages.

export type ShelfRating = { average: number; count: number };

const RATING_TTL_MS = 10 * 60 * 1000;
const RATING_CHUNK = 200;
const ratingCache = new Map<string, { value: ShelfRating | null; at: number }>();
const pendingIds = new Set<string>();
const inFlight = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
// Immutable view of every known average, replaced (new object) on each change so
// useSyncExternalStore and React Compiler memoisation both see it change.
let ratingSnapshot: ReadonlyMap<string, ShelfRating> = new Map();
const ratingListeners = new Set<() => void>();

const notifyRatings = () => {
    const next = new Map<string, ShelfRating>();
    ratingCache.forEach((entry, id) => { if (entry.value) next.set(id, entry.value); });
    ratingSnapshot = next;
    ratingListeners.forEach(l => l());
};

const flushRatings = async () => {
    flushTimer = null;
    const ids = [...pendingIds];
    pendingIds.clear();
    ids.forEach(id => inFlight.add(id));
    for (let i = 0; i < ids.length; i += RATING_CHUNK) {
        const chunk = ids.slice(i, i + RATING_CHUNK);
        try {
            const { data, error } = await supabase.rpc('get_book_ratings', { p_book_ids: chunk, p_min: MIN_RATINGS_TO_SHOW });
            if (error) throw error;
            const now = Date.now();
            chunk.forEach(id => ratingCache.set(id, { value: null, at: now }));
            (data as { book_id: string; rating_count: number; average: number | string }[] | null)?.forEach(r => {
                ratingCache.set(r.book_id, { value: { average: Number(r.average), count: Number(r.rating_count) }, at: now });
            });
        } catch (e) {
            // Ratings are decoration: on failure the shelf just shows no stars.
            void logError(e, 'ratings/getBookRatings');
        } finally {
            chunk.forEach(id => inFlight.delete(id));
        }
    }
    notifyRatings();
};

const requestRatings = (ids: string[]) => {
    const now = Date.now();
    let added = false;
    for (const id of ids) {
        const hit = ratingCache.get(id);
        if ((hit && now - hit.at < RATING_TTL_MS) || inFlight.has(id) || pendingIds.has(id)) continue;
        pendingIds.add(id);
        added = true;
    }
    if (added && !flushTimer) flushTimer = setTimeout(flushRatings, 0);
};

/** Refresh cached shelf ratings (pull-to-refresh, or after the reader rates a
 *  book): every book seen so far is fetched again; the old averages stay on
 *  screen until the new ones arrive. */
export const clearShelfRatingCache = () => {
    const ids = [...ratingCache.keys()];
    ratingCache.forEach(entry => { entry.at = 0; });
    requestRatings(ids);
};

const subscribeRatings = (l: () => void) => {
    ratingListeners.add(l);
    return () => { ratingListeners.delete(l); };
};

/** Averages for the given books (only books with enough ratings are in the map). */
export function useShelfRatings(bookIds: string[]): ReadonlyMap<string, ShelfRating> {
    const key = bookIds.join(',');
    useEffect(() => {
        if (key) requestRatings(key.split(','));
    }, [key]);
    return useSyncExternalStore(subscribeRatings, () => ratingSnapshot, () => ratingSnapshot);
}
