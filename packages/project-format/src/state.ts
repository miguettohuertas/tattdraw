import type { BodySex, LimbMeasurements, PartId } from '@tattdraw/body';
import { layerImagePath, PROJECT_FORMAT, PROJECT_VERSION } from './manifest';
import type { ProjectManifest } from './manifest';

/**
 * O projeto como está aberto agora, sem os pixels. É o que o viewer informa para salvar.
 *
 * `revision` muda toda vez que os pixels de uma camada mudam: comparando com a revisão que já foi
 * gravada, sabemos quais camadas precisam virar PNG de novo.
 */
export interface ProjectState {
  bodySex: BodySex;
  currentPart: PartId;
  textureSize: number;
  parts: PartState[];
}

export interface PartState {
  id: PartId;
  measurements: LimbMeasurements | null;
  activeLayerId: string;
  layers: LayerState[];
}

export interface LayerState {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  /** Verdadeiro se a camada está toda transparente (não precisa de PNG). */
  blank: boolean;
  revision: number;
}

/** Dados do projeto que não vêm do desenho. */
export interface ProjectMeta {
  name: string;
  createdAt: string;
}

/** Monta o `project.json` a partir do que está aberto. */
export function manifestFromState(
  state: ProjectState,
  meta: ProjectMeta,
  now: Date = new Date(),
): ProjectManifest {
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    name: meta.name,
    createdAt: meta.createdAt,
    updatedAt: now.toISOString(),
    textureSize: state.textureSize,
    bodySex: state.bodySex,
    currentPart: state.currentPart,
    parts: state.parts.map((part) => ({
      id: part.id,
      measurements: part.measurements && { ...part.measurements },
      activeLayerId: part.activeLayerId,
      layers: part.layers.map((layer) => ({
        id: layer.id,
        name: layer.name,
        visible: layer.visible,
        opacity: layer.opacity,
        image: layer.blank ? null : layerImagePath(part.id, layer.id),
      })),
    })),
  };
}

/** Uma camada que precisa ser gravada como PNG. */
export interface ImageToWrite {
  path: string;
  partId: PartId;
  layerId: string;
  revision: number;
}

export interface SavePlan {
  /** Camadas novas ou que mudaram desde a última gravação. */
  write: ImageToWrite[];
  /** Imagens gravadas antes que não fazem mais parte do projeto (camada excluída ou limpa). */
  remove: string[];
}

/**
 * Decide o que gravar, comparando o projeto aberto com o que já está salvo.
 *
 * `saved` diz, para cada imagem já gravada, de qual revisão ela é. Uma camada só vira PNG de
 * novo se a revisão mudou; assim, um traço numa camada não obriga a regravar as outras.
 */
export function planSave(state: ProjectState, saved: ReadonlyMap<string, number>): SavePlan {
  const write: ImageToWrite[] = [];
  const keep = new Set<string>();
  for (const part of state.parts) {
    for (const layer of part.layers) {
      if (layer.blank) continue;
      const path = layerImagePath(part.id, layer.id);
      keep.add(path);
      if (saved.get(path) !== layer.revision) {
        write.push({ path, partId: part.id, layerId: layer.id, revision: layer.revision });
      }
    }
  }
  const remove = [...saved.keys()].filter((path) => !keep.has(path));
  return { write, remove };
}

/**
 * Nome sugerido para o arquivo exportado: `maria-silva-2026-12-07.tattdraw`.
 * Sem acentos, espaços ou símbolos, para funcionar em qualquer sistema e ao mandar por mensagem.
 * Outra `extension` (com o ponto) serve para os arquivos que saem do projeto, como o vídeo.
 */
export function projectFileName(
  name: string,
  date: Date = new Date(),
  extension: string = PROJECT_EXTENSION,
): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  const day = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
  return `${slug || 'projeto'}-${day}${extension}`;
}

export const PROJECT_EXTENSION = '.tattdraw';
