/**
 * O mapa de textura "aberto" de uma malha, com uma pequena aba em volta de cada recorte.
 *
 * Para gravar um traço ou um carimbo, desenhamos a malha aberta sobre a textura. A borda de um
 * recorte quase nunca cai certinho entre dois pixels, e os pixels da beirada ficariam sem tinta:
 * apareceria uma linha fina de pele na costura. A aba repete a borda alguns pixels para fora.
 */
export interface UvSkirt {
  /**
   * Os triângulos das abas e, DEPOIS, os da malha. A ordem importa: onde a aba de um recorte
   * passa por cima do vizinho, a malha dele é desenhada por último e vence.
   */
  indices: Uint32Array;
  /** De que ponto da malha cada ponto novo é cópia. Os primeiros são os próprios da malha. */
  sources: Uint32Array;
  /** u, v de cada ponto, já com as abas empurradas para fora. */
  uvs: Float32Array;
}

export function buildUvSkirt(
  uvs: ArrayLike<number>,
  indices: ArrayLike<number>,
  width: number,
): UvSkirt {
  const count = uvs.length / 2;
  // Aresta de borda: usada por um triângulo só. Guardamos também o terceiro ponto, que diz para
  // que lado fica o recorte.
  const edges = new Map<number, [number, number, number]>();
  for (let t = 0; t < indices.length; t += 3) {
    for (let i = 0; i < 3; i++) {
      const a = indices[t + i] as number;
      const b = indices[t + ((i + 1) % 3)] as number;
      const key = Math.min(a, b) * count + Math.max(a, b);
      if (edges.has(key)) edges.delete(key);
      else edges.set(key, [a, b, indices[t + ((i + 2) % 3)] as number]);
    }
  }

  const sources = Array.from({ length: count }, (_, i) => i);
  const outUvs = Array.from(uvs);
  const skirt: number[] = [];
  const at = (i: number): [number, number] => [uvs[i * 2] as number, uvs[i * 2 + 1] as number];
  for (const [a, b, inside] of edges.values()) {
    const [ax, ay] = at(a);
    const [bx, by] = at(b);
    const [ix, iy] = at(inside);
    const size = Math.hypot(bx - ax, by - ay);
    if (size === 0) continue;
    const [tx, ty] = [((bx - ax) / size) * width, ((by - ay) / size) * width];
    let [nx, ny] = [-ty, tx];
    if (nx * (ix - ax) + ny * (iy - ay) > 0) [nx, ny] = [-nx, -ny];
    const first = sources.length;
    // As pontas passam um pouco da aresta, para fechar os cantos entre uma aba e outra.
    sources.push(a, b);
    outUvs.push(ax + nx - tx, ay + ny - ty, bx + nx + tx, by + ny + ty);
    skirt.push(a, b, first, b, first + 1, first);
  }
  return {
    indices: Uint32Array.from([...skirt, ...Array.from(indices)]),
    sources: Uint32Array.from(sources),
    uvs: Float32Array.from(outUvs),
  };
}
