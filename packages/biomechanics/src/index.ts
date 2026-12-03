/** PhysioAI Biomechanics v0.1 — geometria 2D pura, sem dependências.
 *  Os ângulos são APARENTES (projeção 2D), não goniometria clínica. */
export type Pt = { x: number; y: number };

/** Ângulo em graus no vértice b entre os segmentos b→a e b→c.
 *  θ = arccos( (u·v) / (|u||v|) ), com u = a−b e v = c−b.
 *  Retorna null (nunca um valor inventado) se algum segmento tiver comprimento ~0. */
export function angleDeg(a: Pt, b: Pt, c: Pt, eps = 1e-9): number | null {
  const ux = a.x - b.x, uy = a.y - b.y;
  const vx = c.x - b.x, vy = c.y - b.y;
  const nu = Math.hypot(ux, uy), nv = Math.hypot(vx, vy);
  if (nu < eps || nv < eps) return null;
  const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (nu * nv)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Média móvel exponencial: v = α·x + (1−α)·v. */
export class Ema {
  private v: number | null = null;
  constructor(private alpha = 0.4) {
    if (!(alpha > 0 && alpha <= 1)) throw new Error('alpha deve estar em (0, 1]');
  }
  update(x: number): number {
    this.v = this.v === null ? x : this.alpha * x + (1 - this.alpha) * this.v;
    return this.v;
  }
  reset(): void { this.v = null; }
}

export type RepConfig = { flexedBelow: number; extendedAbove: number; minPhaseMs: number };
type Phase = 'unknown' | 'extended' | 'flexed';

/** Contador por estados com histerese: duas fronteiras separadas e tempo mínimo por fase.
 *  Conta 1 repetição quando uma fase "flexed" confirmada retorna a "extended".
 *  Repetição detectada ≠ execução clinicamente correta. */
export class RepCounter {
  count = 0;
  state: Phase = 'unknown';
  private cand: Phase | null = null;
  private since = 0;
  constructor(private cfg: RepConfig) {
    if (!(cfg.flexedBelow < cfg.extendedAbove)) throw new Error('flexedBelow deve ser < extendedAbove');
  }
  /** angle=null (rastreamento insuficiente) cancela a fase candidata e não altera a contagem. */
  update(angle: number | null, tMs: number): number {
    if (angle === null) { this.cand = null; return this.count; }
    const obs: Phase | null =
      angle >= this.cfg.extendedAbove ? 'extended' : angle <= this.cfg.flexedBelow ? 'flexed' : null;
    if (obs === null || obs === this.state) { this.cand = null; return this.count; }
    if (this.cand !== obs) { this.cand = obs; this.since = tMs; return this.count; }
    if (tMs - this.since >= this.cfg.minPhaseMs) {
      if (this.state === 'flexed' && obs === 'extended') this.count++;
      this.state = obs;
      this.cand = null;
    }
    return this.count;
  }
  reset(): void { this.count = 0; this.state = 'unknown'; this.cand = null; }
}
