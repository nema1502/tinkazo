import { textos } from "./idioma";
import { sumarTextosDeLaNoche } from "./noche-textos";

/**
 * Lo que la página del evento y Comprobar usan de la noche completa a la vista (#667): su código (`noche.ts`,
 * `noche-buscar.ts`, `noche-vista.ts`, con su hoja de estilos) y sus textos (`noche-textos.ts`).
 *
 * Esas páginas traen este módulo con `import()`, salvo con la noche apagada (`?noche=0`, `noche-bandera.ts`): así lo que ve primero
 * quien abre el enlace no espera a la noche, y apagada no baja ni un byte de ella. Al cargarse suma sus textos al
 * diccionario de la página, que no los trae en su bloque de textos (`textosPorPagina` en `vite.config.ts`).
 */

export * from "./noche";
export * from "./noche-buscar";
export * from "./noche-vista";

/** El módulo entero, como lo recibe quien lo baja con `import()`. */
export type LaNoche = typeof import("./noche-pagina");

sumarTextosDeLaNoche(textos);
