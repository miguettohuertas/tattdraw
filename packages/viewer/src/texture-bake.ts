import { Color, Mesh, OrthographicCamera, Scene, WebGLRenderTarget } from 'three';
import type { BufferGeometry, Material, WebGLRenderer } from 'three';

const camera = new OrthographicCamera();

/**
 * Desenha uma malha numa área de `width` × `height` pixels de `target` e lê o resultado (RGBA, da
 * linha de baixo para a de cima, como a placa de vídeo entrega). O fundo é transparente.
 */
export function renderPixels(
  renderer: WebGLRenderer,
  target: WebGLRenderTarget,
  geometry: BufferGeometry,
  material: Material,
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false; // o material decide onde cada ponto cai
  const scene = new Scene();
  scene.add(mesh);

  const previousTarget = renderer.getRenderTarget();
  const previousColor = renderer.getClearColor(new Color());
  const previousAlpha = renderer.getClearAlpha();
  target.viewport.set(0, 0, width, height);
  target.scissor.set(0, 0, width, height);
  target.scissorTest = true;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);
  const pixels = new Uint8ClampedArray(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  renderer.setRenderTarget(previousTarget);
  renderer.setClearColor(previousColor, previousAlpha);
  return pixels;
}

/** Desenha uma malha numa imagem quadrada de lado `size`, pronta para virar uma camada. */
export function bakeToCanvas(
  renderer: WebGLRenderer,
  geometry: BufferGeometry,
  material: Material,
  size: number,
): HTMLCanvasElement {
  const target = new WebGLRenderTarget(size, size, { depthBuffer: false });
  const pixels = renderPixels(renderer, target, geometry, material, size, size);
  target.dispose();

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador não oferece canvas 2D');
  // A placa de vídeo entrega as linhas de baixo para cima; o canvas espera de cima para baixo.
  const imageData = ctx.createImageData(size, size);
  const rowBytes = size * 4;
  for (let row = 0; row < size; row++) {
    const from = row * rowBytes;
    imageData.data.set(pixels.subarray(from, from + rowBytes), (size - 1 - row) * rowBytes);
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}
