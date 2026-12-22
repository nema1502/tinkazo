export interface PistaLeida {
  tipo: string;
  codec: string;
  muestras: number;
  segundos: number;
  alcanza: number;
  saltea: number;
  ancho: number;
  alto: number;
  claves: number;
  lugares: [desde: number, hasta: number][];
}
export function leerMp4(d: Uint8Array): { orden: string[]; segundos: number; pistas: PistaLeida[] };
