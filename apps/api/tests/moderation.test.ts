import { describe, expect, it } from 'vitest';
import { analyze, normalizeWord, shouldNotify } from '../src/moderation/index.js';

describe('normalizeWord', () => {
  it('strips accents, leet and repeats', () => {
    expect(normalizeWord('WEÓÓÓN')).toBe('weon');
    expect(normalizeWord('p4t0')).toBe('pato');
    expect(normalizeWord('m13rd4')).toBe('mierda');
  });
});

describe('analyze', () => {
  it('detects Chilean profanity with variants and masks it', () => {
    const r = analyze('oye weón ven a jugar');
    expect(r.flagged).toBe(true);
    expect(r.categories).toContain('profanity');
    expect(r.masked).toBe('oye w*** ven a jugar');
  });
  it('detects prefix variants', () => {
    expect(analyze('son unos aweonaos').categories).toContain('profanity');
    expect(analyze('culiaooo').categories).toContain('profanity');
  });
  it('detects spelled-out words', () => {
    expect(analyze('eres una p.u.t.a').categories).toContain('profanity');
  });
  it('does not flag innocent text', () => {
    for (const s of ['vamos a jugar Adopt Me', 'mi computadora es nueva', 'la sopa está rica', 'tengo 1500 robux', 'mi perro se llama Toby']) {
      expect(analyze(s).flagged, s).toBe(false);
    }
  });
  it('detects personal info and masks phone', () => {
    const r = analyze('mi numero es +56 9 1234 5678');
    expect(r.categories).toContain('personal_info');
    expect(r.masked).not.toContain('1234');
  });
  it('detects scams and stranger danger as high', () => {
    expect(analyze('te regalo robux gratis dame tu contraseña').severity).toBe('high');
    expect(analyze('no le digas a tus papás, agrégame en discord').categories).toContain('stranger_danger');
  });
  it('detects self harm', () => {
    expect(analyze('me quiero morir').categories).toEqual(['self_harm']);
  });
  it('respects sensitivity thresholds', () => {
    expect(shouldNotify('low', 'high')).toBe(true);
    expect(shouldNotify('low', 'medium')).toBe(false);
    expect(shouldNotify('medium', 'low')).toBe(false);
    expect(shouldNotify('high', 'low')).toBe(true);
  });
});
