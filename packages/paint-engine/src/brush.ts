/** Um ponto ou uma direção no espaço 3D. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Raio do pincel conforme a pressão da caneta.
 * Com pressão 0 o raio é `minScale` × `baseRadius`; com pressão 1, é o `baseRadius` inteiro.
 */
export function brushRadius(baseRadius: number, pressure: number, minScale = 0.3): number {
  const p = Math.min(1, Math.max(0, pressure));
  return baseRadius * (minScale + (1 - minScale) * p);
}
