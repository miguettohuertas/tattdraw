import { defineConfig } from 'vitest/config';

// Os testes ficam ao lado do código, com o sufixo .test.ts.
export default defineConfig({
  // Os testes leem a malha dos corpos (packages/body/data) como um arquivo comum.
  assetsInclude: ['**/*.bin'],
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
  },
});
