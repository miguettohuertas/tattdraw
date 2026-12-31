# 0013 — Corpo inteiro, cortado em peças, com pincel projetado em 3D

- **Situação:** Aceita. Substitui em parte os ADRs 0008, 0009 e 0012: os membros simples ficam só
  para projetos antigos.
- **Data:** 2026-12-30

## Contexto

Os membros gerados por medidas eram tubos parecidos entre si, sem ombro, mão, joelho ou pé. Não
havia tronco, pescoço nem cabeça, e o app abria direto no desenho, sem explicar para que serve.

## Decisão

**Um corpo só, masculino e feminino**, a partir da malha do MakeHuman (CC0, uso livre). O script
`tools/build-body.mjs` mistura as formas adultas neutras e grava `packages/body/data/body.bin`
(439 kB, cerca de 370 kB comprimido). O app baixa esse arquivo ao abrir e suaviza a malha uma vez.

**As peças são cortes desse corpo** (`BodyModel`). Planos no pescoço, ombro, cotovelo, punho,
virilha, joelho e tornozelo dividem a pele; cada corte ganha uma tampa. São 20 opções: corpo
inteiro, cabeça, pescoço, tronco e, de cada lado, braço e perna inteiros ou em partes. Cada peça
reorganiza o mapa de textura para usar a imagem toda, com mais detalhe que no corpo inteiro. As duas
formas têm os mesmos pontos: trocar o corpo mantém os desenhos no lugar.

**O desenho de uma peça aparece nas outras que mostram a mesma pele.** Cada ponto tem o mesmo número
em todas as peças. Ao abrir uma, os desenhos das outras são copiados para uma imagem entre a pele e
as camadas. Só aparecem: cada desenho é editado na peça em que foi feito.

**O pincel mede a distância na pele, em 3D** (`BrushProjector`). A versão anterior carimbava elipses
na textura e cortava o traço nas costuras, que no corpo são muitas. Agora a placa de vídeo desenha a
malha aberta e cada pixel calcula a que distância está do traço. Uma aba de 4 pixels em volta de
cada recorte (`buildUvSkirt`) evita linhas sem tinta; o carimbo usa a mesma aba.

**Três telas:** início (para que serve, como funciona, escolha do corpo, continuar), escolha da parte
(tocando no corpo ou na lista) e editor.

**Formato de projeto versão 2:** ganhou `bodySex`, e as peças não têm medidas. Projetos da versão 1
abrem como eram, com os membros simples e o painel de medidas.

## Alternativas

- **Continuar com geradores por medidas:** tronco, mão e rosto não saem de uma receita de tubo.
- **Um arquivo por peça:** mais arte para manter, e o desenho não passaria de uma peça para outra.

## Consequências

- **As medidas em centímetros saíram dos projetos novos.** Devem voltar ajustando o corpo realista.
- No corpo inteiro a textura se divide pela pele toda. Para traço fino, é melhor separar a parte.
- O desenho copiado de uma peça para outra passa por uma reamostragem e perde um pouco de nitidez.
- Um projeto novo não abre numa versão antiga do app, que pede para atualizar.
- O corpo tem uma pose só. As peças do braço são giradas para ficar em pé.
