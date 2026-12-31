import { describe, expect, it } from 'vitest';
import { BODY_PARTS } from '@tattdraw/body';
import { parseManifest } from './manifest';
import { manifestFromState, planSave, projectFileName } from './state';
import type { LayerState, ProjectState } from './state';

const layer = (id: string, revision: number, blank = false): LayerState => ({
  id,
  name: id,
  visible: true,
  opacity: 1,
  blank,
  revision,
});

function state(): ProjectState {
  return {
    bodySex: 'female',
    currentPart: 'forearm',
    textureSize: 2048,
    parts: [
      {
        id: 'forearm',
        measurements: { ...BODY_PARTS.forearm.defaults },
        activeLayerId: 'layer-2',
        layers: [layer('layer-1', 10), layer('layer-2', 11), layer('layer-3', 12, true)],
      },
      {
        id: 'upperArm',
        measurements: { ...BODY_PARTS.upperArm.defaults },
        activeLayerId: 'layer-1',
        layers: [layer('layer-1', 20)],
      },
    ],
  };
}

describe('manifestFromState', () => {
  it('monta um índice que o próprio app consegue ler de volta', () => {
    const now = new Date('2026-12-07T14:32:00.000Z');
    const manifest = manifestFromState(
      state(),
      { name: 'Maria', createdAt: '2026-12-01T10:00:00.000Z' },
      now,
    );
    expect(parseManifest(JSON.parse(JSON.stringify(manifest)))).toEqual(manifest);
    expect(manifest.updatedAt).toBe(now.toISOString());
  });

  it('camada vazia não tem imagem; as outras apontam para o PNG da camada', () => {
    const manifest = manifestFromState(state(), { name: '', createdAt: '' });
    expect(manifest.parts[0]!.layers.map((l) => l.image)).toEqual([
      'parts/forearm/layer-1.png',
      'parts/forearm/layer-2.png',
      null,
    ]);
    expect(manifest.parts[1]!.layers[0]!.image).toBe('parts/upperArm/layer-1.png');
  });
});

describe('planSave', () => {
  it('na primeira vez, grava todas as camadas que não estão vazias', () => {
    const plan = planSave(state(), new Map());
    expect(plan.write.map((w) => w.path)).toEqual([
      'parts/forearm/layer-1.png',
      'parts/forearm/layer-2.png',
      'parts/upperArm/layer-1.png',
    ]);
    expect(plan.remove).toEqual([]);
  });

  it('depois, grava só as camadas cuja revisão mudou', () => {
    const saved = new Map([
      ['parts/forearm/layer-1.png', 10],
      ['parts/forearm/layer-2.png', 5],
      ['parts/upperArm/layer-1.png', 20],
    ]);
    const plan = planSave(state(), saved);
    expect(plan.write).toEqual([
      { path: 'parts/forearm/layer-2.png', partId: 'forearm', layerId: 'layer-2', revision: 11 },
    ]);
    expect(plan.remove).toEqual([]);
  });

  it('apaga as imagens de camadas excluídas ou que ficaram vazias', () => {
    const saved = new Map([
      ['parts/forearm/layer-1.png', 10],
      ['parts/forearm/layer-2.png', 11],
      ['parts/forearm/layer-3.png', 3], // ficou vazia
      ['parts/forearm/layer-7.png', 4], // excluída
      ['parts/upperArm/layer-1.png', 20],
    ]);
    const plan = planSave(state(), saved);
    expect(plan.write).toEqual([]);
    expect(plan.remove.sort()).toEqual(['parts/forearm/layer-3.png', 'parts/forearm/layer-7.png']);
  });
});

describe('projectFileName', () => {
  const day = new Date(2026, 11, 7);

  it('tira acentos, espaços e símbolos e acrescenta a data', () => {
    expect(projectFileName('Maria José — Rosa no braço!', day)).toBe(
      'maria-jose-rosa-no-braco-2026-12-07.tattdraw',
    );
  });

  it('usa "projeto" quando não há nome aproveitável', () => {
    expect(projectFileName('', day)).toBe('projeto-2026-12-07.tattdraw');
    expect(projectFileName('★★★', day)).toBe('projeto-2026-12-07.tattdraw');
  });

  it('aceita outra extensão, para o vídeo do projeto', () => {
    expect(projectFileName('Maria José', day, '.mp4')).toBe('maria-jose-2026-12-07.mp4');
  });

  it('corta nomes compridos sem deixar hífen no fim', () => {
    const name = projectFileName('a'.repeat(39) + ' bcd', day);
    expect(name).toBe('a'.repeat(39) + '-2026-12-07.tattdraw');
  });
});
