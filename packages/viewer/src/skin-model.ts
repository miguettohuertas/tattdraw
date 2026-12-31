import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import { BODY_PARTS, buildBodyPart, isPieceId, pieceOf } from '@tattdraw/body';
import type {
  BodyModel,
  BodyPartId,
  BodySex,
  LimbMeasurements,
  MeshData,
  PartId,
  PieceMesh,
} from '@tattdraw/body';
import { buildUvSkirt } from '@tattdraw/paint-engine';

/**
 * three-mesh-bvh: raycast rápido em malhas com muitos triângulos.
 *
 * Sem ajuda, um raio testa todos os ~107 mil triângulos do corpo, um por um. A pintura lança
 * dezenas de raios por quadro, então isso pesaria. Uma BVH ("hierarquia de caixas") agrupa os
 * triângulos em caixas dentro de caixas: o raio só desce nas caixas que atravessa e testa poucas
 * dezenas de triângulos.
 *
 * A biblioteca funciona "ensinando" o three.js: trocamos o raycast padrão de toda Mesh pelo
 * acelerado, que usa a BVH quando a geometria tem uma (e o método antigo quando não tem).
 */
let installed = false;
function installBvh(): void {
  if (installed) return;
  BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
  BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
  Mesh.prototype.raycast = acceleratedRaycast;
  installed = true;
}

/** Largura da aba em volta de cada recorte do mapa de textura (4 pixels em 2048). */
const SKIRT_WIDTH = 4 / 2048;

/** Uma parte do corpo pronta para a tela e para a pintura. */
export interface SkinModel {
  /** A pele, que recebe a pintura. Tem a BVH pronta. */
  geometry: BufferGeometry;
  /** A mesma pele com as abas do mapa de textura, para gravar traços e carimbos. */
  uvGeometry: BufferGeometry;
  /** Tampas dos cortes e olhos: aparecem, mas não recebem pintura. */
  extras: BufferGeometry | null;
  /** Em que recorte do mapa cada ponto da pele está. */
  islands: Uint8Array;
  /** A peça do corpo realista, ou `null` num membro simples. */
  piece: PieceMesh | null;
  dispose(): void;
}

function toGeometry({ positions, normals, indices }: Omit<MeshData, 'uvs'>): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  // Uma cópia: a BVH muda a ordem dos triângulos, e as listas da peça são compartilhadas.
  geometry.setIndex(new BufferAttribute(indices.slice(), 1));
  return geometry;
}

/** Copia os valores de cada ponto de origem, `size` números por ponto. */
function pick(values: ArrayLike<number>, sources: Uint32Array, size: number): Float32Array {
  const out = new Float32Array(sources.length * size);
  sources.forEach((source, i) => {
    for (let c = 0; c < size; c++) out[i * size + c] = values[source * size + c] as number;
  });
  return out;
}

export function createSkinModel(
  id: PartId,
  measurements: LimbMeasurements | null,
  bodies: BodyModel,
  sex: BodySex,
): SkinModel {
  installBvh();
  const piece = isPieceId(id) ? bodies.piece(id, sex) : null;
  const mesh: MeshData =
    piece ?? buildBodyPart(id as BodyPartId, measurements ?? BODY_PARTS[id as BodyPartId].defaults);

  const geometry = toGeometry(mesh);
  geometry.setAttribute('uv', new BufferAttribute(mesh.uvs, 2));
  geometry.computeBoundingSphere();
  geometry.computeBoundsTree();

  const skirt = buildUvSkirt(mesh.uvs, mesh.indices, SKIRT_WIDTH);
  const uvGeometry = new BufferGeometry();
  const attribute = (values: Float32Array, size: number) => new BufferAttribute(values, size);
  uvGeometry.setAttribute('position', attribute(pick(mesh.positions, skirt.sources, 3), 3));
  uvGeometry.setAttribute('normal', attribute(pick(mesh.normals, skirt.sources, 3), 3));
  uvGeometry.setAttribute('uv', attribute(skirt.uvs, 2));
  uvGeometry.setIndex(new BufferAttribute(skirt.indices, 1));

  const extras = piece ? toGeometry(piece.extras) : null;
  return {
    geometry,
    uvGeometry,
    extras,
    islands: piece?.islands ?? new Uint8Array(mesh.uvs.length / 2),
    piece,
    dispose() {
      geometry.disposeBoundsTree();
      geometry.dispose();
      uvGeometry.dispose();
      extras?.dispose();
    },
  };
}

/**
 * Malha para copiar o desenho da peça `from` para o mapa de textura da peça `to`: cada ponto que
 * as duas têm sabe onde está num mapa (`uv`) e no outro (`fromUv`). `null` se elas não se tocam.
 */
export function createTransferGeometry(from: PieceMesh, to: PieceMesh): BufferGeometry | null {
  const place = new Map<number, number>();
  from.corners.forEach((corner, i) => place.set(corner, i));
  const indices = [];
  for (let t = 0; t < to.indices.length; t += 3) {
    const triangle = to.indices.subarray(t, t + 3);
    if (triangle.every((i) => place.has(to.corners[i] as number))) indices.push(...triangle);
  }
  if (indices.length === 0) return null;

  const skirt = buildUvSkirt(to.uvs, indices, SKIRT_WIDTH);
  const fromUvs = new Float32Array(skirt.sources.length * 2);
  skirt.sources.forEach((source, i) => {
    const at = place.get(to.corners[source] as number);
    if (at !== undefined) fromUvs.set(from.uvs.subarray(at * 2, at * 2 + 2), i * 2);
  });
  const geometry = new BufferGeometry();
  // O three.js exige `position`; aqui ela não é usada, só o número de pontos importa.
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(fromUvs.length * 1.5), 3));
  geometry.setAttribute('uv', new BufferAttribute(skirt.uvs, 2));
  geometry.setAttribute('fromUv', new BufferAttribute(fromUvs, 2));
  geometry.setIndex(new BufferAttribute(skirt.indices, 1));
  return geometry;
}

/** O lado para onde a câmera olha ao abrir a parte, em radianos (0 = de frente). */
export function startAngle(id: PartId): number {
  return isPieceId(id) ? (pieceOf(id).view * Math.PI) / 180 : 0;
}
