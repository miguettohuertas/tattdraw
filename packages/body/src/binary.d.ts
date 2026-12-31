// O Vite (e o Vitest) entrega um arquivo com `?inline` como um endereço `data:` em base64.
declare module '*.bin?inline' {
  const url: string;
  export default url;
}
