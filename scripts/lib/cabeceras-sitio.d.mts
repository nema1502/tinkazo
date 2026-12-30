import type { VercelJson } from "./politica-de-guiones.mjs";

/** Motivos para frenar el armado si faltan las cabeceras comunes del sitio. */
export declare function siteHeaderProblems(config: VercelJson): string[];
