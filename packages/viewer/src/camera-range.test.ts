import { describe, expect, it } from 'vitest';
import { BODY_PART_ORDER, BODY_PARTS, buildBodyPart } from '@tattdraw/body';
import type { BodyPartId, LimbMeasurements } from '@tattdraw/body';
import { cameraRange, pieceCameraRange } from './camera-range';

const TAN = Math.tan((20 * Math.PI) / 180) * 1.2;
const rangeOf = (id: BodyPartId, m: LimbMeasurements = BODY_PARTS[id].defaults) =>
  cameraRange(BODY_PARTS[id].shape, m, TAN);

describe('cameraRange', () => {
  it('antebraço e braço ficam nas distâncias de sempre', () => {
    for (const id of ['forearm', 'upperArm'] as const) {
      expect(rangeOf(id).start).toBeCloseTo(0.506, 3);
      expect(rangeOf(id).min).toBe(0.12);
    }
  });

  it.each(BODY_PART_ORDER)('%s: cabe na tela e a câmera não entra na pele', (id) => {
    const { limits, defaults } = BODY_PARTS[id];
    const biggest: LimbMeasurements = {
      lengthCm: limits.lengthCm.max,
      distalCm: limits.distalCm.max,
      peakCm: limits.peakCm.max,
      proximalCm: limits.proximalCm.max,
    };
    for (const m of [defaults, biggest]) {
      const { start, min } = rangeOf(id, m);
      const { positions } = buildBodyPart(id, m, { radialSegments: 48, lengthSegments: 40 });
      let halfLength = 0;
      let thickness = 0;
      for (let i = 0; i < positions.length; i += 3) {
        halfLength = Math.max(halfLength, Math.abs(positions[i] ?? 0));
        thickness = Math.max(thickness, Math.hypot(positions[i + 1] ?? 0, positions[i + 2] ?? 0));
      }
      expect(halfLength).toBeLessThan(start * TAN);
      expect(thickness).toBeLessThan(min - 0.01);
      expect(start).toBeLessThan(1.5); // o mais longe que a tela deixa afastar
    }
  });
});

describe('pieceCameraRange', () => {
  const tan = Math.tan(Math.PI / 9);

  it('numa tela larga, a altura da peça decide a distância', () => {
    const { start } = pieceCameraRange({ halfHeight: 0.9, radius: 0.5 }, tan, 1.6);
    expect((start - 0.5) * tan).toBeGreaterThan(0.9);
  });

  it('numa tela estreita, afasta até a largura caber', () => {
    const piece = { halfHeight: 0.2, radius: 0.5 };
    const { start } = pieceCameraRange(piece, tan, 0.5);
    expect(start * tan * 0.5).toBeGreaterThan(0.5);
    expect(start).toBeGreaterThan(pieceCameraRange(piece, tan, 1.6).start);
  });
});
