import { ProjectFormatError } from '@tattdraw/project-format';
import type { ProjectMeta } from '@tattdraw/project-format';
import type { Viewer } from '@tattdraw/viewer';
import { AutoSaver } from './autosave';
import type { SaveStatus } from './autosave';
import { getElement } from './dom';
import { setupDropdown } from './dropdown';
import {
  buildProjectFile,
  downloadFile,
  openProjectFile,
  openStoredProject,
} from './project-files';
import { openProjectStore } from './project-store';
import { showToast } from './toast';

export interface ProjectControls {
  /** Avisa que o projeto mudou (ligar em `onProjectChange` do viewer). */
  changed(): void;
  /** Grava agora no aparelho. Devolve `false` se não deu. */
  saveNow(): Promise<boolean>;
  /** Nome do projeto (pode ser vazio), para dar nome a arquivos como o vídeo. */
  getName(): string;
  detach(): void;
}

const STORAGE_FAILED =
  'Não deu para salvar neste aparelho. Use "Salvar arquivo" para não perder o desenho.';

/**
 * Painel "Projeto": nome, situação do salvamento, Novo, Abrir e Salvar arquivo.
 *
 * Também cuida do ciclo de vida do projeto:
 * 1. Ao abrir o app, lê o projeto guardado no aparelho e o mostra.
 * 2. Depois, salva sozinho no aparelho pouco depois de cada mudança (`AutoSaver`).
 * 3. Quando o app vai para o fundo (trocar de app, apagar a tela, fechar a aba), salva na hora.
 *
 * `onOpened` é chamado depois que outro projeto é aberto, para os painéis que não acompanham o
 * viewer sozinhos (o painel Corpo) se redesenharem.
 */
export function setupProjectPanel(viewer: Viewer, onOpened: () => void): ProjectControls {
  const nameInput = getElement<HTMLInputElement>('#project-name');
  const statusText = getElement<HTMLElement>('#project-status');
  const toggle = getElement<HTMLButtonElement>('#project-toggle');
  const newButton = getElement<HTMLButtonElement>('#project-new');
  const openButton = getElement<HTMLButtonElement>('#project-open');
  const exportButton = getElement<HTMLButtonElement>('#project-export');
  const fileInput = getElement<HTMLInputElement>('#project-file');
  const detachDropdown = setupDropdown('#project-toggle', '#project-panel');

  let meta: ProjectMeta = { name: '', createdAt: new Date().toISOString() };
  let saver: AutoSaver | null = null;
  let lastStatus: SaveStatus['kind'] = 'idle';

  const showStatus = (status: SaveStatus): void => {
    switch (status.kind) {
      case 'idle':
        statusText.textContent = 'Salva sozinho neste aparelho a cada mudança.';
        break;
      case 'pending':
      case 'saving':
        statusText.textContent = 'Salvando neste aparelho…';
        break;
      case 'saved':
        statusText.textContent = `Salvo neste aparelho às ${status.at.toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        })}.`;
        break;
      case 'error':
        statusText.textContent = STORAGE_FAILED;
        console.error('Falha ao salvar o projeto:', status.error);
        // Avisa uma vez, na hora em que começa a falhar; o ícone fica marcado até voltar a salvar.
        if (lastStatus !== 'error') showToast(STORAGE_FAILED);
        break;
    }
    toggle.classList.toggle('warn', status.kind === 'error');
    lastStatus = status.kind;
  };
  showStatus({ kind: 'idle' });

  const hasDrawing = (): boolean =>
    viewer.getProjectState().parts.some((part) => part.layers.some((layer) => !layer.blank));

  /** Depois de abrir ou começar outro projeto: mostra o nome e grava o novo no aparelho. */
  const adopt = (next: ProjectMeta): void => {
    meta = next;
    nameInput.value = next.name;
    onOpened();
    saver?.schedule();
    void saver?.flush();
  };

  // --- Abrir o app: lê o projeto guardado, depois começa a salvar sozinho ---
  void (async () => {
    try {
      const store = await openProjectStore();
      saver = new AutoSaver({
        source: viewer,
        store,
        getMeta: () => meta,
        onStatus: showStatus,
      });
      const stored = await store.load();
      // Abrimos sempre que houver um projeto guardado: começar a salvar sem abri-lo gravaria o
      // projeto vazio por cima dele.
      if (stored) {
        try {
          const manifest = await openStoredProject(viewer, stored);
          meta = { name: manifest.name, createdAt: manifest.createdAt };
          nameInput.value = manifest.name;
          saver.markSaved(viewer.getProjectState(), stored.images.keys());
          onOpened();
          showStatus({ kind: 'saved', at: new Date(manifest.updatedAt) });
        } catch (error) {
          // Um projeto guardado que não abre não pode travar o app: começamos um novo.
          console.error('Projeto guardado no aparelho não abriu:', error);
          showToast('O projeto salvo neste aparelho não abriu. Começamos um novo.');
          saver.markSaved(viewer.getProjectState(), stored.images.keys());
          saver.schedule();
        }
      }
      saver.start();
      // Pede ao navegador para não apagar os dados do app quando o espaço do aparelho apertar.
      void navigator.storage?.persist?.().catch(() => false);
    } catch (error) {
      console.error('Armazenamento do aparelho indisponível:', error);
      saver = null;
      showStatus({ kind: 'error', error });
    }
  })();

  // --- Nome ---
  const onNameInput = (): void => {
    meta = { ...meta, name: nameInput.value.trim() };
    saver?.schedule();
  };
  nameInput.addEventListener('input', onNameInput);

  // --- Novo ---
  const onNew = (): void => {
    if (
      hasDrawing() &&
      !window.confirm(
        'Começar um projeto novo?\n\nO desenho atual será apagado deste aparelho. ' +
          'Use "Salvar arquivo" antes se quiser guardá-lo.',
      )
    ) {
      return;
    }
    viewer.resetProject();
    adopt({ name: '', createdAt: new Date().toISOString() });
    showToast('Projeto novo.');
  };
  newButton.addEventListener('click', onNew);

  // --- Abrir arquivo ---
  const onOpenClick = (): void => fileInput.click();
  const onFileChosen = async (): Promise<void> => {
    const file = fileInput.files?.[0];
    fileInput.value = ''; // permite escolher o mesmo arquivo de novo
    if (!file) return;
    if (
      hasDrawing() &&
      !window.confirm(
        `Abrir "${file.name}"?\n\nO desenho atual será substituído neste aparelho. ` +
          'Use "Salvar arquivo" antes se quiser guardá-lo.',
      )
    ) {
      return;
    }
    openButton.disabled = true;
    try {
      const manifest = await openProjectFile(viewer, file);
      adopt({ name: manifest.name, createdAt: manifest.createdAt });
      showToast(manifest.name ? `Projeto "${manifest.name}" aberto.` : 'Projeto aberto.');
    } catch (error) {
      console.error('Falha ao abrir o arquivo:', error);
      showToast(
        error instanceof ProjectFormatError ? error.message : 'Não deu para abrir este arquivo.',
      );
    } finally {
      openButton.disabled = false;
    }
  };
  const onFileChange = (): void => void onFileChosen();
  openButton.addEventListener('click', onOpenClick);
  fileInput.addEventListener('change', onFileChange);

  // --- Salvar arquivo ---
  const onExport = async (): Promise<void> => {
    exportButton.disabled = true;
    try {
      const { blob, fileName } = await buildProjectFile(viewer, meta);
      downloadFile(blob, fileName);
      showToast(`Arquivo ${fileName} salvo.`);
    } catch (error) {
      console.error('Falha ao montar o arquivo:', error);
      showToast('Não deu para salvar o arquivo.');
    } finally {
      exportButton.disabled = false;
    }
  };
  const onExportClick = (): void => void onExport();
  exportButton.addEventListener('click', onExportClick);

  // --- Salvar na hora quando o app vai para o fundo ---
  const onHide = (): void => {
    if (document.visibilityState === 'hidden') void saver?.flush();
  };
  const onPageHide = (): void => void saver?.flush();
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onPageHide);

  return {
    changed: () => saver?.schedule(),
    getName: () => meta.name,
    async saveNow() {
      if (!saver) return false;
      saver.schedule();
      await saver.flush();
      return lastStatus === 'saved';
    },
    detach() {
      nameInput.removeEventListener('input', onNameInput);
      newButton.removeEventListener('click', onNew);
      openButton.removeEventListener('click', onOpenClick);
      fileInput.removeEventListener('change', onFileChange);
      exportButton.removeEventListener('click', onExportClick);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      void saver?.flush();
      saver?.dispose();
      detachDropdown();
    },
  };
}
