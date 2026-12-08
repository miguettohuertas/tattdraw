# 0010 — Salvar projeto: salvamento automático no aparelho e arquivo .tattdraw

- **Situação:** Aceita
- **Data:** 2026-12-07

## Contexto

Até aqui, o desenho vivia só na memória: recarregar a página, fechar o app ou o Android encerrar
o app em segundo plano perdia tudo. Para um tatuador, isso inviabiliza o uso: o desenho de um
cliente é feito em várias sessões e precisa estar lá na próxima.

Também era preciso levar um projeto de um aparelho para outro (do computador para o tablet) e
guardar uma cópia de segurança.

O ADR 0002 já previa um formato próprio com PNG e JSON, que serviria até para trocar de
renderizador sem perder trabalho.

## Decisão

**Um pacote novo, `@tattdraw/project-format`, que só faz contas e conferências** (não depende de
three.js nem de tela, e tem testes):

- **O que é guardado:** nome do projeto, datas, parte do corpo aberta e, para cada parte já
  aberta, as medidas e as camadas (nome, visível, opacidade, qual está ativa) com um PNG por
  camada desenhada. Camadas vazias não têm PNG.
- **O que não é guardado:**
  - A malha. Ela é refeita a partir das medidas, que ocupam poucos bytes, então o glTF previsto
    no ADR 0002 não é necessário.
  - O histórico de desfazer. Ele pode passar de 100 MB e não faz sentido em outro aparelho.
  - A posição da câmera e as configurações do pincel.
- **Versão do formato:** cada projeto leva `format: "tattdraw-project"` e `version: 1`.
  - Um app mais antigo recusa um projeto mais novo, com uma mensagem pedindo para atualizar.
  - Um app mais novo converte os projetos antigos (`parseManifest` é o lugar dessas conversões).
- **Conferência ao abrir:** `parseManifest` corrige o que não perde desenho (medidas fora dos
  limites, opacidade fora de 0 a 1, camada ativa inexistente) e recusa o resto com uma mensagem
  em português.
  - Os ids de camada viram nomes de arquivo, então só aceitam letras, números e hífen.
  - O caminho de cada imagem precisa ser exatamente o da camada.

**Salvamento automático no aparelho (IndexedDB)**, sem botão:

- Grava 1,5 s depois da última mudança, então uma sequência de traços vira uma gravação só.
- Também grava na hora quando o app vai para o fundo (trocar de app, apagar a tela, fechar a aba).
  Ctrl+S grava na hora.
- Cada camada tem uma **revisão**, um número que muda a cada alteração dos pixels.
  - `planSave` compara as revisões com as já gravadas e só transforma em PNG as camadas que
    mudaram.
  - Codificar uma camada de 2048 px leva dezenas de milissegundos; com 8 camadas, regravar tudo
    a cada traço pesaria.
- O índice e as imagens vão numa **transação só**: se a gravação falhar no meio, o projeto
  anterior continua inteiro.
- Se falhar, o ícone do projeto fica vermelho, um aviso pede para usar "Salvar arquivo" e o
  app tenta de novo depois de 15 s.
- Por que IndexedDB:
  - Guarda os PNGs como arquivos, sem converter para texto.
  - Cada camada é um registro, então dá para regravar só a que mudou.
  - Funciona no navegador e no WebView do Android.
  - O `localStorage` só guarda texto e costuma parar em 5 MB.
- O app pede ao navegador armazenamento persistente (`navigator.storage.persist`), para os
  dados não serem apagados quando o espaço do aparelho apertar.
- Um projeto guardado que não abre não trava o app: começa um novo e avisa. Uma camada cuja
  imagem não decodifica abre vazia.

**Arquivo `.tattdraw`** para cópia de segurança e para levar a outro aparelho:

- É um ZIP comum com `project.json` e `parts/<parte>/<camada>.png`.
  - ZIP porque qualquer computador abre, então dá para ver as camadas sem o app.
  - E porque guarda os PNGs como estão. Embutir as imagens num JSON (base64) aumentaria tudo em
    33%.
  - Os PNGs entram sem nova compressão, que gastaria tempo para quase nada.
- O ZIP é feito com `fflate`, que é gratuito (MIT) e pequeno. Ele já estava instalado como
  dependência do `@types/three`.
- Ao abrir, só são lidos o índice e os PNGs que ele cita, com limite de tamanho por arquivo.
  Uma imagem faltando ou ilegível recusa o arquivo inteiro: abrir pela metade esconderia a perda.
- O nome sugerido é tirado do nome do projeto, sem acentos nem símbolos, mais a data:
  `maria-jose-2026-12-07.tattdraw`.

**Um projeto por vez no aparelho.** "Novo" e "Abrir" substituem o projeto atual, depois de uma
confirmação se ele tiver desenho. Uma lista de projetos (um por cliente) fica para depois. O
formato já serve para ela: bastará guardar vários índices.

## Consequências

- Recarregar, fechar ou ter o app encerrado pelo sistema não perde mais o desenho. Na pior das
  hipóteses, perde o último 1,5 s.
- Abrir um projeto zera o desfazer: não dá para desfazer um traço feito antes de recarregar.
- No navegador, "Salvar arquivo" baixa para a pasta Downloads. No app Android (Capacitor), o
  download comum não funciona dentro do WebView: lá vai ser preciso usar o compartilhamento do
  sistema ou o plugin de arquivos, na etapa do Android.
- O espaço ocupado no aparelho é a soma dos PNGs, em geral poucos megabytes por projeto, porque
  as camadas são quase todas transparentes.
- Uma mudança de formato que um app antigo não entenda exige subir `PROJECT_VERSION` e escrever
  a conversão da versão anterior.
- Mudar a resolução da textura (`?tex=4096`) e abrir um projeto salvo em 2048 estica as imagens.
  Funciona, mas sem ganhar detalhe.
