import { conTodosSusEstilos } from "./carga-con-salida";
import { aLaVista, plazoALaVista } from "./a-la-vista";
import { preguntarYa } from "./numero-recien";
import type { Revision } from "./protocol/verificacion";
import { roundTime } from "./protocol/quicknet";
import { CASI_S } from "./ui/pasos";
import type { Game } from "./state";
import type { Funcion, SorteoAVer } from "./ui/reproducir-show";
import { abrirElSonido } from "./video-camino";

/**
 * Abrir un sorteo es ver su show (docs/ux.md, principio 12). Quien lo abre antes de que salga el número espera en la misma página, y el show
 * arranca solo. Baja aparte y a la vez que se comprueba. Acá no se sortea ni se graba nada, solo se vuelve a revisar.
 */

/** Con más que esto, Falta un momento no sería cierto: se dice a qué hora sale. */
const UN_MOMENTO_S = 300;
/** Cada cuánto se vuelve a mirar la hora: el teléfono pudo dormirse o corregir su reloj. Con el número lejos, cada minuto. */
const VUELTA_S = 20;
const VUELTA_LEJOS_S = 60;
const OTRA_VEZ_S = 2;
/** Lo que puede durar una vuelta con las fuentes colgadas, cada una hasta su plazo. Si dice más, el teléfono se durmió en el medio. */
export const VUELTA_LARGA_S = 45;
/** Cada cuánto se mira si el resultado ya quedó grabado. Pasado un minuto, más de a poco. */
const GRABAR_S = 3;
const GRABAR_LARGO_S = 15;
const VUELTAS_SEGUIDAS = 20;
/** Lo más que se espera a que el show esté listo, con su gente saltando en el telón. Si no llega, la página lo dice y deja pedirlo de nuevo. */
export const LLEGADA_DEL_SHOW_MS = 20_000;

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

let pedido: Promise<typeof import("./ui/reproducir-show")> | null = null;
/** Lo que muestra el show, pedido una sola vez. Si no bajó, quien venga después lo pide de nuevo. */
const traerElShow = (): Promise<typeof import("./ui/reproducir-show")> => (pedido ??= import("./ui/reproducir-show").catch((e: unknown) => {
  pedido = null;
  throw e;
}));

let adelantado = false;
/** Baja el show de antes, así arranca apenas se puede. Si no baja ahora, se pide de nuevo al mostrarlo. */
export function adelantarElShow(nombres: readonly string[], juego: Game | null = null, premios = 1): void {
  if (adelantado) return;
  adelantado = true;
  void traerElShow().then((m) => m.adelantar(nombres, juego, premios)).catch(() => undefined);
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
  for (let van = 0; r.veredicto === "pendiente" && sigue(); van++) {
    await dormir(van < VUELTAS_SEGUIDAS ? GRABAR_S : GRABAR_LARGO_S);
    const ahora = await revisar().catch(() => r);
    if (ahora.veredicto !== "sin-red") alSaber((r = ahora));
  }
  return r;
}

/** Muestra el show entero, hasta que se sabe quién ganó. Si no se pudo mostrar, o tarda en llegar, falla. `sonido`: el que abrió un toque de antes. */
export async function verElShow(show: SorteoAVer, pagina: Funcion, sonido: AudioContext | null = null): Promise<boolean> {
  // Con la pestaña tapada el show pasaría sin que nadie lo vea: arranca cuando vuelve.
  await aLaVista();
  const plazo = plazoALaVista(LLEGADA_DEL_SHOW_MS), parte = await plazo.dentro(conTodosSusEstilos(traerElShow()), null);
  if (!parte) throw new Error("El show tarda en llegar");
  return parte.reproducir([show], sonido ?? abrirElSonido(), plazo.queda(), pagina);
}
