/**
 * O movimento do membro na gravação ao vivo: transforma os gestos (arrastar, pinça, roda do
 * mouse) em ângulo e zoom suaves.
 *
 * Os gestos mudam só o alvo; a cada quadro, `step` leva o ângulo e o zoom até perto dele. Isso
 * tira o tremor da mão do vídeo. Ao soltar, o membro continua no embalo e para aos poucos.
 */
export class LiveControl {
  private angle = 0;
  private targetAngle = 0;
  /** Tempo, em segundos, para o ângulo chegar perto do alvo. Muda entre arrastar e embalo. */
  private spinTime = DRAG_TIME;
  // O zoom é guardado como logaritmo: aproximar de 1 para 2 e de 2 para 4 tem o mesmo ritmo.
  private logZoom = 0;
  private targetLogZoom = 0;

  /**
   * @param axis Direção do comprimento do membro na tela (`VideoCapture.axisOnScreen`).
   * @param zoomRange Limites do zoom (`VideoCapture.zoomRange`).
   */
  constructor(
    private readonly axis: { x: number; y: number },
    private readonly zoomRange: { min: number; max: number },
  ) {}

  /** O dedo tocou na tela: segura o membro onde ele está, como a mão num prato girando. */
  press(): void {
    this.targetAngle = this.angle;
    this.spinTime = DRAG_TIME;
  }

  /**
   * O dedo andou `dx`, `dy`, em alturas de tela (0,5 é meia tela). Só conta o movimento
   * atravessado ao membro; ao longo dele, não há o que girar. Uma altura de tela dá uma volta,
   * a mesma sensibilidade de girar a câmera fora da gravação.
   */
  drag(dx: number, dy: number): void {
    this.targetAngle += 2 * Math.PI * (dy * this.axis.x - dx * this.axis.y);
  }

  /** O dedo saiu: o membro continua na velocidade em que estava e freia aos poucos. */
  release(): void {
    const pending = this.targetAngle - this.angle; // o que falta para alcançar o dedo
    if (pending === 0) return;
    const free = Math.abs(pending) * (GLIDE_TIME / DRAG_TIME);
    // Um puxão rápido não deve fazer o membro rodopiar, mas sempre alcança onde o dedo parou.
    const distance = Math.min(free, Math.max(MAX_GLIDE, Math.abs(pending)));
    // O tempo acompanha a distância: assim a velocidade não muda de repente ao soltar.
    this.spinTime = DRAG_TIME * (distance / Math.abs(pending));
    this.targetAngle = this.angle + Math.sign(pending) * distance;
  }

  /** Multiplica o zoom por `factor` (maior que 1 aproxima), dentro dos limites. */
  zoomBy(factor: number): void {
    const { min, max } = this.zoomRange;
    const target = this.targetLogZoom + Math.log(factor);
    this.targetLogZoom = Math.min(Math.log(max), Math.max(Math.log(min), target));
  }

  /** Avança `dt` segundos e devolve o ângulo (em radianos) e o zoom do próximo quadro. */
  step(dt: number): { angle: number; zoom: number } {
    // Aproximação exponencial: o resultado não depende de quantos quadros por segundo há.
    this.angle += (this.targetAngle - this.angle) * (1 - Math.exp(-dt / this.spinTime));
    this.logZoom += (this.targetLogZoom - this.logZoom) * (1 - Math.exp(-dt / ZOOM_TIME));
    return { angle: this.angle, zoom: Math.exp(this.logZoom) };
  }
}

const DRAG_TIME = 0.08;
const GLIDE_TIME = 0.35;
/** O maior giro no embalo, em radianos (um quarto de volta). */
const MAX_GLIDE = Math.PI / 2;
const ZOOM_TIME = 0.12;
