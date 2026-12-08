import { describe, it, expect } from 'vitest';
import { propose } from '../src/propose.js';

const base = (over = {}) => ({
  date: new Date('2026-12-09T00:00'), isToday: false, nowMin: 0, ev: [], fixed: [], inf: { examens: [], veille_examen: [], charge: 'légère' },
  planPrev: [], planToday: [], planNext: [], acts: [], readiness: null, hrvDelta: null, tsb: null,
  profile: { sports: ['Triathlon'], niveau: 'Intermédiaire', heures: 8 }, weather: null, races: [], ...over,
});

describe('propositions de séance', () => {
  it('sans historique Strava : pas de séance clé, endurance facile et explication', () => {
    const r = propose(base());
    expect(r.contexte.join(' ')).toMatch(/Pas d'historique Strava/);
    expect(r.options[0].type).toBe('facile');
    expect(r.options[0].raisons.join(' ')).toMatch(/Relie Strava/);
  });
  it('veille d\'examen : rien de dur', () => {
    const acts = [{ start_local: '2026-12-01T18:00:00', moving_time: 3000, sport_type: 'Run' }];
    const r = propose(base({ acts, inf: { examens: [], veille_examen: ['Partiel'], charge: 'légère' } }));
    expect(r.bloque).toContain('examen demain');
    r.options.forEach(o => expect(o.type).not.toBe('qualite'));
  });
});
