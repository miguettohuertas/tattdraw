/**
 * O relógio da gravação ao vivo: diz em qual quadro do vídeo cada instante cai.
 *
 * O vídeo tem espaço para um quadro a cada 1/30 s. A tela pode se redesenhar mais rápido que isso
 * (60 ou 120 vezes por segundo) ou mais devagar, num aparelho lento. O relógio converte o tempo
 * real em número de quadro; quando o aparelho atrasa, números ficam de fora, e o quadro anterior
 * dura mais. Assim o vídeo nunca acelera nem fica em câmera lenta.
 */
export class LiveClock {
  private lastMs: number | null = null;
  private elapsedMs = 0;
  private slot = 0;

  constructor(private readonly fps: number) {}

  /**
   * Recebe a hora atual, em ms. Devolve o número do quadro novo, ou `null` se ainda não é hora
   * do próximo. O quadro 0 é o que já existe quando o relógio começa.
   */
  tick(nowMs: number): number | null {
    // Com a página escondida (outra aba, tela bloqueada) o navegador para de desenhar. Uma pausa
    // longa conta só um pouquinho, para não virar um trecho congelado no vídeo.
    if (this.lastMs !== null) this.elapsedMs += Math.min(nowMs - this.lastMs, MAX_GAP_MS);
    this.lastMs = nowMs;
    // Um quarto de quadro de folga: numa tela de 60 Hz, cada quadro do vídeo cai exatamente na
    // divisa entre dois números, e qualquer variação de milésimos pularia ou atrasaria um.
    const slot = Math.floor((this.elapsedMs * this.fps) / 1000 + 0.25);
    if (slot <= this.slot) return null;
    this.slot = slot;
    return slot;
  }
}

/** A maior pausa entre dois desenhos que conta como tempo de vídeo, em ms. */
export const MAX_GAP_MS = 250;
