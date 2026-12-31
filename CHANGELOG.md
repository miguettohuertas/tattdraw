# Changelog

Todas as mudanças relevantes do projeto ficam aqui.
O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem
[Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Adicionado

- Corpo inteiro realista, masculino e feminino, e 19 partes para separar: cabeça, pescoço, tronco,
  braços e pernas inteiros ou em partes, mãos e pés (ADR 0013).
- Tela de início, com para que serve o app, como usar e a escolha do corpo, e tela para escolher a
  parte tocando no corpo 3D ou numa lista.
- O desenho feito numa parte aparece no corpo inteiro e nas outras partes que mostram a mesma pele.
- Botões Frente, Costas, Direita e Esquerda no editor.
- `tools/build-body.mjs`, que gera os corpos a partir dos arquivos do MakeHuman (CC0).
- Panturrilha e coxa no painel Corpo, com músculos e medidas próprias (ADR 0012).
- `@tattdraw/viewer`: `cameraRange`, com testes. A câmera começa mostrando a parte inteira e não
  entra na pele ao aproximar, qualquer que seja o tamanho dela.
- `@tattdraw/body`: `tapered`, para membros que engrossam de ponta a ponta, como a coxa.
- Vídeo para o cliente: o painel Vídeo (ícone de câmera) gera um MP4 com o membro girando em
  torno de si mesmo, a partir do enquadramento da tela. Formatos Quadrado, Em pé (o membro fica
  em pé) e Deitado; movimentos Volta inteira e Vai e volta; 6, 10 ou 15 s. O vídeo é gerado
  quadro a quadro, sem perder quadros em aparelhos lentos, e abre numa janela com
  **Compartilhar** e **Baixar** (ADR 0011).
- Modo **Ao vivo** no painel Vídeo: a pessoa gira o membro com o dedo ou o mouse e aproxima com a
  pinça ou a roda enquanto grava, por até 60 s. O movimento é suavizado e tem embalo ao soltar.
- Pacote `@tattdraw/recorder`: movimento, formatos, escolha do codec (MP4 com H.264, ou WebM) e
  gravação com o Mediabunny, carregado só na hora de gravar. Com testes.
- `@tattdraw/viewer`: `beginVideoCapture`, que prepara a cena no tamanho do vídeo e devolve tudo
  como estava ao terminar, e `videoFraming`, com testes.
- `@tattdraw/project-format`: `projectFileName` aceita outra extensão (usada no `.mp4`).
- Salvar projeto: o trabalho é salvo sozinho no aparelho (IndexedDB) pouco depois de cada
  mudança e volta ao abrir o app. Só as camadas alteradas são regravadas (ADR 0010).
- Painel Projeto (ícone de pasta) com nome do projeto, hora do último salvamento, **Novo**,
  **Abrir** e **Salvar arquivo** (`.tattdraw`, um ZIP com `project.json` e um PNG por camada).
  Ctrl+S salva na hora.
- Pacote `@tattdraw/project-format`: formato com versão, conferência de arquivos abertos,
  empacotamento em ZIP e plano do que regravar, com testes.
- Braço (do cotovelo à axila), com bíceps, tríceps e deltoide e medidas próprias: comprimento,
  cotovelo, bíceps e axila (ADR 0009).
- Escolha da parte do corpo no painel Corpo. Cada parte guarda o seu desenho, com camadas e
  histórico separados, e as suas medidas.
- Antebraço de verdade no lugar da cápsula, gerado a partir de quatro medidas do cliente
  (comprimento e circunferências do punho, do antebraço e do cotovelo), com painel de medidas
  (ADR 0008).
- Pacote `@tattdraw/body` com o gerador do antebraço, com testes.
- Raycast acelerado com three-mesh-bvh (cerca de 190 vezes mais rápido no antebraço).
- Carimbo: importar um desenho pronto (PNG, JPG), posicionar sobre a pele com caneta, mouse ou
  toque, ajustar tamanho e rotação e aplicar numa camada nova. Fundo branco vira transparente
  automaticamente em imagens sem transparência (ADR 0007).
- `@tattdraw/paint-engine`: `surfaceFrame`, `whiteToAlpha`, `fitWithin` e `layerNameFromFile`,
  com testes.
- Camadas: criar, escolher, ocultar, reordenar, mudar a opacidade, limpar e excluir, num painel
  novo. Até 8 camadas (4 com textura de 4096 px). Criar e excluir podem ser desfeitos (ADR 0006).
- Aviso na tela ao tentar desenhar numa camada oculta.
- `@tattdraw/paint-engine`: regras de camadas (`nextLayerName`, `moveItem` e outras), com testes.
- Ferramentas de desenho: pincel e borracha, cinco cores prontas mais uma cor à escolha, e tamanho
  de 0,5 a 30 mm. Cada ferramenta lembra o próprio tamanho. Atalhos: B, E, [ e ].
- Desfazer e refazer traços, pelos botões ou por Ctrl+Z, Ctrl+Y e Ctrl+Shift+Z. "Limpar" também
  pode ser desfeito. O histórico guarda até 50 ações ou 128 MB (ADR 0005).
- `@tattdraw/paint-engine`: `History`, `includeEllipse` e `toPixelRect`, com testes.
- Pintura no modelo 3D com caneta (pressão afina e engrossa o traço) e mouse. O pincel é medido em
  milímetros de pele, então tem a mesma largura em qualquer parte do modelo.
- Dedo e arrastes começando fora do modelo giram a câmera em vez de pintar.
- Botão "Limpar" e medidor de fps; `?tex=4096` no endereço testa uma textura maior.
- `@tattdraw/paint-engine`: `brushRadius` e `uvScaleFromTriangle`, com testes.
- Estrutura do monorepo (npm workspaces) com TypeScript estrito, ESLint, Prettier e Vitest.
- `@tattdraw/viewer`: cena 3D com câmera orbital, luzes e um modelo provisório.
- `@tattdraw/paint-engine`: conversão UV → pixel e interpolação de traço com pressão, com testes.
- `@tattdraw/web`: app web que mostra a cena.
- CI no GitHub Actions, Git LFS para `assets/` e ADRs 0001 a 0004.

### Alterado

- O pincel mede a distância na pele, em 3D: o traço atravessa as costuras da textura sem cortar.
- A câmera aproxima para onde o cursor ou a pinça aponta e gira em volta do que está na tela.
- Formato de projeto versão 2. Projetos antigos abrem como eram, com os membros simples e as medidas
  em centímetros, que não existem nos projetos novos.
- A luz acompanha a câmera: o lado de trás do membro não fica mais escuro ao girar.
- Abaixo de 820 px, os botões de ícone da barra de cima ficaram mais estreitos (36 px, a altura
  não muda) e as cores mais juntas, para a barra continuar numa linha com o botão do vídeo.
- Abaixo de 860 px, os botões de ícone ficaram um pouco mais estreitos (a altura não muda),
  para a barra continuar numa linha com o botão novo do projeto.
- Num campo de texto, as teclas B, E, [, ], Ctrl+Z e Ctrl+Y agem no texto, não no desenho.
- `@tattdraw/body`: o gerador do antebraço virou um gerador de membros (`buildLimb`) com uma
  receita por parte (`BODY_PARTS`). As medidas passaram a ter nomes genéricos (`distalCm`,
  `peakCm`, `proximalCm`).
- O painel de medidas virou o painel Corpo.
- A borracha agora apaga de verdade (deixa a camada transparente) em vez de pintar com a cor da
  pele, e age só na camada escolhida.
- "Limpar" apaga só a camada escolhida e mudou para dentro do painel de camadas.
- Pincel e Borracha viraram botões de ícone; a barra cabe numa linha a partir de 800 px.
- Desfazer e Refazer viraram botões de ícone, para a barra caber numa linha no celular deitado.
- O modelo provisório agora tem o tamanho aproximado de um antebraço (medidas em metros).

### Corrigido

- Com a tela em pé, o modelo era cortado dos lados; agora o campo de visão se ajusta.
