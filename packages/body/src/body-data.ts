/**
 * Leitura do `body.bin`: a malha "grossa" dos corpos masculino e feminino, feita a partir do
 * MakeHuman (CC0) por `tools/build-body.mjs`. Os dois corpos têm os mesmos pontos, ligados do
 * mesmo jeito e com o mesmo mapa de textura; só a posição de cada ponto muda.
 */
export type BodySex = 'male' | 'female';
export type Vec3 = readonly [number, number, number];

export interface BodyData {
  /** Quatro cantos por face: número do ponto e número do ponto no mapa de textura. */
  quads: Uint16Array;
  quadUvs: Uint16Array;
  /** As primeiras `skinQuads` faces são pele; as outras (olhos, fundo da boca) não se pintam. */
  skinQuads: number;
  /** u, v de cada ponto do mapa, de 0 a 1. */
  uvs: Float32Array;
  /** Seis números por ponto, em metros: x, y, z do masculino e x, y, z do feminino. */
  positions: Float32Array;
  joints: Record<BodySex, Record<string, Vec3>>;
}

interface Header {
  version: number;
  positionRange: number;
  skinQuads: number;
  joints: BodyData['joints'];
  arrays: { name: string; type: 'Uint16Array' | 'Int16Array'; length: number }[];
}

export function parseBodyData(buffer: ArrayBuffer): BodyData {
  const headerSize = buffer.byteLength >= 4 ? new DataView(buffer).getUint32(0, true) : 0;
  if (headerSize === 0 || headerSize + 4 > buffer.byteLength) {
    throw new Error('O arquivo dos corpos está danificado');
  }
  const header = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 4, headerSize)),
  ) as Header;
  if (header.version !== 1) throw new Error(`Versão ${header.version} dos corpos não é conhecida`);

  const arrays = new Map<string, Uint16Array | Int16Array>();
  let offset = 4 + headerSize;
  for (const { name, type, length } of header.arrays) {
    const Type = type === 'Int16Array' ? Int16Array : Uint16Array;
    arrays.set(name, new Type(buffer, offset, length));
    offset += Math.ceil((length * 2) / 4) * 4;
  }
  const get = (name: string): Uint16Array | Int16Array => {
    const array = arrays.get(name);
    if (!array) throw new Error(`Falta "${name}" no arquivo dos corpos`);
    return array;
  };

  const male = get('male');
  const female = get('female');
  const scale = header.positionRange / 32767;
  const positions = new Float32Array(male.length * 2);
  for (let v = 0; v < male.length / 3; v++) {
    for (let c = 0; c < 3; c++) {
      positions[v * 6 + c] = (male[v * 3 + c] ?? 0) * scale;
      positions[v * 6 + 3 + c] = (female[v * 3 + c] ?? 0) * scale;
    }
  }
  return {
    quads: get('quads') as Uint16Array,
    quadUvs: get('quadUvs') as Uint16Array,
    skinQuads: header.skinQuads,
    uvs: Float32Array.from(get('uvs'), (value) => value / 65535),
    positions,
    joints: header.joints,
  };
}
