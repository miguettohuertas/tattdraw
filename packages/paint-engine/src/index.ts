// Ponto de entrada público do pacote: só o que for exportado aqui pode ser usado pelos apps.
export { interpolateStroke } from './stroke';
export type { StrokePoint } from './stroke';
export { brushRadius } from './brush';
export type { Vec3 } from './brush';
export { buildUvSkirt } from './uv-skirt';
export type { UvSkirt } from './uv-skirt';
export { History } from './history';
export type { HistoryOptions } from './history';
export { includeEllipse, toPixelRect } from './dirty-rect';
export type { Bounds, PixelRect } from './dirty-rect';
export {
  activeIndexAfterRemoval,
  clampOpacity,
  moveItem,
  moveTarget,
  nextLayerName,
} from './layers';
export type { LayerInfo } from './layers';
export { fitWithin, hasTransparency, layerNameFromFile, surfaceFrame, whiteToAlpha } from './decal';
export type { Frame } from './decal';
