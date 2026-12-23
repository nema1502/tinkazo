/** Tipos de lo que las pruebas del momento del sorteo importan de scripts/lib/auditoria-momento.mjs, que es JavaScript. */

export interface EventoDelMomento {
  que: string;
  detalle: string;
  ms: number;
}

export declare const RED_LENTA: { offline: boolean; latency: number; downloadThroughput: number; uploadThroughput: number };

/** Lo que la guardia de la página mira. Viaja como argumento de `__momento.armar`. */
export declare const REGLAS_DEL_MOMENTO: {
  SHOW: string;
  DEL_RESULTADO: string;
  VENTANAS: string;
  TOCABLE: string;
  TEXTO: string;
  OFERTA_FUENTE: string;
  OFERTA_BANDERAS: string;
  PREGUNTA_FUENTE: string;
};

/** Lo que se instala en la página antes que sus scripts: `window.__momento`, con `armar(REGLAS_DEL_MOMENTO)` y `desarmar()`. */
export declare const GUARDIA_EN_LA_PAGINA: string;

export declare function juntarHechos(eventos: readonly EventoDelMomento[]): Array<{ que: string; ms: number; detalles: string[] }>;

export declare function renglones(eventos: readonly EventoDelMomento[]): string[];

export declare function auditarElMomento(o: { base: string; out: string; lang: string; cdpPort: number; selloMax: number; conMundo?: boolean }): Promise<number>;
