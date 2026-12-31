import bodyDataUrl from '@tattdraw/body/body.bin?url';
import { BodyModel, createViewer, parseBodyData } from '@tattdraw/viewer';
import { setupBodyPanel } from './body-panel';
import { setupBrushControls } from './brush-controls';
import { setupDecalControls } from './decal-controls';
import { getElement, isTypingIn } from './dom';
import { startFpsMeter } from './fps';
import { decorateIcons } from './icons';
import { setupLayersPanel } from './layers-panel';
import { setupPartChooser } from './part-chooser';
import { setupProjectPanel } from './project-panel';
import { setupScreens } from './screens';
import { showToast } from './toast';
import { setupVideoPanel } from './video-panel';
import './style.css';

decorateIcons();

const canvas = getElement<HTMLCanvasElement>('#viewport');
const undoButton = getElement<HTMLButtonElement>('#undo');
const redoButton = getElement<HTMLButtonElement>('#redo');
const hud = getElement<HTMLElement>('#hud');

// Para testar desempenho: abra com ?tex=4096 para usar uma textura de 4096 × 4096 px.
const params = new URLSearchParams(location.search);
const textureSize = Number(params.get('tex')) || 2048;

// Os corpos vêm num arquivo à parte (370 kB); a tela de início já aparece enquanto ele chega.
const bodies = await loadBodies();

// O painel é criado antes do viewer porque o viewer precisa de `layersPanel.render` ao nascer.
// As ações só são chamadas depois, em cliques, quando `viewer` já existe.
const layersPanel = setupLayersPanel({
  add: () => viewer.addLayer(),
  remove: (id) => viewer.removeLayer(id),
  select: (id) => viewer.selectLayer(id),
  setVisible: (id, visible) => viewer.setLayerVisible(id, visible),
  setOpacity: (id, opacity) => viewer.setLayerOpacity(id, opacity),
  move: (id, delta) => viewer.moveLayer(id, delta),
  clear: () => viewer.clearPaint(),
});

const viewer = createViewer(canvas, {
  bodies,
  textureSize,
  // Os botões só ficam ativos quando há o que desfazer ou refazer.
  onHistoryChange: ({ canUndo, canRedo }) => {
    undoButton.disabled = !canUndo;
    redoButton.disabled = !canRedo;
  },
  onLayersChange: layersPanel.render,
  onPaintBlocked: () => showToast('Esta camada está oculta. Mostre a camada para desenhar nela.'),
  // `project` é criado logo abaixo; o viewer só avisa de mudanças depois, quando já existe.
  onProjectChange: () => project.changed(),
  onRegionHover: (region) => chooser.hover(region),
  onRegionPick: (region) => chooser.pick(region),
});
layersPanel.render(viewer.getLayers());

const detachBrushControls = setupBrushControls(viewer);
const detachDecalControls = setupDecalControls(viewer);
const bodyPanel = setupBodyPanel(viewer);
const project = setupProjectPanel(viewer, {
  onOpened: bodyPanel.render,
  onFileOpened: () => screens.show('editor'),
  onNewClick: () => screens.show('home'),
});
const chooser = setupPartChooser(viewer, {
  onBack: () => screens.show('home'),
  onChosen: () => screens.show('editor'),
});
const screens = setupScreens(viewer, project, chooser);
const detachVideoPanel = setupVideoPanel(viewer, () => project.getName());

undoButton.addEventListener('click', () => viewer.undo());
redoButton.addEventListener('click', () => viewer.redo());

// Atalhos: Ctrl+Z desfaz; Ctrl+Y ou Ctrl+Shift+Z refaz; Ctrl+S salva agora (no Mac, Cmd no
// lugar de Ctrl). Num campo de texto, Ctrl+Z e Ctrl+Y desfazem o texto, não o desenho.
const onKeyDown = (e: KeyboardEvent): void => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === 's') {
    e.preventDefault(); // sem isso, o navegador abriria "Salvar página"
    void project.saveNow().then((ok) => {
      if (ok) showToast('Projeto salvo neste aparelho.');
    });
    return;
  }
  if (isTypingIn(e) || document.body.dataset.screen !== 'editor') return;
  if (key === 'z' && !e.shiftKey) {
    e.preventDefault();
    viewer.undo();
  } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
    e.preventDefault();
    viewer.redo();
  }
};
window.addEventListener('keydown', onKeyDown);

const stopFps = startFpsMeter((fps) => {
  hud.textContent = `${textureSize} px · ${fps} fps`;
});

/** Baixa e prepara os dois corpos. Sem eles não há o que mostrar: a tela de início avisa. */
async function loadBodies(): Promise<BodyModel> {
  try {
    const response = await fetch(bodyDataUrl);
    if (!response.ok) throw new Error(`Resposta ${response.status}`);
    return new BodyModel(parseBodyData(await response.arrayBuffer()));
  } catch (error) {
    getElement<HTMLElement>('#home-status').textContent =
      'Não deu para carregar os corpos. Confira a conexão e recarregue a página.';
    throw error;
  }
}

// Durante o desenvolvimento, o Vite recarrega este módulo; liberamos a cena antiga antes.
import.meta.hot?.dispose(() => {
  window.removeEventListener('keydown', onKeyDown);
  detachBrushControls();
  detachDecalControls();
  bodyPanel.detach();
  project.detach();
  detachVideoPanel();
  layersPanel.detach();
  stopFps();
  viewer.dispose();
});
