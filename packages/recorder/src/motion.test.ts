import { describe, expect, it } from 'vitest';
import { frameCount, frameProgress } from './formats';
import { motionAngle, SWING_DEGREES } from './motion';

const deg = (radians: number): number => (radians * 180) / Math.PI;

describe('motionAngle', () => {
  it('volta inteira: começa no enquadramento da tela e chega a 360° no fim', () => {
    expect(motionAngle('turn', 0)).toBe(0);
    expect(deg(motionAngle('turn', 0.25))).toBeCloseTo(90);
    expect(deg(motionAngle('turn', 1))).toBeCloseTo(360);
  });

  it('volta inteira: velocidade constante (cada quadro gira o mesmo tanto)', () => {
    const total = frameCount(10);
    const steps = Array.from({ length: total - 1 }, (_, i) => {
      const a = motionAngle('turn', frameProgress(i, total));
      const b = motionAngle('turn', frameProgress(i + 1, total));
      return b - a;
    });
    for (const step of steps) expect(step).toBeCloseTo(steps[0] as number, 10);
  });

  it('vai e volta: vai até +45°, passa pelo início, vai até −45° e volta', () => {
    expect(motionAngle('swing', 0)).toBe(0);
    expect(deg(motionAngle('swing', 0.25))).toBeCloseTo(SWING_DEGREES);
    expect(deg(motionAngle('swing', 0.5))).toBeCloseTo(0);
    expect(deg(motionAngle('swing', 0.75))).toBeCloseTo(-SWING_DEGREES);
    expect(deg(motionAngle('swing', 1))).toBeCloseTo(0);
  });

  it('vai e volta: nunca passa de 45° para nenhum lado', () => {
    for (let p = 0; p <= 1; p += 0.01) {
      expect(Math.abs(deg(motionAngle('swing', p)))).toBeLessThanOrEqual(SWING_DEGREES + 1e-9);
    }
  });

  it('os dois movimentos emendam na repetição: o fim é igual ao começo', () => {
    for (const motion of ['turn', 'swing'] as const) {
      const start = motionAngle(motion, 0);
      const end = motionAngle(motion, 1);
      // Mesma posição do membro: a diferença é um número inteiro de voltas.
      const turns = (end - start) / (2 * Math.PI);
      expect(turns).toBeCloseTo(Math.round(turns), 10);
    }
  });
});
