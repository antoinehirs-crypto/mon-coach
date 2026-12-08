import { describe, it, expect } from 'vitest';
import { isExam, examPeriod, daysToExam } from '../src/exams.js';

const at = (d, h = 9) => new Date(`${d}T${String(h).padStart(2, '0')}:00`).getTime();
const ev = (d, t, x = true) => ({ s: at(d), e: at(d, 11), t, x });
const now = at('2026-12-08', 12);
describe('mode partiels', () => {
  it('une course n\'est pas un examen', () => {
    expect(isExam(ev('2026-12-12', 'Partiel Optim/RO'))).toBe(true);
    expect(isExam(ev('2026-12-13', 'Course des Héros 10 km'))).toBe(false);
  });
  it('regroupe les partiels proches en une période', () => {
    const L = [ev('2026-12-12', '🎓 PARTIEL Optim'), ev('2026-12-12', 'Fourier'), ev('2026-12-13', '10 km d\'Issy course')];
    const p = examPeriod(L, now);
    expect(p.debut).toBe('2026-12-12'); expect(p.jours).toHaveLength(1); expect(p.dans).toBe(4);
    expect(p.jours[0].titres[0]).toBe('PARTIEL Optim');
    const jan = [ev('2027-01-18', 'Partiel BDD'), ev('2027-01-19', 'Partiel Fourier'), ev('2027-01-20', 'Partiel Python')];
    expect(examPeriod(jan, at('2027-01-10')).jours).toHaveLength(3);
    expect(examPeriod(jan, now)).toBeNull();
  });
  it('jours avant le prochain examen', () => {
    const L = [ev('2026-12-12', 'Partiel')];
    expect(daysToExam(new Date('2026-12-09T08:00'), L)).toBe(3);
    expect(daysToExam(new Date('2026-12-11T08:00'), L)).toBe(1);
    expect(daysToExam(new Date('2026-12-08T08:00'), L)).toBeNull();
  });
});
