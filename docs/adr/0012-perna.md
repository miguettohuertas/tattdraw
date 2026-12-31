# 0012 — Perna: panturrilha e coxa, com a câmera no tamanho da parte

- **Situação:** Aceita
- **Data:** 2026-12-30

## Contexto

Depois do antebraço e do braço, faltava a perna, que é um dos lugares mais tatuados. O gerador de
membros (ADR 0009) já previa isso: uma parte nova é uma receita nova.

A perna trouxe dois problemas que o braço não tinha:

- Ela é mais comprida e mais grossa. Na distância fixa da câmera, as pontas ficariam cortadas em
  telas estreitas. E, numa coxa grossa, aproximar ao máximo colocaria a câmera dentro da pele.
- A coxa engrossa do joelho à virilha, sem uma "barriga" no meio. O perfil do gerador para de
  crescer na medida do meio, e isso aparecia como um degrau.

## Decisão

**Duas partes separadas**, como antebraço e braço, cada uma com o seu desenho e as suas medidas:

- **Panturrilha**, do tornozelo até logo abaixo do joelho. Padrão: 36, 22, 37 e 34 cm. Tem os dois
  gêmeos atrás (o de dentro é maior e desce mais), a canela na frente e o tendão de Aquiles.
- **Coxa**, de logo acima do joelho até a virilha. Padrão: 40, 40, 52 e 58 cm. Tem o quadríceps na
  frente, a "gota" do vasto medial por dentro, perto do joelho, e os posteriores atrás.
- Nas duas, a câmera vê o lado de fora da perna, com a frente para cima, como no braço.
- **A costura fica no lado de dentro da perna.** Atrás, ela cortaria a panturrilha.

**A receita ganhou `tapered`**, para membros que engrossam de ponta a ponta. O perfil passa pela
medida do meio sem parar de crescer, e as três medidas continuam exatas. Só a coxa usa. O braço
também engrossa até o fim, mas ficou como estava, para não mudar desenhos já feitos.

**A distância da câmera depende das medidas** (`cameraRange`, no viewer):

- Ao abrir uma parte, a câmera fica longe o bastante para ela aparecer inteira.
- O limite de aproximação deixa sempre alguns centímetros até a pele. Se a medida aumenta com a
  câmera perto, ela se afasta sozinha.
- No antebraço e no braço, nada muda.

**A luz principal acompanha a câmera.** Fixa na cena, ela deixava o lado de trás do membro escuro e
sem volume. No braço incomodava pouco, mas atrás é onde mais se tatua a panturrilha. A vista
inicial fica praticamente igual; ao girar, o lado visto está sempre iluminado. Durante um vídeo, a
câmera não gira, então a luz fica parada, como descreve o ADR 0011.

## Consequências

- O painel Corpo mostra as partes em duas linhas de dois botões.
- O arquivo de projeto não mudou de versão: as partes já eram identificadas pelo nome (`calf` e
  `thigh`). Uma versão antiga do app não conhece essas partes.
- **A coxa tem menos detalhe por milímetro.** A textura é a mesma para uma pele maior: com 2048 px,
  a coxa padrão tem uns 3,5 pixels por milímetro em volta, contra uns 8 no antebraço. Bem de
  perto, a borda do traço aparece serrilhada. `?tex=4096` dobra o detalhe, com mais memória.
- Joelho, tornozelo e pé não existem: um desenho que atravessa o joelho precisa ser dividido.
- Não há perna esquerda e direita. O modelo é um só, e o lado de dentro é sempre o mesmo.
- Costas e peito continuam precisando de outro gerador.
