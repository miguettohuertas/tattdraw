import type { LimbMeasurements, LimbShape } from '@tattdraw/body';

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
