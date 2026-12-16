// Selida's own "clay" icon set (generated with Higgsfield; redone 2026-12-16 in the grown-up
// "light clay" style: real proportions, no faces, logo colours): assets/images/icons,
// 128px transparent PNGs resized from 1024px originals. Some file names are historical:
// teddy-bear.png is a kite, thinking-face.png a Greek oil lamp, eyes.png reading glasses,
// ghost.png a lantern. Used as the small colour details:
// genre tiles (Explore), shelf titles (Home, Profile), the genre chip (Book details).
import type { ImageSourcePropType } from 'react-native';

const e = {
  airplane: require('@/assets/images/icons/airplane.png'),
  apple: require('@/assets/images/icons/apple.png'),
  ballot: require('@/assets/images/icons/ballot-box.png'),
  books: require('@/assets/images/icons/books.png'),
  brain: require('@/assets/images/icons/brain.png'),
  chart: require('@/assets/images/icons/chart.png'),
  check: require('@/assets/images/icons/check.png'),
  classicalBuilding: require('@/assets/images/icons/classical-building.png'),
  collision: require('@/assets/images/icons/collision.png'),
  crystalBall: require('@/assets/images/icons/crystal-ball.png'),
  dove: require('@/assets/images/icons/dove.png'),
  eyes: require('@/assets/images/icons/eyes.png'),
  feather: require('@/assets/images/icons/feather.png'),
  fire: require('@/assets/images/icons/fire.png'),
  framedPicture: require('@/assets/images/icons/framed-picture.png'),
  ghost: require('@/assets/images/icons/ghost.png'),
  heart: require('@/assets/images/icons/heart.png'),
  hourglass: require('@/assets/images/icons/hourglass.png'),
  laptop: require('@/assets/images/icons/laptop.png'),
  lightning: require('@/assets/images/icons/lightning.png'),
  magnifier: require('@/assets/images/icons/magnifier.png'),
  microscope: require('@/assets/images/icons/microscope.png'),
  closedBook: require('@/assets/images/icons/closed-book.png'),
  closedBookBlue: require('@/assets/images/icons/closed-book-blue.png'),
  moon: require('@/assets/images/icons/moon.png'),
  palette: require('@/assets/images/icons/palette.png'),
  performingArts: require('@/assets/images/icons/theater-masks.png'),
  rocket: require('@/assets/images/icons/rocket.png'),
  seedling: require('@/assets/images/icons/seedling.png'),
  skateboard: require('@/assets/images/icons/skateboard.png'),
  soccer: require('@/assets/images/icons/soccer-ball.png'),
  sparkles: require('@/assets/images/icons/sparkles.png'),
  star: require('@/assets/images/icons/star.png'),
  sun: require('@/assets/images/icons/sun.png'),
  sunCloud: require('@/assets/images/icons/sun-cloud.png'),
  teddyBear: require('@/assets/images/icons/teddy-bear.png'),
  thinking: require('@/assets/images/icons/thinking-face.png'),
  writingHand: require('@/assets/images/icons/writing-hand.png'),
} satisfies Record<string, ImageSourcePropType>;

export const Icons3D = e;

/** Genre slug → emoji (fallback: books). */
export const GENRE_ICONS_3D: Record<string, ImageSourcePropType> = {
  literature: e.books, 'crime-thriller': e.magnifier, 'science-fiction': e.rocket, fantasy: e.crystalBall,
  horror: e.ghost, romance: e.heart, 'historical-fiction': e.hourglass, poetry: e.feather,
  drama: e.performingArts, comics: e.collision, childrens: e.teddyBear, 'young-adult': e.skateboard,
  'biography-memoir': e.framedPicture, history: e.classicalBuilding, philosophy: e.thinking,
  'psychology-self-help': e.brain, 'religion-spirituality': e.dove, 'science-nature': e.microscope,
  technology: e.laptop, 'business-economics': e.chart, 'politics-society': e.ballot,
  'health-wellbeing': e.apple, 'art-culture': e.palette, 'food-travel': e.airplane, sports: e.soccer,
};

/** Settings row icons (clay, no background), 2026-12-16. delete.png is in the folder but unused:
 *  "Delete account" is a deliberately quiet text link. */
export const SETTINGS_ICONS_3D = {
  person: require('@/assets/images/icons/settings/person.png'),
  mail: require('@/assets/images/icons/settings/mail.png'),
  globe: require('@/assets/images/icons/settings/globe.png'),
  language: require('@/assets/images/icons/settings/language.png'),
  appearance: require('@/assets/images/icons/settings/appearance.png'),
  signOut: require('@/assets/images/icons/settings/sign-out.png'),
} satisfies Record<string, ImageSourcePropType>;

/** Extra book-type icons (light clay, 2026-12-16) for types the set above doesn't cover.
 *  Not wired to any screen yet: placement on the book card is still to be decided. */
export const BOOK_TYPE_ICONS_3D = {
  amphora: require('@/assets/images/icons/book-types/amphora.png'),
  architecture: require('@/assets/images/icons/book-types/architecture.png'),
  engineering: require('@/assets/images/icons/book-types/engineering.png'),
  esoteric: require('@/assets/images/icons/book-types/esoteric.png'),
  farming: require('@/assets/images/icons/book-types/farming.png'),
  film: require('@/assets/images/icons/book-types/film.png'),
  food: require('@/assets/images/icons/book-types/food.png'),
  language: require('@/assets/images/icons/book-types/language.png'),
  law: require('@/assets/images/icons/book-types/law.png'),
  music: require('@/assets/images/icons/book-types/music.png'),
  /** Open book turning into a winding road (2026-12-16): Novel book type, so books.png stays for Reading. */
  novel: require('@/assets/images/icons/book-types/novel.png'),
  pencil: require('@/assets/images/icons/book-types/pencil.png'),
  shortStories: require('@/assets/images/icons/book-types/short-stories.png'),
  society: require('@/assets/images/icons/book-types/society.png'),
} satisfies Record<string, ImageSourcePropType>;

/** Book details section titles (2026-12-16, more sculptural light clay, owner-picked). */
export const BOOK_DETAILS_ICONS_3D = {
  moodJar: require('@/assets/images/icons/book-details/mood-jar.png'),
  doorBook: require('@/assets/images/icons/book-details/door-book.png'),
  libraryCard: require('@/assets/images/icons/book-details/library-card.png'),
} satisfies Record<string, ImageSourcePropType>;
