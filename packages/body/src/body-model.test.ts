import { describe, expect, it } from 'vitest';
import bodyBase64 from '../data/body.bin?inline';
import { parseBodyData } from './body-data';
import { BodyModel, PIECE_ORDER } from './body-model';
import type { PieceMesh } from './body-model';
import { isPieceId, PIECES } from './pieces';

const bytes = Uint8Array.from(atob(bodyBase64.split(',')[1] ?? ''), (c) => c.charCodeAt(0));
const model = new BodyModel(parseBodyData(bytes.buffer));

/** Área dos triângulos, na pele ou no mapa de textura. */
function area(list: Float32Array, size: 2 | 3, indices: Uint32Array): number {
  let total = 0;
  const at = (i: number, c: number): number => (c < size ? (list[i * size + c] as number) : 0);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = indices.subarray(t, t + 3) as unknown as [number, number, number];
    const u = [0, 1, 2].map((k) => at(b, k) - at(a, k)) as [number, number, number];
    const v = [0, 1, 2].map((k) => at(c, k) - at(a, k)) as [number, number, number];
    total +=
      Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) /
      2;
  }
  return total;
}
const skin = (mesh: PieceMesh): number => area(mesh.positions, 3, mesh.indices);

describe('corpo inteiro', () => {
  const male = model.piece('body', 'male');
  const female = model.piece('body', 'female');

  it('tem altura e área de pele de adulto', () => {
    expect(male.halfHeight * 2).toBeCloseTo(1.73, 1);
    expect(female.halfHeight * 2).toBeCloseTo(1.6, 1);
    for (const mesh of [male, female]) {
      expect(skin(mesh)).toBeGreaterThan(1.3);
      expect(skin(mesh)).toBeLessThan(2.1);
    }
  });

  it('os dois corpos têm o mesmo mapa de textura, para o desenho valer nos dois', () => {
    expect(female.uvs).toEqual(male.uvs);
    expect(female.corners).toEqual(male.corners);
    expect(female.positions).not.toEqual(male.positions);
  });
});

describe('peças', () => {
  it('os pedaços cobrem o corpo todo, sem sobrepor', () => {
    const singles = PIECES.filter((p) => p.regions.length === 1).map((p) => p.id);
    const head = skin(model.piece('head', 'male')) - skin(model.piece('neck', 'male'));
    const sum = singles.reduce((total, id) => total + skin(model.piece(id, 'male')), head);
    expect(sum).toBeCloseTo(skin(model.piece('body', 'male')), 4);
  });

  it.each(PIECE_ORDER)('%s: pele fechada pelas tampas, e mapa dentro da textura', (id) => {
    for (const sex of ['male', 'female'] as const) {
      const mesh = model.piece(id, sex);
      expect(mesh.indices.length).toBeGreaterThan(3000);
      expect(mesh.positions.every(Number.isFinite)).toBe(true);
      for (const value of mesh.uvs) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      // Volume pela soma dos tetraedros: só bate com o tamanho da peça se ela estiver fechada e
      // com os triângulos virados para fora.
      let volume = 0;
      for (const { positions, indices } of [mesh, mesh.extras]) {
        for (let t = 0; t < indices.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => {
            const i = (indices[t + k] as number) * 3;
            return Array.from(positions.subarray(i, i + 3));
          }) as [number[], number[], number[]];
          volume +=
            (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) -
              a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) +
              a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) /
            6;
        }
      }
      expect(volume).toBeGreaterThan(0.0001);
      expect(volume).toBeLessThan(mesh.halfHeight * 2 * Math.PI * mesh.radius ** 2);
    }
  });

  it.each(PIECE_ORDER.filter((id) => id !== 'body'))('%s: mais detalhe que no corpo', (id) => {
    const mesh = model.piece(id, 'male');
    const detail = (m: PieceMesh): number => area(m.uvs, 2, m.indices) / skin(m);
    expect(detail(mesh)).toBeGreaterThan(detail(model.piece('body', 'male')) * 1.3);
  });

  it('esquerda e direita são espelhos', () => {
    for (const part of ['arm', 'leg', 'hand', 'foot'] as const) {
      const [l, r] = (['l', 'r'] as const).map((s) => skin(model.piece(`${part}-${s}`, 'female')));
      expect(l).toBeCloseTo(r as number, 3);
    }
  });

  it('os braços ficam em pé, com a mão para baixo', () => {
    const arm = model.piece('arm-l', 'male');
    expect(arm.halfHeight).toBeGreaterThan(arm.radius * 2);
    let lowest = 0;
    for (let i = 1; i < arm.corners.length; i++) {
      if ((arm.positions[i * 3 + 1] ?? 0) < (arm.positions[lowest * 3 + 1] ?? 0)) lowest = i;
    }
    expect(model.regionOf(arm.corners[lowest] as number)).toBe('hand-l');
  });
});

it('isPieceId só aceita partes que existem', () => {
  expect(isPieceId('arm-l')).toBe(true);
  expect(isPieceId('forearm')).toBe(false);
  expect(isPieceId(3)).toBe(false);
});
