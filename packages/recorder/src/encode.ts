import type { CanvasSource } from 'mediabunny';
import { scaledSize } from './formats';
import { LiveClock } from './live-clock';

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

/** O que as duas gravações (quadro a quadro e ao vivo) têm em comum. */
interface CaptureOptions {
  /**
   * O canvas de onde sai cada quadro. Ele já precisa estar no tamanho de `encoding`, e cada
   * quadro é copiado logo depois de desenhado, no mesmo instante (o WebGL não guarda a imagem
   * para depois).
   */
  canvas: HTMLCanvasElement;
  encoding: VideoEncoding;
  fps: number;
  /** Interrompe e descarta a gravação, que rejeita com o motivo do cancelamento. */
  signal?: AbortSignal;
}

export interface RecordOptions extends CaptureOptions {
  /** Total de quadros (veja `frameCount`). */
  frames: number;
  /** Desenha o quadro `index` (de 0 a `frames - 1`) no canvas. */
  drawFrame: (index: number) => void;
  /** Avisa quantos quadros já foram, para a barra de progresso. */
  onProgress?: (done: number, total: number) => void;
}

export interface RecordedVideo {
  blob: Blob;
  /** Tipo do arquivo (`video/mp4` ou `video/webm`). */
  mimeType: string;
  /** Extensão com ponto (`.mp4` ou `.webm`). */
  extension: string;
  /** Duração, em segundos. */
  seconds: number;
}

/**
 * Grava o vídeo quadro a quadro.
 *
 * Não é uma gravação "ao vivo" da tela: cada quadro é desenhado, copiado e codificado antes do
 * próximo. Num aparelho lento, a gravação demora mais, mas o vídeo sai igual, sem quadros
 * perdidos nem giro aos trancos.
 */
export function recordVideo(options: RecordOptions): Promise<RecordedVideo> {
  const { fps, frames, drawFrame, onProgress, signal } = options;
  return encodeVideo(options, async (source) => {
    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted();
      drawFrame(i);
      // `add` copia o canvas na hora; a promessa só espera o codificador ter espaço.
      await source.add(i / fps, 1 / fps);
      onProgress?.(i + 1, frames);
      // Devolve a vez ao navegador, para a barra de progresso e o botão Cancelar responderem.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return frames / fps;
  });
}

export interface LiveRecordOptions extends CaptureOptions {
  /** A gravação termina sozinha ao chegar nesta duração, em segundos. */
  maxSeconds: number;
  /** Desenha a cena, `dt` segundos de vídeo depois do quadro anterior (0 no primeiro). */
  drawFrame: (dt: number) => void;
  /** Avisa quantos segundos de vídeo já foram. */
  onProgress?: (seconds: number) => void;
}

export interface LiveRecording {
  /** O vídeo, quando a gravação termina. */
  readonly video: Promise<RecordedVideo>;
  /** Termina a gravação e fica com o que foi gravado (para descartar, use `signal`). */
  stop(): void;
}

/**
 * Grava ao vivo, no ritmo do relógio, enquanto a pessoa move o modelo.
 *
 * Aqui não dá para esperar o codificador, como em `recordVideo`: a mão da pessoa não espera. Se
 * o codificador está ocupado, o quadro é só mostrado na tela e não entra no vídeo; o anterior
 * dura mais. Num aparelho lento, o vídeo tem menos quadros por segundo, mas a velocidade do
 * movimento é a real.
 */
export function startLiveRecording(options: LiveRecordOptions): LiveRecording {
  const { fps, maxSeconds, drawFrame, onProgress, signal } = options;
  const stopper = new AbortController();
  const video = encodeVideo(options, async (source, firstPacket) => {
    // Ligar o codificador do aparelho pode levar quase meio segundo, e os quadros desse tempo
    // se perderiam: o vídeo começaria travado. O relógio só anda quando o primeiro quadro sai
    // comprimido. Alguns codificadores seguram os primeiros quadros; aí não esperamos mais que
    // `WARM_UP_MS`.
    drawFrame(0);
    await source.add(0, 1 / fps);
    await Promise.race([firstPacket, new Promise((resolve) => setTimeout(resolve, WARM_UP_MS))]);

    const clock = new LiveClock(fps);
    const encoder: { adding: Promise<void> | null; error: unknown } = { adding: null, error: null };
    let last = 0;
    let lastSaved = 0;
    while (!stopper.signal.aborted) {
      const slot = clock.tick(await nextAnimationFrame());
      signal?.throwIfAborted();
      if (encoder.error) break;
      if (slot === null) continue;
      if (slot >= maxSeconds * fps) break;
      drawFrame((slot - last) / fps);
      last = slot;
      if (!encoder.adding) {
        lastSaved = slot;
        encoder.adding = source
          .add(slot / fps, 1 / fps)
          .catch((error: unknown) => {
            encoder.error = error;
          })
          .finally(() => {
            encoder.adding = null;
          });
      }
      onProgress?.(slot / fps);
    }
    await encoder.adding;
    if (encoder.error) throw encoder.error;
    return (lastSaved + 1) / fps;
  });
  return { video, stop: () => stopper.abort() };
}

/** Espera máxima pelo primeiro quadro comprimido, em ms. */
const WARM_UP_MS = 1000;

const nextAnimationFrame = (): Promise<number> =>
  new Promise((resolve) => requestAnimationFrame(resolve));

/**
 * Monta o arquivo de vídeo com os quadros que `capture` entrega. `capture` devolve a duração, em
 * segundos; `firstPacket` avisa quando o primeiro quadro sai comprimido. Se algo falha ou é
 * cancelado, o arquivo é descartado.
 */
async function encodeVideo(
  { canvas, encoding, fps, signal }: CaptureOptions,
  capture: (source: CanvasSource, firstPacket: Promise<void>) => Promise<number>,
): Promise<RecordedVideo> {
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
  let onEncodedPacket = (): void => undefined;
  const firstPacket = new Promise<void>((resolve) => {
    onEncodedPacket = resolve;
  });
  const source = new CanvasSource(canvas, {
    codec: encoding.codec,
    quality: QUALITY_HIGH,
    onEncodedPacket: () => onEncodedPacket(),
  });
  output.addVideoTrack(source, { frameRate: fps });

  let seconds: number;
  try {
    await output.start();
    seconds = await capture(source, firstPacket);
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
    seconds,
  };
}
