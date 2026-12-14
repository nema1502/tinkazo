/** Tipos de lo que `vite.config.ts` importa de scripts/lib/adelantar-lectura.mjs, que es JavaScript sin dependencias. */

/** Las páginas de lectura que se adelantan, sin la barra ni el `.html`. */
export declare const PAGINAS_QUE_SE_ADELANTAN: readonly string[];

/** El texto exacto del `<script type="speculationrules">` de cada página. */
export declare function textoDeLasReglas(): string;
