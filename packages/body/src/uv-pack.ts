/** Um pedaço do mapa de textura, com o tamanho que ele tem na pele. */
export interface Rect {
  width: number;
  height: number;
}
export interface Placed {
  x: number;
  y: number;
}

/**
 * Arruma retângulos dentro de um quadrado de lado 1, todos na mesma escala, a maior que couber.
 * `gap` é o espaço livre em volta de cada um, já na medida do quadrado. Enche por prateleiras,
 * do mais alto ao mais baixo: simples, e bom o bastante para os poucos pedaços de uma peça.
 */
export function packRects(rects: readonly Rect[], gap: number): { scale: number; at: Placed[] } {
  const order = rects.map((_, i) => i).sort((a, b) => rects[b]!.height - rects[a]!.height);
  const tryScale = (scale: number): Placed[] | null => {
    const at: Placed[] = rects.map(() => ({ x: 0, y: 0 }));
    let x = gap;
    let y = gap;
    let shelf = 0;
    for (const i of order) {
      const width = rects[i]!.width * scale;
      const height = rects[i]!.height * scale;
      if (x + width + gap > 1) {
        x = gap;
        y += shelf + gap;
        shelf = 0;
      }
      if (x + width + gap > 1 || y + height + gap > 1) return null;
      at[i] = { x, y };
      x += width + gap;
      shelf = Math.max(shelf, height);
    }
    return at;
  };

  const longest = Math.max(...rects.flatMap((r) => [r.width, r.height]));
  let low = 0;
  let high = 1 / longest;
  let best: Placed[] | null = null;
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    const at = tryScale(middle);
    if (at) {
      best = at;
      low = middle;
    } else {
      high = middle;
    }
  }
  if (!best) throw new Error('Os pedaços da textura não couberam');
  return { scale: low, at: best };
}
