import type { AppLanguage } from '../../core/app-language';

/** What a reader pays for the books a source offers. */
export type SourcePrice = 'free' | 'both' | 'paid';

/** Whether the files a source hands out open in Iqra: all of them, or only those sold without DRM. */
export type SourceCompatibility = 'yes' | 'some';

export type SourceFormat = 'EPUB' | 'PDF';

export interface BookSource {
  id: string;
  name: { en: string; ar: string };
  description: { en: string; ar: string };
  /** The provider's official page. Links open on the provider's site. */
  url: string;
  /** Languages of the books the source is worth visiting for. */
  languages: readonly AppLanguage[];
  price: SourcePrice;
  formats: readonly SourceFormat[];
  compatibility: SourceCompatibility;
  /** ISO 3166 country codes to feature the source for. Empty means everywhere (country-specific lists come later). */
  countries: readonly string[];
  /** Monogram shown instead of the provider's logo, and its tile colour. */
  mark: string;
  tint: string;
  /** Date the link, access and formats were last checked (YYYY-MM-DD). */
  verified: string;
}

/**
 * Legal sources only. Sites that host books without the rights holders' permission are never listed, and stores whose
 * books open only in their own apps (Kindle, Abjjad) are left out because their files cannot be read in Iqra.
 */
export const BOOK_SOURCES: readonly BookSource[] = [
  {
    id: 'hindawi',
    name: { en: 'Safahat by Hindawi', ar: 'صفحات من مؤسسة هنداوي' },
    description: {
      en: 'Thousands of Arabic and translated books, licensed for free download.',
      ar: 'آلاف الكتب العربية والمترجمة، مرخّصة للتحميل المجاني.',
    },
    url: 'https://www.safahat.org/books/',
    languages: ['ar'],
    price: 'free',
    formats: ['EPUB', 'PDF'],
    compatibility: 'yes',
    countries: [],
    mark: 'هـ',
    tint: '#8C5A3C',
    verified: '2026-12-06',
  },
  {
    id: 'aco',
    name: { en: 'Arabic Collections Online', ar: 'Arabic Collections Online' },
    description: {
      en: 'Over 12,000 older Arabic books from leading university libraries.',
      ar: 'أكثر من ١٢ ألف كتاب عربي قديم من مكتبات جامعات عالمية.',
    },
    url: 'https://dlib.nyu.edu/aco/',
    languages: ['ar'],
    price: 'free',
    formats: ['PDF'],
    compatibility: 'yes',
    countries: [],
    mark: 'A',
    tint: '#3E5C76',
    verified: '2026-12-06',
  },
  {
    id: 'qatar-digital-library',
    name: { en: 'Qatar Digital Library', ar: 'مكتبة قطر الرقمية' },
    description: {
      en: 'Digitized Arabic manuscripts and historical books.',
      ar: 'مخطوطات عربية وكتب تاريخية مصوّرة.',
    },
    url: 'https://www.qdl.qa/en',
    languages: ['ar'],
    price: 'free',
    formats: ['PDF'],
    compatibility: 'yes',
    countries: [],
    mark: 'ق',
    tint: '#795660',
    verified: '2026-12-07',
  },
  {
    id: 'wikisource-ar',
    name: { en: 'Arabic Wikisource', ar: 'ويكي مصدر' },
    description: {
      en: 'Public-domain Arabic texts you can download as EPUB.',
      ar: 'نصوص عربية متاحة للعامة، تتحمّل بصيغة EPUB.',
    },
    url: 'https://ar.wikisource.org/',
    languages: ['ar'],
    price: 'free',
    formats: ['EPUB', 'PDF'],
    compatibility: 'yes',
    countries: [],
    mark: 'و',
    tint: '#5C6B73',
    verified: '2026-12-06',
  },
  {
    id: 'standard-ebooks',
    name: { en: 'Standard Ebooks', ar: 'Standard Ebooks' },
    description: {
      en: 'Carefully edited public-domain classics.',
      ar: 'كلاسيكيات متاحة للعامة بتحرير وتنسيق متقن.',
    },
    url: 'https://standardebooks.org/ebooks',
    languages: ['en'],
    price: 'free',
    formats: ['EPUB'],
    compatibility: 'yes',
    countries: [],
    mark: 'S',
    tint: '#6B4E3D',
    verified: '2026-12-06',
  },
  {
    id: 'gutenberg',
    name: { en: 'Project Gutenberg', ar: 'Project Gutenberg' },
    description: {
      en: 'Over 75,000 public-domain books.',
      ar: 'أكثر من ٧٥ ألف كتاب متاح للعامة.',
    },
    url: 'https://www.gutenberg.org/',
    languages: ['en'],
    price: 'free',
    formats: ['EPUB'],
    compatibility: 'yes',
    countries: [],
    mark: 'P',
    tint: '#7A3B3B',
    verified: '2026-12-06',
  },
  {
    id: 'internet-archive',
    name: { en: 'Internet Archive', ar: 'Internet Archive' },
    description: {
      en: 'Millions of public-domain texts and scans in many languages.',
      ar: 'ملايين النصوص والكتب الممسوحة المتاحة للعامة بلغات كثيرة.',
    },
    url: 'https://archive.org/details/texts',
    languages: ['en', 'ar'],
    price: 'free',
    formats: ['PDF', 'EPUB'],
    compatibility: 'yes',
    countries: [],
    mark: 'I',
    tint: '#3F4A55',
    verified: '2026-12-06',
  },
  {
    id: 'doab',
    name: { en: 'DOAB', ar: 'DOAB' },
    description: {
      en: 'Open-access academic books from university presses and publishers.',
      ar: 'كتب أكاديمية مفتوحة الوصول من دور نشر جامعية.',
    },
    url: 'https://www.doabooks.org/',
    languages: ['en'],
    price: 'free',
    formats: ['PDF', 'EPUB'],
    compatibility: 'yes',
    countries: [],
    mark: 'D',
    tint: '#2F6B70',
    verified: '2026-12-06',
  },
  {
    id: 'open-book-publishers',
    name: { en: 'Open Book Publishers', ar: 'Open Book Publishers' },
    description: {
      en: 'Open-access books in the humanities and social sciences.',
      ar: 'كتب مفتوحة الوصول في العلوم الإنسانية والاجتماعية.',
    },
    url: 'https://www.openbookpublishers.com/books',
    languages: ['en'],
    price: 'free',
    formats: ['PDF', 'EPUB'],
    compatibility: 'yes',
    countries: [],
    mark: 'O',
    tint: '#465d71',
    verified: '2026-12-07',
  },
  {
    id: 'global-grey',
    name: { en: 'Global Grey Ebooks', ar: 'Global Grey Ebooks' },
    description: {
      en: 'Free classics in history, philosophy, and folklore.',
      ar: 'كتب كلاسيكية مجانية في التاريخ والفلسفة والتراث الشعبي.',
    },
    url: 'https://www.globalgreyebooks.com/',
    languages: ['en'],
    price: 'free',
    formats: ['PDF', 'EPUB'],
    compatibility: 'yes',
    countries: [],
    mark: 'G',
    tint: '#5d536d',
    verified: '2026-12-07',
  },
  {
    id: 'google-play-books',
    name: { en: 'Google Play Books', ar: 'Google Play Books' },
    description: {
      en: 'A large store. Many books are locked to Google’s own app.',
      ar: 'متجر كبير. كتب كثيرة فيه مقفولة على تطبيق Google.',
    },
    url: 'https://play.google.com/store/books',
    languages: ['ar', 'en'],
    price: 'both',
    formats: ['EPUB', 'PDF'],
    compatibility: 'some',
    countries: [],
    mark: 'G',
    tint: '#4A7A5C',
    verified: '2026-12-06',
  },
  {
    id: 'smashwords',
    name: { en: 'Smashwords', ar: 'Smashwords' },
    description: {
      en: 'Independent authors’ books, sold without DRM.',
      ar: 'كتب مؤلفين مستقلين، تُباع بدون حماية DRM.',
    },
    url: 'https://www.smashwords.com/',
    languages: ['en'],
    price: 'both',
    formats: ['EPUB', 'PDF'],
    compatibility: 'yes',
    countries: [],
    mark: 'W',
    tint: '#6A5A8C',
    verified: '2026-12-06',
  },
  {
    id: 'kobo',
    name: { en: 'Kobo', ar: 'Kobo' },
    description: {
      en: 'A large store. Only books marked DRM-free open in Iqra.',
      ar: 'متجر كبير. الكتب الموسومة DRM-free فقط هي التي تُفتح في اقرأ.',
    },
    url: 'https://www.kobo.com/ebooks',
    languages: ['en'],
    price: 'both',
    formats: ['EPUB'],
    compatibility: 'some',
    countries: [],
    mark: 'K',
    tint: '#9A4E2E',
    verified: '2026-12-06',
  },
];

export type PriceFilter = 'all' | 'free' | 'paid';

export const PRICE_GROUPS: readonly SourcePrice[] = ['free', 'both', 'paid'];

/** Sources in a book language that match a price filter. A source that offers both counts as free and as paid. */
export function filterSources(
  sources: readonly BookSource[],
  language: AppLanguage,
  price: PriceFilter,
): BookSource[] {
  return sources.filter((s) => s.languages.includes(language) && (price === 'all' || s.price === price || s.price === 'both'));
}

/** Sources split into non-empty price groups, in display order. */
export function groupSources(sources: readonly BookSource[]): { price: SourcePrice; sources: BookSource[] }[] {
  return PRICE_GROUPS
    .map((price) => ({ price, sources: sources.filter((s) => s.price === price) }))
    .filter((group) => group.sources.length > 0);
}
