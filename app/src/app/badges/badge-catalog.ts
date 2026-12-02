import { appLanguage } from '../core/app-language';

/**
 * The badge catalog: what a future admin dashboard can change. Names (Arabic and English), an optional image URL
 * per badge and language, hiding and order. Rules and thresholds live in badge-rules.ts. A badge without an image URL is drawn
 * by badge-art.ts.
 */

export type TrackId =
  | 'horizons'
  | 'specialist'
  | 'library'
  | 'researcher'
  | 'review'
  | 'days'
  | 'hours'
  | 'perseverance'
  | 'goals';

export type SpecialId = 'fresh-start' | 'dawn' | 'night' | 'thousand' | 'active' | 'balanced';

export type TrackGroup = 'what' | 'how-study' | 'how-steady';

export type GlyphName =
  | 'compass' | 'target' | 'books' | 'quill' | 'review' | 'calendar' | 'hourglass' | 'mountain' | 'flag'
  | 'sprout' | 'sunrise' | 'moon' | 'summit' | 'openbook' | 'scales';

/** Artwork per language. Paths are relative to the app's base href; full URLs work too. */
export interface LocalizedUrl {
  ar?: string;
  en?: string;
}

export interface BadgeName {
  ar: string;
  en: string;
  /** Optional artwork with the title drawn on it. When it is missing or fails to load, the drawn badge is shown. */
  imageUrl?: LocalizedUrl;
}

/** The bundled artwork for a badge: `public/badges/<language>/<name>.webp`. */
const art = (name: string): LocalizedUrl => ({ ar: `badges/ar/${name}.webp`, en: `badges/en/${name}.webp` });

/** The artwork for the reader's language, or the other language's when only that one exists. */
export function badgeImage(name: { imageUrl?: LocalizedUrl } | undefined): string | undefined {
  const url = name?.imageUrl;
  if (!url) return undefined;
  return appLanguage === 'ar' ? (url.ar ?? url.en) : (url.en ?? url.ar);
}

export interface TrackEntry {
  id: TrackId;
  group: TrackGroup;
  order: number;
  hidden?: boolean;
  glyph: GlyphName;
  /** Six levels, lowest first. The track is named after its highest level. */
  levels: readonly [BadgeName, BadgeName, BadgeName, BadgeName, BadgeName, BadgeName];
}

export interface SpecialEntry extends BadgeName {
  id: SpecialId;
  order: number;
  hidden?: boolean;
  glyph: GlyphName;
}

export const GROUPS: readonly { id: TrackGroup; ar: string; en: string }[] = [
  { id: 'what', ar: 'ماذا تقرأ', en: 'What you read' },
  { id: 'how-study', ar: 'كيف تدرس', en: 'How you study' },
  { id: 'how-steady', ar: 'كيف تواظب', en: 'How you keep going' },
];

export const TRACKS: readonly TrackEntry[] = [
  {
    id: 'horizons', group: 'what', order: 1, glyph: 'compass',
    levels: [
      { ar: 'المستكشف', en: 'Explorer', imageUrl: art('horizons-1') },
      { ar: 'محب الاستطلاع', en: 'Curious Reader', imageUrl: art('horizons-2') },
      { ar: 'متعدد الاهتمامات', en: 'Versatile Reader', imageUrl: art('horizons-3') },
      { ar: 'عابر الآفاق', en: 'Beyond Horizons', imageUrl: art('horizons-4') },
      { ar: 'الموسوعي', en: 'Polymath', imageUrl: art('horizons-5') },
      { ar: 'واسع الأفق', en: 'Broad-Minded Reader', imageUrl: art('horizons-6') },
    ],
  },
  {
    id: 'specialist', group: 'what', order: 2, glyph: 'target',
    levels: [
      { ar: 'مستكشف المجال', en: 'Field Explorer', imageUrl: art('specialist-1') },
      { ar: 'مهتم بالمجال', en: 'Field Enthusiast', imageUrl: art('specialist-2') },
      { ar: 'دارس المجال', en: 'Student of the Field', imageUrl: art('specialist-3') },
      { ar: 'المتعمّق', en: 'Deep Diver', imageUrl: art('specialist-4') },
      { ar: 'رفيق المجال', en: 'Field Companion', imageUrl: art('specialist-5') },
      { ar: 'المتخصص', en: 'Specialist', imageUrl: art('specialist-6') },
    ],
  },
  {
    id: 'library', group: 'what', order: 3, glyph: 'books',
    levels: [
      { ar: 'بداية الرحلة', en: 'Journey Begins', imageUrl: art('library-1') },
      { ar: 'الرف الأول', en: 'First Shelf', imageUrl: art('library-2') },
      { ar: 'رف عامر', en: 'A Full Shelf', imageUrl: art('library-3') },
      { ar: 'مكتبة عامرة', en: 'A Full Library', imageUrl: art('library-4') },
      { ar: 'دار المعرفة', en: 'House of Knowledge', imageUrl: art('library-5') },
      { ar: 'صرح المعرفة', en: 'Monument to Knowledge', imageUrl: art('library-6') },
    ],
  },
  {
    id: 'researcher', group: 'how-study', order: 4, glyph: 'quill',
    levels: [
      { ar: 'المدوّن', en: 'Note Taker', imageUrl: art('researcher-1') },
      { ar: 'جامع الأفكار', en: 'Idea Collector', imageUrl: art('researcher-2') },
      { ar: 'راصد المعرفة', en: 'Knowledge Tracker', imageUrl: art('researcher-3') },
      { ar: 'المستخلص', en: 'Insight Finder', imageUrl: art('researcher-4') },
      { ar: 'منتقي الجواهر', en: 'Gem Collector', imageUrl: art('researcher-5') },
      { ar: 'الباحث', en: 'Researcher', imageUrl: art('researcher-6') },
    ],
  },
  {
    id: 'review', group: 'how-study', order: 5, glyph: 'review',
    levels: [
      { ar: 'المستذكر', en: 'Studious Reader', imageUrl: art('review-1') },
      { ar: 'المراجع', en: 'Reviewer', imageUrl: art('review-2') },
      { ar: 'مستعيد المعرفة', en: 'Memory Refresher', imageUrl: art('review-3') },
      { ar: 'مثبّت المعرفة', en: 'Memory Builder', imageUrl: art('review-4') },
      { ar: 'متعاهد المعرفة', en: 'Dedicated Reviewer', imageUrl: art('review-5') },
      { ar: 'حارس المعرفة', en: 'Knowledge Keeper', imageUrl: art('review-6') },
    ],
  },
  {
    id: 'days', group: 'how-steady', order: 6, glyph: 'calendar',
    levels: [
      { ar: 'بداية الطريق', en: 'First Steps', imageUrl: art('days-1') },
      { ar: 'عادة ناشئة', en: 'Budding Habit', imageUrl: art('days-2') },
      { ar: 'عادة راسخة', en: 'Steady Habit', imageUrl: art('days-3') },
      { ar: 'أنيس الكتاب', en: 'Book Companion', imageUrl: art('days-4') },
      { ar: 'دائم الوصال', en: 'Faithful Reader', imageUrl: art('days-5') },
      { ar: 'رفيق العمر', en: 'Lifelong Reader', imageUrl: art('days-6') },
    ],
  },
  {
    id: 'hours', group: 'how-steady', order: 7, glyph: 'hourglass',
    levels: [
      { ar: 'ساعة معرفة', en: 'An Hour of Learning', imageUrl: art('hours-1') },
      { ar: 'زاد العقل', en: 'Food for Thought', imageUrl: art('hours-2') },
      { ar: 'وقت مثمر', en: 'Time Well Spent', imageUrl: art('hours-3') },
      { ar: 'مئة ساعة', en: 'A Hundred Hours', imageUrl: art('hours-4') },
      { ar: 'مستثمر الوقت', en: 'Time Investor', imageUrl: art('hours-5') },
      { ar: 'ألف ساعة', en: 'A Thousand Hours', imageUrl: art('hours-6') },
    ],
  },
  {
    id: 'perseverance', group: 'how-steady', order: 8, glyph: 'mountain',
    levels: [
      { ar: 'صاعد القمة', en: 'Summit Seeker', imageUrl: art('perseverance-1') },
      { ar: 'طويل النفس', en: 'Long-Haul Reader', imageUrl: art('perseverance-2') },
      { ar: 'متسلق القمم', en: 'Peak Climber', imageUrl: art('perseverance-3') },
      { ar: 'صاحب الجلد', en: 'Tireless Reader', imageUrl: art('perseverance-4') },
      { ar: 'رفيق المجلدات', en: 'Friend of Tomes', imageUrl: art('perseverance-5') },
      { ar: 'المثابر', en: 'Persistent Reader', imageUrl: art('perseverance-6') },
    ],
  },
  {
    id: 'goals', group: 'how-steady', order: 9, glyph: 'flag',
    levels: [
      { ar: 'صاحب هدف', en: 'Goal Setter', imageUrl: art('goals-1') },
      { ar: 'صاحب إرادة', en: 'Strong Will', imageUrl: art('goals-2') },
      { ar: 'صاحب عزيمة', en: 'Determined Reader', imageUrl: art('goals-3') },
      { ar: 'صاحب همة', en: 'Driven Reader', imageUrl: art('goals-4') },
      { ar: 'ثابت الخطى', en: 'Steady Steps', imageUrl: art('goals-5') },
      { ar: 'راسخ العزيمة', en: 'Unshakable Resolve', imageUrl: art('goals-6') },
    ],
  },
];

export const SPECIALS: readonly SpecialEntry[] = [
  { id: 'fresh-start', order: 1, glyph: 'sprout', ar: 'بداية جديدة', en: 'A Fresh Start', imageUrl: art('special-fresh-start') },
  { id: 'dawn', order: 2, glyph: 'sunrise', ar: 'قارئ الفجر', en: 'Dawn Reader', imageUrl: art('special-dawn') },
  { id: 'night', order: 3, glyph: 'moon', ar: 'أنيس الليل', en: 'Night Reader', imageUrl: art('special-night') },
  { id: 'thousand', order: 4, glyph: 'summit', ar: 'قمة الألف', en: 'Summit of a Thousand', imageUrl: art('special-thousand') },
  { id: 'active', order: 5, glyph: 'openbook', ar: 'القارئ الفعّال', en: 'Active Reader', imageUrl: art('special-active') },
  { id: 'balanced', order: 6, glyph: 'scales', ar: 'القارئ المتوازن', en: 'Balanced Reader', imageUrl: art('special-balanced') },
];

/** Stable badge ids, used for seen and celebrated state: `library:3`, `special:dawn`. */
export const trackBadgeId = (track: TrackId, level: number): string => `${track}:${level}`;
export const specialBadgeId = (id: SpecialId): string => `special:${id}`;

export const visibleTracks = (): TrackEntry[] => TRACKS.filter((t) => !t.hidden).sort((a, b) => a.order - b.order);
export const visibleSpecials = (): SpecialEntry[] => SPECIALS.filter((s) => !s.hidden).sort((a, b) => a.order - b.order);
