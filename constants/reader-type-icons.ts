// Clay mascot icons for reader types (generated with Higgsfield, 2026-12-15), one per row of
// reader_archetypes (keyed by genre slug) and reader_mood_nouns (keyed 'mood-<slug>').
// 128px transparent PNGs in assets/images/icons/reader-types; 512px + contact sheets in the zip.
// The DB still stores an Ionicons name per type (`icon`); the app maps images here in code.
import type { ImageSourcePropType } from 'react-native';
import type { ReaderTypeResult } from '@/services/reader-profile';

const GENRE: Record<string, ImageSourcePropType> = {
  'art-culture': require('@/assets/images/icons/reader-types/art-culture.png'),
  'biography-memoir': require('@/assets/images/icons/reader-types/biography-memoir.png'),
  'business-economics': require('@/assets/images/icons/reader-types/business-economics.png'),
  'childrens': require('@/assets/images/icons/reader-types/childrens.png'),
  'comics': require('@/assets/images/icons/reader-types/comics.png'),
  'crime-thriller': require('@/assets/images/icons/reader-types/crime-thriller.png'),
  'drama': require('@/assets/images/icons/reader-types/drama.png'),
  'fantasy': require('@/assets/images/icons/reader-types/fantasy.png'),
  'food-travel': require('@/assets/images/icons/reader-types/food-travel.png'),
  'health-wellbeing': require('@/assets/images/icons/reader-types/health-wellbeing.png'),
  'historical-fiction': require('@/assets/images/icons/reader-types/historical-fiction.png'),
  'history': require('@/assets/images/icons/reader-types/history.png'),
  'horror': require('@/assets/images/icons/reader-types/horror.png'),
  'literature': require('@/assets/images/icons/reader-types/literature.png'),
  'philosophy': require('@/assets/images/icons/reader-types/philosophy.png'),
  'poetry': require('@/assets/images/icons/reader-types/poetry.png'),
  'politics-society': require('@/assets/images/icons/reader-types/politics-society.png'),
  'psychology-self-help': require('@/assets/images/icons/reader-types/psychology-self-help.png'),
  'religion-spirituality': require('@/assets/images/icons/reader-types/religion-spirituality.png'),
  'romance': require('@/assets/images/icons/reader-types/romance.png'),
  'science-fiction': require('@/assets/images/icons/reader-types/science-fiction.png'),
  'science-nature': require('@/assets/images/icons/reader-types/science-nature.png'),
  'sports': require('@/assets/images/icons/reader-types/sports.png'),
  'technology': require('@/assets/images/icons/reader-types/technology.png'),
  'young-adult': require('@/assets/images/icons/reader-types/young-adult.png'),
};

const MOOD: Record<string, ImageSourcePropType> = {
  adventurous: require('@/assets/images/icons/reader-types/mood-adventurous.png'),
  dark: require('@/assets/images/icons/reader-types/mood-dark.png'),
  funny: require('@/assets/images/icons/reader-types/mood-funny.png'),
  heartwarming: require('@/assets/images/icons/reader-types/mood-heartwarming.png'),
  hopeful: require('@/assets/images/icons/reader-types/mood-hopeful.png'),
  inspiring: require('@/assets/images/icons/reader-types/mood-inspiring.png'),
  intimate: require('@/assets/images/icons/reader-types/mood-intimate.png'),
  ironic: require('@/assets/images/icons/reader-types/mood-ironic.png'),
  melancholic: require('@/assets/images/icons/reader-types/mood-melancholic.png'),
  mysterious: require('@/assets/images/icons/reader-types/mood-mysterious.png'),
  nostalgic: require('@/assets/images/icons/reader-types/mood-nostalgic.png'),
  raw: require('@/assets/images/icons/reader-types/mood-raw.png'),
  reflective: require('@/assets/images/icons/reader-types/mood-reflective.png'),
  romantic: require('@/assets/images/icons/reader-types/mood-romantic.png'),
  satirical: require('@/assets/images/icons/reader-types/mood-satirical.png'),
  tense: require('@/assets/images/icons/reader-types/mood-tense.png'),
  unsettling: require('@/assets/images/icons/reader-types/mood-unsettling.png'),
  whimsical: require('@/assets/images/icons/reader-types/mood-whimsical.png'),
};

/** The type's mascot: its mood's when the type is named after a mood, else its genre's. */
export function readerTypeIcon(type: Pick<ReaderTypeResult, 'genre' | 'mood'>): ImageSourcePropType | undefined {
  return (type.mood ? MOOD[type.mood] : undefined) ?? GENRE[type.genre];
}
