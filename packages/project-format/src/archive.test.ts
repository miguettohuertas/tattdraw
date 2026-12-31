import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { BODY_PARTS } from '@tattdraw/body';
import { MANIFEST_PATH, packProject, unpackProject } from './archive';
import { PROJECT_FORMAT, PROJECT_VERSION, ProjectFormatError } from './manifest';
import type { ProjectManifest } from './manifest';

/** Assinatura de um PNG seguida de bytes quaisquer: basta para os testes. */
const png = (...rest: number[]) =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...rest]);

const manifest: ProjectManifest = {
  format: PROJECT_FORMAT,
  version: PROJECT_VERSION,
  name: 'Teste',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T11:00:00.000Z',
  textureSize: 2048,
  bodySex: 'male',
  currentPart: 'forearm',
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
        {
          id: 'layer-2',
          name: 'Camada 2',
          visible: true,
          opacity: 0.4,
          image: 'parts/forearm/layer-2.png',
        },
        { id: 'layer-3', name: 'Camada 3', visible: true, opacity: 1, image: null },
      ],
    },
  ],
};

const images = new Map([
  ['parts/forearm/layer-1.png', png(1, 2, 3)],
  ['parts/forearm/layer-2.png', png(4, 5)],
]);

describe('packProject e unpackProject', () => {
  it('ida e volta devolvem o mesmo projeto e as mesmas imagens', () => {
    const { manifest: back, images: backImages } = unpackProject(packProject(manifest, images));
    expect(back).toEqual(manifest);
    expect(backImages).toEqual(images);
  });

  it('o arquivo é um ZIP comum (começa com "PK")', () => {
    const bytes = packProject(manifest, images);
    expect(String.fromCharCode(bytes[0]!, bytes[1]!)).toBe('PK');
  });

  it('não deixa salvar sem a imagem de uma camada', () => {
    expect(() => packProject(manifest, new Map())).toThrow('Falta a imagem');
  });

  it('recusa o que não é ZIP, ZIP sem índice e índice ilegível', () => {
    expect(() => unpackProject(strToU8('olá'))).toThrow('não é um projeto');
    expect(() => unpackProject(zipSync({ 'foto.jpg': png() }))).toThrow('não é um projeto');
    expect(() => unpackProject(zipSync({ [MANIFEST_PATH]: strToU8('{quebrado') }))).toThrow(
      'ilegível',
    );
  });

  it('recusa projeto em que falta a imagem de uma camada, ou ela não é PNG', () => {
    const missing = zipSync({
      [MANIFEST_PATH]: strToU8(JSON.stringify(manifest)),
      'parts/forearm/layer-1.png': png(),
    });
    expect(() => unpackProject(missing)).toThrow(/falta a imagem da camada "Camada 2"/);

    const notPng = zipSync({
      [MANIFEST_PATH]: strToU8(JSON.stringify(manifest)),
      'parts/forearm/layer-1.png': png(),
      'parts/forearm/layer-2.png': strToU8('GIF89a'),
    });
    expect(() => unpackProject(notPng)).toThrow(ProjectFormatError);
  });

  it('ignora arquivos que o índice não cita', () => {
    const extra = zipSync({
      [MANIFEST_PATH]: strToU8(JSON.stringify(manifest)),
      'parts/forearm/layer-1.png': png(),
      'parts/forearm/layer-2.png': png(),
      'parts/forearm/layer-9.png': png(),
      'leia-me.txt': strToU8('oi'),
    });
    expect([...unpackProject(extra).images.keys()]).toEqual([
      'parts/forearm/layer-1.png',
      'parts/forearm/layer-2.png',
    ]);
  });
});
