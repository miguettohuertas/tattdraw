import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Zippable } from 'fflate';
import { parseManifest, ProjectFormatError } from './manifest';
import type { ProjectManifest } from './manifest';

/**
 * O arquivo `.tattdraw` é um ZIP comum com:
 *
 * ```text
 * project.json                 o índice (ProjectManifest)
 * parts/forearm/layer-1.png    um PNG por camada que não está vazia
 * parts/upperArm/layer-1.png
 * ```
 *
 * ZIP porque qualquer computador abre (dá para conferir as camadas sem o app) e porque guarda
 * os PNGs como estão, sem a perda de 33% de embutir imagens em texto (base64) num JSON.
 */
export const MANIFEST_PATH = 'project.json';

/** Projeto lido de um arquivo: o índice conferido e os PNGs das camadas. */
export interface UnpackedProject {
  manifest: ProjectManifest;
  images: Map<string, Uint8Array>;
}

/** Nenhuma camada passa disso (uma camada de 4096 px sem compressão tem 64 MB). */
const MAX_ENTRY_BYTES = 80 * 1024 * 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Junta o índice e os PNGs num arquivo `.tattdraw`. */
export function packProject(
  manifest: ProjectManifest,
  images: ReadonlyMap<string, Uint8Array>,
): Uint8Array {
  const files: Zippable = {
    [MANIFEST_PATH]: [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }],
  };
  for (const part of manifest.parts) {
    for (const layer of part.layers) {
      if (!layer.image) continue;
      const bytes = images.get(layer.image);
      if (!bytes) throw new Error(`Falta a imagem ${layer.image} para salvar o projeto`);
      // PNG já é comprimido: comprimir de novo gasta tempo e quase não diminui.
      files[layer.image] = [bytes, { level: 0 }];
    }
  }
  return zipSync(files);
}

/**
 * Lê um arquivo `.tattdraw`. Só extrai o índice e os PNGs que ele cita; o resto é ignorado.
 * Lança `ProjectFormatError`, com uma mensagem para o usuário, se o arquivo não servir.
 */
export function unpackProject(bytes: Uint8Array): UnpackedProject {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (file) =>
        file.originalSize <= MAX_ENTRY_BYTES &&
        (file.name === MANIFEST_PATH || /^parts\/[^/]+\/[^/]+\.png$/.test(file.name)),
    });
  } catch {
    throw new ProjectFormatError('O arquivo não é um projeto do TattDraw.');
  }

  const manifestBytes = entries[MANIFEST_PATH];
  if (!manifestBytes) throw new ProjectFormatError('O arquivo não é um projeto do TattDraw.');
  let json: unknown;
  try {
    json = JSON.parse(strFromU8(manifestBytes));
  } catch {
    throw new ProjectFormatError('O projeto está danificado (índice ilegível).');
  }
  const manifest = parseManifest(json);

  const images = new Map<string, Uint8Array>();
  for (const part of manifest.parts) {
    for (const layer of part.layers) {
      if (!layer.image) continue;
      const image = entries[layer.image];
      if (!image || !isPng(image)) {
        throw new ProjectFormatError(
          `O projeto está danificado (falta a imagem da camada "${layer.name}").`,
        );
      }
      images.set(layer.image, image);
    }
  }
  return { manifest, images };
}

function isPng(bytes: Uint8Array): boolean {
  return PNG_SIGNATURE.every((value, i) => bytes[i] === value);
}
