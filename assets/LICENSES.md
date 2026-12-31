# Licenças dos assets

Cada arquivo em `assets/` precisa de uma linha aqui antes de ser commitado.

| Arquivo | Origem | Licença | Observações |
| ------- | ------ | ------- | ----------- |
| `packages/body/data/body.bin` | [MakeHuman](https://github.com/makehumancommunity/makehuman), commit `a8bc2d54ff0ac92e78ff71431b1023eda42bf482` (`base.obj` e 12 arquivos `.target`) | CC0 1.0 | Gerado por `tools/build-body.mjs`. Fica fora de `assets/` para não ir ao Git LFS: os testes precisam dele. |
| `apps/web/public/body-*.webp` | Imagens do modelo acima | CC0 1.0 | Miniaturas da tela de início. |
