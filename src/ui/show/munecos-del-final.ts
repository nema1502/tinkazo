import type { Clave } from "../../personajes/clave";
import { crearMemoria } from "../../personajes/memoria";
import { LADO, pedirRetratos, retratoListo, retratoNitido } from "../../personajes/retrato";
import { AIRE_DEL_LUGAR } from "../../personajes/tonos";
import { copiar } from "../mundo/retratos";
import { filasDeLaFoto } from "./ganaron";
import { vanLosMunecos } from "./muneco";

/**
 * Los muñecos del final (#773): quien ganó, los demás alrededor y todos juntos son los mismos que se vieron jugando. Salen con el
 * retrato que ya estaba hecho, así el golpe no espera nada, y nadie cambia de cara en medio del anuncio: si a alguien le faltaba el
 * suyo, quedan todos con su figura. Lo único que se pide, recién con la entrada terminada, es el dorado de quien ganó.
 */

/** Lo que mide cada uno, en celdas de su escena: la cabeza y los hombros llenan el lugar que tenía su figura. */
export const GRANDE = 59, CHICO = 21;
/** El dorado va de cuerpo entero, para que le entren los codos: cuánto mide su cuadro a la misma escala, y cuánto de abajo le sobra. */
export const DORADO = (GRANDE * 72) / 48, LE_SOBRA = 11.6 / 72, BAJO_LA_PLACA = (GRANDE * 6) / 48;
/** Cuánto se mete atrás de la placa, para que al saltar no se le vea el borde. */
export const SE_HUNDE = 3.4;
/** A los cuántos segundos del golpe se pide lo que falta: quien ganó ya creció, tiene su premio y empieza a bailar. */
export const DORA_S = 1.4;
/** Las dos horas de su baile, con los brazos en alto: van con los dos últimos cuadros de su figura. */
const HORAS = [0.35, 0.95] as const;
/** Hasta cuántos se doran en la lista de todos: uno por uno son un rato de placa, y con muchos lo dice su renglón. */
const DORAN = 12;
/** Hasta cuántos se piden para una lista que salió con las figuras: los mismos que se ven alrededor de quien ganó. */
const PIDEN = 64;

export interface MunecosDelFinal {
  readonly gana: HTMLCanvasElement;
  /** Uno de los demás, de ese lado y tan perdido en la noche como su fila. Sin nombre que mostrar no tiene. */
  gente(clave: Clave | null, lado: number, aire: number): HTMLCanvasElement | null;
  /** Quien ganó en dorado, y desde qué segundo del golpe está. */
  dorados: { readonly cuadros: readonly HTMLCanvasElement[]; readonly desde: number } | null;
}

/** Los de una escena, si tienen el suyo todos los que se ven: quien ganó y los demás. */
export function munecosDelFinal(gana: Clave | null, seVen: readonly (Clave | null)[]): MunecosDelFinal | null {
  const suyo = retratoNitido(gana);
  if (!suyo || !vanLosMunecos([gana, ...seVen])) return null;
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
const EN_SU_BLOQUE = 0.84;
/** Los dorados de la lista de todos: se vuelve a escribir cuando llega el resultado, y no se dibujan de nuevo. */
const PARA_DORADOS = 2 * 1024 * 1024, DORADOS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement | null>(PARA_DORADOS);
/** De qué tamaño se piden `n` que se ven de `mide` píxeles: nítidos donde van grandes, y nunca más de lo que entra en lo guardado. */
export const ladoDelDorado = (n: number, mide: number): number => Math.max(LADO, Math.min(320, Math.ceil(mide / 64) * 64, Math.floor(Math.sqrt(PARA_DORADOS / 4 / n) / 64) * 64));

/**
 * Pone el muñeco de cada uno en su lugar de la lista a los `en_ms`, todos juntos, y en dorado si ganaron (`oro`). Con muchos, el dorado
 * no va y se pide solo si la lista salió con las figuras. Devuelve con qué dejarlo.
 */
export function munecosEnLaTabla(tabla: HTMLElement, claves: readonly (Clave | null)[], en_ms: number, oro: boolean): () => void {
  const lugares = [...tabla.querySelectorAll<HTMLElement>(".sg-quien")], dora = oro && claves.length <= DORAN, alza = dora && tabla.classList.contains("sg-bloques");
  if (!dora && (claves.length > PIDEN || lugares.every((l) => l.querySelector("canvas")))) return () => undefined;
  // Arriba de su bloque se lo ve grande. Recién escrita, la tabla todavía no tiene su medida: sale de la misma cuenta que la acomoda.
  const grande = alza ? filasDeLaFoto(claves.length, innerWidth * 0.9, innerHeight * 0.75, 90).figura * EN_SU_BLOQUE : 0, lado = ladoDelDorado(claves.length, grande * Math.min(2, window.devicePixelRatio || 1));
  const llave = (k: Clave | null): string => `${lado}|${alza}|${k}`, guardado = (k: Clave | null): HTMLCanvasElement | null => DORADOS.pedir(llave(k), () => null, () => Infinity);
  const poner = (r: readonly (HTMLCanvasElement | null)[]): boolean => {
    if (claves.some((k, i) => k !== null && !r[i])) return false;
    // Arriba de un bloque sale de cuerpo entero, y su premio pasa a su mano.
    r.forEach((c, i) => {
      if (!c) return;
      lugares[i]?.querySelector(":scope > :is(svg, canvas)")?.replaceWith(copiar(c, lado));
      lugares[i]?.classList.toggle("sg-alza", alza);
    });
    return true;
  };
  if (dora && poner(claves.map(guardado))) return () => undefined;
  let deja = false;
  const reloj = setTimeout(() => void pedirRetratos(claves, { oro: dora, ya: true, lado, ...(alza ? { vista: "entero", pose: "gana", hora: 0.7 } as const : {}) }).then((r) => {
    if (dora) r.forEach((c, i) => c && DORADOS.pedir(llave(claves[i] ?? null), () => c, () => c.width * c.height * 4));
    if (!deja) poner(r);
  }), en_ms);
  return () => {
    deja = true;
    clearTimeout(reloj);
  };
}
