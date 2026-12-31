/** Uma malha de faces de quatro lados, com `stride` números por ponto. */
export interface QuadMesh {
  quads: ArrayLike<number>;
  quadUvs: ArrayLike<number>;
  positions: Float32Array;
  stride: number;
  uvs: Float32Array;
}

/**
 * Suaviza a malha uma vez, pelo método de Catmull-Clark: cada face vira quatro, e os pontos são
 * puxados para uma superfície lisa. O arquivo guarda a malha grossa, que é pequena, e o app a
 * refina ao abrir.
 *
 * O mapa de textura é só dividido, sem suavizar: assim as costuras ficam no mesmo lugar.
 * As faces novas de uma face ficam juntas: a face `f` vira `4f` até `4f + 3`.
 */
export function subdivide(mesh: QuadMesh): QuadMesh & { quads: Uint32Array; quadUvs: Uint32Array } {
  const { quads, quadUvs, positions, stride, uvs } = mesh;
  const faceCount = quads.length / 4;
  const vertexCount = positions.length / stride;
  const uvCount = uvs.length / 2;

  /** Numera as arestas de uma lista de faces. `ids[4f + i]` é a aresta entre os cantos i e i+1. */
  const numberEdges = (corners: ArrayLike<number>, count: number) => {
    const found = new Map<number, number>();
    const ids = new Uint32Array(corners.length);
    const ends: number[] = [];
    for (let k = 0; k < corners.length; k++) {
      const a = corners[k] as number;
      const b = corners[k % 4 === 3 ? k - 3 : k + 1] as number;
      const key = a < b ? a * count + b : b * count + a;
      let id = found.get(key);
      if (id === undefined) {
        id = found.size;
        found.set(key, id);
        ends.push(a, b);
      }
      ids[k] = id;
    }
    return { ids, ends, count: found.size };
  };

  const edges = numberEdges(quads, vertexCount);
  const uvEdges = numberEdges(quadUvs, uvCount);

  // Ordem dos pontos novos: os antigos, um por aresta, um por face.
  const out = new Float32Array((vertexCount + edges.count + faceCount) * stride);
  const edgeStart = vertexCount;
  const faceStart = vertexCount + edges.count;
  const edgeFaces = new Uint8Array(edges.count);
  for (const id of edges.ids) edgeFaces[id] = (edgeFaces[id] ?? 0) + 1;

  const valence = new Uint16Array(vertexCount);
  const border = new Uint8Array(vertexCount);
  const at = (i: number): number => positions[i] as number;
  for (let e = 0; e < edges.count; e++) {
    const a = edges.ends[e * 2] as number;
    const b = edges.ends[e * 2 + 1] as number;
    valence[a] = (valence[a] ?? 0) + 1;
    valence[b] = (valence[b] ?? 0) + 1;
    if (edgeFaces[e] === 1) border[a] = border[b] = 1;
  }

  // Somas de vizinhos: pontos de face (F) e pontas das arestas (R) em volta de cada ponto.
  const sumF = new Float32Array(positions.length);
  const sumR = new Float32Array(positions.length);
  const edgeF = new Float32Array(edges.count * stride);
  for (let f = 0; f < faceCount; f++) {
    for (let c = 0; c < stride; c++) {
      let center = 0;
      for (let i = 0; i < 4; i++) center += at((quads[f * 4 + i] as number) * stride + c) / 4;
      out[(faceStart + f) * stride + c] = center;
      for (let i = 0; i < 4; i++) {
        const v = (quads[f * 4 + i] as number) * stride + c;
        sumF[v] = (sumF[v] as number) + center;
        const e = (edges.ids[f * 4 + i] as number) * stride + c;
        edgeF[e] = (edgeF[e] as number) + center;
      }
    }
  }
  const borderSum = new Float32Array(positions.length);
  for (let e = 0; e < edges.count; e++) {
    const a = edges.ends[e * 2] as number;
    const b = edges.ends[e * 2 + 1] as number;
    for (let c = 0; c < stride; c++) {
      const pa = at(a * stride + c);
      const pb = at(b * stride + c);
      const mid = (pa + pb) / 2;
      out[(edgeStart + e) * stride + c] =
        edgeFaces[e] === 2 ? (mid * 2 + (edgeF[e * stride + c] as number)) / 4 : mid;
      sumR[a * stride + c] = (sumR[a * stride + c] as number) + mid;
      sumR[b * stride + c] = (sumR[b * stride + c] as number) + mid;
      if (edgeFaces[e] === 1) {
        borderSum[a * stride + c] = (borderSum[a * stride + c] as number) + mid;
        borderSum[b * stride + c] = (borderSum[b * stride + c] as number) + mid;
      }
    }
  }
  for (let v = 0; v < vertexCount; v++) {
    const n = valence[v] as number;
    for (let c = 0; c < stride; c++) {
      const i = v * stride + c;
      const p = at(i);
      if (n === 0) out[i] = p;
      else if (border[v]) out[i] = p / 2 + (borderSum[i] as number) / 4;
      else {
        out[i] = ((sumF[i] as number) / n + (2 * (sumR[i] as number)) / n + (n - 3) * p) / n;
      }
    }
  }

  const outUvs = new Float32Array((uvCount + uvEdges.count + faceCount) * 2);
  outUvs.set(uvs);
  for (let e = 0; e < uvEdges.count; e++) {
    for (let c = 0; c < 2; c++) {
      const a = uvs[(uvEdges.ends[e * 2] as number) * 2 + c] as number;
      const b = uvs[(uvEdges.ends[e * 2 + 1] as number) * 2 + c] as number;
      outUvs[(uvCount + e) * 2 + c] = (a + b) / 2;
    }
  }
  const uvFaceStart = uvCount + uvEdges.count;
  for (let f = 0; f < faceCount; f++) {
    for (let c = 0; c < 2; c++) {
      let center = 0;
      for (let i = 0; i < 4; i++) {
        center += (uvs[(quadUvs[f * 4 + i] as number) * 2 + c] as number) / 4;
      }
      outUvs[(uvFaceStart + f) * 2 + c] = center;
    }
  }

  const split = (corners: ArrayLike<number>, ids: Uint32Array, eStart: number, fStart: number) => {
    const next = new Uint32Array(corners.length * 4);
    for (let f = 0; f < faceCount; f++) {
      for (let i = 0; i < 4; i++) {
        next.set(
          [
            corners[f * 4 + i] as number,
            eStart + (ids[f * 4 + i] as number),
            fStart + f,
            eStart + (ids[f * 4 + ((i + 3) % 4)] as number),
          ],
          (f * 4 + i) * 4,
        );
      }
    }
    return next;
  };
  return {
    quads: split(quads, edges.ids, edgeStart, faceStart),
    quadUvs: split(quadUvs, uvEdges.ids, uvCount, uvFaceStart),
    positions: out,
    stride,
    uvs: outUvs,
  };
}
