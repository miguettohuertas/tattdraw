import { describe, expect, it } from 'vitest';
import { buildUvSkirt } from './uv-skirt';

// Um quadrado de dois triângulos, no meio da textura.
const uvs = [0.4, 0.4, 0.6, 0.4, 0.6, 0.6, 0.4, 0.6];
const indices = [0, 1, 2, 0, 2, 3];

describe('buildUvSkirt', () => {
  const skirt = buildUvSkirt(uvs, indices, 0.01);

  it('põe uma aba em cada aresta da borda, e nenhuma na diagonal de dentro', () => {
    expect(skirt.sources.length).toBe(4 + 4 * 2);
    expect(skirt.indices.length).toBe(4 * 6 + indices.length);
  });

  it('as abas vão para fora', () => {
    for (let i = 4; i < skirt.sources.length; i++) {
      const [u, v] = [skirt.uvs[i * 2]!, skirt.uvs[i * 2 + 1]!];
      expect(Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5))).toBeCloseTo(0.11);
    }
  });

  it('os triângulos da malha são os últimos, para vencer as abas dos vizinhos', () => {
    expect(Array.from(skirt.indices.slice(-indices.length))).toEqual(indices);
  });

  it('cada ponto novo é cópia do ponto da borda de onde saiu', () => {
    for (let i = 4; i < skirt.sources.length; i++) {
      const source = skirt.sources[i]!;
      const distance = Math.hypot(
        skirt.uvs[i * 2]! - uvs[source * 2]!,
        skirt.uvs[i * 2 + 1]! - uvs[source * 2 + 1]!,
      );
      expect(distance).toBeCloseTo(0.01 * Math.SQRT2);
    }
  });
});
