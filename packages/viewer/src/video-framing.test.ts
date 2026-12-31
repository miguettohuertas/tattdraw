import { describe, expect, it } from 'vitest';
import { uprightFraming, videoFraming } from './video-framing';

const halfTan = (deg: number): number => Math.tan((deg * Math.PI) / 360);

describe('videoFraming', () => {
  // Tela deitada, como num tablet: campo vertical de 40°, proporção 16:10.
  const fov = 40;
  const aspect = 1.6;
  const screenHalfWidth = halfTan(fov) * aspect;

  it('vídeo deitado com a mesma proporção da tela: mesmo enquadramento', () => {
    const framing = videoFraming(fov, aspect, 1600, 1000);
    expect(framing.roll).toBe(0);
    expect(framing.fovDeg).toBeCloseTo(fov);
  });

  it('vídeo quadrado: a largura é a da tela, sem girar a câmera', () => {
    const framing = videoFraming(fov, aspect, 1080, 1080);
    expect(framing.roll).toBe(0);
    // Num quadrado, a meia largura é igual à meia altura.
    expect(halfTan(framing.fovDeg)).toBeCloseTo(screenHalfWidth);
  });

  it('vídeo em pé: gira a câmera 90° e a altura mostra o que era a largura da tela', () => {
    const framing = videoFraming(fov, aspect, 1080, 1920);
    expect(framing.roll).toBeCloseTo(-Math.PI / 2);
    expect(halfTan(framing.fovDeg)).toBeCloseTo(screenHalfWidth);
  });

  it('vídeo deitado 16:9: a largura do vídeo é a da tela', () => {
    const framing = videoFraming(fov, aspect, 1920, 1080);
    expect(halfTan(framing.fovDeg) * (1920 / 1080)).toBeCloseTo(screenHalfWidth);
  });
});

describe('uprightFraming', () => {
  it('mostra a mesma altura da tela, sem girar a câmera', () => {
    expect(uprightFraming(40, 1.6, 0.1, 1080, 1920)).toEqual({
      fovDeg: expect.closeTo(40),
      roll: 0,
    });
  });

  it('num vídeo estreito, abre para a peça caber na largura', () => {
    const { fovDeg } = uprightFraming(40, 1.6, 0.3, 1080, 1920);
    expect(halfTan(fovDeg) * (1080 / 1920)).toBeCloseTo(0.3);
  });

  it('com a câmera perto, não mostra mais que a tela', () => {
    const { fovDeg } = uprightFraming(40, 1, 5, 1080, 1920);
    expect(halfTan(fovDeg) * (1080 / 1920)).toBeCloseTo(halfTan(40));
  });
});
