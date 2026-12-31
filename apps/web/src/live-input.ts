import type { LiveControl } from './live-control';

/**
 * Liga os gestos feitos sobre `layer` (a camada que cobre a tela durante a gravação) ao
 * `control`: um dedo, a caneta ou o mouse gira; a pinça e a roda do mouse aproximam. Toques nos
 * botões da camada ficam de fora. Devolve a função que desliga.
 */
export function attachLiveInput(layer: HTMLElement, control: LiveControl): () => void {
  /** Onde está cada dedo na tela. */
  const pointers = new Map<number, { x: number; y: number }>();

  /** Distância entre os dois primeiros dedos. */
  const spread = (): number => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onDown = (e: PointerEvent): void => {
    if (e.target instanceof Element && e.target.closest('button')) return;
    layer.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    control.press();
  };

  const onMove = (e: PointerEvent): void => {
    const pointer = pointers.get(e.pointerId);
    if (!pointer) return;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    const before = spread();
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (pointers.size === 1) {
      control.drag(dx / layer.clientHeight, dy / layer.clientHeight);
    } else {
      const after = spread();
      if (before > 0 && after > 0) control.zoomBy(after / before);
    }
  };

  const onUp = (e: PointerEvent): void => {
    if (pointers.delete(e.pointerId) && pointers.size === 0) control.release();
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault(); // Ctrl + roda (e a pinça do touchpad) daria zoom na página
    // Alguns mouses informam a rolagem em linhas, não em pixels.
    const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY;
    // A pinça do touchpad chega como Ctrl + roda, com valores bem menores.
    const isPinch = e.ctrlKey && Math.abs(pixels) < 50;
    control.zoomBy(Math.exp(-pixels * (isPinch ? 0.01 : 0.0015)));
  };

  layer.addEventListener('pointerdown', onDown);
  layer.addEventListener('pointermove', onMove);
  layer.addEventListener('pointerup', onUp);
  layer.addEventListener('pointercancel', onUp);
  layer.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    layer.removeEventListener('pointerdown', onDown);
    layer.removeEventListener('pointermove', onMove);
    layer.removeEventListener('pointerup', onUp);
    layer.removeEventListener('pointercancel', onUp);
    layer.removeEventListener('wheel', onWheel);
  };
}
