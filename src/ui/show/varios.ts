import { conSalida } from "../../carga-con-salida";
import { app } from "../../state";
import { alSalirDelMomento } from "../al-salir-del-momento";
import { noBajo } from "../no-bajo";
import { hayQueEsperar } from "./enganche";

/**
 * Lo de varios ganadores (`varios-juntos.ts`) no pesa en la pantalla del show (#854): baja apenas hay dos premios en la lista, y nunca
 * con un sorteo en marcha. Acá están los mismos nombres de siempre, que toman su valor cuando llega. Antes de usarlos se pregunta
 * `estaLoDeVarios`: si no llegó, todos juntos se ven en el resultado de siempre, y con un premio por juego falta solo la carta.
 */
type Varios = typeof import("./varios-juntos");

export let acomodarLaTabla: Varios["acomodarLaTabla"], ADELANTE: Varios["ADELANTE"], filasDeLaFoto: Varios["filasDeLaFoto"], pisoDeLaLista: Varios["pisoDeLaLista"], subirAlEscenario: Varios["subirAlEscenario"], tablaDeGanadores: Varios["tablaDeGanadores"], vestirLaNoche: Varios["vestirLaNoche"];
export let altoConLista: Varios["altoConLista"], altoDeLaLista: Varios["altoDeLaLista"], entranAlPie: Varios["entranAlPie"], letraAlPie: Varios["letraAlPie"], libreParaElPodio: Varios["libreParaElPodio"], llevarAlPie: Varios["llevarAlPie"], loQueRodeaLaLista: Varios["loQueRodeaLaLista"];
export let ponerLoQueSigue: Varios["ponerLoQueSigue"];
/** Escape pregunta siempre, también con un solo premio: sin la carta no hay ningún toque que olvidar. */
export let olvidarElSegundoToque: Varios["olvidarElSegundoToque"] = () => false;

/** Hace falta aunque los premios de ahora no lo digan: un reemplazo muestra también a los que ya habían ganado. Vale hasta que llega. */
let siOSi = false;
let llego = false, pedida: Promise<void> | null = null;
export const estaLoDeVarios = (): boolean => llego;
/** Se pidió y todavía no contestó. */
export const vieneLoDeVarios = (): boolean => pedida !== null && !llego;

/** Lo baja, una vez. Si falla, el que lo pida de nuevo empieza de cero. */
export const bajarLoDeVarios = (): Promise<void> =>
  (pedida ??= conSalida(
    import("./varios-juntos"),
    (m) => {
      ({ acomodarLaTabla, ADELANTE, filasDeLaFoto, pisoDeLaLista, subirAlEscenario, tablaDeGanadores, vestirLaNoche } = m);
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
  return siOSi || !nw || Number(nw.value) > 1 || (app.frozen?.numWinners ?? 1) > 1 || (app.drawn?.winners.length ?? 1) > 1
    || /^#(juntos|espectador|participante)=/.test(location.hash) || new URLSearchParams(location.search).has("pose");
}

/**
 * Cuánto se espera para volver a pedirlo si no bajó, y si justo hay un sorteo, cuando termina. Con la lista sellada y sin salir nadie se
 * insiste hasta diez minutos: es la última oportunidad antes de anunciar. Después, con otro cambio en los premios o cuando vuelve internet.
 */
const OTRA_VEZ_MS = [4_000, 20_000], VECES_CON_LO_SELLADO = 30;
const falta = (): boolean => !llego;
let fallo = 0;
/** Hizo falta en pleno sorteo: se pide apenas termina. */
let alTerminar: (() => void) | null = null;
/** Lo pide si va a hacer falta y nadie está sorteando. Termina cuando ya se sabe si está. */
export async function adelantarLoDeVarios(hace = hacenFalta()): Promise<void> {
  if (llego || pedida || !hace) return pedida?.catch(() => undefined);
  if (hayQueEsperar()) {
    alTerminar ??= alSalirDelMomento(hayQueEsperar, () => {
      alTerminar = null;
      hacenFaltaSiOSi();
    }, 1_000);
    return;
  }
  try {
    await bajarLoDeVarios();
  } catch {
    const espera = OTRA_VEZ_MS[fallo++] ?? (app.frozen && !app.drawn && fallo <= VECES_CON_LO_SELLADO ? 20_000 : null);
    if (espera !== null) alSalirDelMomento(hayQueEsperar, () => void adelantarLoDeVarios(), espera);
    else noBajo(falta);
  }
}

/** Lo pide aunque el sorteo que sigue sea de un solo premio, y si falla insiste igual. */
export function hacenFaltaSiOSi(): void {
  siOSi = true;
  fallo = 0;
  void adelantarLoDeVarios();
}

/** Mira los premios desde que se monta el show: apenas son dos, lo pide. */
export function oirLosPremios(): Promise<void> {
  const mirar = (): void => {
    // Otro premio, otro sello o la conexión que vuelve: se insiste de nuevo desde el principio.
    fallo = 0;
    void adelantarLoDeVarios();
  };
  // Ninguno de estos avisos sube por la página: se oyen antes de llegar a su campo.
  for (const e of ["tinkazo:premio", "change", "tinkazo:modo", "tinkazo:sellado"]) document.addEventListener(e, mirar, true);
  addEventListener("online", mirar);
  return adelantarLoDeVarios();
}
