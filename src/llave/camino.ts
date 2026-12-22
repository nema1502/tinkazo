/**
 * Por qué camino sella esta persona, decidido antes de cualquier compuerta de `freeze.ts` (decisión 12 del diseño): con la
 * llave, por el proveedor como hoy, o pidiendo preparar el aparato (P0). Pura y sin importar nada.
 *
 * Quién ve la oferta (decisión 18):
 * - la llave tiene que estar en el armado, ofrecerse en esta página (`rp.ts`) y sellar en la red de la página;
 * - la persona entró con Google: quien entró con Varial, con la cuenta de prueba o con el correo del proveedor nunca la ve;
 * - si este aparato ya tiene su cuenta sembrada: dentro del navegador de una app gana la salida de la app (F2a, copiar el
 *   enlace y abrirlo en el navegador, donde vive la llave); en un aparato que sirve, sella con la llave; si el aparato ya no
 *   puede sellar o todavía no se miró, el camino de hoy;
 * - si no, se pide preparar el aparato solo a quien no usa la cuenta del proveedor (sin activarla y sin sorteos sellados con
 *   ella: los que selló con la llave en otro aparato no cuentan), en un aparato que puede (no el navegador de una app, no sin
 *   bloqueo de pantalla) y que no eligió Ahora no en los últimos 30 días. Quien ya sella con la cuenta del proveedor sigue como
 *   hoy en el toque de Sellar: con el portero que avisa la bolsa única (`bolsaUnica`, #570) se le ofrece preparar el aparato en Tu
 *   cuenta (`seOfreceEnTuCuenta`), nunca entre el toque y el sorteo. Quien ya la usaba y preparó el aparato sella con la llave solo
 *   cuando su cuenta de siempre quedó unida (`unionPendiente`): mientras tanto, por el camino de siempre. Y si después el portero
 *   deja de avisar la bolsa (`unidaPorLaBolsa`), vuelve al camino de siempre.
 *
 * Que el aparato sirve lo decide `aparatoSirveParaLaLlave`, la misma función que mira la precarga (`carga.ts`): el camino
 * nunca queda en la llave en un aparato donde el módulo no se baja.
 *
 * Las pantallas (paquete F) la llaman con lo que saben de la sesión; esta función no lee nada por su cuenta.
 */
import type { Aparato } from "./dispositivo";

/**
 * - `llave`: sella con la cuenta de este aparato.
 * - `proveedor`: el camino de hoy.
 * - `pedir-aparato`: se le ofrece preparar este aparato (P0).
 * - `salir-de-la-app`: tiene su cuenta en este aparato pero la página está abierta dentro de una app, donde la llave no
 *   anda: la pantalla F2a, copiar el enlace y abrirlo en el navegador.
 */
export type Camino = "llave" | "proveedor" | "pedir-aparato" | "salir-de-la-app";

/** Cómo entró la persona. */
export type Ingreso = "google" | "correo" | "varial" | "prueba" | null;

export interface DatosDelCamino {
  /** La red de la llave en el armado (`bandera.ts`), o null apagada. */
  redDeLaLlave: "mainnet" | "testnet" | null;
  /** Si la llave se ofrece en esta página (`rpDeLaLlave` no es null). */
  seOfreceAca: boolean;
  /** La red en la que está la página. */
  redDeLaPagina: "mainnet" | "testnet";
  ingreso: Ingreso;
  /** Este aparato ya tiene una cuenta sembrada para esta red. */
  cuentaEnEsteAparato: boolean;
  /** Lo que se sabe del aparato, o null si todavía no se miró. */
  aparato: Aparato | null;
  /** La cuenta del proveedor ya está activada (sella hoy sin pedir nada). */
  cuentaDelProveedorActiva: boolean;
  /** La persona ya selló algún sorteo con la cuenta del proveedor. Los que selló con la llave, en cualquier aparato, no cuentan. */
  yaSello: boolean;
  /** Eligió Ahora no hace menos de 30 días en este aparato. */
  ahoraNo: boolean;
  /**
   * Con el piloto de la cuenta (#662), Ahora no tiene vuelta: Tu cuenta ofrece crear la llave a quien lo dijo (`seOfreceEnTuCuenta`).
   * Sin el dato, como siempre: Ahora no vale sus 30 días también en Tu cuenta.
   */
  ahoraNoConVuelta?: boolean;
  /**
   * El portero avisó que junta en una bolsa los sorteos de la persona y los de su cuenta del proveedor (#570): entonces la llave se
   * ofrece también a quien ya la activó o ya selló con ella, en Tu cuenta (`seOfreceEnTuCuenta`), sin que pierda nada. Sin el aviso,
   * como antes.
   */
  bolsaUnica?: boolean;
  /**
   * Quien ya usaba su cuenta del proveedor preparó este aparato y su cuenta de siempre todavía no quedó unida a la llave (#570,
   * `anotarUnionPendiente`): sella por el camino de siempre, donde están sus sorteos, hasta que la unión salga. Sin el dato, no.
   */
  unionPendiente?: boolean;
  /**
   * La cuenta de siempre de quien ya usaba la cuenta del proveedor quedó unida a la llave por la bolsa única (#570,
   * `anotarUnionHecha`). Si el portero deja de avisar la bolsa (volvió a su versión anterior), sella otra vez por el camino de
   * siempre, donde están sus sorteos. Sin el dato, no.
   */
  unidaPorLaBolsa?: boolean;
}

/**
 * Si este aparato sirve para la llave: ya se miró (`revisarAparato`), no es el navegador de una app y puede sellar. La
 * misma condición para el camino de sello y para la precarga del módulo.
 */
export function aparatoSirveParaLaLlave(aparato: Aparato | null | undefined): aparato is Aparato {
  return aparato !== null && aparato !== undefined && !aparato.enApp && aparato.puedeSellar;
}

export function caminoDeSello(d: DatosDelCamino): Camino {
  if (d.redDeLaLlave === null || !d.seOfreceAca || d.redDeLaPagina !== d.redDeLaLlave) return "proveedor";
  if (d.ingreso !== "google") return "proveedor";
  if (d.cuentaEnEsteAparato) {
    // Sin la unión hecha, sus sorteos de la cuenta de siempre no se ven con la llave: el camino de siempre, también dentro de una app.
    if (d.unionPendiente === true) return "proveedor";
    // Unida por la bolsa y el portero ya no la avisa: el de antes no ve con la llave sus sorteos de la cuenta de siempre.
    if (d.unidaPorLaBolsa === true && d.bolsaUnica !== true && (d.cuentaDelProveedorActiva || d.yaSello)) return "proveedor";
    // Dentro de una app gana su salida (F2a): la cuenta de este aparato vive en el navegador, no en la app.
    if (d.aparato?.enApp) return "salir-de-la-app";
    return aparatoSirveParaLaLlave(d.aparato) ? "llave" : "proveedor";
  }
  if (!aparatoSirveParaLaLlave(d.aparato)) return "proveedor";
  // Quien ya sella con la cuenta del proveedor sigue como siempre en el toque, también con la bolsa única: su oferta va en Tu cuenta.
  if (d.cuentaDelProveedorActiva || d.yaSello || d.ahoraNo) return "proveedor";
  return "pedir-aparato";
}

/**
 * Si a quien ya usa la cuenta del proveedor (la activó o ya selló con ella) se le ofrece preparar este aparato en Tu cuenta (#570):
 * con el portero que avisa la bolsa única, entró con Google, la llave se ofrece en esta página y en su red, este aparato sirve y
 * todavía no tiene una cuenta de la llave. Nunca en el toque de Sellar (`caminoDeSello` sigue por el camino de siempre): preparar el
 * aparato es un paso de una sola vez, y entre el toque y el sorteo no aparece nada nuevo. Ahora no no la apaga: es un botón quieto,
 * no una pantalla que se abre sola.
 */
export function seOfreceEnTuCuenta(d: DatosDelCamino): boolean {
  if (d.redDeLaLlave === null || !d.seOfreceAca || d.redDeLaPagina !== d.redDeLaLlave) return false;
  if (d.ingreso !== "google" || d.cuentaEnEsteAparato || !aparatoSirveParaLaLlave(d.aparato)) return false;
  // Con el piloto, quien nunca la usó y dijo Ahora no a la oferta del toque (#694): Ahora no tiene vuelta, y es esta, fuera del momento
  // del sorteo. Sin el piloto, como siempre.
  if (d.ahoraNo && d.ahoraNoConVuelta === true && !d.cuentaDelProveedorActiva && !d.yaSello) return true;
  return (d.cuentaDelProveedorActiva || d.yaSello) && d.bolsaUnica === true;
}

/** Un aparato que sirve para la llave: lo que se supone del que todavía no se miró. */
export const APARATO_QUE_SIRVE: Aparato = { enApp: false, puedeSellar: true, tipo: "celular" };

/** Lo que la página sabe sin el módulo de la llave de quien entró con Google y no tiene una cuenta de la llave en este aparato. */
export interface LoQueSeSabeSinElModulo {
  redDeLaLlave: "mainnet" | "testnet" | null;
  /** Si la llave se ofrece en esta página (`rpDeLaLlave` no es null). */
  seOfreceAca: boolean;
  redDeLaPagina: "mainnet" | "testnet";
  /** El aparato, si ya se miró de verdad, o null. */
  aparato: Aparato | null;
  /** El kit del proveedor ya sabe, sin red, que la cuenta está activada. */
  activadaSinRed: boolean;
  /** Eligió Ahora no en este aparato. */
  ahoraNo: boolean;
  /** Ya selló con la cuenta del proveedor, si Mis sorteos ya se leyó. Sin el dato, no. */
  yaSello?: boolean;
}

/**
 * Si a esa persona todavía se le puede ofrecer preparar el aparato, con lo que se sabe sin el módulo (lo mira `src/ui/llave-temprana.ts`
 * antes de que baje lo del botón de sellar). Lo que no se sabe cuenta a favor de la oferta (un aparato que sirve, la cuenta sin activar, sin sellos
 * con el proveedor): un toque apurado espera solo si la oferta sigue en juego, y quien ya se sabe que no la recibe sella enseguida.
 */
export function puedeOfrecerseElAparato(d: LoQueSeSabeSinElModulo): boolean {
  return (
    caminoDeSello({
      redDeLaLlave: d.redDeLaLlave,
      seOfreceAca: d.seOfreceAca,
      redDeLaPagina: d.redDeLaPagina,
      ingreso: "google",
      cuentaEnEsteAparato: false,
      aparato: d.aparato ?? APARATO_QUE_SIRVE,
      // En la red de prueba la cuenta del proveedor no se activa: nunca cuenta como activada.
      cuentaDelProveedorActiva: d.redDeLaPagina === "mainnet" && d.activadaSinRed,
      yaSello: d.yaSello === true,
      ahoraNo: d.ahoraNo,
    }) === "pedir-aparato"
  );
}
