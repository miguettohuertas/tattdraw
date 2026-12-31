import type { LimbMeasurements, LimbShape, PieceMesh } from '@tattdraw/body';

/** Distâncias da câmera ao centro do membro, em metros. */
export interface CameraRange {
  /** Distância ao abrir a parte: o membro aparece inteiro. */
  start: number;
  /** O mais perto que dá para chegar, sem a câmera entrar no membro. */
  min: number;
}

/** Distância inicial e mínima que servem para membros do tamanho do braço ou menores. */
const BASE_START = 0.506;
const BASE_MIN = 0.12;
/** Espaço livre de cada lado do membro ao abrir: 8% da metade do comprimento. */
const MARGIN = 1.08;
/** Os músculos passam um pouco do raio médio da seção. */
const BULGE = 1.2;
/** Distância mínima entre a câmera e a pele, em metros. */
const SKIN_GAP = 0.03;

/**
 * Até onde a câmera chega perto de uma parte do corpo, e de onde ela começa, em metros até o
 * centro do membro. O antebraço e o braço cabem nas distâncias básicas; a perna é mais comprida
 * e mais grossa, e com elas ficaria cortada nas pontas ou com a câmera dentro da coxa.
 *
 * `halfWidthTan` é a tangente do meio ângulo horizontal da câmera na tela mais estreita.
 */
export function cameraRange(
  shape: LimbShape,
  m: LimbMeasurements,
  halfWidthTan: number,
): CameraRange {
  const radius = (cm: number): number => cm / 100 / (2 * Math.PI);
  const halfLength =
    m.lengthCm / 200 +
    Math.max(shape.capLength[0] * radius(m.distalCm), shape.capLength[1] * radius(m.proximalCm));
  const thickest = radius(Math.max(m.distalCm, m.peakCm, m.proximalCm)) * BULGE;
  return {
    start: Math.max(BASE_START, (halfLength * MARGIN) / halfWidthTan),
    min: Math.max(BASE_MIN, thickest + SKIN_GAP),
  };
}

/** Distância mínima até o ponto que a câmera olha, numa peça do corpo. */
const PIECE_MIN = 0.03;
/** Espaço livre em volta de uma peça ao abrir. As barras do app cobrem um pouco das bordas. */
const PIECE_MARGIN = 1.25;

/**
 * O mesmo para uma peça do corpo realista, que fica em pé: ela precisa caber na altura da tela e,
 * numa tela estreita, na largura. O limite de aproximação é pequeno porque a câmera pode olhar
 * para qualquer ponto da peça; quem impede que ela entre na pele é o viewer (`keepOutside`).
 *
 * `halfHeightTan` é a tangente do meio ângulo vertical da câmera; `aspect`, largura ÷ altura.
 */
export function pieceCameraRange(
  { halfHeight, radius }: Pick<PieceMesh, 'halfHeight' | 'radius'>,
  halfHeightTan: number,
  aspect: number,
): CameraRange {
  const fit = Math.max(halfHeight, radius / aspect) / halfHeightTan;
  // A parte da frente está mais perto da câmera que o centro: somamos a profundidade.
  return { start: fit * PIECE_MARGIN + radius * 0.5, min: PIECE_MIN };
}
