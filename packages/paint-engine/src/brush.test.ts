import { describe, expect, it } from 'vitest';
import { brushRadius } from './brush';

describe('brushRadius', () => {
  it('usa o raio inteiro com pressão máxima', () => {
    expect(brushRadius(4, 1)).toBe(4);
  });

  it('usa a fração mínima com pressão zero', () => {
    expect(brushRadius(4, 0, 0.25)).toBe(1);
  });

  it('cresce linearmente entre os dois', () => {
    expect(brushRadius(10, 0.5, 0)).toBe(5);
  });

  it('ignora pressões fora de 0..1', () => {
    expect(brushRadius(4, 3)).toBe(4);
    expect(brushRadius(4, -1, 0.5)).toBe(2);
  });
});
