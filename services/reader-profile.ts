import { supabase } from './supabaseConfig';

export type ProfileGenre = {
    slug: string;
    name_en: string;
    name_el: string;
    is_fiction?: boolean | null;
    score?: number;
    books?: number;
};

/** The reader type, built and saved by get_reader_profile (migration 41). */
export type ReaderTypeResult = {
    genre: string;
    noun_en: string;
    noun_el: string;
    of_en: string;
    of_el: string;
    tagline_en: string;
    tagline_el: string;
    /** Ionicons name. */
    icon: string;
    /** Set when a Literature reader is named after a mood instead (migration 48). */
    mood?: string | null;
    /** 'tag:<theme slug>' or 'genre:<genre slug>'. */
    flavour: string;
};

export type ProfileMood = { slug: string; label_en: string; label_el: string };
export type ProfileTheme = ProfileMood & { score: number };

export type ReaderProfile = {
    type: ReaderTypeResult | null;
    /** Where the type came from: the user's books, or (too few books) their onboarding picks. */
    source: 'books' | 'picks' | null;
    moods: ProfileMood[];
    /** Every theme in the reader's books, strongest first (migration 48; absent before it). */
    themes?: ProfileTheme[];
    genres: ProfileGenre[];
    genre_count: number;
    genre_books: number;
    preferred_genres: ProfileGenre[];
    finished: number;
    reading: number;
    wishlist: number;
    pages_read: number;
    seconds_read: number;
    top_author: string | null;
};

/** The signed-in user's reader type, genre mix, moods and reading stats (migrations 39, 41, 48). */
export async function fetchReaderProfile(): Promise<ReaderProfile> {
    const { data, error } = await supabase.rpc('get_reader_profile');
    if (error) throw error;
    return data as ReaderProfile;
}
