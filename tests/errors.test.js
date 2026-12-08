import { describe, it, expect } from 'vitest';
import { msgErreur, errCode } from '../src/errors.js';

describe('messages d\'erreur', () => {
  it('traduit les codes serveur', () => {
    expect(msgErreur({ code: 'strava_non_connecte', message: 'strava_non_connecte' })).toMatch(/Profil → Sources/);
    expect(msgErreur({ code: 'ia_non_configuree' })).toMatch(/règles intégrées/);
    expect(msgErreur({ code: 'quota_ia' })).toMatch(/limite gratuite/);
  });
  it('reconnaît un code en tête du message (avec détail)', () => {
    expect(errCode({ message: 'echange_refuse (Bad Request)' })).toBe('echange_refuse');
  });
  it('reconnaît une coupure réseau', () => {
    expect(errCode(new TypeError('Failed to fetch'))).toBe('reseau');
  });
  it('code inconnu : préfixe + message, sans « HTTP 500 » brut', () => {
    expect(msgErreur({ message: 'truc' }, 'Strava')).toBe('Strava : truc');
    expect(msgErreur({ message: 'HTTP 502' }, 'Agenda')).toMatch(/serveur ne répond pas/);
  });
});
