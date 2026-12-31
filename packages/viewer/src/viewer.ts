import {
  AmbientLight,
  BufferAttribute,
  Color,
  DirectionalLight,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BODY_PARTS, clampBodyMeasurements, isPieceId, pieceOf } from '@tattdraw/body';
import type { BodyModel, BodySex, LimbMeasurements, PartId, PieceId, Region } from '@tattdraw/body';
import { BrushProjector } from './brush-projector';
import { cameraRange, pieceCameraRange } from './camera-range';
import type { CameraRange } from './camera-range';
import { attachDecalInput } from './decal-input';
import { DecalTool } from './decal-tool';
import type { DecalSettings } from './decal-tool';
import { transferDrawing } from './drawing-transfer';
import { attachPaintInput } from './paint-input';
import type { Brush } from './paint-input';
import { PaintSurface } from './paint-surface';
import type { HistoryState, LayersState, LayerSnapshot, LayerToLoad } from './paint-surface';
import { attachRegionPicker } from './region-picker';
import { depthToSkin, middleAhead } from './skin-depth';
import { createSkinModel, startAngle } from './skin-model';
import type { SkinModel } from './skin-model';
import { uprightFraming, videoFraming } from './video-framing';

export interface ViewerOptions {
  /** O corpo masculino e o feminino, de onde saem todas as peças. */
  bodies: BodyModel;
  /** Lado da textura de pintura, em pixels. Padrão 2048. Use 4096 para testar o limite. */
  textureSize?: number;
  brush?: Partial<Brush>;
  /** Avisa quando muda o que dá para desfazer ou refazer (para habilitar os botões). */
  onHistoryChange?: (state: HistoryState) => void;
  /** Avisa quando a pilha de camadas muda (para redesenhar o painel). */
  onLayersChange?: (state: LayersState) => void;
  /** Avisa quando alguém tenta pintar numa camada oculta. */
  onPaintBlocked?: () => void;
  /** Avisa quando o mouse passa por outra parte, no modo de escolher (`setChoosing`). */
  onRegionHover?: (region: Region | null) => void;
  /** Avisa quando alguém toca numa parte, no modo de escolher (`setChoosing`). */
  onRegionPick?: (region: Region) => void;
  /**
   * Avisa quando algo que vai para o projeto salvo muda: desenho, camadas, medidas, corpo ou parte
   * do corpo. Pode chegar várias vezes seguidas; quem salva deve esperar um pouco antes de gravar.
   */
  onProjectChange?: () => void;
}

/** O projeto aberto, sem os pixels: o que é preciso para salvar. */
export interface ProjectState {
  bodySex: BodySex;
  currentPart: PartId;
  textureSize: number;
  /** Só as partes que já foram abertas. */
  parts: {
    id: PartId;
    /** Só nos membros simples; `null` nas peças do corpo. */
    measurements: LimbMeasurements | null;
    activeLayerId: string;
    layers: LayerSnapshot[];
  }[];
}

/** Um projeto salvo, com as imagens das camadas já decodificadas, pronto para abrir. */
export interface ProjectToLoad {
  bodySex: BodySex;
  currentPart: PartId;
  parts: {
    id: PartId;
    measurements: LimbMeasurements | null;
    activeLayerId: string;
    layers: LayerToLoad[];
  }[];
}

/**
 * A cena preparada para gravar um vídeo (veja `Viewer.beginVideoCapture`). Enquanto ela existe,
 * a tela não se redesenha sozinha, a câmera não responde ao toque e nada é pintado.
 */
export interface VideoCapture {
  /** O canvas de onde sai cada quadro, já no tamanho do vídeo. */
  readonly canvas: HTMLCanvasElement;
  /**
   * Desenha um quadro com o membro girado `angle` radianos em torno do próprio eixo (o
   * comprimento, ou a vertical nas peças do corpo). Em 0, ele está como na tela. `zoom` aproxima a câmera: 1 é a distância da
   * tela, 2 é a metade dela.
   */
  renderFrame(angle: number, zoom?: number): void;
  /** Até onde `zoom` pode ir: os mesmos limites de aproximar e afastar da tela. */
  readonly zoomRange: { min: number; max: number };
  /**
   * Para onde aponta o comprimento do membro no vídeo: um vetor de tamanho 1, com x para a
   * direita e y para baixo, como na tela. Um ângulo positivo em `renderFrame` leva a pele que
   * está de frente para a câmera na direção `(-y, x)`.
   */
  readonly axisOnScreen: { x: number; y: number };
  /** Volta a cena ao normal: tamanho da tela, câmera e membro como estavam. */
  end(): void;
}

export interface Viewer {
  /** Troca cor, tamanho ou ferramenta do pincel. Só os campos informados mudam. */
  setBrush(changes: Partial<Brush>): void;
  /** Apaga tudo da camada ativa (também pode ser desfeito). */
  clearPaint(): void;
  /** Estado atual das camadas, de baixo para cima. */
  getLayers(): LayersState;
  /** Cria uma camada vazia acima da ativa. Devolve `false` se o limite foi atingido. */
  addLayer(): boolean;
  /** Exclui uma camada (sempre sobra uma). Pode ser desfeito. */
  removeLayer(id: string): boolean;
  /** Escolhe em qual camada o pincel pinta. */
  selectLayer(id: string): void;
  setLayerVisible(id: string, visible: boolean): void;
  /** Opacidade de 0 (invisível) a 1 (opaca). */
  setLayerOpacity(id: string, opacity: number): void;
  /** Move a camada na pilha: +1 sobe, -1 desce. */
  moveLayer(id: string, delta: number): void;
  /**
   * Começa a posicionar uma imagem sobre a pele. Enquanto isso, a caneta move a imagem em vez
   * de pintar, e desfazer/refazer ficam suspensos.
   */
  startDecal(image: HTMLCanvasElement, settings: DecalSettings): void;
  /** Troca a imagem em posicionamento (por exemplo, com e sem fundo branco). */
  setDecalImage(image: HTMLCanvasElement): void;
  /** Muda tamanho ou rotação da imagem em posicionamento. */
  setDecalSettings(changes: Partial<DecalSettings>): void;
  /**
   * Grava a imagem numa camada nova chamada `layerName`. Devolve onde ela foi parar
   * (`'active-layer'` quando o limite de camadas foi atingido), ou `null` se não havia imagem.
   */
  applyDecal(layerName: string): 'new-layer' | 'active-layer' | null;
  /** Desiste da imagem em posicionamento, sem mudar nada. */
  cancelDecal(): void;
  isPlacingDecal(): boolean;
  /** Parte do corpo mostrada agora. */
  getBodyPart(): PartId;
  /**
   * Troca a parte do corpo. Cada parte guarda o seu desenho (camadas e histórico) e as suas
   * medidas: voltar para uma parte traz tudo de volta como estava. A câmera volta ao início.
   *
   * O desenho feito em outra peça que mostra a mesma pele aparece por baixo das camadas desta.
   */
  setBodyPart(id: PartId): void;
  getBodySex(): BodySex;
  /** Troca entre o corpo masculino e o feminino. Os desenhos continuam no lugar. */
  setBodySex(sex: BodySex): void;
  /**
   * Modo de escolher uma parte: tocar no corpo avisa `onRegionPick` em vez de pintar. Só faz
   * sentido com o corpo inteiro na tela.
   */
  setChoosing(choosing: boolean): void;
  /** Destaca uma peça no corpo inteiro (`null` tira o destaque). */
  highlight(id: PieceId | null): void;
  /** Leva a câmera a olhar a peça inteira de um lado: 0 = frente, 90 = lado esquerdo da pessoa. */
  lookFrom(degrees: number): void;
  /**
   * Medidas da parte atual, em centímetros, ou `null` numa peça do corpo (que não tem medidas).
   */
  getMeasurements(): LimbMeasurements | null;
  /**
   * Muda as medidas da parte atual, se ela tiver. A pintura acompanha a pele: se o braço engrossa, o desenho
   * estica junto. Não entra no histórico.
   */
  setMeasurements(changes: Partial<LimbMeasurements>): void;
  /** Estado do projeto para salvar (medidas e camadas de cada parte aberta). */
  getProjectState(): ProjectState;
  /** Codifica uma camada como PNG, para salvar. */
  encodeLayer(partId: PartId, layerId: string): Promise<Blob>;
  /**
   * Abre um projeto salvo no lugar do atual. O histórico de desfazer recomeça vazio, a câmera
   * volta ao início e um carimbo em posicionamento é descartado. Não chama `onProjectChange`.
   */
  loadProject(project: ProjectToLoad): void;
  /** Começa um projeto vazio, com o corpo inteiro. Não chama `onProjectChange`. */
  resetProject(sex: BodySex): void;
  /**
   * Prepara a cena para gravar um vídeo de `width` × `height` pixels, partindo do enquadramento
   * atual da tela (veja `videoFraming`). Devolve `null` durante o posicionamento de um carimbo
   * ou se já há uma gravação. Chame `end` ao terminar, com ou sem sucesso.
   */
  beginVideoCapture(width: number, height: number): VideoCapture | null;
  /** Desfaz o último traço. Devolve `false` se não havia o que desfazer. */
  undo(): boolean;
  /** Refaz o último traço desfeito. Devolve `false` se não havia o que refazer. */
  redo(): boolean;
  /** Libera GPU, eventos e o loop de desenho. Chame ao sair da tela. */
  dispose(): void;
}

/** Cor dos membros simples dos projetos antigos. */
const SKIN_COLOR = '#d9a58a';
/** Cor do corpo realista: um manequim neutro, para a tatuagem aparecer com as cores dela. */
const MANNEQUIN_COLOR = '#d0cfd3';
/** Tampas dos cortes e olhos: um tom mais escuro, para não parecerem pele. */
const EXTRAS_COLOR = '#8f8e96';
const HIGHLIGHT_COLOR = '#e0a585';
const SKIN_ROUGHNESS = 0.6;

/** Campo de visão vertical em telas largas, em graus. */
const BASE_FOV = 40;
/** Abaixo desta proporção (largura ÷ altura), abrimos o campo de visão para o modelo caber. */
const MIN_ASPECT = 1.2;
/** Distância mínima entre a câmera e a pele de uma peça do corpo, em metros. */
const PIECE_SKIN_GAP = 0.04;
const DEFAULT_BRUSH: Brush = { tool: 'pen', radius: 0.0025, color: '#1a1a1a' };

/**
 * Cria a cena 3D dentro de um <canvas> e liga a pintura.
 *
 * As distâncias da cena estão em metros. O modelo é uma peça do corpo realista, em pé (veja
 * docs/adr/0013), ou, em projetos antigos, um membro deitado feito a partir das medidas do
 * cliente (docs/adr/0008 e 0009).
 */
export function createViewer(canvas: HTMLCanvasElement, options: ViewerOptions): Viewer {
  const { bodies } = options;
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new Scene();
  scene.background = new Color(0x1d1d22);

  const camera = new PerspectiveCamera(BASE_FOV, 1, 0.01, 10);

  scene.add(new AmbientLight(0xffffff, 0.6));
  const keyLight = new DirectionalLight(0xffffff, 2.2);
  scene.add(keyLight);
  /**
   * A luz principal acompanha a câmera, sempre vindo de cima e da direita de quem olha. Fixa na
   * cena, ela deixaria no escuro o lado de trás do membro, como a panturrilha.
   */
  const aimLight = (): void => {
    keyLight.position.set(1, 2, 1.5).applyQuaternion(camera.quaternion);
  };

  /**
   * Um "documento" por parte do corpo: as medidas e a superfície de pintura (com as camadas e o
   * histórico). Criado na primeira vez que a parte é aberta e guardado enquanto o app estiver
   * aberto. Só a geometria é refeita ao trocar de parte: ela é rápida de gerar e ocupa memória
   * de placa de vídeo à toa se ficar guardada.
   */
  interface PartDocument {
    measurements: LimbMeasurements | null;
    surface: PaintSurface;
  }
  const textureSize = options.textureSize ?? 2048;
  const documents = new Map<PartId, PartDocument>();
  const createSurface = (id: PartId): PaintSurface =>
    new PaintSurface(textureSize, isPieceId(id) ? MANNEQUIN_COLOR : SKIN_COLOR);
  const documentFor = (id: PartId): PartDocument => {
    let doc = documents.get(id);
    if (!doc) {
      doc = {
        measurements: isPieceId(id) ? null : { ...BODY_PARTS[id].defaults },
        surface: createSurface(id),
      };
      documents.set(id, doc);
    }
    return doc;
  };

  let sex: BodySex = 'male';
  let partId: PartId = 'body';
  let current = documentFor(partId);

  /** Só a superfície da parte atual conversa com a tela (botões, painel de camadas, avisos). */
  const connect = (surface: PaintSurface): void => {
    surface.onHistoryChange = options.onHistoryChange ?? null;
    surface.onLayersChange = options.onLayersChange ?? null;
    surface.onPaintBlocked = options.onPaintBlocked ?? null;
    surface.onChange = options.onProjectChange ?? null;
  };
  const disconnect = (surface: PaintSurface): void => {
    surface.onHistoryChange = null;
    surface.onLayersChange = null;
    surface.onPaintBlocked = null;
    surface.onChange = null;
  };
  connect(current.surface);

  // A pele é uma textura em que se pode pintar. Cor branca no material para não tingir a textura.
  const material = new MeshStandardMaterial({
    map: current.surface.texture,
    roughness: SKIN_ROUGHNESS,
  });
  // O destaque de uma parte ao escolher: cada ponto da malha diz quanto está destacado (0 ou 1).
  material.onBeforeCompile = (shader) => {
    shader.uniforms.highlightColor = { value: new Color(HIGHLIGHT_COLOR) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float glow;\nvarying float vGlow;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 highlightColor;\nvarying float vGlow;',
      )
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.rgb = mix( diffuseColor.rgb, highlightColor, vGlow * 0.6 );',
      );
  };
  let skin: SkinModel = createSkinModel(partId, current.measurements, bodies, sex);
  const body = new Mesh(skin.geometry, material);
  const extrasMaterial = new MeshStandardMaterial({ color: EXTRAS_COLOR, roughness: 0.8 });
  const extras = new Mesh(skin.extras ?? undefined, extrasMaterial);
  /** A pele e as tampas, que giram juntas no vídeo. */
  const model = new Group().add(body, extras);
  scene.add(model);
  model.updateMatrixWorld();

  /** Destaca os pontos da malha que pertencem às partes de `id`. */
  const highlight = (id: PieceId | null): void => {
    if (!skin.piece) return;
    const regions = new Set<Region | null>(id ? pieceOf(id).regions : []);
    let glow = skin.geometry.getAttribute('glow') as BufferAttribute | undefined;
    if (!glow) {
      if (!id) return;
      glow = new BufferAttribute(new Float32Array(skin.piece.corners.length), 1);
      skin.geometry.setAttribute('glow', glow);
    }
    const values = glow.array;
    skin.piece.corners.forEach((corner, i) => {
      values[i] = regions.has(bodies.regionOf(corner)) ? 1 : 0;
    });
    glow.needsUpdate = true;
  };

  // Refazer a malha custa alguns milissegundos. Enquanto o dedo arrasta um controle de medida,
  // chegam vários pedidos por quadro: guardamos só o último e refazemos uma vez por quadro.
  let rebuildPending = false;
  const rebuild = (): void => {
    rebuildPending = false;
    const old = skin;
    skin = createSkinModel(partId, current.measurements, bodies, sex);
    body.geometry = skin.geometry;
    extras.visible = skin.extras !== null;
    if (skin.extras) extras.geometry = skin.extras;
    decal.syncGeometry(skin.uvGeometry);
    old.dispose();
    updateCameraRange();
  };

  /** Há uma gravação de vídeo em andamento (veja `beginVideoCapture`). */
  let capturing = false;
  /** Tocar no corpo escolhe uma parte em vez de pintar (veja `Viewer.setChoosing`). */
  let choosing = false;

  // A pintura e o carimbo precisam escutar o canvas ANTES do OrbitControls (veja paint-input.ts).
  const brush: Brush = { ...DEFAULT_BRUSH, ...options.brush };
  const projector = new BrushProjector(renderer, textureSize);
  const decal = new DecalTool(renderer, body, skin.uvGeometry, camera, SKIN_ROUGHNESS);
  const detachPaint = attachPaintInput({
    canvas,
    camera,
    target: body,
    getSurface: () => current.surface,
    paint: (surface, points) => {
      if (!surface.accepts(brush.tool)) return;
      surface.paint(projector.project(skin, points, brush.color), brush.tool);
    },
    brush,
    enabled: () => !decal.active && !capturing && !choosing,
  });
  const detachDecal = attachDecalInput(canvas, decal);
  const detachPicker = attachRegionPicker({
    canvas,
    camera,
    target: body,
    enabled: () => choosing && !capturing,
    regionAt: (vertex) => {
      const corner = skin.piece?.corners[vertex];
      return corner === undefined ? null : bodies.regionOf(corner);
    },
    onHover: (region) => options.onRegionHover?.(region),
    onPick: (region) => options.onRegionPick?.(region),
  });

  // OrbitControls: arrastar gira, pinça/roda dá zoom, botão direito arrasta a cena.
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;

  /**
   * Numa peça do corpo, a câmera chega perto de qualquer lugar, não só do centro. No começo de
   * cada gesto, o ponto em volta do qual ela gira passa a ser o meio do corpo bem na frente dela
   * (sem mudar o que se vê). Assim, com a mão na tela, girar é em volta da mão.
   */
  controls.addEventListener('start', () => {
    if (!skin.piece) return;
    const ahead = camera.getWorldDirection(new Vector3());
    const middle = middleAhead(skin.geometry, camera.position, ahead);
    if (middle) controls.target.copy(middle);
  });

  /** Afasta a câmera se ela for entrar na pele. */
  const keepOutside = (): void => {
    if (!skin.piece) return;
    const outward = camera.position.clone().sub(controls.target);
    const distance = outward.length();
    outward.normalize();
    const depth = depthToSkin(skin.geometry, controls.target, outward);
    if (depth > 0 && distance < depth + PIECE_SKIN_GAP) {
      camera.position.copy(controls.target).addScaledVector(outward, depth + PIECE_SKIN_GAP);
    }
  };

  /** Acerta o limite de aproximação para o tamanho da parte atual (veja `cameraRange`). */
  const updateCameraRange = (): CameraRange => {
    controls.zoomToCursor = skin.piece !== null;
    if (skin.piece) {
      const halfHeightTan = Math.tan(MathUtils.degToRad(BASE_FOV / 2));
      const range = pieceCameraRange(skin.piece, halfHeightTan, camera.aspect);
      controls.minDistance = range.min;
      controls.maxDistance = range.start * 1.5;
      return range;
    }
    // Um membro simples sempre tem medidas: `documentFor` põe as padrão.
    if (isPieceId(partId) || !current.measurements) throw new Error('Parte sem medidas');
    controls.maxDistance = 1.5;
    const halfWidthTan = Math.tan(MathUtils.degToRad(BASE_FOV / 2)) * MIN_ASPECT;
    const range = cameraRange(BODY_PARTS[partId].shape, current.measurements, halfWidthTan);
    controls.minDistance = range.min;
    return range;
  };

  /**
   * Leva a câmera a ver a parte atual inteira, do lado `angle` (em radianos; 0 = de frente).
   *
   * Com o amortecimento ligado, um giro recente ainda tem "embalo" guardado, que continuaria
   * girando a câmera depois de voltar. Uma atualização sem amortecimento gasta esse embalo de uma
   * vez; só então vamos à posição nova.
   */
  const resetCamera = (angle = startAngle(partId)): void => {
    const { start } = updateCameraRange();
    const height = skin.piece ? 0.08 : 0.16; // as peças são altas: olhar de cima as encurtaria
    controls.position0.set(Math.sin(angle), height, Math.cos(angle)).setLength(start);
    controls.target0.set(0, 0, 0);
    controls.enableDamping = false;
    controls.update();
    controls.reset();
    controls.enableDamping = true;
  };

  /**
   * Junta o que foi desenhado em outras peças da mesma pele e mostra por baixo das camadas da
   * parte atual. Só precisa ser refeito ao trocar de parte: enquanto uma está aberta, as outras
   * não mudam.
   */
  const updateUnderlay = (): void => {
    const to = skin.piece;
    if (!to) return;
    let result: HTMLCanvasElement | null = null;
    for (const [id, doc] of documents) {
      if (id === partId || !isPieceId(id)) continue;
      const drawing = doc.surface.flatten();
      if (!drawing) continue;
      const from = bodies.piece(id, sex);
      const moved = transferDrawing(renderer, drawing, from, to, textureSize);
      if (result && moved) result.getContext('2d')?.drawImage(moved, 0, 0);
      else result ??= moved;
    }
    current.surface.setUnderlay(result);
  };

  /** Para de mostrar a parte atual. Uma peça sem desenho não ocupa memória à toa. */
  const leaveCurrent = (): void => {
    disconnect(current.surface);
    current.surface.setUnderlay(null);
    if (!isPieceId(partId) || !current.surface.untouched) return;
    current.surface.dispose();
    documents.delete(partId);
  };

  /**
   * Mostra a parte `id` (criando o documento dela, se preciso): troca a textura e a malha, volta
   * a câmera ao início e faz os botões e o painel de camadas mostrarem o desenho desta parte.
   * Quem chama já desligou a superfície anterior.
   */
  const show = (id: PartId): void => {
    partId = id;
    current = documentFor(id);
    connect(current.surface);
    material.map = current.surface.texture;
    rebuild();
    resize(); // o campo de visão muda entre um membro deitado e uma peça em pé
    resetCamera();
    updateUnderlay();
    options.onHistoryChange?.(current.surface.historyState);
    options.onLayersChange?.(current.surface.layersState);
  };

  /** Troca todos os documentos pelos de um projeto salvo (veja `Viewer.loadProject`). */
  const loadProject = (project: ProjectToLoad): void => {
    decal.stop();
    disconnect(current.surface);
    for (const doc of documents.values()) doc.surface.dispose();
    documents.clear();
    for (const part of project.parts) {
      const surface = createSurface(part.id);
      surface.load(part.layers, part.activeLayerId);
      documents.set(part.id, {
        measurements: isPieceId(part.id)
          ? null
          : clampBodyMeasurements(part.id, part.measurements ?? BODY_PARTS[part.id].defaults),
        surface,
      });
    }
    sex = project.bodySex;
    show(project.currentPart);
  };

  // Mantém a imagem nítida e sem distorção quando a tela muda de tamanho ou gira.
  const resize = (): void => {
    // Durante uma gravação, o canvas tem o tamanho do vídeo; a tela volta ao fim dela.
    if (capturing) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = skin.piece ? BASE_FOV : fovForAspect(camera.aspect);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  resetCamera();

  const drawFrame = (): void => {
    if (rebuildPending) rebuild();
    controls.update();
    keepOutside();
    aimLight();
    current.surface.flush();
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(drawFrame);

  const beginVideoCapture = (width: number, height: number): VideoCapture | null => {
    if (capturing || decal.active) return null;
    capturing = true;
    // Termina o que estava pendente (medidas, pintura) e para o embalo de um giro recente.
    renderer.setAnimationLoop(null);
    if (rebuildPending) rebuild();
    current.surface.flush();
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    keepOutside();
    controls.enabled = false;
    aimLight(); // antes de girar a câmera para o vídeo em pé: a luz do vídeo é a da tela

    // O enquadramento é calculado com a câmera da tela, antes de mudar o tamanho.
    const { piece } = skin;
    const pivot = controls.target.clone();
    const distance = camera.position.distanceTo(pivot);
    const framing = piece
      ? uprightFraming(camera.fov, camera.aspect, piece.radius / distance, width, height)
      : videoFraming(camera.fov, camera.aspect, width, height);
    const savedQuaternion = camera.quaternion.clone();
    // Pixel por pixel: sem isso, uma tela de alta densidade dobraria o tamanho do vídeo.
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = framing.fovDeg;
    camera.updateProjectionMatrix();
    camera.rotateZ(framing.roll);

    // Zoom: a câmera anda na linha entre ela e o ponto em volta do qual gira na tela.
    const savedPosition = camera.position.clone();
    const outward = savedPosition.clone().sub(pivot).divideScalar(distance);
    const nearest = piece
      ? depthToSkin(skin.geometry, pivot, outward) + PIECE_SKIN_GAP
      : controls.minDistance;
    const zoomRange = {
      min: Math.min(1, distance / controls.maxDistance),
      max: Math.max(1, distance / nearest),
    };

    // O eixo do giro visto pela câmera: o comprimento de um membro simples (X da cena) ou a
    // vertical de uma peça do corpo. O y da câmera aponta para cima.
    camera.updateMatrixWorld();
    const spinAxis = piece ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    const axis = spinAxis.clone().transformDirection(camera.matrixWorldInverse);
    const axisLength = Math.hypot(axis.x, axis.y);
    // Olhando o membro bem de ponta, ele não tem direção na tela: tratamos como deitado.
    const axisOnScreen =
      axisLength < 0.01 ? { x: 1, y: 0 } : { x: axis.x / axisLength, y: -axis.y / axisLength };

    let ended = false;
    return {
      canvas,
      zoomRange,
      axisOnScreen,
      renderFrame(angle, zoom = 1) {
        if (ended) return;
        let away = distance / zoom;
        model.quaternion.setFromAxisAngle(spinAxis, angle);
        if (piece) {
          // Gira em volta do que está na frente da câmera, e não do centro do corpo.
          model.position.copy(pivot).applyQuaternion(model.quaternion).negate().add(pivot);
          const inside = outward.clone().applyQuaternion(model.quaternion.clone().invert());
          away = Math.max(away, depthToSkin(skin.geometry, pivot, inside) + PIECE_SKIN_GAP);
        }
        camera.position.copy(pivot).addScaledVector(outward, away);
        model.updateMatrixWorld();
        renderer.render(scene, camera);
      },
      end() {
        if (ended) return;
        ended = true;
        model.position.set(0, 0, 0);
        model.quaternion.identity();
        model.updateMatrixWorld();
        camera.position.copy(savedPosition);
        camera.quaternion.copy(savedQuaternion);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        capturing = false;
        resize(); // volta o tamanho, a proporção e o campo de visão da tela
        controls.enabled = true;
        renderer.setAnimationLoop(drawFrame);
      },
    };
  };

  return {
    setBrush(changes) {
      Object.assign(brush, changes);
    },
    clearPaint() {
      current.surface.clear();
    },
    getLayers: () => current.surface.layersState,
    addLayer: () => current.surface.addLayer(),
    removeLayer: (id) => current.surface.removeLayer(id),
    selectLayer: (id) => current.surface.selectLayer(id),
    setLayerVisible: (id, visible) => current.surface.setLayerVisible(id, visible),
    setLayerOpacity: (id, opacity) => current.surface.setLayerOpacity(id, opacity),
    moveLayer: (id, delta) => current.surface.moveLayer(id, delta),
    startDecal: (image, settings) => decal.start(image, settings),
    setDecalImage: (image) => decal.setImage(image),
    setDecalSettings: (changes) => decal.setSettings(changes),
    applyDecal(layerName) {
      if (!decal.active) return null;
      const result = current.surface.addImageLayer(decal.bake(textureSize), layerName);
      if (result) decal.stop();
      return result;
    },
    cancelDecal: () => decal.stop(),
    getBodyPart: () => partId,
    setBodyPart(id) {
      // Trocar no meio do posicionamento de um carimbo deixaria a imagem "solta": não deixamos.
      if (id === partId || decal.active || capturing) return;
      leaveCurrent();
      show(id);
      options.onProjectChange?.();
    },
    getBodySex: () => sex,
    setBodySex(next) {
      if (next === sex || decal.active || capturing) return;
      sex = next;
      rebuild();
      resetCamera();
      options.onProjectChange?.();
    },
    setChoosing(next) {
      choosing = next;
      if (!next) highlight(null);
    },
    highlight,
    lookFrom(degrees) {
      if (capturing) return;
      resize(); // a tela pode ter mudado de tamanho agora mesmo
      resetCamera(MathUtils.degToRad(degrees));
    },
    getMeasurements: () => current.measurements && { ...current.measurements },
    setMeasurements(changes) {
      if (isPieceId(partId) || !current.measurements) return;
      current.measurements = clampBodyMeasurements(partId, {
        ...current.measurements,
        ...changes,
      });
      rebuildPending = true;
      options.onProjectChange?.();
    },
    getProjectState() {
      return {
        bodySex: sex,
        currentPart: partId,
        textureSize,
        parts: [...documents].map(([id, doc]) => {
          const { activeId, layers } = doc.surface.snapshot;
          const measurements = doc.measurements && { ...doc.measurements };
          return { id, measurements, activeLayerId: activeId, layers };
        }),
      };
    },
    encodeLayer(id, layerId) {
      const doc = documents.get(id);
      if (!doc) return Promise.reject(new Error(`A parte ${id} não está aberta`));
      return doc.surface.encodeLayer(layerId);
    },
    loadProject,
    resetProject: (bodySex) => loadProject({ bodySex, currentPart: 'body', parts: [] }),
    isPlacingDecal: () => decal.active,
    beginVideoCapture,
    // Durante o posicionamento, desfazer mexeria nas camadas por baixo da imagem: suspendemos.
    // Durante uma gravação, mudaria o desenho no meio do vídeo.
    undo: () => !decal.active && !capturing && current.surface.undo(),
    redo: () => !decal.active && !capturing && current.surface.redo(),
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      detachPaint();
      detachDecal();
      detachPicker();
      decal.dispose();
      projector.dispose();
      controls.dispose();
      skin.dispose();
      material.dispose();
      extrasMaterial.dispose();
      for (const doc of documents.values()) doc.surface.dispose();
      renderer.dispose();
    },
  };
}

/**
 * Campo de visão vertical para uma proporção de tela.
 *
 * O campo de visão da câmera é medido na vertical. Numa tela em pé (celular na vertical), a
 * largura visível encolhe e o modelo, que é comprido, seria cortado dos lados. Então, abaixo de
 * `MIN_ASPECT`, aumentamos o campo vertical o bastante para a largura visível continuar a mesma.
 */
function fovForAspect(aspect: number): number {
  if (aspect >= MIN_ASPECT) return BASE_FOV;
  const halfHorizontal = Math.tan(MathUtils.degToRad(BASE_FOV / 2)) * MIN_ASPECT;
  return MathUtils.radToDeg(2 * Math.atan(halfHorizontal / aspect));
}
