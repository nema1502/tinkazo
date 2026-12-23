/** Tipos de lo que `vite.config.ts` importa de scripts/lib/fotos-con-huella.mjs, que es JavaScript sin dependencias. */
import type { Plugin } from "vite";

/** La huella en el código y en las hojas de `src/`: la que se suma a los complementos de los trabajadores. */
export declare function fotosEnElCodigo(raiz: string): Plugin;

/** Todo lo del sitio: el código, el HTML, la copia de las fotos y el control de que no quedó ninguna sin huella. */
export declare function fotosConHuella(raiz: string): Plugin[];
