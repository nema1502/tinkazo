import { liso } from "../vineta/instante";
import { repartir, SE_VA, vinetaEn, type Paso, type Ritmo, type Vineta } from "../vineta/reglas";
import { lugarDeVineta, type Caja, type LugarDeVineta } from "../vineta/lugar";
import { lugarDelSigno, type EnLaFila } from "../vineta/fila";
import { medidasMarcador, MARCADOR } from "../pixi/kit/marcador";
import { vistaDelCorral, type Forma, type Hud, type Pantalla } from "./carrera-forma";

/**
 * Los tres tiempos de quien se queda en el camino, sin PixiJS: primero se la señala, después su llama se echa y al final su cara vuela a la fila
 * del picnic, que queda a la vista hasta la recta. Con tandas, quienes no pasan llegan a la fila en una ola, cuando cierra el portón.
 *
 * Todo es función de la hora y sale del plan (`Datos.tiempos`, `Datos.tandas`): quién se queda y cuándo ya estaba decidido. No sabe quién gana. La viñeta
 * y la fila son las de todos los juegos (`src/games/vineta/`). Acá está lo propio de la carrera.
 */

/** El rosado del picnic: en la fila y en el aro del piso. */
export const ROSADO = 0xe8488f;
/** Quienes no pasaron, en la tarjeta de nombres: sobre tinta, a media luz y tachados. */
export const ROSADO_CLARO = 0xff9cc2;
export const NO_PASA_ALFA = 0.55;

/** Cuándo empieza la ola de una tanda, contado desde que cierra el portón, y cuánto después sale la última. */
const OLA = { desde: 0.1, dura: 0.5 } as const;
/** Desde cuánto antes de la meta no hay viñetas, en segundos de reloj. */
const SIN_VINETAS = 3;

/**
 * Una viñeta por cada llama que se echa, sin que ninguna quede afuera (`todas`). La hora en que se echa es la del plan: acá solo se decide cuándo abre y
 * cuándo cierra el marco. `estira`: cuántos segundos de reloj dura uno del plan. Devuelve segundos de reloj.
 */
export function vinetasDeLaCarrera(d: { readonly tiempos: { readonly echadas: readonly { t: number; quien: number }[] }; readonly tSalida: number; readonly tCrown: number }, ritmo: Ritmo, estira: number): Vineta[] {
  const pasos = d.tiempos.echadas.map((e): Paso => ({ t: e.t, quien: e.quien, clase: "sale", motivo: "choclo" }));
  return repartir({ pasos, ritmo, estira, desde: d.tSalida, final: d.tCrown - SIN_VINETAS / estira, todas: true });
}

/** Si una línea que nombra a `quien` se calla a esa hora de reloj: mientras hay una viñeta, el relator no nombra a otra persona. */
export function nombraAOtra(vinetas: readonly Vineta[], quien: number, reloj: number): boolean {
  const v = vinetaEn(vinetas, reloj);
  return !!v && !v.pasos.some((p) => p.quien === quien);
}

/** A quién señala el aro del piso, y cuánto, de 0 a 1. Con dos llamas en la misma viñeta pasa a la segunda cuando la primera ya se echó. */
export function quienSenala(vinetas: readonly Vineta[], reloj: number): { quien: number; k: number } | null {
  const v = vinetaEn(vinetas, reloj);
  if (!v) return null;
  const i = v.pasos.findIndex((p, j) => { const sigue = v.pasos[j + 1]; return !sigue || reloj < (p.t + sigue.t) / 2; }), p = v.pasos[i] as Paso;
  return { quien: p.quien, k: liso((reloj - v.abre) / 0.2) * (1 - liso((reloj - v.cierra + 0.2) / 0.2)) };
}

/** Cuánto antes de echarse la llama ve lo que la tentó. */
const VE = 0.8;
/** Lo que hacen quienes están en la viñeta: la llama gira la cabeza hacia lo que la tentó y, ya echada, quien la monta se agarra la cabeza y se ríe. */
export function gestosEn(vinetas: readonly Vineta[], reloj: number): { persona: number; tienta: number; rie: boolean }[] {
  const v = vinetaEn(vinetas, reloj) ?? vinetaEn(vinetas, reloj - SE_VA);
  return (v?.pasos ?? []).map((p) => ({ persona: p.quien, tienta: liso((reloj - Math.max(v!.abre, p.t - VE)) / 0.3) * (1 - liso((reloj - p.t) / 0.3)), rie: reloj >= p.t + 0.05 && reloj < v!.cierra }));
}

/** Todos los que se quedan, en el orden en que llegan a la fila. En segundos de reloj. */
export function filaDe(tandas: readonly { tCierra: number; noPasan: readonly number[] }[], vinetas: readonly Vineta[], estira = 1): EnLaFila[] {
  return [
    ...tandas.flatMap((h) => h.noPasan.map((quien, i) => ({ quien, t: h.tCierra * estira, vuela: (h.tCierra + OLA.desde + (OLA.dura * i) / Math.max(1, h.noPasan.length - 1)) * estira, sola: false, motivo: "choclo" }))),
    ...vinetas.flatMap((v) => v.pasos.map((p) => ({ quien: p.quien, t: p.t, vuela: v.cierra, sola: true, motivo: p.motivo }))),
  ].sort((a, b) => a.vuela - b.vuela);
}

/** Desde que pasó la última, cuándo se apaga el primer nombre de quienes no pasan, y cuánto antes de que cierre el portón se apaga el último. */
const SE_APAGAN = { desde: 0.3, hasta: 0.4 } as const;
/** Cuánto queda la tarjeta de la última tanda después de que cierra el portón: ahí nadie espera su turno. */
const TARJETA_ULTIMA = 1.5;
interface TandaEnTarjeta { salidas: readonly number[]; noPasan: readonly number[]; tCierra: number; tFin: number }
/**
 * Cuándo se apaga el nombre de quien no pasa. Con la última que pasó ya no hay lugar para nadie más: los demás se van apagando uno por uno hasta
 * que el portón cierra. Así se llega a leer quién quedó afuera, sin alargar el show.
 */
export function seApagaEn(h: TandaEnTarjeta, persona: number): number {
  const i = h.noPasan.indexOf(persona), a = (h.salidas.at(-1) ?? h.tCierra) + SE_APAGAN.desde, b = h.tCierra - SE_APAGAN.hasta;
  return i < 0 ? Infinity : Math.min(h.tCierra, a + (Math.max(0, b - a) * i) / Math.max(1, h.noPasan.length - 1));
}
/** De qué tanda es la tarjeta a la hora `t` y cuánto se ve, de 0 a 1. */
export function tarjetaDeTanda<T extends TandaEnTarjeta & { t0: number }>(tandas: readonly T[], t: number): { h: T; alfa: number } | null {
  const i = tandas.findIndex((x) => t < x.tFin), ultima = i < 0 || i === tandas.length - 1, h = ultima ? tandas.at(-1) : tandas[i];
  if (!h) return null;
  const alfa = liso((t - (h.t0 - 0.05)) / 0.25) * (1 - liso((t - (ultima ? h.tCierra + TARJETA_ULTIMA : h.tFin - 0.2)) / 0.25));
  return alfa > 0 ? { h, alfa } : null;
}

/** El rincón de la fila, en píxeles. `cinta`: hasta dónde llega la cinta del camino, que le deja el lugar. */
export interface RinconDeLaFila { x0: number; x1: number; y: number; alto: number; cinta: number }
/** Lo más que la fila le toma a la cinta, a lo ancho. */
const PARTE_DE_LA_CINTA = 0.6;
/**
 * Dónde va la fila. En un celular parado, el renglón libre debajo del contador. En una pantalla ancha, al lado de la cinta y a su derecha: arriba
 * de la pista y lejos del contador. Debajo de la cinta les caía encima a las llamas de la fila de atrás. Pide lo que ocupan todas sus caras.
 */
export function rinconDeLaFila(p: Pantalla, hud: Hud, total: number): RinconDeLaFila {
  const u = p.u, x1 = p.w - MARCADOR.x * u;
  if (p.retrato) {
    const alto = hud.bajo - (p.top + 18 * u + medidasMarcador(u).alto);
    return { x0: MARCADOR.x * u, x1, y: hud.bajo - alto, alto, cinta: hud.cinta.x1 };
  }
  const y = p.top + 4 * u, alto = hud.bajo - 2 * u - y, lado = alto / 1.4;
  const pide = lugarDelSigno(alto) + (1.8 + 1.12 * Math.max(0, total - 1)) * lado + 2;
  const x0 = x1 - Math.min(pide, PARTE_DE_LA_CINTA * (x1 - hud.cinta.x0));
  return { x0, x1, y, alto, cinta: total ? x0 - 14 * u : hud.cinta.x1 };
}

/** Hasta dónde llega la cinta a la hora `t`: entera mientras no hay a quién poner en la fila, y corta desde que sale la primera cara (`vuela`). */
const CEDE_LA_CINTA = 0.5;
export function cintaALaHora(t: number, vuela: number, entera: number, corta: number): number {
  return entera + (corta - entera) * liso((t - vuela + CEDE_LA_CINTA) / CEDE_LA_CINTA);
}

/**
 * Dónde corren las llamas, para que la viñeta no las pise. En una pantalla ancha, hasta donde llega el grupo mientras hay viñetas. En una parada ocupan
 * todo el ancho, menos arriba a la izquierda: ahí están las filas de atrás, que van más a la derecha y se ven más chicas (medido con 12 y 24 personas).
 */
const HASTA_EL_GRUPO = 0.66, RINCON_LIBRE = { x: 0.41, y: 0.44, alto: 0.25 } as const;
const dondeCorren = (p: Pantalla, hud: Hud): Caja[] => {
  const y1 = p.bottom - 4 * p.u;
  if (!p.retrato) return [{ x0: 0, x1: HASTA_EL_GRUPO * p.w, y0: hud.bajo, y1 }];
  return [{ x0: RINCON_LIBRE.x * p.w, x1: p.w, y0: hud.bajo, y1 }, { x0: 0, x1: p.w, y0: Math.max(RINCON_LIBRE.y * p.h, hud.bajo + RINCON_LIBRE.alto * p.h), y1 }];
};
/** Dónde va la viñeta de la carrera: siempre en el mismo lugar. `enFila`: cuántas caras va a tener la fila. `letra`: la más chica que se lee. */
export function lugarEnLaCarrera(p: Pantalla, hud: Hud, enFila: number, letra: number): LugarDeVineta | null {
  const f = rinconDeLaFila(p, hud, enFila);
  return lugarDeVineta({
    juego: "race", w: p.w, h: p.h, retrato: p.retrato, top: p.top, piso: p.bottom, letra,
    gente: dondeCorren(p, hud), contador: [{ x0: 0, x1: p.w, y0: 0, y1: hud.bajo }], fila: { x0: f.x0, x1: f.x1, y0: f.y, y1: f.y + f.alto },
  });
}

/** Lo que mide la flecha de la viñeta con su aire, contra la cara. */
const FLECHA = 0.44;
/** Lo más que se aleja la cámara en una pantalla parada: en una tableta la viñeta va arriba y es grande. */
const MAS_LEJOS = 0.55;
/**
 * La cámara del grupo sin 3D, con la viñeta en su lugar: las llamas no la pisan nunca, ni sus nombres. En un celular parado, si va arriba, el grupo queda
 * entero debajo, como con la tarjeta del corral. En una pantalla ancha, a su izquierda: se corre lo que tiene libre atrás y, si no alcanza, se aleja lo justo.
 * `camX`: la de siempre, con el frente del grupo en `forma.ancla`. `atras`: cuánto mide el grupo del frente a la última, con su nombre. `asoma`: cuánto
 * pasa del hocico de la primera su nombre, si va arriba y es más ancho que ella.
 */
export function vistaConVineta(P: Pantalla, forma: Pick<Forma, "y0" | "y1" | "ancla">, o: { camX: number; atras: number; asoma: number; lugar: LugarDeVineta | null }): { x: number; y: number; z: number } {
  const l = o.lugar, aire = 6 * P.u, siempre = { x: o.camX, y: P.h / 2, z: 1 };
  if (!l || l.forma === "acostada") return siempre;
  if (P.retrato) return vistaDelCorral(P, forma, { camX: o.camX, atras: 0, yTop: l.caja.y1 + FLECHA * l.cara + aire, lejos: MAS_LEJOS });
  const tope = l.caja.x0 - FLECHA * l.cara - aire - o.asoma, borde = 0.02 * P.w;
  if (forma.ancla <= tope) return siempre;
  const z = Math.max(0.6, Math.min(1, (tope - borde) / o.atras)), frente = o.camX + forma.ancla - P.w / 2;
  // Las patas de la última fila quedan donde estaban, encima del relator.
  return { x: frente - (tope - P.w / 2) / z, y: P.bottom - (P.bottom - P.h / 2) / z, z };
}
