import type { ProjectManifest } from '@tattdraw/project-format';

/** Projeto como ficou guardado no aparelho: o índice (ainda não conferido) e as imagens. */
export interface StoredProject {
  manifest: unknown;
  images: Map<string, Blob>;
}

/** Onde o projeto aberto é guardado entre uma visita e outra. */
export interface ProjectStore {
  /** Lê o projeto guardado, ou `null` se ainda não há nenhum. */
  load(): Promise<StoredProject | null>;
  /**
   * Grava o índice, as imagens novas ou alteradas e apaga as que saíram do projeto, tudo de uma
   * vez: se algo falhar no meio, nada muda e o projeto anterior continua inteiro.
   */
  save(
    manifest: ProjectManifest,
    write: ReadonlyMap<string, Blob>,
    remove: readonly string[],
  ): Promise<void>;
}

const DB_NAME = 'tattdraw';
const DB_VERSION = 1;
/** Um registro só, `current`, com o índice do projeto aberto. */
const PROJECT_STORE = 'project';
/** Um registro por camada desenhada: o PNG, com o caminho dele no projeto como chave. */
const IMAGE_STORE = 'images';
const CURRENT = 'current';

/**
 * Abre o armazenamento do aparelho (IndexedDB, que o navegador e o app Android oferecem).
 *
 * Por que IndexedDB: guarda arquivos grandes (os PNGs das camadas) sem converter para texto, e
 * cada camada é um registro, então um traço regrava só a camada em que foi feito. O
 * `localStorage` só guarda texto e costuma parar em 5 MB.
 */
export function openProjectStore(): Promise<ProjectStore> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Este navegador não oferece IndexedDB'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECT_STORE)) db.createObjectStore(PROJECT_STORE);
      if (!db.objectStoreNames.contains(IMAGE_STORE)) db.createObjectStore(IMAGE_STORE);
    };
    request.onsuccess = () => resolve(createStore(request.result));
    request.onerror = () => reject(request.error);
    // Outra aba aberta com uma versão antiga do banco impede a atualização.
    request.onblocked = () => reject(new Error('Feche as outras abas do TattDraw e recarregue'));
  });
}

function createStore(db: IDBDatabase): ProjectStore {
  return {
    async load() {
      const tx = db.transaction([PROJECT_STORE, IMAGE_STORE], 'readonly');
      const projects = tx.objectStore(PROJECT_STORE);
      const imageStore = tx.objectStore(IMAGE_STORE);
      const [manifest, keys, blobs] = await Promise.all([
        promisify<unknown>(projects.get(CURRENT)),
        promisify<IDBValidKey[]>(imageStore.getAllKeys()),
        promisify<unknown[]>(imageStore.getAll()),
      ]);
      if (manifest === undefined) return null;
      const images = new Map<string, Blob>();
      keys.forEach((key, i) => {
        const blob = blobs[i];
        if (typeof key === 'string' && blob instanceof Blob) images.set(key, blob);
      });
      return { manifest, images };
    },

    save(manifest, write, remove) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction([PROJECT_STORE, IMAGE_STORE], 'readwrite');
        const imageStore = tx.objectStore(IMAGE_STORE);
        for (const [path, blob] of write) imageStore.put(blob, path);
        for (const path of remove) imageStore.delete(path);
        tx.objectStore(PROJECT_STORE).put(manifest, CURRENT);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Gravação cancelada'));
      });
    },
  };
}

function promisify<T>(request: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
  });
}
