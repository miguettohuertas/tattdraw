import { CanvasTexture, DoubleSide, NoBlending, NoColorSpace, ShaderMaterial } from 'three';
import type { WebGLRenderer } from 'three';
import type { PieceMesh } from '@tattdraw/body';
import { createTransferGeometry } from './skin-model';
import { bakeToCanvas } from './texture-bake';

/**
 * Copia o desenho de uma peça para o mapa de textura de outra. As duas mostram a mesma pele em
 * lugares diferentes da textura: desenhamos os triângulos em comum onde ficam no mapa de `to`, e
 * cada pixel busca a cor onde ela está no mapa de `from`. `null` se elas não se tocam.
 */
export function transferDrawing(
  renderer: WebGLRenderer,
  drawing: HTMLCanvasElement,
  from: PieceMesh,
  to: PieceMesh,
  size: number,
): HTMLCanvasElement | null {
  const geometry = createTransferGeometry(from, to);
  if (!geometry) return null;
  // Os bytes vão como estão, sem conversão de cor. Com o alfa já multiplicado, a borda dos
  // traços não puxa a cor (preta) dos pixels transparentes ao lado.
  const texture = new CanvasTexture(drawing);
  texture.colorSpace = NoColorSpace;
  texture.premultiplyAlpha = true;
  texture.anisotropy = 4;
  const material = new ShaderMaterial({
    uniforms: { map: { value: texture } },
    vertexShader: /* glsl */ `
      attribute vec2 fromUv;
      varying vec2 vFromUv;
      void main() {
        vFromUv = fromUv;
        gl_Position = vec4( uv * 2.0 - 1.0, 0.0, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vFromUv;
      void main() {
        vec4 color = texture2D( map, vFromUv );
        gl_FragColor = vec4( color.rgb / max( color.a, 1e-4 ), color.a );
      }`,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  const canvas = bakeToCanvas(renderer, geometry, material, size);
  geometry.dispose();
  material.dispose();
  texture.dispose();
  return canvas;
}
