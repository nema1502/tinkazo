/**
 * El momento del sorteo no se interrumpe (docs/ux.md, principio 9). Con el ingreso propio, lo que dice la tecla de sellar se decide
 * con la página quieta, con lo que ya se sabe, y el toque hace exactamente eso: nada nuevo aparece entre el toque y el show.
 *
 * - Sin sesión, la tecla dice Entrar para sellar, en el lugar de sellar: el toque abre la ventana de entrar, que es lo que dice.
 * - Con la sesión y la llave en este aparato, dice Sellar: el toque pide solo el desbloqueo.
 * - Con la sesión y sin la llave, preparar el aparato se ofrece al abrir la herramienta, con calma y con Ahora no
 *   (`ofertaAlAbrir`). Si la persona sigue sin prepararlo, la tecla lo dice antes del toque: Preparar este celular o esta compu.
 * - Sin sorteos que alcancen, si se sabe: Recibir mis sorteos del mes o Sumar sorteos, antes del toque. Un sello gasta uno hasta 50
 *   ganadores y dos de 51 a 300, como cobra el servicio. Si el servicio cuenta el evento entero como uno, el que entra en el de hoy no
 *   gasta nada (`../evento-cuenta.ts`).
 * - Con el tope de sorteos de la persona lleno: Sortear en Prueba, antes del toque. La línea de al lado dice cuándo vuelve. Sumar no lo
 *   arregla, y Sellar terminaba en un error en pleno toque. Lo mismo si el servicio no tiene lugar hoy para otro sello.
 * - En la demo, el ensayo y el stand, que no graban nada: la tecla de siempre.
 * - Con el navegador diciendo que no hay red: la tecla sigue igual y se intenta. Ese aviso falla (un portal de wifi, una red privada,
 *   un navegador que no avisa que volvió), y el error de verdad es el que frena. Lo dice una línea junto a la tecla (`entrada.ts`).
 * - Con una cuenta del proveedor (el correo): la tecla de siempre, y su toque sella por el camino que ya tiene, sin
 *   ofrecer preparar el aparato. Se le ofrece con la página quieta, como al abrir la herramienta (`ofrecerConCalma` en
 *   `src/ui/llave-sello.ts`). Ofrecerlo en el resultado queda escrito (`ofertaEnElResultado`) pero no se muestra.
 *
 * Pura: solo importa la cuenta por evento, que tampoco importa nada. La usan la tecla (`tecla.ts`) y sus pruebas.
 */
import { type EventoDeHoy, type QueHace, loDeEstaTanda } from "../evento-cuenta";

/** Quién está adentro. `retomando`: hay una sesión guardada que todavía está volviendo. */
export type SesionDelMomento = "ninguna" | "retomando" | "propia" | "proveedor";

/** Lo que se sabe del aparato. `sin-mirar` cuenta como que sirve, como en el camino de la llave (`APARATO_QUE_SIRVE`). */
export type AparatoDelMomento = "sin-mirar" | "sirve" | "sin-bloqueo" | "app";

export interface EstadoDelMomento {
  /** La página está en Oficial. En Prueba nada cambia. */
  oficial: boolean;
  sesion: SesionDelMomento;
  /** Este aparato tiene la llave de quien está adentro. */
  llave: boolean;
  aparato: AparatoDelMomento;
  /** Los sorteos oficiales que le quedan, leídos con la página quieta, o null si no se sabe. */
  quedan: number | null;
  /** El evento de hoy, si el servicio cuenta el evento entero como uno. Sin él, cada sello gasta lo suyo. */
  evento?: EventoDeHoy | null;
  /** Los sorteos gratis del mes están para pedir. */
  delMes: boolean;
  /** Eligió Ahora no en este aparato. */
  ahoraNo: boolean;
  /** El navegador dice que no hay red. No cambia la tecla: solo la línea de junto a ella (`entrada.ts`). */
  redCaida: boolean;
  /** Cuántos ganadores se van a sortear: con menos sorteos que eso no alcanza. */
  ganadores: number;
  /**
   * El estado de quien entró con el ingreso propio ya contestó en esta página. Hasta entonces no se sabe si su llave de este aparato
   * se hizo con una cuenta de antes: no se ofrece preparar otra. Sin el dato, como si hubiera contestado.
   */
  leida?: boolean;
  /** La última lectura del estado de quien está adentro volvió sin una respuesta firme (sin conexión, el servicio no contestó). */
  fallo?: boolean;
  /** Entró con la huella, y este aparato se está dejando listo solo con esa misma llave (#557). */
  quedandoListo?: boolean;
  /** La demo, el ensayo o el stand: no graban ni gastan nada, y la tecla es la de siempre. */
  sinGrabar?: boolean;
  /** La lista es la de una campaña de empresa, que la llave no sella: se sella con la cuenta del proveedor. */
  campana?: boolean;
}

/**
 * Lo que dice la tecla antes del toque.
 * - `sellar`: Sellar los N nombres. El toque sella (con la llave, solo el desbloqueo).
 * - `entrar`: Entrar para sellar. El toque abre la ventana de entrar.
 * - `preparar`: Preparar este celular (o esta compu). El toque abre la pantalla de preparar. Solo con una respuesta firme del estado:
 *   hasta entonces, `retomando`.
 * - `proveedor`: Elegir tu cuenta para sellar, en un aparato que no puede guardar la llave o cuando eligió Ahora no. El toque lleva a
 *   la cuenta del proveedor, y la ventana de la otra forma de sellar lo dice antes (`tecla.ts`, #694).
 * - `campana`: Elegir tu cuenta para sellar esta lista, con la lista de una campaña de empresa, que la llave no sella. El toque lleva a
 *   la cuenta del proveedor, con la misma ventana antes.
 * - `navegador`: dentro del navegador de una app. El toque ofrece abrir la página en el navegador.
 * - `recibir-del-mes`: Recibir mis sorteos del mes. `sumar`: Sumar sorteos.
 * - `en-prueba`: Sortear en Prueba, con el tope de sorteos de la persona lleno o sin lugar hoy en el servicio. El toque pasa a Prueba con la lista puesta.
 * - `retomando`: Retomando tu cuenta. Su toque vuelve a leer y lo dice junto a la tecla.
 * - `reintentar`: Probar de nuevo, cuando la lectura del estado no contestó. Su toque vuelve a leer.
 */
export type TeclaDelMomento = "sellar" | "entrar" | "preparar" | "proveedor" | "campana" | "navegador" | "recibir-del-mes" | "sumar" | "en-prueba" | "retomando" | "reintentar";

/** Lo que hace el toque de la tecla: siempre lo que la tecla dijo. */
export type ToqueDelMomento = "sellar" | "abrir-entrar" | "abrir-preparar" | "abrir-proveedor" | "abrir-navegador" | "recibir-del-mes" | "abrir-sumar" | "abrir-prueba" | "releer" | "nada";

const TOQUE: Readonly<Record<TeclaDelMomento, ToqueDelMomento>> = {
  sellar: "sellar",
  entrar: "abrir-entrar",
  preparar: "abrir-preparar",
  proveedor: "abrir-proveedor",
  campana: "abrir-proveedor",
  navegador: "abrir-navegador",
  "recibir-del-mes": "recibir-del-mes",
  sumar: "abrir-sumar",
  "en-prueba": "abrir-prueba",
  retomando: "nada",
  reintentar: "releer",
};

/** Lo que hace el toque de una tecla. */
export const toqueDe = (tecla: TeclaDelMomento): ToqueDelMomento => TOQUE[tecla];

/**
 * Lo que haría el sello con lo que se sabe, contado como lo cobra el servicio, o null si no se sabe. Lo que no se sabe no frena: el
 * servicio dice el no, y su error frena de verdad.
 */
const loQueHaria = (e: EstadoDelMomento): QueHace | null => (e.quedan === null ? null : loDeEstaTanda(e.evento ?? null, e.quedan, e.ganadores).que);

/** Lo que dice la tecla antes del toque. null: no cambia nada (Prueba): la tecla de siempre. */
export function teclaAntesDelToque(e: EstadoDelMomento): TeclaDelMomento | null {
  if (!e.oficial || e.sinGrabar) return null;
  if (e.sesion === "ninguna") return "entrar";
  if (e.sesion === "retomando") return "retomando";
  // Una lista de campaña no se sella con la llave (`llave-sello.ts`): la tecla lleva a la cuenta del proveedor, antes del toque.
  if (e.sesion === "propia" && e.campana) return e.aparato === "app" ? "navegador" : "campana";
  if (e.sesion === "propia" && !e.llave) {
    if (e.aparato === "app") return "navegador";
    if (e.aparato === "sin-bloqueo" || e.ahoraNo) return "proveedor";
    // Entró con la huella y este aparato se está dejando listo solo: preparar le pediría Google para lo que ya se está haciendo (#557).
    if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && e.quedandoListo) return "retomando";
    // Sin una respuesta firme del estado no se ofrece preparar: la tecla espera, y si la lectura no contestó, ofrece probar de nuevo.
    if (e.leida === false) return e.fallo ? "reintentar" : "retomando";
    return "preparar";
  }
  if (e.sesion === "propia" && e.aparato === "app") return "navegador";
  // Una llave en un aparato que ya no puede desbloquear (le sacaron el bloqueo de pantalla) no sella: la cuenta del proveedor.
  if (e.sesion === "propia" && e.aparato === "sin-bloqueo") return "proveedor";
  const que = loQueHaria(e);
  // El tope de sorteos no es que falten, y el lugar del día del servicio tampoco: sumar no lo arregla.
  if (que === "tope" || que === "sin-lugar") return "en-prueba";
  if (que === "no-alcanza") return e.delMes ? "recibir-del-mes" : "sumar";
  return "sellar";
}

/**
 * Lo que se ofrece al abrir la herramienta, con calma y con Ahora no: preparar este aparato, si quien entró con el ingreso propio
 * todavía no lo tiene y el aparato puede. Nunca al tocar Sellar.
 */
export function ofertaAlAbrir(e: EstadoDelMomento): "preparar" | null {
  if (!e.oficial || e.sinGrabar || e.sesion !== "propia" || e.llave || e.ahoraNo || e.leida === false) return null;
  return e.aparato === "sirve" || e.aparato === "sin-mirar" ? "preparar" : null;
}

/**
 * Lo que se ofrece en el resultado, para la próxima: preparar el aparato a quien selló por el camino del proveedor en un aparato que
 * puede y no eligió Ahora no.
 */
export function ofertaEnElResultado(e: EstadoDelMomento): "preparar" | null {
  if (!e.oficial || e.sesion !== "proveedor" || e.llave || e.ahoraNo) return null;
  return e.aparato === "sirve" ? "preparar" : null;
}

/**
 * Los pasos de la ventana de entrar, después de Google, en la misma ventana: preparar este aparato si puede y no lo tiene, el aviso
 * del navegador de una app, la cuenta del proveedor (la puerta del paquete siguiente) si no puede guardar la llave, o listo.
 */
export type PasoDeLaVentana = "preparar" | "navegador" | "proveedor" | "listo";

export function pasoDespuesDeGoogle(d: { llave: boolean; aparato: AparatoDelMomento }): PasoDeLaVentana {
  if (d.aparato === "app") return "navegador";
  if (d.llave) return "listo";
  if (d.aparato === "sin-bloqueo") return "proveedor";
  return "preparar";
}
