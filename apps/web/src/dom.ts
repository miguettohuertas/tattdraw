/** Busca um elemento do index.html e falha com uma mensagem clara se ele não existir. */
export function getElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Elemento ${selector} não encontrado no index.html`);
  return element;
}

/**
 * Verdadeiro se o evento de teclado aconteceu num campo de texto: lá, as letras e o Ctrl+Z são
 * do texto, não atalhos do app.
 */
export function isTypingIn(e: KeyboardEvent): boolean {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return (
    target instanceof HTMLInputElement &&
    !['range', 'color', 'checkbox', 'button', 'file'].includes(target.type)
  );
}
