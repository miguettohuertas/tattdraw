import { describe, expect, it } from 'vitest';
import { BODY_PARTS } from '@tattdraw/body';
import {
  layerImagePath,
  parseManifest,
  PROJECT_FORMAT,
  PROJECT_VERSION,
  ProjectFormatError,
} from './manifest';
import type { ProjectManifest } from './manifest';

function sample(): ProjectManifest {
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    name: 'Maria',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-07T14:32:00.000Z',
    textureSize: 2048,
    bodySex: 'female',
    currentPart: 'upperArm',
    parts: [
      {
        id: 'forearm',
        measurements: { ...BODY_PARTS.forearm.defaults },
        activeLayerId: 'layer-2',
        layers: [
          {
            id: 'layer-1',
            name: 'Camada 1',
            visible: true,
            opacity: 1,
            image: 'parts/forearm/layer-1.png',
          },
          { id: 'layer-2', name: 'rosa.png', visible: false, opacity: 0.5, image: null },
        ],
      },
      {
        id: 'upperArm',
        measurements: { lengthCm: 30, distalCm: 26, peakCm: 34, proximalCm: 35 },
        activeLayerId: 'layer-1',
        layers: [{ id: 'layer-1', name: 'Camada 1', visible: true, opacity: 1, image: null }],
      },
    ],
  };
}

/** Uma cópia "solta" (como veio de JSON.parse) para estragar à vontade nos testes. */
function raw(): Record<string, unknown> & { parts: Record<string, unknown>[] } {
  return JSON.parse(JSON.stringify(sample()));
}

function layersOf(project: ReturnType<typeof raw>, partIndex = 0): Record<string, unknown>[] {
  return project.parts[partIndex]?.layers as Record<string, unknown>[];
}

describe('parseManifest', () => {
  it('aceita um projeto válido sem mudar nada', () => {
    expect(parseManifest(raw())).toEqual(sample());
  });

  it('abre um projeto da versão 1, só com os membros simples', () => {
    const project = raw();
    project.version = 1;
    delete project.bodySex;
    expect(parseManifest(project)).toEqual({ ...sample(), bodySex: 'male' });
  });

  it('aceita peças do corpo, que não têm medidas', () => {
    const project = raw();
    project.currentPart = 'arm-l';
    project.parts[1] = {
      id: 'arm-l',
      measurements: null,
      activeLayerId: 'layer-1',
      layers: [
        {
          id: 'layer-1',
          name: 'Camada 1',
          visible: true,
          opacity: 1,
          image: 'parts/arm-l/layer-1.png',
        },
      ],
    };
    const parsed = parseManifest(project);
    expect(parsed.currentPart).toBe('arm-l');
    expect(parsed.parts[1]).toEqual(project.parts[1]);
  });

  it('recusa o que não é projeto do TattDraw', () => {
    for (const value of [null, 42, 'texto', [], {}, { format: 'outro', version: 1 }]) {
      expect(() => parseManifest(value)).toThrow('não é um projeto do TattDraw');
    }
  });

  it('recusa projetos de uma versão mais nova, pedindo para atualizar o app', () => {
    const project = raw();
    project.version = PROJECT_VERSION + 1;
    expect(() => parseManifest(project)).toThrow(/versão mais nova.*Atualize o app/);
  });

  it('recusa versão inválida', () => {
    for (const version of [0, -1, 1.5, '1', undefined]) {
      const project = raw();
      project.version = version;
      expect(() => parseManifest(project)).toThrow(ProjectFormatError);
    }
  });

  it('recusa parte do corpo desconhecida e parte repetida', () => {
    const unknown = raw();
    (unknown.parts[0] as Record<string, unknown>).id = 'tail';
    expect(() => parseManifest(unknown)).toThrow('não conhece');

    const repeated = raw();
    repeated.parts[1] = repeated.parts[0] as Record<string, unknown>;
    expect(() => parseManifest(repeated)).toThrow('duas vezes');
  });

  it('prende as medidas aos limites e completa as que faltam com o padrão', () => {
    const project = raw();
    project.parts[0]!.measurements = { lengthCm: 999, distalCm: 1, peakCm: 'x' };
    const { measurements } = parseManifest(project).parts[0]!;
    const { limits, defaults } = BODY_PARTS.forearm;
    expect(measurements).toEqual({
      lengthCm: limits.lengthCm.max,
      distalCm: limits.distalCm.min,
      peakCm: defaults.peakCm,
      proximalCm: defaults.proximalCm,
    });
  });

  it('corrige opacidade, nome vazio e visibilidade ausente', () => {
    const project = raw();
    const layer = layersOf(project)[0]!;
    layer.opacity = 7;
    layer.name = '   ';
    delete layer.visible;
    const parsed = parseManifest(project).parts[0]!.layers[0]!;
    expect(parsed).toMatchObject({ opacity: 1, name: 'Camada', visible: true });
  });

  it('camada ativa que não existe vira a de cima', () => {
    const project = raw();
    project.parts[0]!.activeLayerId = 'layer-99';
    expect(parseManifest(project).parts[0]!.activeLayerId).toBe('layer-2');
  });

  it('recusa parte sem camadas, camada repetida e id de camada perigoso', () => {
    const empty = raw();
    empty.parts[0]!.layers = [];
    expect(() => parseManifest(empty)).toThrow('sem camadas');

    const repeated = raw();
    layersOf(repeated)[1]!.id = 'layer-1';
    expect(() => parseManifest(repeated)).toThrow('repetida');

    for (const id of ['../../etc', 'a/b', '', 'x'.repeat(41)]) {
      const bad = raw();
      layersOf(bad)[0]!.id = id;
      expect(() => parseManifest(bad)).toThrow(ProjectFormatError);
    }
  });

  it('recusa caminho de imagem que não é o da camada', () => {
    const project = raw();
    layersOf(project)[0]!.image = 'parts/upperArm/layer-1.png';
    expect(() => parseManifest(project)).toThrow('imagem da camada');
  });

  it('parte atual desconhecida vira a primeira parte do projeto', () => {
    const project = raw();
    project.currentPart = 'tail';
    expect(parseManifest(project).currentPart).toBe('forearm');
  });

  it('nome, datas e tamanho de textura inválidos não impedem de abrir', () => {
    const project = raw();
    project.name = 42;
    project.createdAt = 'ontem';
    project.textureSize = -3;
    const parsed = parseManifest(project);
    expect(parsed.name).toBe('');
    expect(Number.isNaN(Date.parse(parsed.createdAt))).toBe(false);
    expect(parsed.textureSize).toBe(2048);
  });
});

describe('layerImagePath', () => {
  it('monta o caminho do PNG dentro do projeto', () => {
    expect(layerImagePath('upperArm', 'layer-3')).toBe('parts/upperArm/layer-3.png');
  });
});
