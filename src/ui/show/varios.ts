import { app } from "../../state";
import { enPlenoSorteo } from "./en-pleno-sorteo";

/**
 * Lo de varios ganadores (`varios-juntos.ts`) no pesa en la pantalla del show (#854): baja apenas hay dos premios en la lista, y nunca
 * con un sorteo en marcha. Acá están los mismos nombres de siempre, que toman su valor cuando llega. Antes de usarlos se pregunta
 * `estaLoDeVarios`: si no llegó, todos juntos se ven en el resultado de siempre, y con un premio por juego falta solo la carta.
 */
type Varios = typeof import("./varios-juntos");

export let acomodarLaTabla: Varios["acomodarLaTabla"], ADELANTE: Varios["ADELANTE"], filasDeLaFoto: Varios["filasDeLaFoto"], ponerNoEsta: Varios["ponerNoEsta"], subirAlEscenario: Varios["subirAlEscenario"], tablaDeGanadores: Varios["tablaDeGanadores"], vestirLaNoche: Varios["vestirLaNoche"];
export let altoConLista: Varios["altoConLista"], altoDeLaLista: Varios["altoDeLaLista"], entranAlPie: Varios["entranAlPie"], letraAlPie: Varios["letraAlPie"], libreParaElPodio: Varios["libreParaElPodio"], llevarAlPie: Varios["llevarAlPie"], loQueRodeaLaLista: Varios["loQueRodeaLaLista"];
export let ponerLoQueSigue: Varios["ponerLoQueSigue"];
/** Escape pregunta siempre, también con un solo premio: sin la carta no hay ningún toque que olvidar. */
export let olvidarElSegundoToque: Varios["olvidarElSegundoToque"] = () => false;

let llego = false, pedida: Promise<void> | null = null;
export const estaLoDeVarios = (): boolean => llego;
/** Se pidió y todavía no contestó. */
export const vieneLoDeVarios = (): boolean => pedida !== null && !llego;

/** Lo baja, una vez. Si falla, el que lo pida de nuevo empieza de cero. */
export const bajarLoDeVarios = (): Promise<void> =>
  (pedida ??= import("./varios-juntos").then(
    (m) => {
      ({ acomodarLaTabla, ADELANTE, filasDeLaFoto, ponerNoEsta, subirAlEscenario, tablaDeGanadores, vestirLaNoche } = m);
      ({ altoConLista, altoDeLaLista, entranAlPie, letraAlPie, libreParaElPodio, llevarAlPie, loQueRodeaLaLista, ponerLoQueSigue, olvidarElSegundoToque } = m);
      llego = true;
    },
    (e: unknown) => {
      pedida = null;
      throw e;
    },
  ));

/** Dos premios o más: en el cuadro, en lo sellado o en lo que ya salió. En el celular de quien mira y en la escena fija no se sabe antes: siempre. */
function hacenFalta(): boolean {
  const nw = document.getElementById("nw") as HTMLInputElement | null;
  return !nw || Number(nw.value) > 1 || (app.frozen?.numWinners ?? 1) > 1 || (app.drawn?.winners.length ?? 1) > 1
    || /^#(juntos|espectador|participante)=/.test(location.hash) || new URLSearchParams(location.search).has("pose");
}

/** Cuánto se espera para volver a pedirlo si no bajó. Después, con otro cambio en los premios o cuando vuelve internet. */
const OTRA_VEZ_MS = [4_000, 20_000];
let fallo = 0;
/** Lo pide si va a hacer falta y nadie está sorteando. Termina cuando ya se sabe si está. */
export async function adelantarLoDeVarios(hace = hacenFalta()): Promise<void> {
  if (llego || pedida || enPlenoSorteo() || !hace) return pedida?.catch(() => undefined);
  try {
    await bajarLoDeVarios();
  } catch {
    const falta = OTRA_VEZ_MS[fallo++];
    if (falta !== undefined) setTimeout(() => void adelantarLoDeVarios(), falta);
  }
}

/** Mira los premios desde que se monta el show: apenas son dos, lo pide. */
export function oirLosPremios(): Promise<void> {
  const mirar = (): void => void adelantarLoDeVarios();
  // Ninguno de estos avisos sube por la página: se oyen antes de llegar a su campo.
  for (const e of ["tinkazo:premio", "change", "tinkazo:modo", "tinkazo:sellado"]) document.addEventListener(e, mirar, true);
  addEventListener("online", mirar);
  return adelantarLoDeVarios();
}
