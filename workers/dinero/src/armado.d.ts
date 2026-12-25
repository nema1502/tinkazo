/** Lo que escribe `armar.mjs` en `armado/pagina.js`. No se versiona: así los tipos no dependen de haber armado antes. */
declare module "*/armado/pagina.js" {
  /** La página entera, en un solo HTML. */
  export const PAGINA: string;
  /** La política de contenido, con la huella del guion y la del estilo de esa misma página. */
  export const POLITICA: string;
}
