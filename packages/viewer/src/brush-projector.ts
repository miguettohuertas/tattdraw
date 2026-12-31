import {
  Box3,
  Color,
  DoubleSide,
  NoBlending,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type { WebGLRenderer } from 'three';
import type { PaintedPatch } from './paint-surface';
import type { SkinModel } from './skin-model';
import { renderPixels } from './texture-bake';

/** Um ponto do traço sobre a pele. */
export interface SkinPoint {
  position: Vector3;
  /** Direção "para fora" da pele. */
  normal: Vector3;
  /** Raio do pincel neste ponto, em metros. */
  radius: number;
  /** Verdadeiro quando há traço entre o ponto anterior e este. */
  joined: boolean;
}

/** Quantos pontos cabem num desenho só. Traços maiores são feitos em partes. */
const MAX_POINTS = 32;
/** Folga em volta do que o pincel alcança, em pixels: a aba e a borda suave. */
const PADDING_PX = 6;

/**
 * O pincel: descobre que pixels da textura ficam a menos de um raio do traço, medindo a distância
 * NA PELE, em 3D.
 *
 * Desenhamos a malha aberta sobre a textura (cada triângulo onde ele fica no mapa) e cada pixel
 * calcula a distância do seu ponto da pele até a linha do traço. Assim o traço:
 * - tem a mesma largura em qualquer lugar, por mais que o mapa estique;
 * - atravessa as costuras sem cortar: os dois lados se pintam, cada um no seu recorte;
 * - não vaza para o outro lado de um dedo, porque a pele precisa olhar para o mesmo lado.
 *
 * Só os recortes do mapa perto do traço são desenhados, e só o retângulo atingido.
 */
export class BrushProjector {
  private readonly material: ShaderMaterial;
  private target = new WebGLRenderTarget(256, 256, { depthBuffer: false });
  private readonly points = Array.from({ length: MAX_POINTS }, () => new Vector4());
  private readonly normals = Array.from({ length: MAX_POINTS }, () => new Vector4());

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly textureSize: number,
  ) {
    this.material = new ShaderMaterial({
      uniforms: {
        rectMin: { value: new Vector2() },
        rectSize: { value: new Vector2() },
        color: { value: new Vector3() },
        points: { value: this.points },
        normals: { value: this.normals },
        count: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform vec2 rectMin;
        uniform vec2 rectSize;
        varying vec3 vPosition;
        varying vec3 vNormal;
        void main() {
          vPosition = position;
          vNormal = normal;
          // O retângulo pedido enche a imagem. De cabeça para baixo, para a primeira linha lida
          // ser a de cima, como o canvas espera.
          vec2 at = ( uv - rectMin ) / rectSize * 2.0 - 1.0;
          gl_Position = vec4( at.x, -at.y, 0.0, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform vec4 points[ ${MAX_POINTS} ];  // xyz: posição; w: raio
        uniform vec4 normals[ ${MAX_POINTS} ]; // xyz: normal; w: 1 se ligado ao ponto anterior
        uniform int count;
        varying vec3 vPosition;
        varying vec3 vNormal;
        void main() {
          vec3 normal = normalize( vNormal );
          float nearest = 1e9;
          for ( int i = 0; i < ${MAX_POINTS}; i ++ ) {
            if ( i >= count ) break;
            vec4 b = points[ i ];
            vec4 a = b;
            vec3 facing = normals[ i ].xyz;
            if ( i > 0 && normals[ i ].w > 0.5 ) {
              a = points[ i - 1 ];
              facing += normals[ i - 1 ].xyz;
            }
            if ( dot( normal, facing ) <= 0.0 ) continue;
            vec3 along = b.xyz - a.xyz;
            float t = clamp( dot( vPosition - a.xyz, along ) / max( dot( along, along ), 1e-12 ), 0.0, 1.0 );
            nearest = min( nearest, distance( vPosition, a.xyz + along * t ) - mix( a.w, b.w, t ) );
          }
          // Quanto a pele anda de um pixel ao outro: dá a borda suave de um pixel.
          float pixel = max( length( dFdx( vPosition ) ), length( dFdy( vPosition ) ) );
          gl_FragColor = vec4( color, clamp( 0.5 - nearest / max( pixel, 1e-6 ), 0.0, 1.0 ) );
        }`,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide, // aberto no mapa, um triângulo pode ficar "de costas"
    });
  }

  /** Calcula os pedaços de traço, prontos para `PaintSurface.paint`. */
  project(skin: SkinModel, points: readonly SkinPoint[], color: string): PaintedPatch[] {
    // A cor vai para a textura com os mesmos bytes escolhidos na tela, sem conversão.
    const { r, g, b } = new Color().setStyle(color, 'srgb-linear');
    (this.material.uniforms.color!.value as Vector3).set(r, g, b);

    const patches: PaintedPatch[] = [];
    // Cada parte começa no último ponto da anterior, para o traço não ter falhas.
    for (let start = 0; start < points.length; start += MAX_POINTS - 1) {
      const batch = points.slice(start, start + MAX_POINTS);
      if (start > 0 && batch.length === 1) break;
      this.projectBatch(skin, batch, patches);
    }
    return patches;
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }

  private projectBatch(skin: SkinModel, points: readonly SkinPoint[], out: PaintedPatch[]): void {
    const { uniforms } = this.material;
    points.forEach(({ position, normal, radius, joined }, i) => {
      this.points[i]!.set(position.x, position.y, position.z, radius);
      this.normals[i]!.set(normal.x, normal.y, normal.z, joined && i > 0 ? 1 : 0);
    });
    uniforms.count!.value = points.length;

    for (const [island, rect] of this.touchedRects(skin, points)) {
      const { x, y, width, height } = rect;
      this.fitTarget(width, height);
      const size = this.textureSize;
      (uniforms.rectMin!.value as Vector2).set(x / size, 1 - (y + height) / size);
      (uniforms.rectSize!.value as Vector2).set(width / size, height / size);
      const pixels = renderPixels(
        this.renderer,
        this.target,
        skin.uvGeometry,
        this.material,
        width,
        height,
      );
      const image = document.createElement('canvas');
      image.width = width;
      image.height = height;
      image.getContext('2d')?.putImageData(new ImageData(pixels, width, height), 0, 0);
      out.push({ island, x, y, width, height, image });
    }
  }

  /** Que retângulos da textura o traço pode atingir, um por recorte do mapa. */
  private touchedRects(
    skin: SkinModel,
    points: readonly SkinPoint[],
  ): Map<number, { x: number; y: number; width: number; height: number }> {
    const box = new Box3();
    let radius = 0;
    for (const point of points) {
      box.expandByPoint(point.position);
      radius = Math.max(radius, point.radius);
    }
    box.expandByScalar(radius);

    const { geometry, islands } = skin;
    const index = geometry.getIndex();
    const uv = geometry.getAttribute('uv');
    const bounds = new Map<number, [number, number, number, number]>();
    geometry.boundsTree?.shapecast({
      intersectsBounds: (candidate) => candidate.intersectsBox(box),
      intersectsTriangle: (triangle, t) => {
        if (!index || !box.intersectsTriangle(triangle)) return false;
        for (let k = 0; k < 3; k++) {
          const i = index.getX(t * 3 + k);
          const island = islands[i] ?? 0;
          const [u, v] = [uv.getX(i), uv.getY(i)];
          const b = bounds.get(island);
          if (!b) bounds.set(island, [u, v, u, v]);
          else {
            b[0] = Math.min(b[0], u);
            b[1] = Math.min(b[1], v);
            b[2] = Math.max(b[2], u);
            b[3] = Math.max(b[3], v);
          }
        }
        return false; // continua procurando: queremos todos
      },
    });

    const size = this.textureSize;
    const clamp = (value: number): number => Math.min(size, Math.max(0, value));
    const rects = new Map<number, { x: number; y: number; width: number; height: number }>();
    for (const [island, [u0, v0, u1, v1]] of bounds) {
      const x = clamp(Math.floor(u0 * size) - PADDING_PX);
      const y = clamp(Math.floor((1 - v1) * size) - PADDING_PX);
      const width = clamp(Math.ceil(u1 * size) + PADDING_PX) - x;
      const height = clamp(Math.ceil((1 - v0) * size) + PADDING_PX) - y;
      if (width > 0 && height > 0) rects.set(island, { x, y, width, height });
    }
    return rects;
  }

  /** Aumenta a área de desenho quando preciso, em potências de 2 para não refazer a toda hora. */
  private fitTarget(width: number, height: number): void {
    if (width <= this.target.width && height <= this.target.height) return;
    const grow = (value: number, old: number): number =>
      Math.max(old, 2 ** Math.ceil(Math.log2(value)));
    const [w, h] = [grow(width, this.target.width), grow(height, this.target.height)];
    this.target.dispose();
    this.target = new WebGLRenderTarget(w, h, { depthBuffer: false });
  }
}
