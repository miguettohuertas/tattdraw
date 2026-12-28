import { projectFileName } from '@tattdraw/project-format';
import {
  chooseVideoEncoding,
  DEFAULT_DURATION,
  frameCount,
  frameProgress,
  motionAngle,
  recordVideo,
  VIDEO_DURATIONS,
  VIDEO_FORMAT_ORDER,
  VIDEO_FORMATS,
  VIDEO_FPS,
  VIDEO_MOTION_ORDER,
  VIDEO_MOTIONS,
} from '@tattdraw/recorder';
import type { RecordedVideo, VideoEncoding, VideoFormat, VideoMotion } from '@tattdraw/recorder';
import type { Viewer } from '@tattdraw/viewer';
import { getElement } from './dom';
import { setupDropdown } from './dropdown';
import { downloadFile } from './project-files';
import { showToast } from './toast';

/**
 * Painel "Vídeo": escolher formato, movimento e duração, gravar e entregar o vídeo.
 *
 * Fluxo: Gravar vídeo → a barra de cima some, a tela mostra o vídeo sendo gerado, com progresso
 * e Cancelar → ao terminar, uma janela mostra o vídeo tocando, com Compartilhar (quando o
 * aparelho deixa mandar arquivos para outros apps, como no Android) e Baixar.
 */
export function setupVideoPanel(viewer: Viewer, getProjectName: () => string): () => void {
  const panel = getElement<HTMLElement>('#video-panel');
  const toggle = getElement<HTMLButtonElement>('#video-toggle');
  const hint = getElement<HTMLElement>('#video-hint');
  const recordButton = getElement<HTMLButtonElement>('#video-record');
  const progress = getElement<HTMLElement>('#video-progress');
  const progressLabel = getElement<HTMLElement>('#video-progress-label');
  const progressBar = getElement<HTMLProgressElement>('#video-progress-bar');
  const cancelButton = getElement<HTMLButtonElement>('#video-cancel');
  const result = getElement<HTMLDialogElement>('#video-result');
  const player = getElement<HTMLVideoElement>('#video-player');
  const info = getElement<HTMLElement>('#video-info');
  const shareButton = getElement<HTMLButtonElement>('#video-share');
  const downloadButton = getElement<HTMLButtonElement>('#video-download');
  const closeButton = getElement<HTMLButtonElement>('#video-close');
  const detachDropdown = setupDropdown('#video-toggle', '#video-panel');

  let format: VideoFormat = 'vertical';
  let motion: VideoMotion = 'turn';
  let duration = DEFAULT_DURATION;

  const showHint = (): void => {
    hint.textContent = `${VIDEO_FORMATS[format].hint} ${VIDEO_MOTIONS[motion].hint}`;
  };

  const formatButtons = segmented(
    '#video-formats',
    VIDEO_FORMAT_ORDER.map((id) => ({ value: id, label: VIDEO_FORMATS[id].name })),
    (value) => {
      format = value;
      showHint();
    },
  );
  const motionButtons = segmented(
    '#video-motions',
    VIDEO_MOTION_ORDER.map((id) => ({ value: id, label: VIDEO_MOTIONS[id].name })),
    (value) => {
      motion = value;
      showHint();
    },
  );
  const durationButtons = segmented(
    '#video-durations',
    VIDEO_DURATIONS.map((seconds) => ({ value: seconds, label: `${seconds} s` })),
    (value) => {
      duration = value;
    },
  );
  formatButtons.select(format);
  motionButtons.select(motion);
  durationButtons.select(duration);
  showHint();

  // --- Gravar ---
  let recording: AbortController | null = null;

  const record = async (): Promise<void> => {
    if (recording) return;
    if (!panel.hidden) toggle.click(); // fecha o painel
    const { width, height } = VIDEO_FORMATS[format];
    const encoding = await chooseVideoEncoding(width, height, VIDEO_FPS);
    if (!encoding) {
      showToast('Este navegador não grava vídeo. Use o Chrome ou o Safari atualizados.');
      return;
    }
    const capture = viewer.beginVideoCapture(encoding.width, encoding.height);
    if (!capture) return;

    const controller = new AbortController();
    recording = controller;
    const frames = frameCount(duration);
    const chosenMotion = motion;
    const chosenDuration = duration;
    document.body.classList.add('recording');
    progress.hidden = false;
    showProgress(0, frames);
    try {
      const video = await recordVideo({
        canvas: capture.canvas,
        encoding,
        fps: VIDEO_FPS,
        frames,
        drawFrame: (i) => capture.renderFrame(motionAngle(chosenMotion, frameProgress(i, frames))),
        onProgress: showProgress,
        signal: controller.signal,
      });
      capture.end();
      showResult(video, encoding, chosenDuration);
    } catch (error) {
      capture.end();
      if (controller.signal.aborted) {
        showToast('Gravação cancelada.');
      } else {
        console.error('Falha ao gravar o vídeo:', error);
        showToast('Não deu para gravar o vídeo. Tente um formato menor ou mais curto.');
      }
    } finally {
      recording = null;
      document.body.classList.remove('recording');
      progress.hidden = true;
    }
  };
  const onRecordClick = (): void => void record();
  recordButton.addEventListener('click', onRecordClick);

  function showProgress(done: number, total: number): void {
    progressBar.value = done / total;
    progressLabel.textContent = `Gerando o vídeo… ${Math.floor((100 * done) / total)}%`;
  }

  const onCancel = (): void => recording?.abort();
  cancelButton.addEventListener('click', onCancel);
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && recording) recording.abort();
  };
  window.addEventListener('keydown', onKeyDown);

  // --- Resultado ---
  let file: File | null = null;
  let url: string | null = null;

  function showResult(video: RecordedVideo, encoding: VideoEncoding, seconds: number): void {
    const fileName = projectFileName(getProjectName(), new Date(), video.extension);
    file = new File([video.blob], fileName, { type: video.mimeType });
    url = URL.createObjectURL(video.blob);
    player.src = url;

    const kind = encoding.container === 'mp4' ? 'MP4' : 'WebM';
    const lines = [
      `${kind} · ${encoding.width} × ${encoding.height} · ${seconds} s · ${formatSize(video.blob.size)}`,
    ];
    const asked = VIDEO_FORMATS[format];
    if (encoding.width < asked.width) {
      lines.push('Este aparelho não grava em 1080 px; o vídeo saiu menor.');
    }
    if (encoding.container === 'webm') {
      lines.push('Este aparelho não grava MP4. Alguns apps de mensagem não aceitam WebM.');
    }
    info.textContent = lines.join(' ');

    // Compartilhar só aparece onde o sistema aceita mandar o arquivo para outro app.
    shareButton.hidden = !navigator.canShare?.({ files: [file] });
    result.showModal();
    void player.play().catch(() => undefined); // alguns navegadores só tocam depois de um toque
  }

  const onShare = async (): Promise<void> => {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: file.name });
    } catch (error) {
      // Fechar a janela de compartilhar sem escolher um app não é erro.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.error('Falha ao compartilhar o vídeo:', error);
      showToast('Não deu para compartilhar. Use "Baixar".');
    }
  };
  const onShareClick = (): void => void onShare();
  shareButton.addEventListener('click', onShareClick);

  const onDownload = (): void => {
    if (!file) return;
    downloadFile(file, file.name);
    showToast(`Vídeo ${file.name} salvo.`);
  };
  downloadButton.addEventListener('click', onDownload);

  const onClose = (): void => result.close();
  closeButton.addEventListener('click', onClose);

  // Ao fechar (botão ou Esc), solta o vídeo da memória.
  const onDialogClose = (): void => {
    player.pause();
    player.removeAttribute('src');
    player.load();
    if (url) URL.revokeObjectURL(url);
    url = null;
    file = null;
  };
  result.addEventListener('close', onDialogClose);

  return () => {
    recording?.abort();
    recordButton.removeEventListener('click', onRecordClick);
    cancelButton.removeEventListener('click', onCancel);
    window.removeEventListener('keydown', onKeyDown);
    shareButton.removeEventListener('click', onShareClick);
    downloadButton.removeEventListener('click', onDownload);
    closeButton.removeEventListener('click', onClose);
    result.removeEventListener('close', onDialogClose);
    if (result.open) result.close();
    detachDropdown();
  };
}

/**
 * Uma fileira de botões em que só um fica escolhido (como abas). Devolve `select`, para marcar a
 * escolha inicial.
 */
function segmented<T>(
  selector: string,
  options: { value: T; label: string }[],
  onPick: (value: T) => void,
): { select: (value: T) => void } {
  const container = getElement<HTMLElement>(selector);
  const buttons = options.map(({ value, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      select(value);
      onPick(value);
    });
    container.append(button);
    return { value, button };
  });
  const select = (value: T): void => {
    for (const item of buttons)
      item.button.setAttribute('aria-pressed', String(item.value === value));
  };
  return { select };
}

/** Tamanho de arquivo em português: "850 KB", "3,2 MB". */
function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}
