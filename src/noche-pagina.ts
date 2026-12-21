import { textos } from "./idioma";
import { sumarTextosDeLaNoche } from "./noche-textos";

/**
 * Lo que la página del evento y Comprobar usan de la noche completa a la vista (#667): su código (`noche.ts`,
 * `noche-buscar.ts`, `noche-vista.ts`, con su hoja de estilos) y sus textos (`noche-textos.ts`).
 *
 * Hasta que se prenda para todos, la noche va detrás de `?noche=1` (`noche-bandera.ts`), y esas páginas traen este módulo
 * con `import()` solo con la bandera prendida: sin ella no bajan ni un byte de la noche. Al cargarse suma sus textos al
 * diccionario de la página, que no los trae en su bloque de textos (`textosPorPagina` en `vite.config.ts`).
 */

export * from "./noche";
export * from "./noche-buscar";
export * from "./noche-vista";

/** El módulo entero, como lo recibe quien lo baja con `import()`. */
export type LaNoche = typeof import("./noche-pagina");

sumarTextosDeLaNoche(textos);
