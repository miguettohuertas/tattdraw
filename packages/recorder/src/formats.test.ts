import { describe, expect, it } from 'vitest';
import { frameCount, frameProgress, scaledSize, VIDEO_FORMATS, VIDEO_FPS } from './formats';

describe('frameCount', () => {
  it('30 quadros por segundo', () => {
    expect(VIDEO_FPS).toBe(30);
    expect(frameCount(10)).toBe(300);
    expect(frameCount(6)).toBe(180);
  });

  it('arredonda durações quebradas e nunca dá zero', () => {
    expect(frameCount(0.51, 30)).toBe(15);
    expect(frameCount(0, 30)).toBe(1);
  });
});

describe('frameProgress', () => {
  it('o último quadro fica antes do fim, para não repetir o primeiro na repetição', () => {
    const total = frameCount(10);
    expect(frameProgress(0, total)).toBe(0);
    expect(frameProgress(total - 1, total)).toBeLessThan(1);
    expect(frameProgress(total - 1, total)).toBeCloseTo(1 - 1 / total);
  });
});

describe('scaledSize', () => {
  it('reduz 1080 p para 720 p e 540 p', () => {
    expect(scaledSize(1080, 1920, 2 / 3)).toEqual({ width: 720, height: 1280 });
    expect(scaledSize(1920, 1080, 1 / 2)).toEqual({ width: 960, height: 540 });
  });

  it('sempre devolve lados pares (exigência dos codificadores)', () => {
    const { width, height } = scaledSize(1081, 1919, 0.37);
    expect(width % 2).toBe(0);
    expect(height % 2).toBe(0);
  });
});

describe('VIDEO_FORMATS', () => {
  it('todos os formatos têm lados pares e 1080 px no lado menor', () => {
    for (const { width, height } of Object.values(VIDEO_FORMATS)) {
      expect(width % 2).toBe(0);
      expect(height % 2).toBe(0);
      expect(Math.min(width, height)).toBe(1080);
    }
  });
});
