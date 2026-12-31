import type { BodyData, BodySex, Vec3 } from './body-data';
import type { MeshData } from './mesh-data';
import { pieceOf, PIECES } from './pieces';
import type { PieceId, Region } from './pieces';
import { subdivide } from './subdivide';
import { packRects } from './uv-pack';

/** Uma peça pronta para desenhar, em pé e centrada na origem, em metros. */
export interface PieceMesh extends MeshData {
  /**
   * Número de cada ponto no corpo inteiro. Duas peças que têm um ponto com o mesmo número mostram
   * ali o mesmo lugar da pele: é assim que o desenho de uma aparece na outra.
   */
  corners: Uint32Array;
  /** Em que pedaço do mapa de textura cada ponto está. */
  islands: Uint8Array;
  /** Tampas dos cortes, olhos e fundo da boca: aparecem, mas não recebem pintura. */
  extras: Omit<MeshData, 'uvs'>;
  /** Meia altura e maior distância até o eixo vertical, em metros, para enquadrar a câmera. */
  halfHeight: number;
  radius: number;
}

/** Um corte: tudo o que está além do plano, e ligado à junta `seed`, vira o pedaço `region`. */
interface Cut {
  region: Region;
  seed: Vec3;
  point: Vec3;
  normal: Vec3;
  /**
   * Só corta até esta distância da reta que passa por `seed`, na direção `along`. Sem isso, o
   * plano do ombro também pegaria a lateral do tronco e, por ela, as pernas.
   */
  reach?: { along: Vec3; distance: number };
}

interface PieceTopology {
  /** Pontos da peça, como números de canto (veja `corners`). */
  corners: Uint32Array;
  indices: Uint32Array;
  uvs: Float32Array;
  islands: Uint8Array;
  /** Voltas de pontos abertas pelos cortes, para tampar. */
  loops: number[][];
  hasHead: boolean;
}

/** Espaço livre em volta de cada pedaço do mapa de textura (cerca de 8 pixels em 2048). */
const UV_GAP = 0.004;
/** Cada ponto tem a posição masculina e a feminina. */
const STRIDE = 6;

const add = (a: Vec3, b: Vec3, scale = 1): Vec3 => [
  a[0] + b[0] * scale,
  a[1] + b[1] * scale,
  a[2] + b[2] * scale,
];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const size = Math.hypot(...a) || 1;
  return [a[0] / size, a[1] / size, a[2] / size];
};

/**
 * O corpo inteiro, já suavizado e cortado em pedaços, de onde saem as peças.
 *
 * Os cortes são calculados numa forma média entre o masculino e o feminino. Cada ponto novo fica
 * na mesma proporção da aresta nos dois corpos, então o mapa de textura das peças é o mesmo:
 * trocar de corpo mantém o desenho.
 */
export class BodyModel {
  private readonly positions: number[];
  private readonly uvs: number[];
  /** Três números de ponto por triângulo, e três de ponto do mapa de textura. */
  private triangles: number[] = [];
  private triangleUvs: number[] = [];
  private regions: Region[] = [];
  /** Triângulos dos olhos e do fundo da boca. */
  private readonly innerTriangles: number[] = [];

  /** Canto = ponto + ponto do mapa. Um ponto numa costura tem mais de um canto. */
  private readonly cornerPoints: number[] = [];
  private readonly cornerUvs: number[] = [];
  private readonly triangleCorners: Uint32Array;
  private readonly cornerRegions: (Region | null)[] = [];

  private readonly topologies = new Map<PieceId, PieceTopology>();
  private readonly normals = new Map<BodySex, Float32Array>();
  private readonly joints: BodyData['joints'];

  constructor(data: BodyData) {
    this.joints = data.joints;
    const mesh = subdivide({ ...data, stride: STRIDE });
    this.positions = Array.from(mesh.positions);
    this.uvs = Array.from(mesh.uvs);

    const skinCorners = data.skinQuads * 4 * 4;
    for (let q = 0; q < mesh.quads.length; q += 4) {
      const [a, b, c, d] = mesh.quads.subarray(q, q + 4) as unknown as [
        number,
        number,
        number,
        number,
      ];
      if (q >= skinCorners) {
        this.innerTriangles.push(a, b, c, a, c, d);
        continue;
      }
      const [ta, tb, tc, td] = mesh.quadUvs.subarray(q, q + 4) as unknown as [
        number,
        number,
        number,
        number,
      ];
      this.triangles.push(a, b, c, a, c, d);
      this.triangleUvs.push(ta, tb, tc, ta, tc, td);
      this.regions.push('torso', 'torso');
    }
    for (const cut of this.cuts()) this.cut(cut);
    this.triangleCorners = this.numberCorners();
  }

  /** Gera uma peça no corpo masculino ou no feminino. */
  piece(id: PieceId, sex: BodySex): PieceMesh {
    const topology = this.topologyOf(id);
    const offset = sex === 'male' ? 0 : 3;
    const allNormals = this.normalsOf(sex);
    const place = this.placement(id, sex);
    const count = topology.corners.length;

    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      const point = this.cornerPoints[topology.corners[i] as number] as number;
      const p = place(this.pointAt(point, offset));
      positions.set(p, i * 3);
      normals.set(place(allNormals.subarray(point * 3, point * 3 + 3) as unknown as Vec3), i * 3);
      for (let c = 0; c < 3; c++) {
        low[c] = Math.min(low[c] as number, p[c] as number);
        high[c] = Math.max(high[c] as number, p[c] as number);
      }
    }
    const center = low.map((value, c) => (value + (high[c] as number)) / 2) as unknown as Vec3;
    let radius = 0;
    for (let i = 0; i < positions.length; i++) {
      positions[i] = (positions[i] as number) - (center[i % 3] as number);
    }
    for (let i = 0; i < positions.length; i += 3) {
      radius = Math.max(radius, Math.hypot(positions[i] as number, positions[i + 2] as number));
    }

    return {
      positions,
      normals,
      uvs: topology.uvs,
      indices: topology.indices,
      corners: topology.corners,
      islands: topology.islands,
      extras: this.extrasOf(topology, offset, (p) => add(place(p), center, -1)),
      halfHeight: ((high[1] as number) - (low[1] as number)) / 2,
      radius,
    };
  }

  /** A que pedaço do corpo um canto pertence; `null` bem em cima de um corte. */
  regionOf(corner: number): Region | null {
    return this.cornerRegions[corner] ?? null;
  }

  // --- Cortes --------------------------------------------------------------------------------

  private joint(name: string, sex?: BodySex): Vec3 {
    const read = (from: BodySex): Vec3 => {
      const joint = this.joints[from][name];
      if (!joint) throw new Error(`Junta ${name} não existe`);
      return joint;
    };
    if (sex) return read(sex);
    const sum = add(read('male'), read('female'));
    return [sum[0] / 2, sum[1] / 2, sum[2] / 2];
  }

  private cuts(): Cut[] {
    const cuts: Cut[] = [];
    for (const side of ['l', 'r'] as const) {
      const out = side === 'l' ? 1 : -1;
      const joint = (name: string): Vec3 => this.joint(`${side}-${name}`);
      const shoulder = joint('shoulder');
      const elbow = joint('elbow');
      const wrist = joint('hand');
      const hip = joint('upper-leg');
      const knee = joint('knee');
      const ankle = joint('ankle');
      const upperArm = unit(add(elbow, shoulder, -1));
      const forearm = unit(add(wrist, elbow, -1));
      const calf = unit(add(ankle, knee, -1));

      cuts.push(
        // Ombro: quase em pé, do alto do ombro até a axila, para o deltoide ficar no braço.
        {
          region: `upper-arm-${side}`,
          seed: elbow,
          point: add(shoulder, [out, 0, 0], -0.025),
          // Inclinado: por baixo, o corte sai na axila; por cima, leva o ombro inteiro.
          normal: unit([out, 0.2, 0]),
          reach: { along: upperArm, distance: 0.12 },
        },
        {
          region: `forearm-${side}`,
          seed: wrist,
          point: elbow,
          normal: unit(add(upperArm, forearm)),
        },
        {
          region: `hand-${side}`,
          seed: add(wrist, forearm, 0.05),
          point: add(wrist, forearm, -0.015),
          normal: forearm,
        },
        // Virilha: sobe da virilha até o lado do quadril.
        {
          region: `thigh-${side}`,
          seed: knee,
          point: [0, this.crotch() - 0.012, hip[2]],
          normal: unit([out * 0.55, -0.83, 0]),
        },
        { region: `calf-${side}`, seed: ankle, point: knee, normal: calf },
        {
          region: `foot-${side}`,
          seed: add(ankle, calf, 0.03),
          point: add(ankle, calf, -0.045),
          normal: calf,
        },
      );
    }
    const neck = this.joint('neck');
    const head = this.joint('head');
    cuts.push(
      // O pescoço desce mais na frente (até a clavícula) do que atrás.
      {
        region: 'neck',
        seed: add(head, [0, 0.2, 0]),
        point: add(neck, [0, -0.005, 0]),
        normal: unit([0, 1, 0.45]),
      },
      // A cabeça começa embaixo do queixo e sobe até a nuca.
      {
        region: 'head',
        seed: add(head, [0, 0.2, 0]),
        point: add(head, [0, -0.045, 0]),
        normal: unit([0, 1, 0.3]),
      },
    );
    return cuts;
  }

  private neutral(point: number): Vec3 {
    const at = (c: number): number =>
      ((this.positions[point * STRIDE + c] as number) +
        (this.positions[point * STRIDE + c + 3] as number)) /
      2;
    return [at(0), at(1), at(2)];
  }

  private pointAt(point: number, offset: number): Vec3 {
    const i = point * STRIDE + offset;
    return this.positions.slice(i, i + 3) as unknown as Vec3;
  }

  /** Altura da virilha: o ponto mais baixo da pele bem no meio do corpo. */
  private crotch(): number {
    let lowest = Infinity;
    for (let i = 0; i < this.triangles.length; i++) {
      const [x, y] = this.neutral(this.triangles[i] as number);
      if (Math.abs(x) < 0.004) lowest = Math.min(lowest, y);
    }
    return lowest;
  }

  /**
   * Separa um pedaço. Só os triângulos que o plano atravessa, na borda do pedaço, são divididos;
   * o plano passa por outros lugares do corpo (o do ombro, pelo quadril) e ali nada muda.
   */
  private cut({ region, seed, point, normal, reach }: Cut): void {
    const pointCount = this.positions.length / STRIDE;
    const side = new Float32Array(pointCount);
    for (let v = 0; v < pointCount; v++) {
      const p = this.neutral(v);
      side[v] = dot(add(p, point, -1), normal);
      if (!reach) continue;
      const from = add(p, seed, -1);
      const away = Math.hypot(...add(from, reach.along, -dot(from, reach.along)));
      side[v] = Math.min(side[v] as number, reach.distance - away);
    }

    // Pontos além do plano, agrupados pelos triângulos que os ligam.
    const groups = new UnionFind(pointCount);
    for (let t = 0; t < this.triangles.length; t += 3) {
      for (let i = 0; i < 3; i++) {
        const a = this.triangles[t + i] as number;
        const b = this.triangles[t + ((i + 1) % 3)] as number;
        if ((side[a] as number) > 0 && (side[b] as number) > 0) groups.join(a, b);
      }
    }
    let nearest = -1;
    let best = Infinity;
    for (const v of this.triangles) {
      if ((side[v] as number) <= 0) continue;
      const distance = Math.hypot(...add(this.neutral(v), seed, -1));
      if (distance < best) {
        best = distance;
        nearest = v;
      }
    }
    if (nearest < 0) throw new Error(`O corte de ${region} não encontrou pele`);
    const chosen = groups.find(nearest);
    const inside = (v: number): boolean => (side[v] as number) > 0 && groups.find(v) === chosen;

    // Ponto novo numa aresta cortada; os dois triângulos vizinhos usam o mesmo.
    const newPoints = new Map<number, number>();
    const newUvs = new Map<number, number>();
    const between = (
      list: number[],
      stride: number,
      made: Map<number, number>,
      a: number,
      b: number,
      t: number,
    ): number => {
      const key = Math.min(a, b) * 2 ** 26 + Math.max(a, b);
      let id = made.get(key);
      if (id === undefined) {
        id = list.length / stride;
        for (let c = 0; c < stride; c++) {
          const from = list[a * stride + c] as number;
          list.push(from + ((list[b * stride + c] as number) - from) * t);
        }
        made.set(key, id);
      }
      return id;
    };

    const triangles: number[] = [];
    const triangleUvs: number[] = [];
    const regions: Region[] = [];
    const emit = (points: number[], uvs: number[], as: Region): void => {
      for (let i = 1; i < points.length - 1; i++) {
        triangles.push(points[0] as number, points[i] as number, points[i + 1] as number);
        triangleUvs.push(uvs[0] as number, uvs[i] as number, uvs[i + 1] as number);
        regions.push(as);
      }
    };
    for (let t = 0; t < this.triangles.length; t += 3) {
      const points = this.triangles.slice(t, t + 3);
      const uvs = this.triangleUvs.slice(t, t + 3);
      const old = this.regions[t / 3] as Region;
      const count = points.filter(inside).length;
      if (count === 0 || count === 3) {
        emit(points, uvs, count === 3 ? region : old);
        continue;
      }
      const parts = { in: [[], []], out: [[], []] } as Record<'in' | 'out', [number[], number[]]>;
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3;
        const [a, b] = [points[i] as number, points[j] as number];
        const [ua, ub] = [uvs[i] as number, uvs[j] as number];
        const here = parts[inside(a) ? 'in' : 'out'];
        here[0].push(a);
        here[1].push(ua);
        if (inside(a) === inside(b)) continue;
        const [sa, sb] = [side[a] as number, side[b] as number];
        const at = sa / (sa - sb);
        const p = between(this.positions, STRIDE, newPoints, a, b, at);
        const u = between(this.uvs, 2, newUvs, ua, ub, at);
        for (const part of [parts.in, parts.out]) {
          part[0].push(p);
          part[1].push(u);
        }
      }
      emit(...parts.in, region);
      emit(...parts.out, old);
    }
    this.triangles = triangles;
    this.triangleUvs = triangleUvs;
    this.regions = regions;
  }

  private numberCorners(): Uint32Array {
    const found = new Map<number, number>();
    const corners = new Uint32Array(this.triangles.length);
    for (let i = 0; i < corners.length; i++) {
      const point = this.triangles[i] as number;
      const uv = this.triangleUvs[i] as number;
      const region = this.regions[Math.floor(i / 3)] as Region;
      const key = point * 2 ** 26 + uv;
      let id = found.get(key);
      if (id === undefined) {
        id = this.cornerPoints.length;
        found.set(key, id);
        this.cornerPoints.push(point);
        this.cornerUvs.push(uv);
        this.cornerRegions.push(region);
      } else if (this.cornerRegions[id] !== region) {
        this.cornerRegions[id] = null;
      }
      corners[i] = id;
    }
    return corners;
  }

  // --- Peças ---------------------------------------------------------------------------------

  private topologyOf(id: PieceId): PieceTopology {
    let topology = this.topologies.get(id);
    if (!topology) {
      topology = this.buildTopology(id);
      this.topologies.set(id, topology);
    }
    return topology;
  }

  private buildTopology(id: PieceId): PieceTopology {
    const wanted = new Set<Region>(pieceOf(id).regions);
    const local = new Map<number, number>();
    const corners: number[] = [];
    const indices: number[] = [];
    const edges = new Map<number, [number, number]>();
    const edgeKey = (a: number, b: number): number => Math.min(a, b) * 2 ** 26 + Math.max(a, b);
    /** Guarda só as arestas usadas uma vez: são as da borda. */
    const toggleEdges = (triangle: number[], known = false): void => {
      for (let i = 0; i < 3; i++) {
        const a = triangle[i] as number;
        const b = triangle[(i + 1) % 3] as number;
        const key = edgeKey(a, b);
        if (edges.has(key)) edges.delete(key);
        else if (!known) edges.set(key, [a, b]);
      }
    };
    for (let t = 0; t < this.regions.length; t++) {
      if (!wanted.has(this.regions[t] as Region)) continue;
      for (let i = 0; i < 3; i++) {
        const corner = this.triangleCorners[t * 3 + i] as number;
        let index = local.get(corner);
        if (index === undefined) {
          index = corners.length;
          local.set(corner, index);
          corners.push(corner);
        }
        indices.push(index);
      }
      toggleEdges(this.triangles.slice(t * 3, t * 3 + 3));
    }
    // As bordas dos olhos e da boca encostam no fundo delas: não são cortes.
    for (let i = 0; i < this.innerTriangles.length; i += 3) {
      toggleEdges(this.innerTriangles.slice(i, i + 3), true);
    }

    const next = new Map([...edges.values()].map(([a, b]) => [a, b]));
    const loops: number[][] = [];
    while (next.size > 0) {
      const loop: number[] = [];
      let at = next.keys().next().value as number | undefined;
      while (at !== undefined && next.has(at)) {
        loop.push(at);
        const to = next.get(at);
        next.delete(at);
        at = to;
      }
      if (loop.length > 2) loops.push(loop);
    }

    const { uvs, islands } = this.layoutUvs(id, corners, indices);
    return {
      corners: Uint32Array.from(corners),
      indices: Uint32Array.from(indices),
      uvs,
      islands,
      loops,
      hasHead: wanted.has('head'),
    };
  }

  /**
   * O mapa de textura de uma peça. O corpo inteiro usa o mapa original. Uma peça separada usa os
   * mesmos recortes, ampliados para ocupar a textura toda: é o que dá traço fino de perto.
   */
  private layoutUvs(
    id: PieceId,
    corners: number[],
    indices: number[],
  ): { uvs: Float32Array; islands: Uint8Array } {
    const groups = new UnionFind(corners.length);
    for (let t = 0; t < indices.length; t += 3) {
      groups.join(indices[t] as number, indices[t + 1] as number);
      groups.join(indices[t] as number, indices[t + 2] as number);
    }
    const numbers = new Map<number, number>();
    const islands = Uint8Array.from(corners, (_, i) => {
      const root = groups.find(i);
      if (!numbers.has(root)) numbers.set(root, numbers.size);
      return numbers.get(root) as number;
    });
    if (numbers.size > 255) throw new Error(`Pedaços demais no mapa de ${id}`);

    const uvs = new Float32Array(corners.length * 2);
    corners.forEach((corner, i) => {
      const uv = this.cornerUvs[corner] as number;
      uvs[i * 2] = this.uvs[uv * 2] as number;
      uvs[i * 2 + 1] = this.uvs[uv * 2 + 1] as number;
    });
    if (id === 'body') return { uvs, islands };

    // Quanto cada pedaço mede na pele, comparado com o mapa: todos ficam na mesma escala.
    const skinArea = new Float64Array(numbers.size);
    const mapArea = new Float64Array(numbers.size);
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = indices.slice(t, t + 3) as [number, number, number];
      const island = islands[a] as number;
      const [pa, pb, pc] = [a, b, c].map((i) =>
        this.neutral(this.cornerPoints[corners[i] as number] as number),
      ) as [Vec3, Vec3, Vec3];
      const [ux, uy, uz] = add(pb, pa, -1);
      const [vx, vy, vz] = add(pc, pa, -1);
      skinArea[island]! += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      const at = (i: number, k: number): number => uvs[i * 2 + k] as number;
      mapArea[island]! += Math.abs(
        (at(b, 0) - at(a, 0)) * (at(c, 1) - at(a, 1)) -
          (at(b, 1) - at(a, 1)) * (at(c, 0) - at(a, 0)),
      );
    }

    /** Limites de um pedaço girado: o giro que dá o menor retângulo desperdiça menos textura. */
    const boundsAt = (island: number, angle: number) => {
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, cos, sin };
      for (let i = 0; i < islands.length; i++) {
        if (islands[i] !== island) continue;
        const [u, v] = [uvs[i * 2] as number, uvs[i * 2 + 1] as number];
        const [x, y] = [u * cos - v * sin, u * sin + v * cos];
        box.x0 = Math.min(box.x0, x);
        box.x1 = Math.max(box.x1, x);
        box.y0 = Math.min(box.y0, y);
        box.y1 = Math.max(box.y1, y);
      }
      return box;
    };
    const boxes = Array.from(numbers, (_, island) => {
      let best = boundsAt(island, 0);
      for (let degrees = 5; degrees < 180; degrees += 5) {
        const box = boundsAt(island, (degrees * Math.PI) / 180);
        const area = (b: typeof box): number => (b.x1 - b.x0) * (b.y1 - b.y0);
        if (area(box) < area(best) * 0.99) best = box;
      }
      return best;
    });
    const sizes = boxes.map((_, i) => Math.sqrt((skinArea[i] ?? 0) / (mapArea[i] || 1)));
    const { scale, at } = packRects(
      boxes.map((box, i) => ({
        width: (box.x1 - box.x0) * (sizes[i] as number),
        height: (box.y1 - box.y0) * (sizes[i] as number),
      })),
      UV_GAP * 2,
    );
    for (let i = 0; i < islands.length; i++) {
      const island = islands[i] as number;
      const box = boxes[island]!;
      const size = (sizes[island] as number) * scale;
      const [u, v] = [uvs[i * 2] as number, uvs[i * 2 + 1] as number];
      uvs[i * 2] = at[island]!.x + (u * box.cos - v * box.sin - box.x0) * size;
      uvs[i * 2 + 1] = at[island]!.y + (u * box.sin + v * box.cos - box.y0) * size;
    }
    return { uvs, islands };
  }

  /** Como endireitar a peça: braços abertos ficam em pé, com a mão para baixo. */
  private placement(id: PieceId, sex: BodySex): (p: Vec3) => Vec3 {
    const { bone } = pieceOf(id);
    if (!bone) return (p) => p;
    const [bx, by, bz] = unit(add(this.joint(bone[1], sex), this.joint(bone[0], sex), -1));
    // O menor giro que leva a direção do osso a (0, -1, 0), pela fórmula de Rodrigues.
    const [kx, kz] = [bz, -bx];
    const cos = -by;
    const f = 1 / (1 + cos);
    return ([x, y, z]) => {
      const along = (kx * x + kz * z) * f;
      return [
        x * cos - kz * y + kx * along,
        y * cos + kz * x - kx * z,
        z * cos + kx * y + kz * along,
      ];
    };
  }

  private normalsOf(sex: BodySex): Float32Array {
    let normals = this.normals.get(sex);
    if (!normals) {
      const offset = sex === 'male' ? 0 : 3;
      normals = new Float32Array((this.positions.length / STRIDE) * 3);
      addNormals(normals, this.triangles, (v) => this.pointAt(v, offset));
      addNormals(normals, this.innerTriangles, (v) => this.pointAt(v, offset));
      normalize(normals);
      this.normals.set(sex, normals);
    }
    return normals;
  }

  private extrasOf(
    topology: PieceTopology,
    offset: number,
    place: (p: Vec3) => Vec3,
  ): PieceMesh['extras'] {
    const points: Vec3[] = [];
    const indices: number[] = [];
    if (topology.hasHead) {
      const local = new Map<number, number>();
      for (const v of this.innerTriangles) {
        if (!local.has(v)) {
          local.set(v, points.length);
          points.push(place(this.pointAt(v, offset)));
        }
        indices.push(local.get(v) as number);
      }
    }
    for (const loop of topology.loops) {
      // Um leque do centro para a borda. A borda está em sentido horário vista de fora do corte.
      const start = points.length;
      let center: Vec3 = [0, 0, 0];
      for (const v of loop) {
        const p = place(this.pointAt(v, offset));
        points.push(p);
        center = add(center, p, 1 / loop.length);
      }
      points.push(center);
      loop.forEach((_, i) => {
        indices.push(start + ((i + 1) % loop.length), start + i, start + loop.length);
      });
    }
    const normals = new Float32Array(points.length * 3);
    addNormals(normals, indices, (v) => points[v] as Vec3);
    normalize(normals);
    return {
      positions: Float32Array.from(points.flat()),
      normals,
      indices: Uint32Array.from(indices),
    };
  }
}

/** Soma em cada ponto a direção "para fora" dos triângulos em volta, com peso pela área. */
function addNormals(
  normals: Float32Array,
  triangles: readonly number[],
  pointAt: (v: number) => Vec3,
): void {
  for (let t = 0; t < triangles.length; t += 3) {
    const ids = [triangles[t], triangles[t + 1], triangles[t + 2]] as [number, number, number];
    const a = pointAt(ids[0]);
    const [ux, uy, uz] = add(pointAt(ids[1]), a, -1);
    const [vx, vy, vz] = add(pointAt(ids[2]), a, -1);
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const;
    for (const v of ids) for (let c = 0; c < 3; c++) normals[v * 3 + c]! += n[c] as number;
  }
}

function normalize(normals: Float32Array): void {
  for (let i = 0; i < normals.length; i += 3) {
    normals.set(unit(normals.subarray(i, i + 3) as unknown as Vec3), i);
  }
}

/** Junta números em grupos e diz a que grupo cada um pertence. */
class UnionFind {
  private readonly parent: Uint32Array;
  constructor(size: number) {
    this.parent = Uint32Array.from({ length: size }, (_, i) => i);
  }
  find(i: number): number {
    let root = i;
    while (this.parent[root] !== root) {
      this.parent[root] = this.parent[this.parent[root] as number] as number;
      root = this.parent[root] as number;
    }
    return root;
  }
  join(a: number, b: number): void {
    this.parent[this.find(a)] = this.find(b);
  }
}

/** Todas as peças, na ordem em que aparecem para o usuário. */
export const PIECE_ORDER: readonly PieceId[] = PIECES.map((piece) => piece.id);
