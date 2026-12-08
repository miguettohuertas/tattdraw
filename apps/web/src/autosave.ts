import { layerImagePath, manifestFromState, planSave } from '@tattdraw/project-format';
import type { ProjectMeta, ProjectState } from '@tattdraw/project-format';
import type { ProjectStore } from './project-store';

/** Situação do salvamento, para mostrar ao usuário. */
export type SaveStatus =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: Date }
  | { kind: 'error'; error: unknown };

export interface AutoSaverOptions {
  /** De onde vem o projeto aberto (o viewer). */
  source: {
    getProjectState(): ProjectState;
    encodeLayer(partId: ProjectState['currentPart'], layerId: string): Promise<Blob>;
  };
  store: ProjectStore;
  getMeta: () => ProjectMeta;
  /** Quanto esperar depois da última mudança antes de gravar. */
  delayMs?: number;
  onStatus?: (status: SaveStatus) => void;
}

/** Espera padrão: o bastante para juntar um traço e o próximo, curto para não perder nada. */
const DEFAULT_DELAY_MS = 1500;
/** Depois de uma falha, tenta de novo sozinho depois deste tempo. */
const RETRY_MS = 15_000;

/**
 * Salva o projeto no aparelho sozinho, pouco depois de cada mudança.
 *
 * - Espera `delayMs` sem mudanças antes de gravar: uma sequência de traços vira uma gravação só.
 * - Grava só as camadas que mudaram desde a última vez (`planSave`), porque transformar uma
 *   camada em PNG custa dezenas de milissegundos.
 * - Nunca grava duas vezes ao mesmo tempo. Se algo mudar durante uma gravação, grava de novo
 *   logo depois.
 * - Se a gravação falhar, a mudança continua pendente: tenta de novo na próxima mudança ou
 *   depois de `RETRY_MS`.
 */
export class AutoSaver {
  /** Revisão de cada imagem que está gravada no aparelho (veja `planSave`). */
  private readonly saved = new Map<string, number>();
  private readonly delayMs: number;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private dirty = false;
  private enabled = false;

  constructor(private readonly options: AutoSaverOptions) {
    this.delayMs = options.delayMs ?? DEFAULT_DELAY_MS;
  }

  /** Começa a salvar. Antes disso, as mudanças só ficam marcadas (o projeto ainda está abrindo). */
  start(): void {
    this.enabled = true;
    if (this.dirty) this.schedule();
  }

  /** Para de salvar sozinho (por exemplo, se o armazenamento do aparelho falhou de vez). */
  stop(): void {
    this.enabled = false;
    clearTimeout(this.timer);
  }

  /** Avisa que o projeto mudou. Grava daqui a pouco, se nada mais mudar. */
  schedule(): void {
    this.dirty = true;
    if (!this.enabled) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delayMs);
    this.setStatus({ kind: 'pending' });
  }

  /**
   * Grava agora o que estiver pendente (por exemplo, quando o app vai para o fundo).
   * A promessa termina quando tudo o que mudou até a chamada estiver gravado, ou a gravação
   * falhar.
   */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    while (this.running) await this.running;
    if (!this.dirty || !this.enabled) return;
    this.running = this.saveOnce().finally(() => {
      this.running = null;
    });
    await this.running;
  }

  /**
   * Diz o que já está gravado, logo depois de abrir o projeto guardado no aparelho.
   * `storedPaths` são todas as imagens guardadas; as que o projeto não usa serão apagadas na
   * próxima gravação.
   */
  markSaved(state: ProjectState, storedPaths: Iterable<string>): void {
    this.saved.clear();
    for (const path of storedPaths) this.saved.set(path, -1);
    for (const part of state.parts) {
      for (const layer of part.layers) {
        if (!layer.blank) this.saved.set(layerImagePath(part.id, layer.id), layer.revision);
      }
    }
    this.dirty = false;
  }

  dispose(): void {
    this.stop();
    this.options.onStatus = undefined;
  }

  private async saveOnce(): Promise<void> {
    const { source, store, getMeta } = this.options;
    this.dirty = false;
    this.setStatus({ kind: 'saving' });
    try {
      const state = source.getProjectState();
      const plan = planSave(state, this.saved);
      // Pedimos todos os PNGs de uma vez, sem esperar entre um e outro: assim todos saem do
      // mesmo instante do desenho.
      const blobs = await Promise.all(
        plan.write.map((item) => source.encodeLayer(item.partId, item.layerId)),
      );
      const write = new Map(plan.write.map((item, i) => [item.path, blobs[i] as Blob]));
      await store.save(manifestFromState(state, getMeta()), write, plan.remove);

      for (const item of plan.write) this.saved.set(item.path, item.revision);
      for (const path of plan.remove) this.saved.delete(path);
      this.setStatus(this.dirty ? { kind: 'pending' } : { kind: 'saved', at: new Date() });
    } catch (error) {
      this.dirty = true;
      this.setStatus({ kind: 'error', error });
      if (this.enabled) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.flush(), RETRY_MS);
      }
    }
  }

  private setStatus(status: SaveStatus): void {
    this.options.onStatus?.(status);
  }
}
