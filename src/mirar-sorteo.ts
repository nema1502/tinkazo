import { conTodosSusEstilos } from "./carga-con-salida";
import { conTope } from "./games/tope-del-3d";
import { preguntarYa } from "./numero-recien";
import type { Revision } from "./protocol/verificacion";
import { roundTime } from "./protocol/quicknet";
import { CASI_S } from "./ui/pasos";
import type { SorteoAVer } from "./ui/reproducir-show";
import { abrirElSonido } from "./video-camino";

/**
 * Quien abre un comprobante antes de que salga el número espera en la misma página, y si el enlace dice con qué juego, el show arranca solo.
 * Baja aparte: un sorteo ya terminado no lo usa. Acá no se sortea ni se graba nada, solo se vuelve a revisar.
 */

/** Con más que esto, Falta un momento no sería cierto: se dice a qué hora sale. */
const UN_MOMENTO_S = 300;
/** Cada cuánto se vuelve a mirar la hora: el teléfono pudo dormirse o corregir su reloj. Con el número lejos, cada minuto. */
const VUELTA_S = 20;
const VUELTA_LEJOS_S = 60;
const OTRA_VEZ_S = 2;
/** Lo que puede durar una vuelta con las fuentes colgadas, cada una hasta su plazo. Si dice más, el teléfono se durmió en el medio. */
export const VUELTA_LARGA_S = 45;
/** Cada cuánto se mira si el resultado ya quedó grabado. */
const GRABAR_S = 3;
/**
 * Lo más que un show que arranca solo hace esperar antes de taparlo todo. Con internet lento no llega: ahí queda el cartel, con Ver el show
 * y Ver quién ganó, y nadie se queda mirando Ya casi sin salida.
 */
export const LLEGADA_DEL_SHOW_MS = 6_000;

/** Duerme hasta `s` segundos. Quien vuelve a la página, o prende el teléfono, no espera lo que faltaba. */
const dormir = (s: number): Promise<void> => new Promise((ya) => {
  const listo = (): void => {
    clearTimeout(reloj);
    document.removeEventListener("visibilitychange", alVolver);
    ya();
  };
  const alVolver = (): void => void (document.hidden || listo());
  const reloj = setTimeout(listo, s * 1000);
  document.addEventListener("visibilitychange", alVolver);
});

let adelantado = false;
/** Baja el show de antes, así arranca apenas sale el número. Si no baja ahora, se pide de nuevo al mostrarlo. */
export function adelantarElShow(nombres: readonly string[]): void {
  if (adelantado) return;
  adelantado = true;
  void import("./ui/reproducir-show").then((m) => m.adelantar(nombres)).catch(() => undefined);
}

/** Si el número ya está publicado, sin mirar nada más del sorteo. */
const yaSalio = (ronda: number): Promise<boolean> => preguntarYa(ronda).then(() => true, () => false);

/**
 * Espera el número y devuelve lo que se revisó con él. `decir` recibe qué tan cerca está. Pasada la hora se sigue probando `paciencia`
 * segundos: la ronda tarda un poco en publicarse y el reloj del aparato puede ir adelantado. Se cuentan los que se pasó probando y no los
 * que dice el reloj: un teléfono que se durmió en la espera despierta con la hora pasada hace rato y todavía no preguntó nada.
 *
 * Antes de la hora pregunta cada tanto si ya salió: con el reloj del aparato atrasado, la hora llega tarde.
 */
export async function esperarElNumero(r: Revision, paciencia: number, revisar: () => Promise<Revision>, decir: (falta: "lejos" | "poco" | "casi") => void): Promise<Revision> {
  const sale = roundTime(r.ronda);
  let probando = 0;
  while (r.veredicto === "sin-red" && probando < paciencia) {
    const empezo = Date.now() / 1000, falta = sale - empezo, lejos = falta > UN_MOMENTO_S;
    decir(lejos ? "lejos" : falta > CASI_S ? "poco" : "casi");
    if (falta > 0) {
      await dormir(lejos ? Math.min(VUELTA_LEJOS_S, falta - UN_MOMENTO_S) : Math.min(VUELTA_S, falta > CASI_S ? falta - CASI_S : falta));
      if (Date.now() / 1000 >= sale || (await yaSalio(r.ronda))) r = await revisar();
    } else if ((r = await revisar()).veredicto === "sin-red") {
      await dormir(OTRA_VEZ_S);
      probando += Math.max(OTRA_VEZ_S, Math.min(VUELTA_LARGA_S, Date.now() / 1000 - empezo));
    }
  }
  return r;
}

/**
 * El número recién salió y al resultado le faltan unos segundos para quedar grabado. Vuelve a revisar mientras `sigue` diga que sí, y le pasa
 * a `alSaber` lo último que se supo. Una revisión que no llegó no borra la de antes.
 */
export async function esperarQueSeGrabe(r: Revision, revisar: () => Promise<Revision>, sigue: () => boolean, alSaber: (r: Revision) => void = () => undefined): Promise<Revision> {
  while (r.veredicto === "pendiente" && sigue()) {
    await dormir(GRABAR_S);
    const ahora = await revisar().catch(() => r);
    if (ahora.veredicto !== "sin-red") alSaber((r = ahora));
  }
  return r;
}

/** Con la pestaña tapada el show pasaría sin que nadie lo vea: arranca cuando vuelve. */
const aLaVista = (): Promise<void> => new Promise((ya) => {
  if (!document.hidden) return ya();
  const oir = (): void => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", oir);
    ya();
  };
  document.addEventListener("visibilitychange", oir);
});

/** Muestra el show. Falso si la persona lo cerró sin ver quién ganó. Si no se pudo mostrar, o tarda en llegar, falla. */
export async function verElShow(show: SorteoAVer): Promise<boolean> {
  await aLaVista();
  const hasta = performance.now() + LLEGADA_DEL_SHOW_MS, queda = (): number => Math.max(0, hasta - performance.now());
  const parte = await conTope(conTodosSusEstilos(import("./ui/reproducir-show")), queda(), null);
  if (!parte) throw new Error("El show tarda en llegar");
  return parte.reproducir([{ ...show, enVivo: true }], abrirElSonido(), queda());
}
