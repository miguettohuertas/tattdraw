import { BODY_PARTS, isPieceId, pieceOf } from '@tattdraw/viewer';
import type { BodySex, PartId, Viewer } from '@tattdraw/viewer';
import { getElement } from './dom';
import type { PartChooser } from './part-chooser';
import type { ProjectControls } from './project-panel';
import { showToast } from './toast';

export type Screen = 'home' | 'chooser' | 'editor';

function partName(id: PartId): string {
  return isPieceId(id) ? pieceOf(id).name : BODY_PARTS[id].name;
}

/**
 * As três telas do app, na ordem em que se usa: início (para que serve, escolher o corpo), escolha
 * da parte e editor. Só uma aparece por vez; quem mostra e esconde é o CSS, pelo `data-screen` do
 * <body>. O corpo 3D é um só, por trás das telas.
 */
export function setupScreens(
  viewer: Viewer,
  project: ProjectControls,
  chooser: PartChooser,
): { show: (screen: Screen) => void } {
  const continueButton = getElement<HTMLButtonElement>('#home-continue');
  const openButton = getElement<HTMLButtonElement>('#home-open');
  const status = getElement<HTMLElement>('#home-status');
  const partLabel = getElement<HTMLElement>('#part-name');
  const chooserButton = getElement<HTMLButtonElement>('#go-chooser');
  const views = getElement<HTMLElement>('#views');
  const bodyButtons = [...document.querySelectorAll<HTMLButtonElement>('#home button[data-sex]')];

  const renderHome = (): void => {
    const keep = project.worthKeeping();
    continueButton.hidden = !keep;
    const name = project.getName();
    continueButton.textContent = name ? `Continuar "${name}"` : 'Continuar o último desenho';
  };

  /** Avisa quando o que aparece na peça foi desenhado em outra, e por isso não apaga aqui. */
  const explainOtherDrawings = (id: PartId): void => {
    if (!isPieceId(id)) return;
    const regions = pieceOf(id).regions;
    const other = viewer
      .getProjectState()
      .parts.find(
        (part) =>
          part.id !== id &&
          isPieceId(part.id) &&
          part.layers.some((layer) => !layer.blank) &&
          pieceOf(part.id).regions.some((region) => regions.includes(region)),
      );
    if (other)
      showToast(`O desenho feito em "${partName(other.id)}" aparece aqui, mas é editado lá.`);
  };

  const show = (screen: Screen): void => {
    document.body.dataset.screen = screen;
    if (screen !== 'chooser') chooser.close();
    if (screen === 'home') renderHome();
    if (screen === 'chooser') chooser.open();
    if (screen === 'editor') {
      const id = viewer.getBodyPart();
      partLabel.textContent = partName(id);
      // Projetos antigos usam os membros simples, escolhidos no painel Corpo.
      chooserButton.hidden = !isPieceId(id);
      views.hidden = !isPieceId(id);
      if (isPieceId(id)) viewer.lookFrom(pieceOf(id).view);
      explainOtherDrawings(id);
    }
  };

  for (const button of bodyButtons) {
    button.addEventListener('click', () => {
      if (project.startNew(button.dataset.sex as BodySex)) show('chooser');
    });
  }
  continueButton.addEventListener('click', () => show('editor'));
  openButton.addEventListener('click', () => project.chooseFile());
  getElement('#go-home').addEventListener('click', () => show('home'));
  chooserButton.addEventListener('click', () => show('chooser'));
  for (const button of views.querySelectorAll('button')) {
    button.addEventListener('click', () => viewer.lookFrom(Number(button.dataset.view)));
  }

  // Só liberamos os botões depois de abrir o projeto guardado: antes disso, começar outro
  // poderia passar por cima dele sem aviso.
  void project.ready.then(() => {
    status.textContent = '';
    for (const button of [...bodyButtons, openButton]) button.disabled = false;
    renderHome();
  });

  return { show };
}
