// Só as partes do Mediabunny que a gravação usa. Este arquivo é carregado sob demanda (veja
// `loadMediabunny` em encode.ts); listar os nomes aqui deixa o build descartar o resto da
// biblioteca (leitura de vídeos, conversão, áudio).
export {
  BufferTarget,
  CanvasSource,
  canEncodeVideo,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
} from 'mediabunny';
