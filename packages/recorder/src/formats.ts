/**
 * Formatos de vídeo oferecidos. Os tamanhos são os que o WhatsApp e o Instagram aceitam sem
 * cortar nem reduzir muito: 1080 px no lado menor.
 */
export type VideoFormat = 'square' | 'vertical' | 'landscape';

export interface VideoFormatInfo {
  name: string;
  hint: string;
  width: number;
  height: number;
}

export const VIDEO_FORMATS: Record<VideoFormat, VideoFormatInfo> = {
  square: {
    name: 'Quadrado',
    hint: '1080 × 1080: feed do Instagram e conversas.',
    width: 1080,
    height: 1080,
  },
  vertical: {
    name: 'Em pé',
    hint: '1080 × 1920: status do WhatsApp, Stories e Reels. O membro fica em pé.',
    width: 1080,
    height: 1920,
  },
  landscape: {
    name: 'Deitado',
    hint: '1920 × 1080: tela cheia no computador ou no celular deitado.',
    width: 1920,
    height: 1080,
  },
};

export const VIDEO_FORMAT_ORDER: readonly VideoFormat[] = ['square', 'vertical', 'landscape'];

/** Durações oferecidas, em segundos. */
export const VIDEO_DURATIONS: readonly number[] = [6, 10, 15];
export const DEFAULT_DURATION = 10;

/** Duração máxima de uma gravação ao vivo, em segundos: o limite de um Story ou status. */
export const LIVE_MAX_SECONDS = 60;

/** Quadros por segundo. 30 é o que as redes sociais esperam e deixa o giro suave. */
export const VIDEO_FPS = 30;

/**
 * Quantos quadros um vídeo tem.
 *
 * O último quadro não repete o primeiro: o quadro `n` (que seria o fim da volta) é o mesmo que o
 * quadro 0, então ele fica de fora e a repetição emenda sem quadro parado.
 */
export function frameCount(durationS: number, fps: number = VIDEO_FPS): number {
  return Math.max(1, Math.round(durationS * fps));
}

/** Ponto do vídeo (de 0 a 1) em que fica o quadro `index`. */
export function frameProgress(index: number, total: number): number {
  return index / total;
}

/**
 * Tamanho do vídeo numa escala menor, para aparelhos que não codificam 1080 px. Os codificadores
 * de vídeo exigem lados pares.
 */
export function scaledSize(
  width: number,
  height: number,
  scale: number,
): { width: number; height: number } {
  const even = (value: number): number => Math.max(2, 2 * Math.round((value * scale) / 2));
  return { width: even(width), height: even(height) };
}
