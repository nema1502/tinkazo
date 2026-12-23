import type { Clave } from "../../personajes/clave";
import { crearMemoria } from "../../personajes/memoria";
import { LADO, pedirRetratos, retratoListo } from "../../personajes/retrato";
import { AIRE_DEL_LUGAR } from "../../personajes/tonos";
import { copiar } from "../mundo/retratos";
import { filasDeLaFoto, type Ganador } from "./ganaron";
import { vanLosMunecos } from "./muneco";

/**
 * Los muñecos del final (#773): quien ganó, los demás alrededor y todos juntos son los mismos que se vieron jugando. Salen con el
 * retrato que ya estaba hecho, así el golpe no espera nada, y el dorado de quien ganó se pide recién con la escena puesta: tapa el
 * juego y su entrada ya terminó. Si no llega, queda como estaba.
 */

/** Lo que mide cada uno, en celdas de su escena: la cabeza y los hombros llenan el lugar que tenía su figura. */
export const GRANDE = 59, CHICO = 21;
/** El dorado va de cuerpo entero, para que le entren los codos: cuánto mide su cuadro a la misma escala, y cuánto de abajo le sobra. */
export const DORADO = (GRANDE * 72) / 48, LE_SOBRA = 11.6 / 72, BAJO_LA_PLACA = (GRANDE * 6) / 48;
/** Cuánto se mete atrás de la placa, para que al saltar no se le vea el borde. */
export const SE_HUNDE = 3.4;
/** A los cuántos segundos del golpe se pide el dorado: quien ganó ya creció y tiene su premio. */
export const DORA_S = 1.9;
/** Las dos horas de su baile, con los brazos en alto: van con los dos últimos cuadros de su figura. */
const HORAS = [0.35, 0.95] as const;
/** Hasta cuántos se doran en la lista de todos: uno por uno son un rato de placa, y con muchos lo dice su renglón. */
const DORAN = 12;

export interface MunecosDelFinal {
  readonly gana: HTMLCanvasElement;
  /** Uno de los demás, de ese lado y tan perdido en la noche como su fila. Sin nombre que mostrar no tiene. */
  gente(clave: Clave | null, lado: number, aire: number): HTMLCanvasElement | null;
  /** Quien ganó en dorado, y desde qué segundo del golpe está. */
  dorados: { readonly cuadros: readonly HTMLCanvasElement[]; readonly desde: number } | null;
}

/** Los de una escena, si tienen el suyo todos los de la lista: `gana` y los demás. */
export function munecosDelFinal(gana: Clave | null, todos: readonly (Clave | null)[]): MunecosDelFinal | null {
  const suyo = retratoListo(gana);
  if (!suyo || !vanLosMunecos(todos)) return null;
  const hechos = new Map<string, HTMLCanvasElement | null>();
  return {
    gana: suyo,
    dorados: null,
    gente(clave, lado, aire) {
      const llave = `${Math.round(lado)}|${aire}|${clave}`;
      let c = hechos.get(llave);
      if (c === undefined) {
        const r = retratoListo(clave);
        hechos.set(llave, (c = r && copiar(r, lado, [AIRE_DEL_LUGAR.noche, aire])));
      }
      return c;
    },
  };
}

/** Uno del resto de la gente en la foto de todos: a oscuras, para que se vea a quienes ganaron. */
export function unoDeLaNoche(clave: Clave | null, lado: number): HTMLCanvasElement | null {
  const r = retratoListo(clave);
  return r && copiar(r, lado, [AIRE_DEL_LUGAR.noche, 0.6]);
}

/** Quien ganó en dorado, bailando, de unos `lado` píxeles. `null` si acá no se puede. */
export async function pedirElDorado(clave: Clave | null, lado: number): Promise<HTMLCanvasElement[] | null> {
  const px = Math.max(256, Math.min(512, Math.ceil(lado / 64) * 64));
  const r = await Promise.all(HORAS.map(async (hora) => (await pedirRetratos([clave], { vista: "entero", pose: "gana", hora, oro: true, lado: px, ya: true }))[0] ?? null));
  return r.every((c) => c !== null) ? (r as HTMLCanvasElement[]) : null;
}

/** Qué parte de su lugar ocupa el muñeco arriba de un bloque (`ganaron.css`). */
const EN_SU_BLOQUE = 0.634;
/** Los dorados de la lista de todos: se vuelve a escribir cuando llega el resultado, y no se dibujan de nuevo. */
const PARA_DORADOS = 2 * 1024 * 1024, DORADOS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement | null>(PARA_DORADOS);
/** De qué tamaño se piden `n` que se ven de `mide` píxeles: nítidos donde van grandes, y nunca más de lo que entra en lo guardado. */
export const ladoDelDorado = (n: number, mide: number): number => Math.max(LADO, Math.min(320, Math.ceil(mide / 64) * 64, Math.floor(Math.sqrt(PARA_DORADOS / 4 / n) / 64) * 64));

/** Dora a los de la lista de todos a los `en_ms`, juntos. Devuelve con qué dejarlo. */
export function dorarLaTabla(tabla: HTMLElement, ganadores: readonly Ganador[], en_ms: number): () => void {
  const lugares = [...tabla.querySelectorAll<HTMLElement>(".sg-quien")], claves = ganadores.map((g) => g.clave);
  if (claves.length > DORAN || !lugares.some((l) => l.querySelector("canvas"))) return () => undefined;
  // Arriba de su bloque se lo ve grande. Recién escrita, la tabla todavía no tiene su medida: sale de la misma cuenta que la acomoda.
  const grande = tabla.classList.contains("sg-bloques") ? filasDeLaFoto(claves.length, innerWidth * 0.9, innerHeight * 0.75, 90).figura * EN_SU_BLOQUE : 0, lado = ladoDelDorado(claves.length, grande * Math.min(2, window.devicePixelRatio || 1));
  const llave = (k: Clave | null): string => `${lado}|${k}`, guardado = (k: Clave | null): HTMLCanvasElement | null => DORADOS.pedir(llave(k), () => null, () => Infinity);
  const poner = (r: readonly (HTMLCanvasElement | null)[]): void => {
    if (claves.some((k, i) => k !== null && !r[i])) return;
    // Arriba de un bloque su premio está en el mismo lugar: cambia el muñeco y nada más.
    r.forEach((c, i) => c && lugares[i]?.querySelector(":scope > canvas")?.replaceWith(copiar(c, lado)));
  };
  if (claves.every((k) => k === null || guardado(k))) {
    poner(claves.map(guardado));
    return () => undefined;
  }
  let deja = false;
  const reloj = setTimeout(() => void pedirRetratos(claves, { oro: true, ya: true, lado }).then((r) => {
    r.forEach((c, i) => c && DORADOS.pedir(llave(claves[i] ?? null), () => c, () => c.width * c.height * 4));
    if (!deja) poner(r);
  }), en_ms);
  return () => {
    deja = true;
    clearTimeout(reloj);
  };
}
