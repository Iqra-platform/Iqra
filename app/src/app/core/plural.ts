/** Arabic counted noun: [one, two, few (3–10), many (11–99, accusative)]. Hundreds and thousands take `one`. */
export type ArNoun = readonly [string, string, string, string];

/** A number with its Arabic noun: كتاب واحد، كتابان، 3 كتب، 11 كتابًا، 100 كتاب. */
export function arCount(n: number, [one, two, few, many]: ArNoun): string {
  if (n === 1) return `${one} واحد`.replace(/ة واحد$/, 'ة واحدة');
  if (n === 2) return two;
  const rest = n % 100;
  if (rest >= 3 && rest <= 10) return `${n} ${few}`;
  if (rest >= 11) return `${n} ${many}`;
  return `${n} ${one}`;
}

/** Common nouns, in the genitive/accusative dual used after verbs and prepositions. */
export const AR = {
  book: ['كتاب', 'كتابين', 'كتب', 'كتابًا'],
  subject: ['مجال', 'مجالين', 'مجالات', 'مجالًا'],
  point: ['نقطة', 'نقطتين', 'نقاط', 'نقطة'],
  day: ['يوم', 'يومين', 'أيام', 'يومًا'],
  hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
  time: ['مرة', 'مرتين', 'مرات', 'مرة'],
  page: ['صفحة', 'صفحتين', 'صفحات', 'صفحة'],
  card: ['بطاقة', 'بطاقتين', 'بطاقات', 'بطاقة'],
  chapter: ['فصل', 'فصلين', 'فصول', 'فصلًا'],
} as const satisfies Record<string, ArNoun>;

/** An English count: 1 book, 3 books. */
export const enCount = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
