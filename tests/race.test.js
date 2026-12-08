import { describe, it, expect } from 'vitest';
import { predict, splits, raceDistance, raceSport, checklist, mmss } from '../src/race.js';

const now = new Date('2026-12-08T12:00').getTime();
describe('mode course', () => {
  it('lit distance et sport dans le titre', () => {
    expect(raceDistance('10 km d\'Issy')).toBe(10);
    expect(raceDistance('Semi de Boulogne')).toBeCloseTo(21.1, 1);
    expect(raceSport('10 km d\'Issy')).toBe('run');
    expect(raceSport('Triathlon de Versailles')).toBe('tri');
  });
  it('prédit un 10 km depuis une course Strava récente (Riegel), avec marge si elle date', () => {
    const acts = [{ name: 'Paris-Versailles', sport_type: 'Run', start_local: '2026-09-27T10:00:00', distance: 16100, moving_time: 3949 }];
    const p = predict({ distKm: 10, acts, now });
    // 3949 × (10/16,1)^1,06 ≈ 2384 s, + marge d'ancienneté (72 j → ~3 %)
    expect(p.sec).toBeGreaterThan(2384); expect(p.sec).toBeLessThan(2384 * 1.05);
    expect(p.strava).toBe(true);
    expect(p.lo).toBeLessThan(p.sec); expect(p.hi).toBeGreaterThan(p.sec);
  });
  it('repli sur l\'allure seuil sans course Strava', () => {
    const p = predict({ distKm: 10, acts: [], refs: { seuil: '4:00' }, now });
    expect(p.pace).toBeLessThan(240); expect(p.src).toMatch(/seuil/);
  });
  it('rien sans données', () => { expect(predict({ distKm: 10, acts: [], refs: {}, now })).toBeNull(); });
  it('passages : 10 km, total exact, premier km plus lent', () => {
    const s = splits(2460, 10);
    expect(s).toHaveLength(10);
    expect(Math.round(s[9].t)).toBe(2460);
    expect(s[0].pace).toBeGreaterThan(s[1].pace);
  });
  it('check-list : heures calées sur le départ, rappel des examens la veille', () => {
    const L = checklist({ titre: '10 km', date: '2026-12-13', heure: '09:00' }, { examsVeille: ['Partiel Optim'], allure: '4:05' });
    expect(L[0].k).toBe('partiels');
    expect(L.find(x => x.k === 'sommeil').txt).toMatch(/06:00/);
    expect(L.find(x => x.k === 'montre').txt).toMatch(/4:05/);
    expect(mmss(2461)).toBe('41:01');
  });
});
