import { translate } from '../../core/app-language';
import type { BookSubject } from '../../core/models';

export interface SubjectOption {
  id: BookSubject;
  en: string;
  ar: string;
}

/** The fixed subject list, in display order. `other` never counts toward subject-based badges. */
export const SUBJECTS: readonly SubjectOption[] = [
  { id: 'religion', en: 'Religion', ar: 'الدين' },
  { id: 'philosophy', en: 'Philosophy and thought', ar: 'الفلسفة والفكر' },
  { id: 'history', en: 'History', ar: 'التاريخ' },
  { id: 'biography', en: 'Biography and memoirs', ar: 'السير والتراجم' },
  { id: 'literature', en: 'Literature and fiction', ar: 'الأدب والروايات' },
  { id: 'poetry', en: 'Poetry', ar: 'الشعر' },
  { id: 'science', en: 'Science', ar: 'العلوم' },
  { id: 'technology', en: 'Technology and computing', ar: 'التقنية والحاسوب' },
  { id: 'business', en: 'Business and economics', ar: 'الاقتصاد والأعمال' },
  { id: 'self-development', en: 'Self-development', ar: 'تطوير الذات' },
  { id: 'psychology', en: 'Psychology', ar: 'علم النفس' },
  { id: 'society', en: 'Society and politics', ar: 'المجتمع والسياسة' },
  { id: 'language', en: 'Language and linguistics', ar: 'اللغة واللسانيات' },
  { id: 'health', en: 'Health and medicine', ar: 'الصحة والطب' },
  { id: 'arts', en: 'Arts', ar: 'الفنون' },
  { id: 'other', en: 'Other', ar: 'أخرى' },
];

const BY_ID = new Map(SUBJECTS.map((s) => [s.id, s]));

/** True for a value from the fixed list. Unknown values from newer app versions are ignored. */
export function isSubject(value: unknown): value is BookSubject {
  return typeof value === 'string' && BY_ID.has(value as BookSubject);
}

/** The subject's name in the app language, or '' for an unknown value. */
export function subjectLabel(id: BookSubject | undefined): string {
  const s = id ? BY_ID.get(id) : undefined;
  return s ? translate(s.en, s.ar) : '';
}
