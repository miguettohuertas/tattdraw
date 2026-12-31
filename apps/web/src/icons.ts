/**
 * Ícones do app, desenhados aqui mesmo como traços SVG numa grade de 24 × 24.
 * Cada ícone é uma lista de caminhos (o atributo `d` de um <path>).
 *
 * Ficam num arquivo só para que o HTML e o código usem os mesmos desenhos: no HTML, basta
 * escrever <button data-icon="undo"> e `decorateIcons` coloca o SVG dentro.
 */
const ICONS = {
  pen: ['M4 20l1-5L16 4l4 4L9 19z', 'M13 7l4 4'],
  eraser: ['M3.5 14.5 12 6l6 6-6.5 6.5H8z', 'M8.5 9.5l6 6', 'M8 18.5h12'],
  undo: ['M8 5 3 10l5 5', 'M3 10h11a5.5 5.5 0 0 1 0 11h-3'],
  redo: ['M16 5l5 5-5 5', 'M21 10H10a5.5 5.5 0 0 0 0 11h3'],
  layers: ['M12 3 3 8l9 5 9-5z', 'M3 12.5l9 5 9-5', 'M3 17l9 5 9-5'],
  eye: [
    'M2 12c2.7-4.5 6-7 10-7s7.3 2.5 10 7c-2.7 4.5-6 7-10 7s-7.3-2.5-10-7z',
    'M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
  ],
  'eye-off': [
    'M2 12c2.7-4.5 6-7 10-7s7.3 2.5 10 7c-2.7 4.5-6 7-10 7s-7.3-2.5-10-7z',
    'M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
    'M4 4l16 16',
  ],
  plus: ['M12 5v14', 'M5 12h14'],
  up: ['M12 19V5', 'M6 11l6-6 6 6'],
  down: ['M12 5v14', 'M6 13l6 6 6-6'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6.5 7l1 13h9l1-13'],
  ruler: [
    'M3 15.5 15.5 3 21 8.5 8.5 21z',
    'M7 11.5l2 2',
    'M10 8.5l2 2',
    'M13 5.5l2 2',
    'M8.5 13l1.2 1.2',
  ],
  folder: [
    'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z',
  ],
  image: ['M4 5h16v14H4z', 'M4 16l5-5 4 4 2.5-2.5L20 17', 'M15 8.5a1.5 1.5 0 1 0 0 0.01'],
  body: [
    'M12 2.5a2.3 2.3 0 1 0 0 4.6a2.3 2.3 0 0 0 0-4.6z',
    'M12 9c-3 0-4.5 1-5 3l-1.5 4',
    'M12 9c3 0 4.5 1 5 3l1.5 4',
    'M9 11.5V21.5',
    'M15 11.5V21.5',
    'M12 15.5v6',
  ],
  back: ['M15 5l-7 7 7 7'],
  video: ['M3 7h12v10H3z', 'M15 10.5l6-3.5v10l-6-3.5'],
} as const;

export type IconName = keyof typeof ICONS;

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Cria o elemento <svg> de um ícone. A cor e a espessura do traço vêm do CSS. */
export function createIcon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true'); // o nome acessível fica no botão (aria-label)
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** Troca o ícone de um elemento. */
export function setIcon(element: Element, name: IconName): void {
  element.replaceChildren(createIcon(name));
}

/** Coloca o ícone em cada elemento marcado com data-icon="nome" no HTML. */
export function decorateIcons(root: ParentNode = document): void {
  for (const element of root.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = element.dataset.icon;
    if (name && name in ICONS) setIcon(element, name as IconName);
  }
}
