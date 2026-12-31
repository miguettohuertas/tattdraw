import { buildLimb, clampLimb } from './limb';
import type { LimbMeasurements, LimbResolution, LimbShape, MeasurementLimits } from './limb';
import type { MeshData } from './mesh-data';

export type BodyPartId = 'forearm' | 'upperArm' | 'calf' | 'thigh';

/** Nome e explicação de uma medida, como aparecem no painel. */
export interface MeasurementField {
  label: string;
  hint: string;
}

/**
 * Uma parte do corpo: a receita da forma, as medidas padrão, os limites e como cada medida se
 * chama para o tatuador. Para criar uma parte nova em forma de tubo, basta uma entrada nova
 * em `BODY_PARTS`; o resto do app não muda.
 */
export interface BodyPart {
  id: BodyPartId;
  name: string;
  shape: LimbShape;
  defaults: LimbMeasurements;
  limits: MeasurementLimits;
  fields: Record<keyof LimbMeasurements, MeasurementField>;
}

/**
 * Antebraço, do punho (distal) ao cotovelo (proximal).
 *
 * Punho achatado (bem mais largo que grosso), mais redondo perto do cotovelo, e a saliência do
 * braquiorradial (a "barriga" do antebraço) no lado do polegar, no terço perto do cotovelo.
 * A costura fica no lado do mindinho. Visto da câmera: costas do antebraço de frente, polegar
 * para cima.
 */
const FOREARM: BodyPart = {
  id: 'forearm',
  name: 'Antebraço',
  shape: {
    peakT: 0.7,
    flatness: [1.45, 1.12],
    bulges: [
      { angle: 0.72 * Math.PI, spread: 0.55, amount: 0.07, rise: [0.2, 0.7], fall: [0.85, 1] },
    ],
    seamOffset: 0,
    capLength: [0.6, 0.6],
  },
  defaults: { lengthCm: 26, distalCm: 16, peakCm: 26, proximalCm: 24 },
  limits: {
    lengthCm: { min: 16, max: 36 },
    distalCm: { min: 11, max: 24 },
    peakCm: { min: 16, max: 42 },
    proximalCm: { min: 16, max: 40 },
  },
  fields: {
    lengthCm: { label: 'Comprimento', hint: 'Do punho à dobra do cotovelo' },
    distalCm: { label: 'Punho', hint: 'Circunferência logo acima do osso do punho' },
    peakCm: { label: 'Antebraço', hint: 'Circunferência na parte mais grossa' },
    proximalCm: { label: 'Cotovelo', hint: 'Circunferência logo abaixo da dobra do cotovelo' },
  },
};

/**
 * Braço, do cotovelo (distal) até a altura da axila (proximal).
 *
 * Visto da câmera: lado de fora do braço de frente, bíceps para cima e tríceps para baixo.
 * - Bíceps na frente, mais alto no meio do braço.
 * - Tríceps atrás, mais longo, indo até perto do ombro.
 * - Deltoide no lado de fora, no alto, arredondando a ponta do ombro.
 * - Perto do cotovelo a seção é mais larga de um lado ao outro (os ossos do cotovelo).
 * A costura fica atrás e por dentro, entre o tríceps e a parte de dentro do braço, que é o lugar
 * menos visto (fica encostado no corpo).
 */
const UPPER_ARM: BodyPart = {
  id: 'upperArm',
  name: 'Braço',
  shape: {
    peakT: 0.55,
    flatness: [0.85, 1.05],
    bulges: [
      { angle: Math.PI, spread: 0.6, amount: 0.09, rise: [0.15, 0.5], fall: [0.7, 0.95] },
      { angle: 0.15, spread: 0.7, amount: 0.06, rise: [0.25, 0.6], fall: [0.85, 1] },
      { angle: Math.PI / 2 + 0.2, spread: 0.75, amount: 0.1, rise: [0.72, 0.95] },
    ],
    seamOffset: -Math.PI / 4,
    capLength: [0.6, 0.8],
  },
  defaults: { lengthCm: 32, distalCm: 25, peakCm: 30, proximalCm: 32 },
  limits: {
    lengthCm: { min: 22, max: 44 },
    distalCm: { min: 18, max: 40 },
    peakCm: { min: 20, max: 55 },
    proximalCm: { min: 22, max: 58 },
  },
  fields: {
    lengthCm: { label: 'Comprimento', hint: 'Da dobra do cotovelo até a altura da axila' },
    distalCm: { label: 'Cotovelo', hint: 'Circunferência logo acima da dobra do cotovelo' },
    peakCm: { label: 'Bíceps', hint: 'Circunferência na parte mais grossa, com o braço relaxado' },
    proximalCm: { label: 'Axila', hint: 'Circunferência no alto do braço, na altura da axila' },
  },
};

/**
 * Panturrilha, do tornozelo (distal) até logo abaixo do joelho (proximal).
 *
 * Visto da câmera: lado de fora da perna de frente, canela para cima e panturrilha para baixo.
 * - Os dois gêmeos atrás, no terço de cima. O de dentro é maior e desce um pouco mais.
 * - A canela na frente, uma quina suave de ponta a ponta.
 * - O tendão de Aquiles atrás, no tornozelo, que é mais fundo (frente e trás) que largo.
 * A costura fica no lado de dentro da perna, entre a canela e a panturrilha. Atrás, cortaria
 * a panturrilha, que é um dos lugares mais tatuados.
 */
const CALF: BodyPart = {
  id: 'calf',
  name: 'Panturrilha',
  shape: {
    peakT: 0.7,
    flatness: [1.2, 1.02],
    bulges: [
      { angle: 0.5, spread: 0.5, amount: 0.17, rise: [0.35, 0.7], fall: [0.8, 1] },
      { angle: -0.5, spread: 0.5, amount: 0.21, rise: [0.28, 0.65], fall: [0.78, 1] },
      { angle: Math.PI, spread: 0.3, amount: 0.05, rise: [0, 0.3] },
      { angle: 0, spread: 0.35, amount: 0.1, rise: [-1, 0], fall: [0.08, 0.35] },
    ],
    seamOffset: -Math.PI / 2,
    capLength: [0.6, 0.6],
  },
  defaults: { lengthCm: 36, distalCm: 22, peakCm: 37, proximalCm: 34 },
  limits: {
    lengthCm: { min: 24, max: 50 },
    distalCm: { min: 16, max: 34 },
    peakCm: { min: 24, max: 60 },
    proximalCm: { min: 24, max: 56 },
  },
  fields: {
    lengthCm: { label: 'Comprimento', hint: 'Do osso do tornozelo até logo abaixo do joelho' },
    distalCm: { label: 'Tornozelo', hint: 'Circunferência logo acima do osso do tornozelo' },
    peakCm: { label: 'Panturrilha', hint: 'Circunferência na parte mais grossa' },
    proximalCm: { label: 'Joelho', hint: 'Circunferência logo abaixo do joelho' },
  },
};

/**
 * Coxa, de logo acima do joelho (distal) até a virilha (proximal).
 *
 * Visto da câmera: lado de fora da coxa de frente, frente da coxa para cima.
 * - Quadríceps na frente, com o vasto lateral no lado de fora.
 * - O vasto medial, a "gota" logo acima do joelho, no lado de dentro.
 * - Posteriores atrás, mais baixos que o quadríceps.
 * A costura fica no lado de dentro, encostado na outra perna, o lugar menos visto.
 * Diferente das outras partes, a coxa engrossa até o fim: a medida "do meio" é um ponto de
 * passagem, não o mais grosso.
 */
const THIGH: BodyPart = {
  id: 'thigh',
  name: 'Coxa',
  shape: {
    peakT: 0.55,
    tapered: true,
    flatness: [1, 1.06],
    bulges: [
      { angle: Math.PI, spread: 0.65, amount: 0.07, rise: [0.05, 0.45], fall: [0.75, 1] },
      { angle: 0.68 * Math.PI, spread: 0.45, amount: 0.04, rise: [0.05, 0.4], fall: [0.7, 0.95] },
      { angle: 1.3 * Math.PI, spread: 0.4, amount: 0.07, rise: [-0.1, 0.12], fall: [0.18, 0.42] },
      { angle: 0, spread: 0.7, amount: 0.05, rise: [0.1, 0.5], fall: [0.8, 1] },
    ],
    seamOffset: -Math.PI / 2,
    capLength: [0.5, 0.5],
  },
  defaults: { lengthCm: 40, distalCm: 40, peakCm: 52, proximalCm: 58 },
  limits: {
    lengthCm: { min: 26, max: 56 },
    distalCm: { min: 28, max: 64 },
    peakCm: { min: 32, max: 84 },
    proximalCm: { min: 36, max: 92 },
  },
  fields: {
    lengthCm: { label: 'Comprimento', hint: 'De logo acima do joelho até a virilha' },
    distalCm: { label: 'Joelho', hint: 'Circunferência logo acima do joelho' },
    peakCm: { label: 'Meio da coxa', hint: 'Circunferência no meio da coxa' },
    proximalCm: { label: 'Virilha', hint: 'Circunferência no alto da coxa, na altura da virilha' },
  },
};

export const BODY_PARTS: Record<BodyPartId, BodyPart> = {
  forearm: FOREARM,
  upperArm: UPPER_ARM,
  calf: CALF,
  thigh: THIGH,
};

/** Ordem em que as partes aparecem para o usuário. */
export const BODY_PART_ORDER: BodyPartId[] = ['forearm', 'upperArm', 'calf', 'thigh'];

/** Prende as medidas dentro dos limites da parte. */
export function clampBodyMeasurements(id: BodyPartId, m: LimbMeasurements): LimbMeasurements {
  return clampLimb(m, BODY_PARTS[id].limits);
}

/** Gera a malha de uma parte do corpo com estas medidas (presas aos limites da parte). */
export function buildBodyPart(
  id: BodyPartId,
  measurements: LimbMeasurements,
  resolution: Partial<LimbResolution> = {},
): MeshData {
  const part = BODY_PARTS[id];
  return buildLimb(part.shape, clampLimb(measurements, part.limits), resolution);
}
