/**
 * Enquadramento da câmera para um vídeo, a partir do que a tela mostra agora.
 *
 * A regra: o lado mais comprido do vídeo mostra o mesmo trecho que a largura da tela. O membro
 * aparece deitado na tela, então ele continua ocupando o vídeo de ponta a ponta, com o mesmo
 * zoom que o tatuador escolheu.
 *
 * - Vídeo quadrado ou deitado: a câmera não gira; só a altura mostrada muda.
 * - Vídeo em pé: a câmera gira 90° em torno da direção em que olha, e o membro fica em pé no
 *   vídeo. O que estava à esquerda da tela (a ponta distal: punho no antebraço, cotovelo no
 *   braço) vai para baixo, como um braço solto ao lado do corpo.
 */
export interface VideoFraming {
  /** Campo de visão vertical da câmera no vídeo, em graus. */
  fovDeg: number;
  /** Quanto girar a câmera em torno da direção em que olha, em radianos. */
  roll: number;
}

/**
 * Enquadramento para uma peça que já aparece em pé na tela (as do corpo inteiro). A câmera não
 * gira. O vídeo mostra a mesma altura que a tela e, se for estreito, abre o bastante para a peça
 * caber na largura.
 *
 * `contentHalfWidth` é a meia largura da peça, como tangente do ângulo em que a câmera a vê.
 */
export function uprightFraming(
  screenFovDeg: number,
  screenAspect: number,
  contentHalfWidth: number,
  width: number,
  height: number,
): VideoFraming {
  const halfHeight = Math.tan((screenFovDeg * Math.PI) / 360);
  const halfWidth = Math.min(contentHalfWidth, halfHeight * screenAspect);
  const needed = Math.max(halfHeight, halfWidth / (width / height));
  return { fovDeg: (360 / Math.PI) * Math.atan(needed), roll: 0 };
}

export function videoFraming(
  screenFovDeg: number,
  screenAspect: number,
  width: number,
  height: number,
): VideoFraming {
  // "Meia largura" da tela, como tangente do meio ângulo horizontal.
  const halfWidth = Math.tan((screenFovDeg * Math.PI) / 360) * screenAspect;
  const aspect = width / height;
  if (aspect >= 1) {
    return { fovDeg: (360 / Math.PI) * Math.atan(halfWidth / aspect), roll: 0 };
  }
  // Em pé: depois do giro, a altura do vídeo mostra o que era a largura da tela.
  return { fovDeg: (360 / Math.PI) * Math.atan(halfWidth), roll: -Math.PI / 2 };
}
