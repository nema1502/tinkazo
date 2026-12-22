/**
 * Lo que `freeze.ts` mira de la llave de quien organiza antes de que baje lo del botón de sellar (`llave-sello.ts`): si a quien entró
 * con Google todavía se le puede ofrecer preparar el aparato. Con eso, un toque apurado espera solo si la oferta sigue en juego, y
 * quien ya se sabe que no la recibe sella enseguida, como siempre.
 *
 * Va en su propio trozo, chico, que baja con la primera pintada del botón de quien entró con Google (`mirarAntesDelModulo` en
 * `freeze.ts`, detrás de la bandera): lo que baja al cargar la página no crece. Las piezas de la llave que usa (la bandera, el
 * anfitrión, el aparato y el camino) son las mismas que usa `llave-sello.ts`, y la pregunta al navegador por el aparato se hace una
 * sola vez por página (`revisarAparato`).
 */
import { armadoDeLlave, redDeLaLlave } from "../llave/bandera";
import { rpDeLaLlave } from "../llave/rp";
import { aparatoYaMirado, revisarAparato } from "../llave/dispositivo";
import { puedeOfrecerseElAparato } from "../llave/camino";
import { activadaAntes, anotarActivada } from "../llave/activada";
import { filaDeLaLlave, selladoConLlave } from "../llave/sin-resolver";
import { ahoraNoALaLlave, sinOfertaPorElCorreo } from "./ahora-no-de-la-llave";

/** La billetera del proveedor, ya bajada (con Google es la de la sesión), para mirar sin red si la cuenta está activada. */
let billetera: typeof import("../stellar/wallet-pollar") | null = null;
let pidiendoLaBilletera = false;
/** Mis sorteos, ya bajado: para saber, sin red, si la persona ya selló con la cuenta del proveedor. */
let historia: typeof import("./history") | null = null;
let pidiendoLaHistoria = false;

/**
 * Empieza lo que hace falta saber antes del toque: el aparato (la pregunta al navegador empieza acá, y la llave la reusa), Mis
 * sorteos y, en Oficial, la billetera del proveedor. Cada cosa se pide una vez (si falla, en la pintada siguiente). Nunca lanza.
 */
export function mirarAntes(red: "mainnet" | "testnet"): void {
  void revisarAparato();
  if (!historia && !pidiendoLaHistoria) {
    pidiendoLaHistoria = true;
    void import("./history").then(
      (h) => void (historia = h),
      () => void (pidiendoLaHistoria = false),
    );
  }
  if (red !== "mainnet" || billetera || pidiendoLaBilletera) return;
  pidiendoLaBilletera = true;
  void import("../stellar/wallet-pollar").then(
    (w) => void (billetera = w),
    () => void (pidiendoLaBilletera = false),
  );
}

/**
 * Si la cuenta del proveedor de quien está adentro ya se sabe activada sin red: anotada por una lectura de antes en este navegador,
 * o porque el kit del proveedor ya lo dice. Lo que dice el kit queda anotado. Nunca lanza.
 */
function activadaSinRed(quien: string | null, almacen: Storage | null): boolean {
  if (activadaAntes("mainnet", quien, almacen)) return true;
  try {
    const lista = billetera?.pollarWallet.estadoOficialLocal().activacion === "lista";
    if (lista) anotarActivada("mainnet", quien, almacen);
    return lista;
  } catch {
    return false;
  }
}

/**
 * Si quien está adentro ya selló con la cuenta del proveedor en esta red, según Mis sorteos si ya bajó: la misma regla que
 * `selladaConElProveedor` en `llave-sello.ts` (no cuenta lo que se selló con la llave). Sin Mis sorteos, no se sabe y cuenta como no.
 */
function yaSelloConElProveedor(red: "mainnet" | "testnet", quien: string | null, almacen: Storage | null): boolean {
  if (!historia || !quien) return false;
  try {
    return historia.historyOf(quien).some((e) => !e.sinSello && !filaDeLaLlave(e) && !(e.id && e.contract && selladoConLlave(red, e.contract, e.id, Date.now(), almacen)));
  } catch {
    return false;
  }
}

/**
 * Si a quien está adentro todavía se le puede ofrecer preparar el aparato, con lo que se sabe sin el módulo de la llave y sin
 * esperar nada. Lo que no se sabe cuenta a favor de la oferta. Nunca lanza: ante un error, no (sella como siempre).
 */
export function ofertaEnJuego(red: "mainnet" | "testnet", quien: string | null, almacen: Storage | null, etiqueta?: string | null): boolean {
  try {
    // Con el piloto de la cuenta (#662), quien entró con el correo nunca recibe la oferta: su toque de Sellar no la espera.
    if (sinOfertaPorElCorreo(etiqueta)) return false;
    return puedeOfrecerseElAparato({
      redDeLaLlave: redDeLaLlave(),
      seOfreceAca: rpDeLaLlave({ armado: armadoDeLlave(), host: location.hostname, origen: location.origin, rpIdDelArmado: import.meta.env.VITE_LLAVE_RP_ID }) !== null,
      redDeLaPagina: red,
      aparato: aparatoYaMirado(),
      activadaSinRed: red === "mainnet" && activadaSinRed(quien, almacen),
      yaSello: yaSelloConElProveedor(red, quien, almacen),
      // Con el piloto de la cuenta (#662), el Ahora no de hoy, como el camino del sello.
      ahoraNo: ahoraNoALaLlave(red, Date.now(), quien, almacen),
    });
  } catch {
    return false;
  }
}
