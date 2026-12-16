// Book types (2026-12-16): ~40 reader-facing kinds of book, each with a clay icon, used as a quiet
// "what kind of book is this" line on the Home Recommended card. The catalogue has 2,225 Biblionet
// subject headings (`subcategories`) and 49 categories (`categories`), far too many for one icon
// each, so a book is matched by its subject headings first, then its category. Rule order matters:
// specific kinds (crime, fantasy, poetry…) win over broad ones (novel, children's).
import type { ImageSourcePropType } from 'react-native';
import { BOOK_TYPE_ICONS_3D as n, Icons3D as e } from '@/constants/icons3d';
import type { Book } from '@/constants/types';

export interface BookType {
  key: string;
  icon: ImageSourcePropType;
  en: string;
  el: string;
}

type Rule = BookType & { subject?: RegExp; category?: RegExp; skipCategory?: RegExp };

const RULES: Rule[] = [
  { key: 'comics', icon: e.collision, en: 'Comics', el: 'Κόμικς', subject: /Κόμικς|Κόμιξ/i },
  { key: 'crime', icon: e.magnifier, en: 'Crime & thriller', el: 'Αστυνομικό', subject: /Αστυνομικ|Θρίλερ|Κατασκοπ/i },
  { key: 'scifi', icon: e.rocket, en: 'Science fiction', el: 'Επιστημονική φαντασία', subject: /Επιστημονική φαντασία/i },
  { key: 'horror', icon: e.ghost, en: 'Horror', el: 'Τρόμου', subject: /τρόμου|Τρόμος/i },
  { key: 'fantasy', icon: e.crystalBall, en: 'Fantasy', el: 'Φαντασίας', subject: /Φανταστική λογοτεχνία/i },
  { key: 'romance', icon: e.heart, en: 'Romance', el: 'Αισθηματικό', subject: /Αισθηματικ|Ερωτικ/i },
  { key: 'historical-novel', icon: e.hourglass, en: 'Historical novel', el: 'Ιστορικό μυθιστόρημα', subject: /Ιστορικό μυθιστόρημα/i },
  { key: 'poetry', icon: e.feather, en: 'Poetry', el: 'Ποίηση', subject: /ποίηση|ποιήματ/i },
  { key: 'theatre', icon: e.performingArts, en: 'Theatre', el: 'Θέατρο', subject: /θεατρικ|Θέατρο/i, category: /Θέατρο/ },
  { key: 'young-adult', icon: e.skateboard, en: 'Young adult', el: 'Εφηβικό', subject: /Εφηβ/i, skipCategory: /Παιδικά/ },
  { key: 'childrens', icon: e.teddyBear, en: "Children's", el: 'Παιδικό', subject: /Παιδικ|για παιδιά/i, category: /Παιδικά βιβλία/ },
  { key: 'short-stories', icon: n.shortStories, en: 'Short stories', el: 'Διηγήματα', subject: /Διήγημα|Νουβέλα|Αφήγημα|Χρονογράφημα/i },
  { key: 'biography', icon: e.framedPicture, en: 'Biography & memoir', el: 'Βιογραφία', subject: /Βιογραφ|Μαρτυρ|Προσωπικές αφηγήσεις|Απομνημονεύματα/i, category: /Βιογραφίες/ },
  { key: 'essays', icon: e.writingHand, en: 'Essays', el: 'Δοκίμιο', subject: /δοκίμι|Λόγοι|Ερμηνεία και κριτική|Κριτική/i },
  { key: 'ancient', icon: n.amphora, en: 'Ancient & myths', el: 'Αρχαία & μύθοι', subject: /Μυθολογία/i, category: /Αρχαία γραμματεία|Αρχαιολογία|Μύθοι/ },
  { key: 'novel', icon: n.novel, en: 'Novel', el: 'Μυθιστόρημα', subject: /Μυθιστόρημα|πεζογραφία|λογοτεχνία/i, category: /λογοτεχνία|Λογοτεχνία/ },
  { key: 'computing', icon: e.laptop, en: 'Computing', el: 'Πληροφορική', category: /Πληροφορική/ },
  { key: 'esoteric', icon: n.esoteric, en: 'Esoteric', el: 'Αποκρυφισμός', category: /Αποκρυφισμός/ },
  { key: 'religion', icon: e.dove, en: 'Religion', el: 'Θρησκεία', category: /Θρησκεία/ },
  { key: 'self-help', icon: e.seedling, en: 'Self-help', el: 'Αυτοβελτίωση', subject: /Συμβουλευτική|Επιτυχία|Αυτοβελτίωση/i },
  { key: 'psychology', icon: e.brain, en: 'Psychology', el: 'Ψυχολογία', category: /Ψυχολογία/ },
  { key: 'philosophy', icon: e.thinking, en: 'Philosophy', el: 'Φιλοσοφία', category: /Φιλοσοφία|Αισθητική/ },
  { key: 'history', icon: e.classicalBuilding, en: 'History', el: 'Ιστορία', category: /Ιστορία|Λαογραφία/ },
  { key: 'politics', icon: e.ballot, en: 'Politics', el: 'Πολιτική', category: /Πολιτικές|Ευρωπαϊκή|Δημόσια διοίκηση/ },
  { key: 'law', icon: n.law, en: 'Law', el: 'Δίκαιο', category: /Δίκαιο/ },
  { key: 'business', icon: e.chart, en: 'Business & economy', el: 'Οικονομία', category: /Οικονομία|Επιχειρήσεις/ },
  { key: 'society', icon: n.society, en: 'Society', el: 'Κοινωνία', category: /Κοινωνικές|Επικοινωνία/ },
  { key: 'health', icon: e.apple, en: 'Health', el: 'Υγεία', category: /Ιατρική/ },
  { key: 'science', icon: e.microscope, en: 'Science', el: 'Επιστήμη', category: /Φυσικές/ },
  { key: 'engineering', icon: n.engineering, en: 'Engineering', el: 'Τεχνολογία', category: /Εφαρμοσμένες επιστήμες/ },
  { key: 'farming', icon: n.farming, en: 'Farming & nature', el: 'Γεωργία & φύση', category: /Γεωργία/ },
  { key: 'education', icon: n.pencil, en: 'Education', el: 'Εκπαίδευση', category: /Εκπαιδευτικά|Εκπαίδευση/ },
  { key: 'language', icon: n.language, en: 'Language', el: 'Γλώσσα', category: /Εγκυκλοπαίδειες|Γλώσσα/ },
  { key: 'travel', icon: e.airplane, en: 'Travel', el: 'Ταξίδια', category: /Γεωγραφία/ },
  { key: 'food', icon: n.food, en: 'Food & cooking', el: 'Γαστρονομία', category: /Γαστρονομία/ },
  { key: 'music', icon: n.music, en: 'Music & dance', el: 'Μουσική', category: /Μουσική|Χορός/ },
  { key: 'film', icon: n.film, en: 'Film & TV', el: 'Κινηματογράφος', category: /Κινηματογράφος|Ραδιόφωνο/ },
  { key: 'sports', icon: e.soccer, en: 'Sports', el: 'Αθλητισμός', category: /Αθλητισμός/ },
  { key: 'architecture', icon: n.architecture, en: 'Architecture', el: 'Αρχιτεκτονική', category: /Αρχιτεκτονική/ },
  { key: 'art', icon: e.palette, en: 'Art', el: 'Τέχνη', category: /Τέχνη|Ζωγραφική|Γλυπτική|Φωτογραφία|Λευκώματα|Εφαρμοσμένες τέχνες|Γραφικές/ },
];

/** The book's type, or null when its subjects/categories match nothing (e.g. only "Γενικά βιβλία"). */
export function getBookType(book: Pick<Book, 'subcategories' | 'categories'>): BookType | null {
  const subjects = (book.subcategories ?? []).join('|');
  const categories = (book.categories ?? []).join('|');
  for (const rule of RULES) {
    if (rule.skipCategory?.test(categories)) continue;
    if ((rule.subject && rule.subject.test(subjects)) || (rule.category && rule.category.test(categories))) {
      const { key, icon, en, el } = rule;
      return { key, icon, en, el };
    }
  }
  return null;
}
