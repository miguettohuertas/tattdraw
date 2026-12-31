import { BODY_PARTS, clampBodyMeasurements, isPieceId } from '@tattdraw/body';
import type { BodyPartId, BodySex, LimbMeasurements, PartId } from '@tattdraw/body';

/**
 * O "índice" de um projeto: tudo o que não é imagem. Vira o arquivo `project.json` dentro do
 * `.tattdraw` e o registro do projeto no armazenamento do aparelho.
 *
 * Os pixels de cada camada ficam à parte, num PNG por camada (`LayerManifest.image`). A malha do
 * corpo não é guardada: ela vem do app (corpo realista) ou é refeita a partir das medidas.
 */
export interface ProjectManifest {
  format: typeof PROJECT_FORMAT;
  version: typeof PROJECT_VERSION;
  /** Nome dado pelo tatuador (por exemplo, o nome do cliente). Pode ficar vazio. */
  name: string;
  /** Datas no formato ISO 8601 (`2026-12-07T14:32:00.000Z`). */
  createdAt: string;
  updatedAt: string;
  /** Lado da textura em que o projeto foi desenhado, em pixels. Só informativo. */
  textureSize: number;
  /** Corpo masculino ou feminino. */
  bodySex: BodySex;
  /** Parte do corpo aberta quando o projeto foi salvo. */
  currentPart: PartId;
  /** Partes que já foram abertas, cada uma com as suas medidas e camadas. */
  parts: PartManifest[];
}

export interface PartManifest {
  id: PartId;
  /** Só nos membros simples, feitos a partir de medidas; `null` nas peças do corpo. */
  measurements: LimbMeasurements | null;
  activeLayerId: string;
  /** De baixo para cima, como em todo o projeto. */
  layers: LayerManifest[];
}

export interface LayerManifest {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  /** Caminho do PNG da camada (`parts/forearm/layer-1.png`), ou `null` se ela está vazia. */
  image: string | null;
}

/** Marca que identifica um arquivo do TattDraw. */
export const PROJECT_FORMAT = 'tattdraw-project';
/**
 * Versão do formato. Suba este número a cada mudança que um app antigo não saberia ler, e ensine
 * `parseManifest` a converter as versões anteriores (os arquivos dos clientes continuam valendo).
 *
 * - 1: só os membros simples (antebraço, braço, panturrilha, coxa), cada um com as suas medidas.
 * - 2: peças do corpo realista, masculino ou feminino, sem medidas. Tudo da 1 continua valendo.
 */
export const PROJECT_VERSION = 2;

/** Erro de um arquivo que não dá para abrir. A mensagem é para o usuário. */
export class ProjectFormatError extends Error {
  override name = 'ProjectFormatError';
}

/** Identificadores de camada viram nomes de arquivo: só letras, números e hífen. */
const SAFE_ID = /^[A-Za-z0-9-]{1,40}$/;
const MAX_NAME_LENGTH = 80;
const MAX_LAYERS_PER_PART = 32;

/** Onde fica o PNG de uma camada, dentro do projeto. */
export function layerImagePath(partId: PartId, layerId: string): string {
  return `parts/${partId}/${layerId}.png`;
}

/**
 * Confere um `project.json` lido de um arquivo ou do aparelho e devolve o projeto pronto para
 * usar. Corrige o que dá para corrigir sem perder desenho (medidas fora dos limites, opacidade
 * fora de 0 a 1, camada ativa que não existe) e recusa o resto com uma mensagem clara.
 */
export function parseManifest(value: unknown): ProjectManifest {
  const root = asObject(value, 'O arquivo não é um projeto do TattDraw.');
  if (root.format !== PROJECT_FORMAT) {
    throw new ProjectFormatError('O arquivo não é um projeto do TattDraw.');
  }
  const version = root.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ProjectFormatError('O projeto está danificado (versão inválida).');
  }
  if (version > PROJECT_VERSION) {
    throw new ProjectFormatError(
      'Este projeto foi salvo numa versão mais nova do TattDraw. Atualize o app para abri-lo.',
    );
  }
  // A versão 1 não tem `bodySex`; o resto dela é igual, então a leitura abaixo serve para as duas.

  const partsValue = root.parts;
  if (!Array.isArray(partsValue)) {
    throw new ProjectFormatError('O projeto está danificado (sem partes do corpo).');
  }
  const parts: PartManifest[] = [];
  for (const item of partsValue) {
    const part = parsePart(item);
    if (parts.some((other) => other.id === part.id)) {
      throw new ProjectFormatError(`O projeto está danificado (${part.id} aparece duas vezes).`);
    }
    parts.push(part);
  }

  const currentPart = isPartId(root.currentPart) ? root.currentPart : (parts[0]?.id ?? null);
  if (!currentPart) {
    throw new ProjectFormatError('O projeto está danificado (parte do corpo desconhecida).');
  }

  const textureSize = root.textureSize;
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    name: typeof root.name === 'string' ? root.name.slice(0, MAX_NAME_LENGTH) : '',
    createdAt: parseDate(root.createdAt),
    updatedAt: parseDate(root.updatedAt),
    textureSize:
      typeof textureSize === 'number' && Number.isInteger(textureSize) && textureSize > 0
        ? textureSize
        : 2048,
    bodySex: root.bodySex === 'female' ? 'female' : 'male',
    currentPart,
    parts,
  };
}

function parsePart(value: unknown): PartManifest {
  const part = asObject(value, 'O projeto está danificado (parte do corpo inválida).');
  const id = part.id;
  if (!isPartId(id)) {
    throw new ProjectFormatError(
      'O projeto tem uma parte do corpo que este app não conhece. Atualize o app para abri-lo.',
    );
  }

  const measurements = isPieceId(id) ? null : parseMeasurements(part.measurements, id);

  const layersValue = part.layers;
  if (!Array.isArray(layersValue) || layersValue.length === 0) {
    throw new ProjectFormatError(`O projeto está danificado (${id} sem camadas).`);
  }
  if (layersValue.length > MAX_LAYERS_PER_PART) {
    throw new ProjectFormatError(`O projeto está danificado (camadas demais em ${id}).`);
  }
  const layers: LayerManifest[] = [];
  for (const item of layersValue) {
    const layer = parseLayer(item, id);
    if (layers.some((other) => other.id === layer.id)) {
      throw new ProjectFormatError(`O projeto está danificado (camada repetida em ${id}).`);
    }
    layers.push(layer);
  }

  // Uma camada ativa que não existe não estraga nada: escolhemos a de cima.
  const top = layers[layers.length - 1] as LayerManifest;
  const activeLayerId = layers.some((layer) => layer.id === part.activeLayerId)
    ? (part.activeLayerId as string)
    : top.id;

  return { id, measurements, activeLayerId, layers };
}

function parseMeasurements(value: unknown, id: BodyPartId): LimbMeasurements {
  const m = asObject(value, `O projeto está danificado (medidas de ${id}).`);
  const defaults = BODY_PARTS[id].defaults;
  return clampBodyMeasurements(id, {
    lengthCm: finiteOr(m.lengthCm, defaults.lengthCm),
    distalCm: finiteOr(m.distalCm, defaults.distalCm),
    peakCm: finiteOr(m.peakCm, defaults.peakCm),
    proximalCm: finiteOr(m.proximalCm, defaults.proximalCm),
  });
}

function parseLayer(value: unknown, partId: PartId): LayerManifest {
  const layer = asObject(value, `O projeto está danificado (camada inválida em ${partId}).`);
  const id = layer.id;
  if (typeof id !== 'string' || !SAFE_ID.test(id)) {
    throw new ProjectFormatError(`O projeto está danificado (camada sem nome em ${partId}).`);
  }
  const image = layer.image;
  if (image !== null && image !== layerImagePath(partId, id)) {
    throw new ProjectFormatError(`O projeto está danificado (imagem da camada ${id}).`);
  }
  const opacity = finiteOr(layer.opacity, 1);
  return {
    id,
    name:
      typeof layer.name === 'string' && layer.name.trim()
        ? layer.name.slice(0, MAX_NAME_LENGTH)
        : 'Camada',
    visible: layer.visible !== false,
    opacity: Math.min(1, Math.max(0, opacity)),
    image,
  };
}

function isPartId(value: unknown): value is PartId {
  return isPieceId(value) || (typeof value === 'string' && Object.hasOwn(BODY_PARTS, value));
}

function asObject(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ProjectFormatError(message);
  }
  return value as Record<string, unknown>;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Datas inválidas viram "agora": a data é só informativa e não vale recusar o projeto por ela. */
function parseDate(value: unknown): string {
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) return value;
  return new Date().toISOString();
}
