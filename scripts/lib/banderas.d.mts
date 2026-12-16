/** Tipos de lo que `vite.config.ts` importa de scripts/lib/banderas.mjs, que es JavaScript sin dependencias. */

/** El nombre del archivo con que el armado publica las banderas del sitio. */
export declare const ARCHIVO_DE_BANDERAS: string;

/** El contenido de banderas.json: cada variable `VITE_` del armado con su valor si es una bandera, `definida` si no, o vacía. */
export declare function banderasDelArmado(entorno: Record<string, string | undefined>): Record<string, string>;
