import {
  layerImagePath,
  manifestFromState,
  packProject,
  parseManifest,
  projectFileName,
  ProjectFormatError,
  unpackProject,
} from '@tattdraw/project-format';
import type { ProjectManifest, ProjectMeta } from '@tattdraw/project-format';
import type { ProjectToLoad, Viewer } from '@tattdraw/viewer';
import type { StoredProject } from './project-store';

/**
 * Abre no viewer um projeto lido de um arquivo ou do aparelho.
 *
 * Decodifica os PNGs (`createImageBitmap`, que não trava a tela), entrega ao viewer e libera as
 * imagens decodificadas, que já foram copiadas para as camadas.
 *
 * Com `strict`, uma imagem que não decodifica faz o projeto inteiro ser recusado (abrir um
 * arquivo pela metade esconderia a perda). Sem `strict`, a camada abre vazia: é o caso do
 * projeto guardado no aparelho, em que vale mais abrir o que der do que não abrir nada.
 */
export async function openInViewer(
  viewer: Viewer,
  manifest: ProjectManifest,
  getImage: (path: string) => Blob | undefined,
  strict: boolean,
): Promise<void> {
  const bitmaps: ImageBitmap[] = [];
  try {
    const project: ProjectToLoad = {
      bodySex: manifest.bodySex,
      currentPart: manifest.currentPart,
      parts: await Promise.all(
        manifest.parts.map(async (part) => ({
          id: part.id,
          measurements: part.measurements,
          activeLayerId: part.activeLayerId,
          layers: await Promise.all(
            part.layers.map(async ({ image, ...info }) => {
              const bitmap = image ? await decode(getImage(image), info.name, strict) : null;
              if (bitmap) bitmaps.push(bitmap);
              return { ...info, image: bitmap };
            }),
          ),
        })),
      ),
    };
    viewer.loadProject(project);
  } finally {
    for (const bitmap of bitmaps) bitmap.close();
  }
}

async function decode(
  blob: Blob | undefined,
  layerName: string,
  strict: boolean,
): Promise<ImageBitmap | null> {
  try {
    if (!blob) throw new Error('imagem ausente');
    return await createImageBitmap(blob);
  } catch (error) {
    if (strict) {
      throw new ProjectFormatError(
        `O projeto está danificado (a imagem da camada "${layerName}" não abre).`,
      );
    }
    console.warn(`Camada "${layerName}" abriu vazia:`, error);
    return null;
  }
}

/** Abre o projeto guardado no aparelho. Devolve o índice conferido. */
export async function openStoredProject(
  viewer: Viewer,
  stored: StoredProject,
): Promise<ProjectManifest> {
  const manifest = parseManifest(stored.manifest);
  await openInViewer(viewer, manifest, (path) => stored.images.get(path), false);
  return manifest;
}

/** Abre um arquivo `.tattdraw` escolhido pelo usuário. Devolve o índice conferido. */
export async function openProjectFile(viewer: Viewer, file: Blob): Promise<ProjectManifest> {
  const { manifest, images } = unpackProject(new Uint8Array(await file.arrayBuffer()));
  await openInViewer(
    viewer,
    manifest,
    (path) => {
      const bytes = images.get(path);
      return bytes && new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' });
    },
    true,
  );
  return manifest;
}

/** Monta o arquivo `.tattdraw` do projeto aberto. Devolve o arquivo e o nome sugerido. */
export async function buildProjectFile(
  viewer: Viewer,
  meta: ProjectMeta,
): Promise<{ blob: Blob; fileName: string }> {
  const state = viewer.getProjectState();
  const manifest = manifestFromState(state, meta);
  // Todos os PNGs pedidos de uma vez, para saírem do mesmo instante do desenho.
  const entries = state.parts.flatMap((part) =>
    part.layers
      .filter((layer) => !layer.blank)
      .map((layer) => ({ part: part.id, layer: layer.id })),
  );
  const blobs = await Promise.all(
    entries.map(({ part, layer }) => viewer.encodeLayer(part, layer)),
  );
  const images = new Map<string, Uint8Array>();
  await Promise.all(
    entries.map(async ({ part, layer }, i) => {
      const bytes = new Uint8Array(await (blobs[i] as Blob).arrayBuffer());
      images.set(layerImagePath(part, layer), bytes);
    }),
  );
  const bytes = packProject(manifest, images);
  return {
    blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }),
    fileName: projectFileName(meta.name),
  };
}

/** Entrega um arquivo para o usuário guardar (a pasta Downloads, no navegador). */
export function downloadFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // O navegador só começa a baixar depois do clique; esperamos um pouco antes de liberar.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
