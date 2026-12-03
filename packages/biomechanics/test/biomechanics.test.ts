import { describe, expect, it } from 'vitest';
import { angleDeg, Ema, RepCounter } from '../src/index';

const O = { x: 0, y: 0 };
describe('angleDeg', () => {
  it('90°, 180° e 0°', () => {
    expect(angleDeg({ x: 1, y: 0 }, O, { x: 0, y: 1 })).toBeCloseTo(90, 9);
    expect(angleDeg({ x: 1, y: 0 }, O, { x: -2, y: 0 })).toBeCloseTo(180, 9);
    expect(angleDeg({ x: 1, y: 0 }, O, { x: 3, y: 0 })).toBeCloseTo(0, 9);
  });
  it('45° conhecido', () => {
    expect(angleDeg({ x: 1, y: 0 }, O, { x: 1, y: 1 })).toBeCloseTo(45, 9);
  });
  it('invariante a escala e rotação', () => {
    const a = { x: 3, y: 1 }, c = { x: -1, y: 2 };
    const base = angleDeg(a, O, c)!;
    expect(angleDeg({ x: 30, y: 10 }, O, { x: -10, y: 20 })).toBeCloseTo(base, 9);
    const t = 0.7, r = (p: { x: number; y: number }) => ({ x: p.x * Math.cos(t) - p.y * Math.sin(t), y: p.x * Math.sin(t) + p.y * Math.cos(t) });
    expect(angleDeg(r(a), O, r(c))).toBeCloseTo(base, 9);
  });
  it('retorna null para segmento degenerado', () => {
    expect(angleDeg(O, O, { x: 1, y: 0 })).toBeNull();
  });
  it('não gera NaN com erro de ponto flutuante', () => {
    const r = angleDeg({ x: 0.1, y: 0.3 }, O, { x: 0.2, y: 0.6 });
    expect(Number.isNaN(r)).toBe(false);
    expect(r!).toBeLessThan(1e-3);
  });
});

describe('Ema', () => {
  it('primeira amostra passa direto e depois suaviza', () => {
    const e = new Ema(0.5);
    expect(e.update(100)).toBe(100);
    expect(e.update(0)).toBe(50);
  });
  it('rejeita alpha inválido', () => { expect(() => new Ema(0)).toThrow(); });
});

describe('RepCounter', () => {
  const cfg = { flexedBelow: 70, extendedAbove: 150, minPhaseMs: 100 };
  const run = (rc: RepCounter, seq: [number | null, number][]) => seq.forEach(([a, t]) => rc.update(a, t));
  it('conta 1 ciclo completo extendido→flexionado→extendido', () => {
    const rc = new RepCounter(cfg);
    run(rc, [[170, 0], [170, 150], [60, 300], [60, 450], [170, 600], [170, 750]]);
    expect(rc.count).toBe(1);
  });
  it('oscilação na zona de histerese não conta', () => {
    const rc = new RepCounter(cfg);
    run(rc, [[170, 0], [170, 150], [100, 300], [120, 350], [100, 400], [170, 600]]);
    expect(rc.count).toBe(0);
  });
  it('pico rápido (< minPhaseMs) não conta', () => {
    const rc = new RepCounter(cfg);
    run(rc, [[170, 0], [170, 150], [60, 200], [170, 250], [170, 400]]);
    expect(rc.count).toBe(0);
  });
  it('rastreamento perdido cancela a fase candidata', () => {
    const rc = new RepCounter(cfg);
    run(rc, [[170, 0], [170, 150], [60, 300], [null, 350], [60, 400], [170, 600], [170, 750]]);
    expect(rc.count).toBe(0);
  });
  it('rejeita limiares invertidos', () => {
    expect(() => new RepCounter({ flexedBelow: 150, extendedAbove: 70, minPhaseMs: 0 })).toThrow();
  });
});
