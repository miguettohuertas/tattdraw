import { scaledSize } from './formats';

/**
 * A biblioteca de vídeo (Mediabunny) só é carregada na hora de gravar: ela tem uns 250 KB, e
 * quem só desenha não precisa esperar por ela ao abrir o app.
 */
const loadMediabunny = () => import('./mediabunny');

/** Codecs que tentamos, em ordem de preferência. */
export type VideoCodecChoice = 'avc' | 'vp9' | 'vp8';
export type VideoContainer = 'mp4' | 'webm';

/** Como o vídeo vai ser gravado neste aparelho: codec, tipo de arquivo e tamanho em pixels. */
export interface VideoEncoding {
  codec: VideoCodecChoice;
  container: VideoContainer;
  width: number;
  height: number;
}

/**
 * Ordem de preferência:
 * 1. MP4 com H.264 (`avc`): abre em qualquer celular, no WhatsApp e no Instagram.
 * 2. WebM com VP9 ou VP8: só se o aparelho não tiver H.264. Abre no navegador e no Android, mas
 *    nem todo app de mensagem aceita.
 *
 * Para cada um, tentamos o tamanho pedido e, se o aparelho não der conta, 2/3 e metade dele
 * (1080 px → 720 px → 540 px). Um MP4 menor vale mais que um WebM grande: o MP4 chega ao cliente.
 */
const CANDIDATES: readonly { container: VideoContainer; codecs: readonly VideoCodecChoice[] }[] = [
  { container: 'mp4', codecs: ['avc'] },
  { container: 'webm', codecs: ['vp9', 'vp8'] },
];
const SCALES: readonly number[] = [1, 2 / 3, 1 / 2];

/** Pergunta se o aparelho codifica `codec` num vídeo de `width` × `height`. */
export type CanEncode = (
  codec: VideoCodecChoice,
  size: { width: number; height: number },
) => Promise<boolean>;

/**
 * Escolhe a primeira combinação que o aparelho consegue gravar, na ordem acima. Devolve `null`
 * se nenhuma serve. `canEncode` é recebido de fora para dar para testar sem navegador.
 */
export async function pickEncoding(
  width: number,
  height: number,
  canEncode: CanEncode,
): Promise<VideoEncoding | null> {
  for (const { container, codecs } of CANDIDATES) {
    for (const scale of SCALES) {
      const size = scaledSize(width, height, scale);
      for (const codec of codecs) {
        if (await canEncode(codec, size)) return { codec, container, ...size };
      }
    }
  }
  return null;
}

/**
 * Escolhe como gravar neste aparelho (veja `pickEncoding`). Devolve `null` se o navegador não
 * grava vídeo: a gravação usa o WebCodecs, que existe no Chrome e no WebView do Android, no
 * Safari 16.4 ou mais novo e no Firefox 130 ou mais novo.
 */
export async function chooseVideoEncoding(
  width: number,
  height: number,
  fps: number,
): Promise<VideoEncoding | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const { canEncodeVideo, QUALITY_HIGH } = await loadMediabunny();
  return pickEncoding(width, height, (codec, size) =>
    canEncodeVideo(codec, { ...size, frameRate: fps, quality: QUALITY_HIGH }).catch(() => false),
  );
}

export interface RecordOptions {
  /**
   * O canvas de onde sai cada quadro. Ele já precisa estar no tamanho de `encoding`, e cada
   * quadro é copiado logo depois de `drawFrame`, no mesmo instante (o WebGL não guarda a imagem
   * para depois).
   */
  canvas: HTMLCanvasElement;
  encoding: VideoEncoding;
  fps: number;
  /** Total de quadros (veja `frameCount`). */
  frames: number;
  /** Desenha o quadro `index` (de 0 a `frames - 1`) no canvas. */
  drawFrame: (index: number) => void;
  /** Avisa quantos quadros já foram, para a barra de progresso. */
  onProgress?: (done: number, total: number) => void;
  /** Interrompe a gravação: `recordVideo` rejeita com o motivo do cancelamento. */
  signal?: AbortSignal;
}

export interface RecordedVideo {
  blob: Blob;
  /** Tipo do arquivo (`video/mp4` ou `video/webm`). */
  mimeType: string;
  /** Extensão com ponto (`.mp4` ou `.webm`). */
  extension: string;
}

/**
 * Grava o vídeo quadro a quadro.
 *
 * Não é uma gravação "ao vivo" da tela: cada quadro é desenhado, copiado e codificado antes do
 * próximo. Num aparelho lento, a gravação demora mais, mas o vídeo sai igual, sem quadros
 * perdidos nem giro aos trancos.
 */
export async function recordVideo(options: RecordOptions): Promise<RecordedVideo> {
  const { canvas, encoding, fps, frames, drawFrame, onProgress, signal } = options;
  signal?.throwIfAborted();
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat } =
    await loadMediabunny();

  const format =
    encoding.container === 'mp4'
      ? // O índice do arquivo vai no começo: o vídeo começa a tocar antes de baixar inteiro.
        new Mp4OutputFormat({ fastStart: 'in-memory' })
      : new WebMOutputFormat();
  const target = new BufferTarget();
  const output = new Output({ format, target });
  const source = new CanvasSource(canvas, { codec: encoding.codec, quality: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: fps });

  try {
    await output.start();
    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted();
      drawFrame(i);
      // `add` copia o canvas na hora; a promessa só espera o codificador ter espaço.
      await source.add(i / fps, 1 / fps);
      onProgress?.(i + 1, frames);
      // Devolve a vez ao navegador, para a barra de progresso e o botão Cancelar responderem.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    signal?.throwIfAborted();
    await output.finalize();
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => undefined);
    throw error;
  }

  if (!target.buffer) throw new Error('O vídeo terminou sem dados');
  return {
    blob: new Blob([target.buffer], { type: format.mimeType }),
    mimeType: format.mimeType,
    extension: format.fileExtension,
  };
}
