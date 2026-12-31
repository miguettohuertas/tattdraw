/**
 * Gera `packages/body/data/body.bin` a partir dos arquivos do MakeHuman (CC0).
 *
 *   node tools/build-body.mjs <pasta com os arquivos do MakeHuman>
 *
 * Só é preciso rodar de novo para mudar a forma dos corpos. Os arquivos de origem e a licença
 * estão em assets/LICENSES.md.
 *
 * Formato do body.bin (tudo little-endian):
 *   uint32: tamanho do cabeçalho em bytes; cabeçalho JSON (completado com espaços até múltiplo
 *   de 4); depois, as listas na ordem de `arrays`, cada uma alinhada em 4 bytes.
 */
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Diga a pasta com os arquivos do MakeHuman');
const lines = (name) => readFileSync(join(dir, name), 'utf8').split(/\r?\n/);

// --- Malha base ---
const vertices = [];
const uvs = [];
const groups = new Map();
let group = [];
for (const line of lines('base.obj')) {
  const [kind, ...rest] = line.trim().split(/\s+/);
  if (kind === 'v') vertices.push(rest.map(Number));
  else if (kind === 'vt') uvs.push(rest.slice(0, 2).map(Number));
  else if (kind === 'g') {
    group = groups.get(rest[0]) ?? [];
    groups.set(rest[0], group);
  } else if (kind === 'f') {
    group.push(rest.map((corner) => corner.split('/').map((n) => Number(n) - 1)));
  }
}

// --- Formas: a malha base mais os deslocamentos de cada alvo, com o seu peso ---
const RACES = ['african', 'asian', 'caucasian'];
const shape = (sex, muscle, ideal) => {
  const out = vertices.map((v) => [...v]);
  const add = (name, weight) => {
    for (const line of lines(name)) {
      if (!line || line.startsWith('#')) continue;
      const [index, x, y, z] = line.trim().split(/\s+/).map(Number);
      const v = out[index];
      v[0] += x * weight;
      v[1] += y * weight;
      v[2] += z * weight;
    }
  };
  for (const race of RACES) add(`${race}-${sex}-young.target`, 1 / 3);
  add(`universal-${sex}-young-averagemuscle-averageweight.target`, 1 - muscle);
  add(`universal-${sex}-young-maxmuscle-averageweight.target`, muscle);
  add(`${sex}-young-averagemuscle-averageweight-idealproportions.target`, ideal);
  return out;
};
const shapes = { male: shape('male', 0.45, 0.6), female: shape('female', 0.15, 0.6) };

// --- Só o corpo e os olhos; os vértices ganham números novos, sem buracos ---
const remap = new Map();
const used = [];
const vertexOf = (old) => {
  if (!remap.has(old)) {
    remap.set(old, used.length);
    used.push(old);
  }
  return remap.get(old);
};
const uvMap = new Map();
const uvUsed = [];
const uvOf = (old) => {
  if (!uvMap.has(old)) {
    uvMap.set(old, uvUsed.length);
    uvUsed.push(old);
  }
  return uvMap.get(old);
};
const quads = [];
const quadUvs = [];
const push = (face) => {
  const corners = face.length === 3 ? [...face, face[2]] : face;
  for (const [v, t] of corners) {
    quads.push(vertexOf(v));
    quadUvs.push(uvOf(t));
  }
};
// O fundo da boca e das órbitas dos olhos tem pedaços próprios no mapa de textura. Ninguém tatua
// ali: vão para o fim da lista, junto com os olhos, e não recebem pintura.
const isInner = (face) => {
  const [u, v] = [0, 1].map((i) => face.reduce((sum, [, t]) => sum + uvs[t][i] / face.length, 0));
  return (u > 0.76 && u < 0.93 && v < 0.145) || (u < 0.16 && v > 0.54 && v < 0.64);
};
/** Separa as faces em blocos ligados entre si, do maior para o menor. */
const connectedPieces = (faces) => {
  const parent = new Map();
  const find = (v) => {
    while (parent.get(v) !== v) v = parent.get(v);
    return v;
  };
  for (const face of faces) for (const [v] of face) parent.set(v, v);
  for (const face of faces) for (const [v] of face) parent.set(find(v), find(face[0][0]));
  const pieces = Map.groupBy(faces, (face) => find(face[0][0]));
  return [...pieces.values()].sort((a, b) => b.length - a.length);
};
const body = groups.get('body');
// O maior bloco é a pele; os outros são restos dentro da boca.
const outer = new Set(connectedPieces(body.filter((face) => !isInner(face)))[0]);
// Duas faces das costas caem, no mapa, dentro da área das órbitas. Sozinhas, são pele.
for (const piece of connectedPieces(body.filter(isInner))) {
  if (piece.length < 20) for (const face of piece) outer.add(face);
}
const skin = body.filter((face) => outer.has(face));
const inner = body.filter((face) => !outer.has(face));
skin.forEach(push);
inner.forEach(push);
for (const name of ['helper-l-eye', 'helper-r-eye']) groups.get(name).forEach(push);

// --- Juntas: o centro do cubinho que marca cada uma ---
const JOINTS = [
  'neck',
  'head',
  'spine-1',
  'pelvis',
  'l-clavicle',
  'l-shoulder',
  'l-elbow',
  'l-hand',
  'l-upper-leg',
  'l-knee',
  'l-ankle',
  'r-shoulder',
  'r-elbow',
  'r-hand',
  'r-upper-leg',
  'r-knee',
  'r-ankle',
];
const DM = 0.1; // o MakeHuman mede em decímetros; o app, em metros
const jointsOf = (points) =>
  Object.fromEntries(
    JOINTS.map((name) => {
      const faces = groups.get(`joint-${name}`);
      if (!faces)
        throw new Error(
          `Junta ${name} não existe: ${[...groups.keys()].filter((k) => k.startsWith('joint-l') || k.startsWith('joint-s') || k.startsWith('joint-n'))}`,
        );
      const ids = [...new Set(faces.flat().map(([v]) => v))];
      const sum = [0, 0, 0];
      for (const id of ids) points[id].forEach((c, i) => (sum[i] += (c * DM) / ids.length));
      return [name, sum.map((c) => Number(c.toFixed(4)))];
    }),
  );

const floor = (points) => Math.min(...used.map((v) => points[v][1])) * DM;
const POSITION_RANGE = 2; // metros: posições de -2 a 2 viram inteiros de 16 bits (0,06 mm)
const positionsOf = (points) =>
  Int16Array.from(
    used.flatMap((v) => points[v].map((c) => Math.round(((c * DM) / POSITION_RANGE) * 32767))),
  );

const arrays = {
  quads: Uint16Array.from(quads),
  quadUvs: Uint16Array.from(quadUvs),
  uvs: Uint16Array.from(uvUsed.flatMap((t) => uvs[t].map((c) => Math.round(c * 65535)))),
  male: positionsOf(shapes.male),
  female: positionsOf(shapes.female),
};
const header = {
  version: 1,
  positionRange: POSITION_RANGE,
  skinQuads: skin.length,
  joints: { male: jointsOf(shapes.male), female: jointsOf(shapes.female) },
  arrays: Object.entries(arrays).map(([name, a]) => ({
    name,
    type: a.constructor.name,
    length: a.length,
  })),
};
const pad = (n) => (4 - (n % 4)) % 4;
let json = JSON.stringify(header);
json += ' '.repeat(pad(Buffer.byteLength(json)));
const size = Buffer.alloc(4);
size.writeUInt32LE(Buffer.byteLength(json));
const chunks = [size, Buffer.from(json)];
for (const a of Object.values(arrays)) {
  chunks.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.alloc(pad(a.byteLength)));
}
const out = join(import.meta.dirname, '../packages/body/data/body.bin');
writeFileSync(out, Buffer.concat(chunks));
console.log(
  `${out}: ${Buffer.concat(chunks).length} bytes; ${used.length} vértices, ${quads.length / 4} faces`,
);
for (const sex of ['male', 'female']) {
  const top = Math.max(...used.map((v) => shapes[sex][v][1])) * DM;
  console.log(
    sex,
    'altura',
    (top - floor(shapes[sex])).toFixed(3),
    JSON.stringify(header.joints[sex]),
  );
}
