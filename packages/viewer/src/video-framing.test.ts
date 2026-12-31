import { describe, expect, it } from 'vitest';
import { videoFraming } from './video-framing';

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
