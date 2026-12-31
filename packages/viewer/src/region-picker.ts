import { Raycaster, Vector2 } from 'three';
import type { Camera, Mesh } from 'three';
import type { Region } from '@tattdraw/body';

/** Um toque que anda mais que isto, em pixels, é um arraste (gira a câmera), não uma escolha. */
const TAP_SLOP_PX = 8;

/**
 * Escolher uma parte tocando no corpo. O mouse por cima avisa a parte (`onHover`); um toque ou
 * clique sem arrastar a escolhe (`onPick`). Devolve uma função que desliga tudo.
 */
export function attachRegionPicker(options: {
  canvas: HTMLCanvasElement;
  camera: Camera;
  target: Mesh;
  enabled: () => boolean;
  /** Em que parte do corpo está um ponto da malha. */
  regionAt: (vertex: number) => Region | null;
  onHover: (region: Region | null) => void;
  onPick: (region: Region) => void;
}): () => void {
  const { canvas, camera, target, enabled, regionAt, onHover, onPick } = options;
  const raycaster = new Raycaster();
  raycaster.firstHitOnly = true;
  let down: { id: number; x: number; y: number } | null = null;
  let hovered: Region | null = null;

  const pick = (e: PointerEvent): Region | null => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(new Vector2(x, y), camera);
    const face = raycaster.intersectObject(target, false)[0]?.face;
    // Um canto pode cair bem em cima de um corte, sem parte; os outros dois decidem.
    return face ? (regionAt(face.a) ?? regionAt(face.b) ?? regionAt(face.c)) : null;
  };
  const hover = (region: Region | null): void => {
    if (region === hovered) return;
    hovered = region;
    onHover(region);
  };

  const onDown = (e: PointerEvent): void => {
    // Um segundo dedo é uma pinça: não escolhe nada.
    down = down || !enabled() ? null : { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent): void => {
    if (enabled() && e.pointerType !== 'touch' && e.buttons === 0) hover(pick(e));
  };
  const onUp = (e: PointerEvent): void => {
    const start = down;
    down = null;
    if (!start || start.id !== e.pointerId || !enabled()) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP_PX) return;
    const region = pick(e);
    if (region) onPick(region);
  };
  const onCancel = (): void => {
    down = null;
  };
  const onLeave = (): void => {
    if (enabled()) hover(null);
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('pointerleave', onLeave);
  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
    canvas.removeEventListener('pointerleave', onLeave);
  };
}
