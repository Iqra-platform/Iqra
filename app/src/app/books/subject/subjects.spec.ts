import { describe, expect, it } from 'vitest';
import { SUBJECTS, isSubject, subjectLabel } from './subjects';

describe('subjects', () => {
  it('has unique ids and both languages', () => {
    expect(new Set(SUBJECTS.map((s) => s.id)).size).toBe(SUBJECTS.length);
    for (const s of SUBJECTS) {
      expect(s.en.trim()).not.toBe('');
      expect(s.ar.trim()).not.toBe('');
    }
  });

  it('accepts only listed subjects', () => {
    expect(isSubject('history')).toBe(true);
    expect(isSubject('cooking')).toBe(false);
    expect(isSubject(undefined)).toBe(false);
  });

  it('labels unknown values as empty', () => {
    expect(subjectLabel(undefined)).toBe('');
    expect(subjectLabel('history')).not.toBe('');
  });
});
