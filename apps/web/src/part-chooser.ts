import { isPieceId, pieceOf } from '@tattdraw/viewer';
import type { BodySex, PieceId, Region, Viewer } from '@tattdraw/viewer';
import { getElement } from './dom';

export interface PartChooser {
  /** Mostra o corpo inteiro e espera uma escolha. */
  open(): void;
  /** Para de escolher (ao sair da tela). */
  close(): void;
  /** O mouse está sobre esta parte do corpo 3D. */
  hover(region: Region | null): void;
  /** Tocaram nesta parte do corpo 3D. */
  pick(region: Region): void;
}

/** As linhas da lista: uma parte só, ou o par (id, nome e a terminação de direito/direita). */
const SINGLES: PieceId[] = ['head', 'neck', 'torso'];
const PAIRS = [
  ['arm', 'Braço inteiro', 'o'],
  ['upper-arm', 'Braço', 'o'],
  ['forearm', 'Antebraço', 'o'],
  ['hand', 'Mão', 'a'],
  ['leg', 'Perna inteira', 'a'],
  ['thigh', 'Coxa', 'a'],
  ['calf', 'Panturrilha', 'a'],
  ['foot', 'Pé', 'o'],
] as const;
/** De frente, o lado direito da pessoa aparece à esquerda: os botões seguem a mesma ordem. */
const SIDES = [
  ['r', 'Direit'],
  ['l', 'Esquerd'],
] as const;

/**
 * Tela "Onde vai ser a tatuagem?": o corpo em 3D e a lista das partes. Tocar no corpo ou na lista
 * destaca a parte; "Separar" abre só ela para trabalhar, ou dá para ficar com o corpo inteiro.
 */
export function setupPartChooser(
  viewer: Viewer,
  events: { onBack: () => void; onChosen: () => void },
): PartChooser {
  const list = getElement<HTMLElement>('#part-list');
  const workPart = getElement<HTMLButtonElement>('#work-part');
  const sexButtons = [
    ...document.querySelectorAll<HTMLButtonElement>('#chooser-sex button[data-sex]'),
  ];
  let selected: PieceId | null = null;
  const buttons = new Map<PieceId, HTMLButtonElement>();

  const addButton = (id: PieceId, text: string, row: HTMLElement): void => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.dataset.part = id;
    button.addEventListener('click', () => select(id));
    button.addEventListener('pointerenter', () => viewer.highlight(id));
    button.addEventListener('pointerleave', () => viewer.highlight(selected));
    row.append(button);
    buttons.set(id, button);
  };
  const addRow = (label: string): HTMLElement => {
    const row = document.createElement('div');
    row.className = 'part-row';
    if (label) {
      const name = document.createElement('span');
      name.textContent = label;
      row.append(name);
    }
    list.append(row);
    return row;
  };
  list.replaceChildren();
  const singles = addRow('');
  for (const id of SINGLES) addButton(id, pieceOf(id).name, singles);
  for (const [part, name, ending] of PAIRS) {
    const row = addRow(name);
    for (const [side, text] of SIDES) {
      const id: PieceId = `${part}-${side}`;
      addButton(id, text + ending, row);
      buttons.get(id)?.setAttribute('aria-label', pieceOf(id).name);
    }
  }

  const render = (): void => {
    const drawn = new Set(
      viewer
        .getProjectState()
        .parts.filter((part) => part.layers.some((layer) => !layer.blank))
        .map((part) => part.id),
    );
    for (const [id, button] of buttons) {
      button.setAttribute('aria-pressed', String(id === selected));
      button.classList.toggle('drawn', drawn.has(id));
      button.title = drawn.has(id) ? 'Já tem desenho' : '';
    }
    for (const button of sexButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.sex === viewer.getBodySex()));
    }
    workPart.disabled = selected === null;
    workPart.textContent = selected ? `Separar: ${pieceOf(selected).name}` : 'Escolha uma parte';
  };

  const select = (id: PieceId): void => {
    selected = id;
    viewer.highlight(id);
    render();
  };

  for (const button of sexButtons) {
    button.addEventListener('click', () => {
      viewer.setBodySex(button.dataset.sex as BodySex);
      viewer.highlight(selected);
      render();
    });
  }
  workPart.addEventListener('click', () => {
    if (!selected) return;
    viewer.setBodyPart(selected);
    events.onChosen();
  });
  getElement('#work-body').addEventListener('click', events.onChosen);
  getElement('#chooser-back').addEventListener('click', events.onBack);

  return {
    open() {
      const from = viewer.getBodyPart();
      selected = isPieceId(from) && from !== 'body' ? from : null;
      viewer.setBodyPart('body');
      viewer.setChoosing(true);
      viewer.lookFrom(0);
      viewer.highlight(selected);
      render();
    },
    close: () => viewer.setChoosing(false),
    hover: (region) => viewer.highlight(region ?? selected),
    pick: select,
  };
}
