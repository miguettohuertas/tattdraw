import type { BodyPartId } from './parts';

/**
 * As partes do corpo inteiro que dá para separar e trabalhar de perto.
 *
 * Os lados são os da pessoa: o braço esquerdo é o que aparece à direita de quem a vê de frente.
 */
type Side = 'l' | 'r';

/** Os pedaços em que os cortes dividem a pele. Cada triângulo pertence a um só. */
export type Region =
  | 'head'
  | 'neck'
  | 'torso'
  | `${'upper-arm' | 'forearm' | 'hand' | 'thigh' | 'calf' | 'foot'}-${Side}`;

export type PieceId =
  | 'body'
  | 'head'
  | 'neck'
  | 'torso'
  | `${'arm' | 'upper-arm' | 'forearm' | 'hand' | 'leg' | 'thigh' | 'calf' | 'foot'}-${Side}`;

export interface Piece {
  id: PieceId;
  name: string;
  /** Os pedaços que a peça junta. */
  regions: readonly Region[];
  /** De que lado a câmera olha ao abrir, em graus: 0 = de frente, 90 = do lado esquerdo dela. */
  view: number;
  /** Juntas entre as quais o membro é endireitado, para ficar em pé na tela. */
  bone?: readonly [string, string];
}

const pair = (side: Side): Piece[] => {
  const name = (part: string, masculine = false): string =>
    `${part} ${side === 'l' ? 'esquerd' : 'direit'}${masculine ? 'o' : 'a'}`;
  const out = side === 'l' ? 1 : -1;
  const arm = [`${side}-shoulder`, `${side}-elbow`] as const;
  const forearm = [`${side}-elbow`, `${side}-hand`] as const;
  return [
    {
      id: `arm-${side}`,
      name: name('Braço inteiro', true),
      regions: [`upper-arm-${side}`, `forearm-${side}`, `hand-${side}`],
      view: 60 * out,
      bone: [`${side}-shoulder`, `${side}-hand`],
    },
    {
      id: `upper-arm-${side}`,
      name: name('Braço', true),
      regions: [`upper-arm-${side}`],
      view: 60 * out,
      bone: arm,
    },
    {
      id: `forearm-${side}`,
      name: name('Antebraço', true),
      regions: [`forearm-${side}`],
      view: 60 * out,
      bone: forearm,
    },
    {
      id: `hand-${side}`,
      name: name('Mão'),
      regions: [`hand-${side}`],
      view: 80 * out,
      bone: forearm,
    },
    {
      id: `leg-${side}`,
      name: name('Perna inteira'),
      regions: [`thigh-${side}`, `calf-${side}`, `foot-${side}`],
      view: 40 * out,
    },
    { id: `thigh-${side}`, name: name('Coxa'), regions: [`thigh-${side}`], view: 40 * out },
    { id: `calf-${side}`, name: name('Panturrilha'), regions: [`calf-${side}`], view: 130 * out },
    { id: `foot-${side}`, name: name('Pé', true), regions: [`foot-${side}`], view: 50 * out },
  ];
};

const LIMBS = [...pair('l'), ...pair('r')];

export const PIECES: readonly Piece[] = [
  {
    id: 'body',
    name: 'Corpo inteiro',
    regions: [
      'head',
      'neck',
      'torso',
      ...LIMBS.filter((piece) => piece.regions.length === 1).flatMap((piece) => piece.regions),
    ],
    view: 0,
  },
  { id: 'head', name: 'Cabeça e pescoço', regions: ['head', 'neck'], view: 25 },
  { id: 'neck', name: 'Pescoço', regions: ['neck'], view: 40 },
  { id: 'torso', name: 'Tronco', regions: ['torso'], view: 0 },
  ...LIMBS,
];

/**
 * O que um projeto pode guardar: uma peça do corpo realista ou, só em projetos antigos, um dos
 * membros simples feitos a partir de medidas (`BodyPartId`, veja parts.ts).
 */
export type PartId = PieceId | BodyPartId;

const BY_ID = new Map(PIECES.map((piece) => [piece.id, piece]));

export function isPieceId(value: unknown): value is PieceId {
  return typeof value === 'string' && BY_ID.has(value as PieceId);
}

export function pieceOf(id: PieceId): Piece {
  const piece = BY_ID.get(id);
  if (!piece) throw new Error(`Parte ${id} não existe`);
  return piece;
}
