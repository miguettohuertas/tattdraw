import { CanvasTexture, SRGBColorSpace } from 'three';
import {
  activeIndexAfterRemoval,
  clampOpacity,
  History,
  includeEllipse,
  moveItem,
  moveTarget,
  nextLayerName,
  toPixelRect,
} from '@tattdraw/paint-engine';
import type { Bounds, LayerInfo, PixelRect } from '@tattdraw/paint-engine';

export type BrushTool = 'pen' | 'eraser';

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
}

export interface LayersState {
  /** Camadas de baixo para cima (o índice 0 é a mais de baixo). */
  layers: LayerInfo[];
  activeId: string;
  /** Falso quando o limite de camadas foi atingido. */
  canAdd: boolean;
}

/** Uma camada: as informações (nome, visível, opacidade) mais o canvas com os pixels. */
interface Layer {
  info: LayerInfo;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Verdadeiro enquanto a camada está toda transparente (evita "limpar" repetido). */
  blank: boolean;
  /** Muda a cada alteração dos pixels: diz ao salvamento quais camadas regravar. */
  revision: number;
}

/** Uma camada como o salvamento a vê: as informações, sem os pixels. */
export interface LayerSnapshot extends LayerInfo {
  blank: boolean;
  revision: number;
}

export interface SurfaceSnapshot {
  activeId: string;
  /** De baixo para cima. */
  layers: LayerSnapshot[];
}

/** Uma camada lida de um projeto salvo. `image` é `null` para camada vazia. */
export interface LayerToLoad extends LayerInfo {
  image: CanvasImageSource | null;
}

/**
 * Contador de revisões, único no app inteiro. Um número que nunca se repete evita confundir uma
 * camada nova com uma antiga de mesmo id (por exemplo, depois de abrir outro projeto).
 */
let lastRevision = 0;
const nextRevision = (): number => ++lastRevision;

/**
 * Um item do histórico. Cada item diz como VOLTAR um passo; ao ser aplicado, devolve o item
 * inverso (veja `History` no paint-engine).
 */
type Entry =
  /**
   * Devolver estes pixels a uma camada (traço, borracha ou limpar). São vários retângulos porque
   * um traço que cruza uma costura cai em lugares distantes da textura.
   */
  | { kind: 'patch'; layerId: string; parts: PatchPart[] }
  /** Recolocar uma camada excluída na posição `index`. */
  | { kind: 'restore-layer'; layer: Layer; index: number }
  /** Tirar uma camada da pilha (desfaz "nova camada"; refaz "excluir"). */
  | { kind: 'delete-layer'; layerId: string };

interface PatchPart {
  x: number;
  y: number;
  pixels: HTMLCanvasElement;
}

/** Um pedaço de traço já desenhado, para juntar à camada (veja `BrushProjector`). */
export interface PaintedPatch {
  /** Pedaço do mapa de textura em que ele cai. */
  island: number;
  x: number;
  y: number;
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

/** Limites do histórico: até 50 ações ou 128 MB, o que vier primeiro. */
const MAX_UNDO_STEPS = 50;
const MAX_UNDO_BYTES = 128 * 1024 * 1024;
const BYTES_PER_PIXEL = 4;

/** Cada camada ocupa size² × 4 bytes (16 MB em 2048 px, 64 MB em 4096 px). */
const MAX_LAYERS_SMALL_TEXTURE = 8;
const MAX_LAYERS_LARGE_TEXTURE = 4;

/**
 * Superfície de pintura: a pele mais uma pilha de camadas transparentes, combinadas num
 * <canvas> que serve de textura para o modelo.
 *
 * Os canvas envolvidos:
 * - `layer.canvas` (um por camada): transparente, recebe os carimbos do pincel.
 * - `composite`: cor da pele + camadas visíveis, de baixo para cima. É a textura do modelo.
 * - `backup`: cópia da camada em que se está pintando, como estava ANTES do traço atual.
 *
 * - `underlay` (opcional): o que foi desenhado em outras peças do mesmo corpo, entre a pele e as
 *   camadas. Só aparece; não se edita aqui.
 *
 * O fluxo de um traço:
 * 1. O raio da câmera atinge o modelo em cada ponto do traço (paint-input.ts).
 * 2. O `BrushProjector` calcula que pixels da textura ficam perto do traço, medindo na pele.
 * 3. Juntamos esses pixels à camada ativa. O pincel pinta; a borracha torna transparente.
 * 4. Uma vez por quadro (`flush`), recombinamos só o retângulo que mudou e avisamos o three.js
 *    para reenviar a textura à GPU.
 *
 * O desfazer guarda recortes da camada (docs/adr/0005) e também as camadas criadas e excluídas
 * (docs/adr/0006).
 */
export class PaintSurface {
  readonly texture: CanvasTexture;
  readonly size: number;
  /** Cor da pele: o fundo, por baixo de todas as camadas. */
  private readonly baseColor: string;
  readonly maxLayers: number;

  /** Chamado sempre que muda o que dá para desfazer ou refazer (para atualizar os botões). */
  onHistoryChange: ((state: HistoryState) => void) | null = null;
  /** Chamado sempre que a pilha de camadas muda (para redesenhar o painel). */
  onLayersChange: ((state: LayersState) => void) | null = null;
  /** Chamado quando alguém tenta pintar numa camada oculta. */
  onPaintBlocked: (() => void) | null = null;
  /** Chamado sempre que algo que vai para o projeto salvo muda (pixels, camadas, opacidade...). */
  onChange: (() => void) | null = null;

  private readonly composite: HTMLCanvasElement;
  private readonly compositeCtx: CanvasRenderingContext2D;
  private readonly backup: HTMLCanvasElement;
  private readonly backupCtx: CanvasRenderingContext2D;
  /** De qual camada o `backup` é cópia neste momento. */
  private backupLayer: Layer | null = null;

  private layers: Layer[] = [];
  private active: Layer;
  private nextLayerNumber = 1;

  private readonly history = new History<Entry>({
    maxEntries: MAX_UNDO_STEPS,
    maxCost: MAX_UNDO_BYTES,
    costOf: (entry) => this.costOf(entry),
  });

  /** Camada que está recebendo o traço em andamento (`null` fora de um traço). */
  private strokeLayer: Layer | null = null;
  private strokeActive = false;
  /** Região mexida pelo traço, por pedaço do mapa de textura. */
  private readonly strokeBounds = new Map<number, Bounds>();
  private underlay: HTMLCanvasElement | null = null;
  /** Região do `composite` que precisa ser recombinada no próximo quadro. */
  private pending: Bounds | null = null;

  constructor(size: number, baseColor: string) {
    this.size = size;
    this.baseColor = baseColor;
    this.maxLayers = size > 2048 ? MAX_LAYERS_LARGE_TEXTURE : MAX_LAYERS_SMALL_TEXTURE;

    [this.composite, this.compositeCtx] = createCanvas(size, size);
    [this.backup, this.backupCtx] = createCanvas(size, size);

    this.texture = new CanvasTexture(this.composite);
    this.texture.colorSpace = SRGBColorSpace;

    this.active = this.createLayer();
    this.layers.push(this.active);
    this.invalidateAll();
  }

  get historyState(): HistoryState {
    return { canUndo: this.history.canUndo, canRedo: this.history.canRedo };
  }

  get layersState(): LayersState {
    return {
      layers: this.layers.map((layer) => ({ ...layer.info })),
      activeId: this.active.info.id,
      canAdd: this.layers.length < this.maxLayers,
    };
  }

  /** O que o salvamento precisa saber, sem copiar pixels. */
  get snapshot(): SurfaceSnapshot {
    return {
      activeId: this.active.info.id,
      layers: this.layers.map((layer) => ({
        ...layer.info,
        blank: layer.blank,
        revision: layer.revision,
      })),
    };
  }

  // ----------------------------------------------------------------------------------------
  // Pintura
  // ----------------------------------------------------------------------------------------

  /** Marca o começo de uma ação que poderá ser desfeita de uma vez só (um traço inteiro). */
  beginStroke(): void {
    this.strokeActive = true;
    this.strokeBounds.clear();

    if (!this.active.info.visible) {
      // Pintar sem ver o resultado só confunde: avisamos e ignoramos o traço.
      this.strokeLayer = null;
      this.onPaintBlocked?.();
      return;
    }
    this.strokeLayer = this.active;
    this.syncBackup(this.active);
  }

  /** Verdadeiro quando o traço em andamento com `tool` pode mudar algum pixel. */
  accepts(tool: BrushTool): boolean {
    // Apagar numa camada vazia não muda nada: não vale gastar um passo do histórico com isso.
    return this.strokeLayer !== null && !(tool === 'eraser' && this.strokeLayer.blank);
  }

  /** Junta à camada ativa os pedaços de traço calculados pelo `BrushProjector`. */
  paint(patches: readonly PaintedPatch[], tool: BrushTool): void {
    const layer = this.strokeLayer;
    if (!layer || !this.accepts(tool) || patches.length === 0) return;

    const { ctx } = layer;
    // 'destination-out' faz o desenho APAGAR o que está embaixo dele (deixa transparente),
    // em vez de pintar por cima. É assim que a borracha revela as camadas de baixo e a pele.
    ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    for (const { island, x, y, width, height, image } of patches) {
      ctx.drawImage(image, 0, 0, width, height, x, y, width, height);
      const [cx, cy, rx, ry] = [x + width / 2, y + height / 2, width / 2, height / 2];
      const bounds = includeEllipse(this.strokeBounds.get(island) ?? null, cx, cy, rx, ry);
      this.strokeBounds.set(island, bounds);
      this.pending = includeEllipse(this.pending, cx, cy, rx, ry);
    }
    ctx.globalCompositeOperation = 'source-over';

    if (tool === 'pen') layer.blank = false;
    layer.revision = nextRevision();
  }

  /** Fecha a ação aberta por `beginStroke` e a registra no histórico. */
  endStroke(): void {
    if (!this.strokeActive) return;
    this.strokeActive = false;

    const layer = this.strokeLayer;
    const rects = [...this.strokeBounds.values()]
      .map((bounds) => toPixelRect(bounds, this.size, this.size))
      .filter((rect) => rect !== null);
    this.strokeLayer = null;
    this.strokeBounds.clear();
    if (!layer || rects.length === 0) return; // o traço não chegou a pintar nada

    this.commit(layer, rects);
  }

  /** Apaga tudo da camada ativa. Também pode ser desfeito. */
  clear(): void {
    const layer = this.active;
    if (this.strokeActive || layer.blank) return;

    this.syncBackup(layer);
    layer.ctx.clearRect(0, 0, this.size, this.size);
    layer.blank = true;
    layer.revision = nextRevision();
    this.commit(layer, [this.fullRect]);
  }

  // ----------------------------------------------------------------------------------------
  // Desenho das outras peças
  // ----------------------------------------------------------------------------------------

  /** Mostra uma imagem entre a pele e as camadas (`null` tira). Não entra no projeto salvo. */
  setUnderlay(image: HTMLCanvasElement | null): void {
    if (!image && !this.underlay) return;
    this.underlay = image;
    this.invalidateAll();
  }

  /** Verdadeiro se não há nada aqui que valha guardar: nem desenho, nem algo para desfazer. */
  get untouched(): boolean {
    const { canUndo, canRedo } = this.historyState;
    return !canUndo && !canRedo && this.layers.every((layer) => layer.blank);
  }

  /** As camadas visíveis juntas, sem a pele. `null` se não há nada para ver. */
  flatten(): HTMLCanvasElement | null {
    const seen = this.layers.filter(
      ({ info, blank }) => !blank && info.visible && info.opacity > 0,
    );
    if (seen.length === 0) return null;
    const [canvas, ctx] = createCanvas(this.size, this.size);
    for (const layer of seen) {
      ctx.globalAlpha = layer.info.opacity;
      ctx.drawImage(layer.canvas, 0, 0);
    }
    return canvas;
  }

  // ----------------------------------------------------------------------------------------
  // Camadas
  // ----------------------------------------------------------------------------------------

  /** Cria uma camada vazia logo acima da ativa e passa a pintar nela. */
  addLayer(): boolean {
    if (this.strokeActive || this.layers.length >= this.maxLayers) return false;

    const layer = this.createLayer();
    this.layers.splice(this.layers.indexOf(this.active) + 1, 0, layer);
    this.active = layer;
    // Desfazer "nova camada" é tirar a camada da pilha.
    this.history.push({ kind: 'delete-layer', layerId: layer.info.id });
    this.notifyLayers();
    this.notifyHistory();
    return true;
  }

  /**
   * Coloca uma imagem (do tamanho da textura) numa camada nova, acima da ativa, com o nome dado.
   * Conta como UMA ação no histórico: desfazer tira a camada inteira.
   *
   * Se o limite de camadas já foi atingido, a imagem vai para a camada ativa (também uma ação só).
   * Devolve onde a imagem foi parar, ou `null` se não deu para aplicar agora.
   */
  addImageLayer(image: HTMLCanvasElement, name: string): 'new-layer' | 'active-layer' | null {
    if (this.strokeActive) return null;

    if (this.layers.length >= this.maxLayers) {
      const layer = this.active;
      this.syncBackup(layer);
      layer.ctx.drawImage(image, 0, 0, this.size, this.size);
      layer.blank = false;
      layer.revision = nextRevision();
      this.commit(layer, [this.fullRect]);
      return 'active-layer';
    }

    const layer = this.createLayer();
    layer.info.name = name;
    layer.ctx.drawImage(image, 0, 0, this.size, this.size);
    layer.blank = false;
    this.layers.splice(this.layers.indexOf(this.active) + 1, 0, layer);
    this.active = layer;
    // Desfazer tira a camada; refazer a recoloca com os pixels (veja `applyEntry`).
    this.history.push({ kind: 'delete-layer', layerId: layer.info.id });
    this.invalidateAll();
    this.notifyLayers();
    this.notifyHistory();
    return 'new-layer';
  }

  /** Exclui uma camada (sempre sobra pelo menos uma). Pode ser desfeito. */
  removeLayer(id: string): boolean {
    if (this.strokeActive || this.layers.length <= 1 || !this.findLayer(id)) return false;

    this.history.push(this.detachLayer(id));
    this.notifyLayers();
    this.notifyHistory();
    return true;
  }

  selectLayer(id: string): void {
    const layer = this.findLayer(id);
    if (!layer || layer === this.active || this.strokeActive) return;
    this.active = layer;
    this.notifyLayers();
  }

  setLayerVisible(id: string, visible: boolean): void {
    const layer = this.findLayer(id);
    if (!layer || layer.info.visible === visible) return;
    layer.info.visible = visible;
    this.invalidateAll();
    this.notifyLayers();
  }

  setLayerOpacity(id: string, opacity: number): void {
    const layer = this.findLayer(id);
    if (!layer) return;
    layer.info.opacity = clampOpacity(opacity);
    this.invalidateAll();
    this.notifyLayers();
  }

  /** Move uma camada na pilha: `delta` +1 sobe uma posição, -1 desce. */
  moveLayer(id: string, delta: number): void {
    const from = this.layers.findIndex((layer) => layer.info.id === id);
    if (from < 0 || this.strokeActive) return;
    const to = moveTarget(this.layers.length, from, delta);
    if (to === from) return;
    this.layers = moveItem(this.layers, from, to);
    this.invalidateAll();
    this.notifyLayers();
  }

  // ----------------------------------------------------------------------------------------
  // Projeto salvo
  // ----------------------------------------------------------------------------------------

  /**
   * Troca todas as camadas pelas de um projeto salvo. O histórico recomeça vazio: os passos de
   * desfazer não são guardados no projeto (veja docs/adr/0010).
   * As imagens são esticadas para o tamanho desta textura, se o projeto foi salvo em outro.
   */
  load(layers: readonly LayerToLoad[], activeId: string): void {
    if (layers.length === 0) throw new Error('Um projeto precisa de pelo menos uma camada');
    this.strokeActive = false;
    this.strokeLayer = null;
    this.strokeBounds.clear();
    this.backupLayer = null;
    this.history.clear();

    this.layers = layers.map(({ image, ...info }) => {
      const [canvas, ctx] = createCanvas(this.size, this.size);
      if (image) ctx.drawImage(image, 0, 0, this.size, this.size);
      return { info: { ...info }, canvas, ctx, blank: !image, revision: nextRevision() };
    });
    this.active = this.findLayer(activeId) ?? (this.layers[this.layers.length - 1] as Layer);
    // Os ids "layer-N" continuam únicos: a próxima camada nova pega um número acima dos salvos.
    this.nextLayerNumber =
      Math.max(
        0,
        ...this.layers.map((layer) => Number(/^layer-(\d+)$/.exec(layer.info.id)?.[1] ?? 0)),
      ) + 1;
    this.invalidateAll();
    this.notifyLayers();
    this.notifyHistory();
  }

  /**
   * Codifica os pixels de uma camada como PNG.
   * O navegador copia os pixels na hora da chamada e codifica depois, sem travar a tela; um traço
   * feito durante a codificação não entra nesta imagem (e muda a revisão, então será gravado na
   * próxima vez).
   */
  encodeLayer(id: string): Promise<Blob> {
    const layer = this.findLayer(id);
    if (!layer) return Promise.reject(new Error(`Camada ${id} não existe`));
    return new Promise((resolve, reject) => {
      layer.canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Não deu para codificar a camada ${id}`));
      }, 'image/png');
    });
  }

  // ----------------------------------------------------------------------------------------
  // Histórico
  // ----------------------------------------------------------------------------------------

  undo(): boolean {
    if (this.strokeActive) return false;
    const done = this.history.undo((entry) => this.applyEntry(entry));
    if (done) this.notifyHistory();
    return done;
  }

  redo(): boolean {
    if (this.strokeActive) return false;
    const done = this.history.redo((entry) => this.applyEntry(entry));
    if (done) this.notifyHistory();
    return done;
  }

  // ----------------------------------------------------------------------------------------
  // Ciclo de vida
  // ----------------------------------------------------------------------------------------

  /**
   * Recombina a região que mudou e envia a textura para a GPU. Chamar uma vez por quadro:
   * enviar a cada carimbo repetiria o envio (até 64 MB numa textura de 4096 px) dezenas de
   * vezes por quadro.
   */
  flush(): void {
    if (!this.pending) return;
    const rect = toPixelRect(this.pending, this.size, this.size);
    this.pending = null;
    if (!rect) return;

    const ctx = this.compositeCtx;
    const { x, y, width, height } = rect;
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.baseColor;
    ctx.fillRect(x, y, width, height);
    if (this.underlay) {
      ctx.drawImage(this.underlay, x, y, width, height, x, y, width, height);
    }
    for (const layer of this.layers) {
      if (!layer.info.visible || layer.info.opacity === 0) continue;
      ctx.globalAlpha = layer.info.opacity;
      ctx.drawImage(layer.canvas, x, y, width, height, x, y, width, height);
    }
    ctx.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.onHistoryChange = null;
    this.onLayersChange = null;
    this.onPaintBlocked = null;
    this.onChange = null;
    this.history.clear();
    this.texture.dispose();
  }

  // ----------------------------------------------------------------------------------------
  // Partes internas
  // ----------------------------------------------------------------------------------------

  private createLayer(): Layer {
    const [canvas, ctx] = createCanvas(this.size, this.size);
    const number = this.nextLayerNumber++;
    return {
      info: {
        id: `layer-${number}`,
        name: nextLayerName(this.layers.map((layer) => layer.info)),
        visible: true,
        opacity: 1,
      },
      canvas,
      ctx,
      blank: true,
      revision: nextRevision(),
    };
  }

  private findLayer(id: string): Layer | undefined {
    return this.layers.find((layer) => layer.info.id === id);
  }

  /**
   * Registra no histórico o que mudou em `rects` e atualiza o backup.
   * O backup ainda tem a camada como era antes: esse recorte é o que o desfazer devolve.
   */
  private commit(layer: Layer, rects: PixelRect[]): void {
    // Primeiro todos os recortes, depois o backup: os retângulos podem se sobrepor.
    const parts = rects.map((rect) => ({
      x: rect.x,
      y: rect.y,
      pixels: copyRegion(this.backup, rect),
    }));
    this.history.push({ kind: 'patch', layerId: layer.info.id, parts });
    for (const rect of rects) {
      pasteRegion(this.backupCtx, layer.canvas, rect);
      this.invalidate(rect);
    }
    this.notifyHistory();
  }

  /** Aplica um item do histórico e devolve o item inverso. Vale para desfazer e para refazer. */
  private applyEntry(entry: Entry): Entry {
    switch (entry.kind) {
      case 'patch': {
        const layer = this.findLayer(entry.layerId);
        if (!layer)
          throw new Error(`Histórico aponta para a camada ${entry.layerId}, que não existe`);
        this.syncBackup(layer);
        const rectOf = ({ x, y, pixels }: PatchPart): PixelRect => ({
          x,
          y,
          width: pixels.width,
          height: pixels.height,
        });
        const current = entry.parts.map((part) => ({
          ...part,
          pixels: copyRegion(this.backup, rectOf(part)),
        }));
        for (const part of entry.parts) {
          const rect = rectOf(part);
          pasteRegion(layer.ctx, part.pixels, rect, 0, 0);
          pasteRegion(this.backupCtx, part.pixels, rect, 0, 0);
          this.invalidate(rect);
        }
        layer.blank = false;
        layer.revision = nextRevision();
        return { ...entry, parts: current };
      }
      case 'restore-layer': {
        this.layers.splice(entry.index, 0, entry.layer);
        this.active = entry.layer;
        this.invalidateAll();
        this.notifyLayers();
        return { kind: 'delete-layer', layerId: entry.layer.info.id };
      }
      case 'delete-layer': {
        const inverse = this.detachLayer(entry.layerId);
        this.notifyLayers();
        return inverse;
      }
    }
  }

  /** Tira uma camada da pilha e devolve o item de histórico que a recoloca. */
  private detachLayer(id: string): Entry {
    const index = this.layers.findIndex((layer) => layer.info.id === id);
    const layer = this.layers[index];
    if (!layer) throw new Error(`Camada ${id} não existe`);

    this.layers.splice(index, 1);
    if (this.active === layer) {
      const next = this.layers[activeIndexAfterRemoval(this.layers.length, index)];
      if (!next) throw new Error('A pilha de camadas não pode ficar vazia');
      this.active = next;
    }
    if (this.backupLayer === layer) this.backupLayer = null;
    this.invalidateAll();
    return { kind: 'restore-layer', layer, index };
  }

  /**
   * Garante que o backup seja uma cópia fiel de `layer`.
   * Existe um backup só, compartilhado: manter um por camada dobraria a memória de todas.
   * A cópia completa só acontece ao trocar de camada; entre traços na mesma camada, o backup
   * já está em dia.
   */
  private syncBackup(layer: Layer): void {
    if (this.backupLayer === layer) return;
    pasteRegion(this.backupCtx, layer.canvas, { x: 0, y: 0, width: this.size, height: this.size });
    this.backupLayer = layer;
  }

  private costOf(entry: Entry): number {
    switch (entry.kind) {
      case 'patch':
        return entry.parts.reduce(
          (total, { pixels }) => total + pixels.width * pixels.height * BYTES_PER_PIXEL,
          0,
        );
      case 'restore-layer':
        return this.size * this.size * BYTES_PER_PIXEL; // a camada excluída continua na memória
      case 'delete-layer':
        return 0;
    }
  }

  private invalidate(rect: PixelRect): void {
    this.pending = includeEllipse(
      this.pending,
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
      rect.width / 2,
      rect.height / 2,
    );
  }

  private invalidateAll(): void {
    this.invalidate(this.fullRect);
  }

  private get fullRect(): PixelRect {
    return { x: 0, y: 0, width: this.size, height: this.size };
  }

  // Toda mudança que o usuário vê passa por um destes avisos, então eles também avisam o
  // salvamento (`onChange`). Avisar duas vezes não custa nada: o salvamento espera um pouco.
  private notifyHistory(): void {
    this.onHistoryChange?.(this.historyState);
    this.onChange?.();
  }

  private notifyLayers(): void {
    this.onLayersChange?.(this.layersState);
    this.onChange?.();
  }
}

function createCanvas(
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador não oferece canvas 2D');
  return [canvas, ctx];
}

/** Copia um retângulo de `source` para um canvas novo, do tamanho do retângulo. */
function copyRegion(source: HTMLCanvasElement, rect: PixelRect): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(rect.width, rect.height);
  ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
  return canvas;
}

/**
 * Substitui o retângulo `rect` de `target` pelos pixels de `source`.
 * `sourceX`/`sourceY` dizem onde o retângulo começa em `source` (por padrão, na mesma posição).
 *
 * Limpamos antes de desenhar porque as camadas são transparentes: desenhar por cima MISTURARIA
 * os pixels novos com os antigos, e o que queremos é trocar uns pelos outros, exatamente.
 * Fazemos isso com drawImage, e não com getImageData/putImageData, porque estes convertem os
 * pixels semitransparentes das bordas e perdem precisão a cada ida e volta.
 */
function pasteRegion(
  target: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  rect: PixelRect,
  sourceX = rect.x,
  sourceY = rect.y,
): void {
  const { x, y, width, height } = rect;
  target.clearRect(x, y, width, height);
  target.drawImage(source, sourceX, sourceY, width, height, x, y, width, height);
}
