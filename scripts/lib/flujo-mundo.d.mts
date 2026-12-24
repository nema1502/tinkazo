/** Tipos de lo que las pruebas importan de scripts/lib/flujo-mundo.mjs, que es JavaScript. */

export interface Caja {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Lo que se mide de una vez en la página. */
export interface Medida {
  donde: "pagina" | "ventana" | "escena";
  vivo: boolean;
  vp: { w: number; h: number };
  principales: Array<{ id: string; texto: string; caja: Caja; apagada: boolean; encima: string }>;
  corre: { costado: number; abajo: number; scrollY: number };
  chicos: string[];
  afuera: string[];
  tapados: string[];
  encimados: string[];
  /** Los textos que otra cosa tapa, con lo que los tapa. */
  bajoOtro: string[];
  cortados: string[];
  salidos: string[];
  foco: { quien: string; seVe: boolean; dentro: boolean } | null;
  cuenta: { estado: string; texto: string; caja: Caja | null } | null;
  aviso: { dice: string; vivo: string } | null;
  paso: string;
  escena: { titulo: string; nombres: string[]; dice: string; esDialogo: boolean; cerrar: boolean } | null;
  salieron: string[];
}

export interface NoSeLee {
  texto: string;
  da: number;
  pide: number;
  sombra: boolean;
}

export interface Texto {
  texto: string;
  color: number[];
  alfa: number;
  grande: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  sombra: boolean;
}

export declare const TECLAS: string;
export declare const SELLADA_JS: string;
export declare const DICE: Record<"vacia" | "lista" | "esperando" | "numero" | "sigue" | "siguiente" | "otro" | "todos", RegExp>;
export declare const ADORNOS: string;
export declare function medirElMundo(teclas: string, adornos: string): Medida;
export declare function textosQueNoSeLeen(textos: readonly Texto[], foto: { ancho: number; alto: number; datos: Uint8Array }, escala: number): NoSeLee[];
export declare function juzgar(
  m: Medida,
  noSeLee: readonly NoSeLee[],
  espera?: { dice?: RegExp; apagada?: boolean; sinTecla?: boolean; conCuenta?: boolean; avisoAntes?: string },
): Array<{ que: string; ok: boolean; detalle: string }>;
