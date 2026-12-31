import { describe, expect, it } from 'vitest';
import { pickEncoding } from './encode';
import type { CanEncode, VideoCodecChoice } from './encode';

/** Um aparelho de mentira que codifica os codecs dados até um lado máximo. */
function device(codecs: VideoCodecChoice[], maxSide = Infinity): CanEncode {
  return (codec, { width, height }) =>
    Promise.resolve(codecs.includes(codec) && Math.max(width, height) <= maxSide);
}

describe('pickEncoding', () => {
  it('prefere MP4 com H.264 no tamanho pedido', async () => {
    expect(await pickEncoding(1080, 1920, device(['avc', 'vp9']))).toEqual({
      codec: 'avc',
      container: 'mp4',
      width: 1080,
      height: 1920,
    });
  });

  it('se o H.264 não dá 1080 p, prefere um MP4 menor a um WebM grande', async () => {
    const pick = await pickEncoding(1080, 1920, (codec, size) =>
      codec === 'avc'
        ? Promise.resolve(Math.max(size.width, size.height) <= 1280)
        : Promise.resolve(true),
    );
    expect(pick).toEqual({ codec: 'avc', container: 'mp4', width: 720, height: 1280 });
  });

  it('sem H.264, usa WebM com VP9 e, sem VP9, com VP8', async () => {
    expect(await pickEncoding(1080, 1080, device(['vp9', 'vp8']))).toMatchObject({
      codec: 'vp9',
      container: 'webm',
    });
    expect(await pickEncoding(1080, 1080, device(['vp8']))).toMatchObject({
      codec: 'vp8',
      container: 'webm',
    });
  });

  it('desce até a metade do tamanho e desiste se nada serve', async () => {
    expect(await pickEncoding(1920, 1080, device(['vp8'], 960))).toEqual({
      codec: 'vp8',
      container: 'webm',
      width: 960,
      height: 540,
    });
    expect(await pickEncoding(1920, 1080, device(['avc'], 800))).toBeNull();
    expect(await pickEncoding(1920, 1080, device([]))).toBeNull();
  });
});
