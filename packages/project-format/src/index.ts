// Ponto de entrada público do pacote.
export {
  layerImagePath,
  parseManifest,
  PROJECT_FORMAT,
  PROJECT_VERSION,
  ProjectFormatError,
} from './manifest';
export type { LayerManifest, PartManifest, ProjectManifest } from './manifest';
export { MANIFEST_PATH, packProject, unpackProject } from './archive';
export type { UnpackedProject } from './archive';
export { manifestFromState, planSave, PROJECT_EXTENSION, projectFileName } from './state';
export type {
  ImageToWrite,
  LayerState,
  PartState,
  ProjectMeta,
  ProjectState,
  SavePlan,
} from './state';
