/**
 * O movimento do vídeo: o membro gira em torno do próprio eixo, na frente da câmera, como num
 * prato giratório. A câmera e a luz ficam paradas, então o lado que aparece está sempre bem
 * iluminado.
 *
 * Os dois movimentos terminam exatamente onde começaram. Assim, um vídeo tocado em repetição
 * (como no WhatsApp e no Instagram) não dá "pulo" ao recomeçar.
 */
export type VideoMotion = 'turn' | 'swing';

export const VIDEO_MOTIONS: Record<VideoMotion, { name: string; hint: string }> = {
  turn: {
    name: 'Volta inteira',
    hint: 'O membro dá uma volta completa: mostra a tatuagem de todos os lados.',
  },
  swing: {
    name: 'Vai e volta',
    hint: 'O membro balança um pouco para cada lado: bom para um desenho de um lado só.',
  },
};

export const VIDEO_MOTION_ORDER: readonly VideoMotion[] = ['turn', 'swing'];

/** Quanto o membro gira para cada lado no "vai e volta", em graus. */
export const SWING_DEGREES = 45;

/**
 * Ângulo do membro, em radianos, num ponto do vídeo. `progress` vai de 0 (início) a 1 (fim).
 *
 * - Volta inteira: velocidade constante, de 0 a 360°. Sem aceleração e freada, para a emenda da
 *   repetição não aparecer.
 * - Vai e volta: uma onda (seno). Sai do enquadramento da tela, vai até +45°, passa por ele, vai
 *   até −45° e volta. Fica mais lento nas pontas, como um movimento de mão.
 */
export function motionAngle(motion: VideoMotion, progress: number): number {
  switch (motion) {
    case 'turn':
      return 2 * Math.PI * progress;
    case 'swing':
      return ((SWING_DEGREES * Math.PI) / 180) * Math.sin(2 * Math.PI * progress);
  }
}
