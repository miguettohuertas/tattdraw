import { Raycaster, Vector2, Vector3 } from 'three';
import type { Camera, Intersection, Mesh } from 'three';
import { brushRadius, interpolateStroke } from '@tattdraw/paint-engine';
import type { StrokePoint } from '@tattdraw/paint-engine';
import type { SkinPoint } from './brush-projector';
import type { BrushTool, PaintSurface } from './paint-surface';
import { capturePointer } from './pointer-capture';

export interface Brush {
  /** Pincel pinta com `color`; borracha deixa a camada transparente por onde passa. */
  tool: BrushTool;
  /** Raio com pressão máxima, em metros de pele (0.0025 = 2,5 mm). */
  radius: number;
  color: string;
}

export interface PaintInputOptions {
  canvas: HTMLCanvasElement;
  camera: Camera;
  target: Mesh;
  /**
   * Em qual superfície pintar. É uma função porque a superfície muda quando o tatuador troca de
   * parte do corpo (cada parte guarda o seu desenho).
   */
  getSurface: () => PaintSurface;
  /** Pinta estes pontos do traço na superfície. */
  paint: (surface: PaintSurface, points: SkinPoint[]) => void;
  /**
   * O pincel atual. É lido a cada carimbo, então quem chamou pode alterar o objeto a qualquer
   * momento (trocar cor, tamanho ou ferramenta) e o próximo carimbo já usa o valor novo.
   */
  brush: Brush;
  /** Quando devolve `false`, a caneta não pinta (por exemplo, enquanto se posiciona um carimbo). */
  enabled?: () => boolean;
}

/**
 * Distância, em pixels de tela, entre dois pontos testados ao longo do traço.
 * Interpolamos na tela e lançamos um raio em cada ponto, para o traço seguir a curvatura do corpo.
 * Entre dois pontos vizinhos, o pincel liga em linha reta.
 */
const SCREEN_SPACING_PX = 3;

/**
 * Se dois pontos vizinhos na tela caem longe um do outro na pele, a caneta pulou de um lugar para
 * outro (do braço para a barriga atrás dele), e o traço não deve atravessar o vão. O limite é uma
 * parte da distância até a câmera, porque de longe cada pixel vale mais pele.
 */
const MAX_JUMP = 0.04;

/**
 * Liga a caneta (e o mouse) à pintura.
 *
 * Regras de quem faz o quê:
 * - Caneta ou botão esquerdo do mouse começando **sobre o modelo** → pinta.
 * - Começando fora do modelo, com o dedo, ou com outro botão do mouse → gira/aproxima a câmera.
 *   Assim o dedo (ou a palma apoiada na tela) nunca risca o desenho por acidente.
 *
 * IMPORTANTE: precisa ser chamada ANTES de criar o OrbitControls. Os dois escutam o mesmo
 * `pointerdown` no canvas; quando o traço começa no modelo, este listener roda primeiro e para o
 * evento (`stopImmediatePropagation`), então a câmera não se mexe.
 *
 * Devolve uma função que desliga tudo.
 */
export function attachPaintInput(options: PaintInputOptions): () => void {
  const { canvas, camera, target, getSurface, brush } = options;
  const raycaster = new Raycaster();
  // Só precisamos do primeiro ponto atingido; com a BVH (skin-model.ts), isso é bem mais rápido.
  raycaster.firstHitOnly = true;
  const ndc = new Vector2();

  let activePointer: number | null = null;
  let last: StrokePoint | null = null;
  /** Último ponto do traço que caiu na pele; `null` logo depois de sair do modelo. */
  let lastOnSkin: SkinPoint | null = null;
  /** A superfície em que o traço atual começou: ele termina nela, aconteça o que acontecer. */
  let surface: PaintSurface | null = null;

  const hitAt = (clientX: number, clientY: number): Intersection | undefined => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(target, false)[0];
  };

  const toPoint = (e: PointerEvent): StrokePoint => ({
    x: e.clientX,
    y: e.clientY,
    // Mouse com botão apertado manda 0,5; a caneta manda a pressão real (0 a 1).
    pressure: e.pressure,
  });

  const toSkin = (point: StrokePoint, hit: Intersection): SkinPoint => {
    const jump = lastOnSkin ? lastOnSkin.position.distanceTo(hit.point) : Infinity;
    return {
      position: hit.point.clone(),
      normal: (hit.normal ?? hit.face?.normal ?? new Vector3(0, 0, 1)).clone(),
      radius: brushRadius(brush.radius, point.pressure),
      joined: jump < hit.distance * MAX_JUMP,
    };
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (activePointer !== null) return;
    if (options.enabled && !options.enabled()) return;
    if (e.pointerType === 'touch') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const hit = hitAt(e.clientX, e.clientY);
    if (!hit) return; // fora do modelo: deixa a câmera girar

    e.stopImmediatePropagation();
    e.preventDefault();
    capturePointer(canvas, e.pointerId);
    activePointer = e.pointerId;
    last = toPoint(e);
    // Tudo que for pintado até a caneta levantar conta como UMA ação para o desfazer.
    surface = getSurface();
    surface.beginStroke();
    lastOnSkin = null;
    lastOnSkin = toSkin(last, hit);
    options.paint(surface, [lastOnSkin]);
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== activePointer || !last) return;

    // A caneta pode gerar mais de 200 pontos por segundo, mas o navegador entrega um evento por
    // quadro. getCoalescedEvents devolve os pontos intermediários, para o traço não ficar facetado.
    const coalesced = e.getCoalescedEvents?.() ?? [];
    const events = coalesced.length > 0 ? coalesced : [e];

    // Começa no último ponto já pintado, para o traço não ter falha entre um evento e outro.
    const points: SkinPoint[] = lastOnSkin ? [lastOnSkin] : [];
    for (const ev of events) {
      const next = toPoint(ev);
      for (const point of interpolateStroke(last, next, SCREEN_SPACING_PX)) {
        const hit = hitAt(point.x, point.y);
        lastOnSkin = hit ? toSkin(point, hit) : null;
        if (lastOnSkin) points.push(lastOnSkin);
      }
      last = next;
    }
    if (surface && points.length > 0) options.paint(surface, points);
  };

  const onPointerEnd = (e: PointerEvent): void => {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    last = null;
    lastOnSkin = null;
    surface?.endStroke();
    surface = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);

  return () => {
    surface?.endStroke();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerEnd);
    canvas.removeEventListener('pointercancel', onPointerEnd);
  };
}
