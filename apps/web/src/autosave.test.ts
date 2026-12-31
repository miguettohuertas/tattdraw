import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BODY_PARTS } from '@tattdraw/body';
import type { LayerState, ProjectManifest, ProjectState } from '@tattdraw/project-format';
import { AutoSaver } from './autosave';
import type { SaveStatus } from './autosave';
import type { ProjectStore } from './project-store';

/** Um "viewer" de mentira: as camadas e revisões que o teste quiser. */
function fakeSource() {
  const layers: LayerState[] = [
    { id: 'layer-1', name: 'Camada 1', visible: true, opacity: 1, blank: false, revision: 1 },
  ];
  const encoded: string[] = [];
  return {
    layers,
    encoded,
    getProjectState: (): ProjectState => ({
      bodySex: 'male',
      currentPart: 'forearm',
      textureSize: 2048,
      parts: [
        {
          id: 'forearm',
          measurements: { ...BODY_PARTS.forearm.defaults },
          activeLayerId: 'layer-1',
          layers: layers.map((layer) => ({ ...layer })),
        },
      ],
    }),
    encodeLayer: async (_part: string, layerId: string) => {
      encoded.push(layerId);
      return new Blob([layerId]);
    },
  };
}

/** Um armazenamento de mentira que guarda tudo em memória e pode ser mandado falhar. */
function fakeStore() {
  const images = new Map<string, Blob>();
  const saves: { manifest: ProjectManifest; write: string[]; remove: string[] }[] = [];
  /** Funções que liberam as gravações seguradas por `hold`. */
  const held: (() => void)[] = [];
  let failNext = false;
  let holdNext = false;
  const store: ProjectStore = {
    load: async () => null,
    save: async (manifest, write, remove) => {
      if (holdNext) {
        holdNext = false;
        await new Promise<void>((resolve) => held.push(resolve));
      }
      if (failNext) {
        failNext = false;
        throw new Error('disco cheio');
      }
      for (const [path, blob] of write) images.set(path, blob);
      for (const path of remove) images.delete(path);
      saves.push({ manifest, write: [...write.keys()], remove: [...remove] });
    },
  };
  return {
    ...store,
    images,
    saves,
    held,
    failOnce: () => {
      failNext = true;
    },
    /** Segura a próxima gravação até `held[0]()` ser chamada. */
    hold: () => {
      holdNext = true;
    },
  };
}

describe('AutoSaver', () => {
  let source: ReturnType<typeof fakeSource>;
  let store: ReturnType<typeof fakeStore>;
  let statuses: SaveStatus['kind'][];
  let saver: AutoSaver;

  beforeEach(() => {
    vi.useFakeTimers();
    source = fakeSource();
    store = fakeStore();
    statuses = [];
    saver = new AutoSaver({
      source,
      store,
      getMeta: () => ({ name: 'Maria', createdAt: '2026-12-07T10:00:00.000Z' }),
      delayMs: 1000,
      onStatus: (status) => statuses.push(status.kind),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('espera a pausa nas mudanças e grava uma vez só', async () => {
    saver.start();
    saver.schedule();
    await vi.advanceTimersByTimeAsync(600);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(600);
    expect(store.saves).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(500);
    expect(store.saves).toHaveLength(1);
    expect(store.saves[0]!.manifest.name).toBe('Maria');
    expect(store.saves[0]!.write).toEqual(['parts/forearm/layer-1.png']);
    expect(statuses.at(-1)).toBe('saved');
  });

  it('antes de start, só marca a mudança; start grava o que ficou pendente', async () => {
    saver.schedule();
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.saves).toHaveLength(0);

    saver.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.saves).toHaveLength(1);
  });

  it('regrava só as camadas que mudaram', async () => {
    source.layers.push({
      id: 'layer-2',
      name: 'Camada 2',
      visible: true,
      opacity: 1,
      blank: false,
      revision: 2,
    });
    saver.start();
    saver.schedule();
    await saver.flush();
    expect(source.encoded).toEqual(['layer-1', 'layer-2']);

    source.layers[1]!.revision = 3;
    saver.schedule();
    await saver.flush();
    expect(source.encoded).toEqual(['layer-1', 'layer-2', 'layer-2']);
    expect(store.saves[1]!.write).toEqual(['parts/forearm/layer-2.png']);
  });

  it('mudar só o nome ou a opacidade grava o índice sem codificar imagens', async () => {
    saver.start();
    saver.schedule();
    await saver.flush();
    source.layers[0]!.opacity = 0.5;
    saver.schedule();
    await saver.flush();
    expect(source.encoded).toEqual(['layer-1']);
    expect(store.saves[1]!.manifest.parts[0]!.layers[0]!.opacity).toBe(0.5);
  });

  it('apaga a imagem de uma camada que ficou vazia', async () => {
    saver.start();
    saver.schedule();
    await saver.flush();
    source.layers[0]!.blank = true;
    saver.schedule();
    await saver.flush();
    expect(store.saves[1]!.remove).toEqual(['parts/forearm/layer-1.png']);
    expect(store.images.size).toBe(0);
  });

  it('flush sem mudanças não grava nada', async () => {
    saver.start();
    await saver.flush();
    expect(store.saves).toHaveLength(0);
  });

  it('se a gravação falhar, avisa e tenta de novo sozinho', async () => {
    saver.start();
    store.failOnce();
    saver.schedule();
    await saver.flush();
    expect(statuses.at(-1)).toBe('error');
    expect(store.saves).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(15_000);
    expect(store.saves).toHaveLength(1);
    expect(store.saves[0]!.write).toEqual(['parts/forearm/layer-1.png']);
    expect(statuses.at(-1)).toBe('saved');
  });

  it('nunca grava duas vezes ao mesmo tempo; mudança durante a gravação é gravada depois', async () => {
    saver.start();
    store.hold();
    saver.schedule();
    const first = saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.held).toHaveLength(1);

    // Durante a gravação, a camada muda e alguém pede para gravar já.
    source.layers[0]!.revision = 9;
    saver.schedule();
    const second = saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.saves).toHaveLength(0); // a segunda espera a primeira

    store.held[0]!();
    await first;
    await second;
    expect(store.saves).toHaveLength(2);
    expect(store.saves[1]!.write).toEqual(['parts/forearm/layer-1.png']);
  });

  it('markSaved: depois de abrir o projeto guardado, só grava o que mudar e limpa as sobras', async () => {
    saver.markSaved(source.getProjectState(), [
      'parts/forearm/layer-1.png',
      'parts/forearm/layer-8.png', // sobra de uma gravação antiga
    ]);
    saver.start();
    await saver.flush();
    expect(store.saves).toHaveLength(0); // nada mudou ainda

    saver.schedule();
    await saver.flush();
    expect(source.encoded).toEqual([]);
    expect(store.saves[0]!.remove).toEqual(['parts/forearm/layer-8.png']);
  });

  it('stop cancela a gravação agendada', async () => {
    saver.start();
    saver.schedule();
    saver.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.saves).toHaveLength(0);
  });
});
