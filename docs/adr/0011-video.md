# 0011 — Vídeo: em MP4, com o membro girando sozinho ou ao vivo

- **Situação:** Aceita
- **Data:** 2026-12-28

## Contexto

A proposta do TattDraw termina num vídeo: o tatuador desenha e manda ao cliente um vídeo curto
mostrando a tatuagem na pele, de vários lados (ADR 0002). Até aqui, o único jeito era gravar a
tela com outro app.

O vídeo vai quase sempre para o WhatsApp ou o Instagram, então precisa:

- abrir em qualquer celular, inclusive iPhone;
- sair liso em tablets modestos, que são justamente os aparelhos do tatuador;
- caber nos formatos dessas redes (quadrado e em pé);
- emendar sem "pulo" quando toca em repetição, que é como os dois apps mostram vídeos curtos.

## Decisão

**Um pacote novo, `@tattdraw/recorder`**, que não depende de three.js nem de tela:

- O movimento (`motionAngle`) e os formatos (`VIDEO_FORMATS`, `frameCount`), com testes.
- A escolha do codec (`pickEncoding`), também com testes.
- A gravação em si (`recordVideo`).

**Nos movimentos automáticos, o vídeo é gerado quadro a quadro:**

- Para cada quadro, o viewer desenha a cena, a gravação copia o canvas e o codificador comprime a
  imagem antes do próximo quadro.
- Num aparelho lento, a gravação demora mais, mas o vídeo sai igual: sempre 30 quadros por
  segundo, sem quadros perdidos nem giro aos trancos.
- No computador de teste, 10 s em 1080 × 1920 ficaram prontos em uns 3,5 s. Falta medir num
  tablet.
- A alternativa, o `MediaRecorder` gravando o canvas ao vivo, depende do fps do aparelho. Num
  tablet que desenha a 40 fps, o vídeo engasga. Ele também grava em WebM no Chrome e no Android,
  formato que o WhatsApp não aceita em todos os aparelhos.

**No modo Ao vivo, quem move o membro é a pessoa**, enquanto grava (`startLiveRecording`):

- No teste do primeiro protótipo, a expectativa foi justamente mexer no modelo durante a
  gravação. O movimento automático continua, porque é mais rápido e emenda na repetição.
- Arrastar gira o membro em torno do próprio comprimento; pinça ou roda do mouse aproxima, com os
  mesmos limites da tela. A câmera não gira em volta do membro, pelo mesmo motivo da luz.
- Os gestos são suavizados (`LiveControl`), para o tremor da mão não ir para o vídeo. Ao soltar, o
  membro continua no embalo, no máximo um quarto de volta, e para.
- Aqui não dá para esperar o codificador, porque a mão não espera. Os quadros entram no ritmo do
  relógio (`LiveClock`), e, se o codificador está ocupado, o quadro fica de fora e o anterior dura
  mais. A velocidade do movimento é sempre a real.
- O relógio só começa quando o codificador entrega o primeiro quadro. Ligar o codificador do
  aparelho levou 0,4 s no computador de teste, e o vídeo começaria travado.
- **Parar** termina e fica com o vídeo; **Cancelar** (ou Esc) descarta. Aos 60 s, o limite de um
  Story, a gravação para sozinha.
- Usa o mesmo codificador e o mesmo arquivo MP4 dos movimentos automáticos, não o `MediaRecorder`.

**MP4 com H.264, pelo WebCodecs**, a codificação de vídeo do próprio navegador:

- Ordem de preferência: MP4 com H.264 → WebM com VP9 → WebM com VP8.
- Para cada uma, o tamanho pedido e, se o aparelho não der conta, 2/3 e metade dele (1080 →
  720 → 540 px).
- Um MP4 menor vale mais que um WebM grande, porque o MP4 chega ao cliente.
- O WebCodecs existe no Chrome e no WebView do Android, no Safari 16.4 ou mais novo e no Firefox
  130 ou mais novo. Sem ele, o app avisa que o navegador não grava vídeo.
- Quem junta os quadros comprimidos num arquivo `.mp4` é o **Mediabunny**:
  - É gratuito e de código aberto (MPL-2.0), então cumpre o ADR 0004.
  - Substituiu o `mp4-muxer`, do mesmo autor, que foi descontinuado.
  - Só é carregado na hora de gravar. São 240 KB (64 KB comprimidos), e quem só desenha não
    espera por eles ao abrir o app.
- O índice do MP4 vai no começo do arquivo (`fastStart`), então o vídeo começa a tocar antes de
  baixar inteiro.

**O membro gira em torno do próprio comprimento**, com a câmera e a luz paradas, como num prato
giratório:

- O lado que aparece está sempre bem iluminado. Girar a câmera em volta do braço mostraria o lado
  de trás no escuro, porque a luz principal fica na frente.
- **Volta inteira:** 360° em velocidade constante. Mostra a tatuagem de todos os lados.
- **Vai e volta:** uma onda de ±45°, mais lenta nas pontas. Serve para um desenho de um lado só,
  que numa volta inteira passaria metade do tempo escondido.
- Esses dois terminam onde começaram, e o último quadro não repete o primeiro: a repetição emenda
  sem quadro parado.
- Durações de 6, 10 ou 15 s nesses dois, sempre a 30 quadros por segundo.

**O vídeo parte do enquadramento da tela** (`videoFraming`):

- O tatuador aproxima e gira a câmera até a tatuagem aparecer bem, e o vídeo começa dali, com o
  mesmo zoom.
- Regra: o lado mais comprido do vídeo mostra o mesmo trecho que a largura da tela.
- **Quadrado** (1080 × 1080) e **Deitado** (1920 × 1080): a câmera não gira, só a altura
  mostrada muda.
- **Em pé** (1080 × 1920, status do WhatsApp, Stories e Reels): a câmera gira 90° e o membro
  fica em pé, com a ponta distal (punho ou cotovelo) embaixo, como um braço solto ao lado do
  corpo. Deitado num vídeo em pé, ele ocuparia só uma faixa fina do meio.
- O padrão é Em pé, Volta inteira, 10 s.

**Durante a gravação**, o canvas da tela é usado no tamanho do vídeo:

- O viewer para o desenho automático, guarda a câmera e muda o tamanho do canvas. Ao terminar,
  com ou sem sucesso, volta tudo como estava.
- Não precisa de uma segunda cena nem de copiar texturas.
- A tela mostra o vídeo sendo gerado, inteiro e sem esticar (`object-fit: contain`), com o
  progresso e um botão Cancelar (ou Esc).
- As barras somem, e uma camada por cima impede pintar sem querer. No modo Ao vivo, é ela que
  recebe os gestos. Desfazer, refazer e
  trocar de parte do corpo ficam suspensos.

**Entrega:**

- Uma janela mostra o vídeo tocando, com o formato, o tamanho e o peso do arquivo.
- **Compartilhar** usa o compartilhamento do sistema (Web Share). No Android, ele manda o vídeo
  direto para o WhatsApp. O botão só aparece onde o sistema aceita arquivos.
- **Baixar** salva o arquivo. O nome vem do projeto, como o `.tattdraw`:
  `maria-jose-2026-12-28.mp4`.

## Consequências

- Nos movimentos automáticos, o vídeo fica igual em qualquer aparelho, só demora mais nos lentos.
- No modo Ao vivo, um aparelho lento pode gravar menos quadros por segundo, e a repetição não
  emenda, a não ser que a pessoa termine onde começou.
- 10 s têm 300 quadros. Com
  um desenho simples, pesaram de 200 a 400 KB, porque o fundo é liso. Um desenho colorido e
  cheio de detalhes pesa mais.
- O vídeo não tem som, marca d'água nem o nome do estúdio. Dá para acrescentar depois, desenhando
  sobre o canvas antes de cada quadro.
- Só há dois movimentos automáticos. Outros (aproximar, percorrer o braço) entram como novas funções em
  `motion.ts`, sem mexer na gravação.
- A gravação fica na memória até a janela fechar: alguns MB, sem problema.
- No app Android (Capacitor), "Baixar" não funciona dentro do WebView, como o "Salvar arquivo" do
  ADR 0010, e o compartilhamento do navegador pode não existir. Na etapa do Android, os dois vão
  usar o plugin de compartilhamento do Capacitor.
- Num navegador sem WebCodecs (Firefox antigo, Safari antes do 16.4), não há vídeo. Um plano B com
  `MediaRecorder` foi deixado de fora: esses navegadores são raros entre os aparelhos visados.
- Em desenvolvimento, a primeira gravação depois de instalar dependências pode recarregar a
  página, porque o Vite prepara o Mediabunny na primeira vez que ele é pedido. A versão final não
  tem isso.
