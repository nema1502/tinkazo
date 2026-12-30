/** Tipos de lo que `vite.config.ts` importa de scripts/lib/vigia-de-carga.mjs, que es JavaScript sin dependencias. */

/** Las páginas que no llevan el vigía, sin la barra ni el `.html`. */
export declare const PAGINAS_SIN_VIGIA: readonly string[];

/** Las páginas que se leen igual aunque falte su JavaScript. */
export declare const PAGINAS_DE_LECTURA: readonly string[];

/** El texto exacto del guion en línea. */
export declare function textoDelVigia(): string;

/** La página armada con el vigía antes de su primer archivo. `pagina` es su ruta o su nombre, `herramienta`, los archivos que baja aparte, y `despues`, los que ella pide al arrancar. */
export declare function conVigia(html: string, pagina: string, herramienta?: readonly string[], despues?: readonly string[]): string;
