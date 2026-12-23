/** Tipos de lo que `vite.config.ts` importa de scripts/lib/politica-de-guiones.mjs, que es JavaScript sin dependencias. */

/** Lo que el armado lee de `vercel.json`: las reglas de cabeceras. */
export interface VercelJson {
  headers?: { source: string; headers?: { key: string; value: string }[] }[];
}

/** El `vercel.json` leído. */
export declare function leerVercel(ruta: string): VercelJson;

/** El `source` de una regla de `vercel.json` como expresión regular, igual que la compila Vercel. */
export declare function rutaDeVercel(source: string): RegExp;

/** Las políticas de contenido que llegan a una ruta: tiene que haber exactamente una. */
export declare function politicasDe(vercel: VercelJson, ruta: string): string[];

/** Las directivas de una política, con su nombre en minúsculas, y cuáles se repitieron. */
export declare function directivas(politica: string): Map<string, string[]> & { repetidas: string[] };

/**
 * Lo que la política de una ruta no le deja hacer a su HTML: ninguna o más de una política, un guion en línea sin su hash,
 * un manejador en línea, un enlace `javascript:` o un recurso que su directiva no deja cargar. Vacío si está todo bien.
 */
export declare function problemasDeLaPagina(vercel: VercelJson, ruta: string, html: string): string[];

/**
 * Las variables del entorno del armado que traen la dirección de un servicio y que la política general no deja conectar,
 * nombradas sin su valor. Vacío si está todo bien.
 */
export declare function variablesQueLaPoliticaNoDeja(vercel: VercelJson, entorno: Record<string, string | undefined>): string[];
