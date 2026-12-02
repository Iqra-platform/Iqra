/**
 * The badge catalog: what a future admin dashboard can change. Names (Arabic and English), an optional image URL
 * per badge, hiding and order. Rules and thresholds live in badge-rules.ts. A badge without an image URL is drawn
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

export interface BadgeName {
  ar: string;
  en: string;
  /** Optional artwork. When it is missing or fails to load, the drawn badge is shown. */
  imageUrl?: string;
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
      { ar: 'المستكشف', en: 'Explorer' },
      { ar: 'محب الاستطلاع', en: 'Curious Mind' },
      { ar: 'متعدد الاهتمامات', en: 'Well-Rounded' },
      { ar: 'عابر الآفاق', en: 'Horizon Crosser' },
      { ar: 'الموسوعي', en: 'Polymath' },
      { ar: 'واسع الأفق', en: 'Broad-Minded' },
    ],
  },
  {
    id: 'specialist', group: 'what', order: 2, glyph: 'target',
    levels: [
      { ar: 'مستكشف المجال', en: 'Field Explorer' },
      { ar: 'مهتم بالمجال', en: 'Field Enthusiast' },
      { ar: 'دارس المجال', en: 'Field Student' },
      { ar: 'متعمق في المجال', en: 'Deep Diver' },
      { ar: 'رفيق المجال', en: 'Field Companion' },
      { ar: 'المتخصص', en: 'Specialist' },
    ],
  },
  {
    id: 'library', group: 'what', order: 3, glyph: 'books',
    levels: [
      { ar: 'بداية الرحلة', en: 'Journey Begins' },
      { ar: 'الرف الأول', en: 'First Shelf' },
      { ar: 'رف عامر', en: 'Full Shelf' },
      { ar: 'مكتبة عامرة', en: 'Rich Library' },
      { ar: 'دار المعرفة', en: 'House of Knowledge' },
      { ar: 'صرح المعرفة', en: 'Monument of Knowledge' },
    ],
  },
  {
    id: 'researcher', group: 'how-study', order: 4, glyph: 'quill',
    levels: [
      { ar: 'المدوّن', en: 'Note Taker' },
      { ar: 'جامع الأفكار', en: 'Idea Collector' },
      { ar: 'راصد المعرفة', en: 'Insight Spotter' },
      { ar: 'المستخلص', en: 'Distiller' },
      { ar: 'منتقي الجواهر', en: 'Gem Finder' },
      { ar: 'الباحث', en: 'Researcher' },
    ],
  },
  {
    id: 'review', group: 'how-study', order: 5, glyph: 'review',
    levels: [
      { ar: 'المستذكر', en: 'Recaller' },
      { ar: 'المراجع', en: 'Reviewer' },
      { ar: 'مستعيد المعرفة', en: 'Refresher' },
      { ar: 'مثبّت المعرفة', en: 'Knowledge Anchor' },
      { ar: 'متعاهد المعرفة', en: 'Knowledge Tender' },
      { ar: 'حارس المعرفة', en: 'Guardian of Knowledge' },
    ],
  },
  {
    id: 'days', group: 'how-steady', order: 6, glyph: 'calendar',
    levels: [
      { ar: 'بداية الطريق', en: 'First Steps' },
      { ar: 'عادة ناشئة', en: 'Budding Habit' },
      { ar: 'عادة راسخة', en: 'Rooted Habit' },
      { ar: 'أنيس الكتاب', en: 'Book Companion' },
      { ar: 'دائم الوصال', en: 'Ever Devoted' },
      { ar: 'رفيق العمر', en: 'Lifelong Companion' },
    ],
  },
  {
    id: 'hours', group: 'how-steady', order: 7, glyph: 'hourglass',
    levels: [
      { ar: 'ساعة معرفة', en: 'Hour of Knowledge' },
      { ar: 'زاد العقل', en: 'Food for Thought' },
      { ar: 'وقت مثمر', en: 'Time Well Spent' },
      { ar: 'مئة ساعة معرفة', en: 'Hundred Hours' },
      { ar: 'مستثمر الوقت', en: 'Time Investor' },
      { ar: 'رحلة الألف ساعة', en: 'Thousand-Hour Journey' },
    ],
  },
  {
    id: 'perseverance', group: 'how-steady', order: 8, glyph: 'mountain',
    levels: [
      { ar: 'صاعد القمة', en: 'Climber' },
      { ar: 'طويل النفس', en: 'Long Hauler' },
      { ar: 'متسلق القمم', en: 'Peak Climber' },
      { ar: 'صاحب الجلد', en: 'Tenacious' },
      { ar: 'رفيق المجلدات', en: 'Companion of Tomes' },
      { ar: 'المثابر', en: 'Persevering' },
    ],
  },
  {
    id: 'goals', group: 'how-steady', order: 9, glyph: 'flag',
    levels: [
      { ar: 'صاحب هدف', en: 'Goal Setter' },
      { ar: 'صاحب إرادة', en: 'Strong-Willed' },
      { ar: 'صاحب عزيمة', en: 'Determined' },
      { ar: 'صاحب همة', en: 'Ambitious' },
      { ar: 'ثابت الخطى', en: 'Steady Stride' },
      { ar: 'راسخ العزيمة', en: 'Unwavering' },
    ],
  },
];

export const SPECIALS: readonly SpecialEntry[] = [
  { id: 'fresh-start', order: 1, glyph: 'sprout', ar: 'بداية جديدة', en: 'Fresh Start' },
  { id: 'dawn', order: 2, glyph: 'sunrise', ar: 'قارئ الفجر', en: 'Dawn Reader' },
  { id: 'night', order: 3, glyph: 'moon', ar: 'أنيس الليل', en: 'Night Reader' },
  { id: 'thousand', order: 4, glyph: 'summit', ar: 'قمة الألف', en: 'Thousand-Page Summit' },
  { id: 'active', order: 5, glyph: 'openbook', ar: 'القارئ الفعّال', en: 'Active Reader' },
  { id: 'balanced', order: 6, glyph: 'scales', ar: 'القارئ المتوازن', en: 'Balanced Reader' },
];

/** Stable badge ids, used for seen and celebrated state: `library:3`, `special:dawn`. */
export const trackBadgeId = (track: TrackId, level: number): string => `${track}:${level}`;
export const specialBadgeId = (id: SpecialId): string => `special:${id}`;

export const visibleTracks = (): TrackEntry[] => TRACKS.filter((t) => !t.hidden).sort((a, b) => a.order - b.order);
export const visibleSpecials = (): SpecialEntry[] => SPECIALS.filter((s) => !s.hidden).sort((a, b) => a.order - b.order);
