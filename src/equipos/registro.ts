import { type MotivoDeAlta, anotarEquipoEnSala, leerEstadoDeEquipo, leerPublico } from "../sala/equipos";
import { revisarTexto } from "../sala/filtro";
import type { NetworkName } from "../stellar/config";
import {
  type EquipoLocal,
  equipoEnVuelo,
  equiposSinCuentaLocal,
  guardarEnVuelo,
  guardarEquipoLocal,
  guardarLlaveDelEquipo,
  leerEquipoLocal,
  llaveDelCelular,
  llaveDelEquipo,
  olvidarEnVuelo,
  olvidarSinCuentaLocal,
  prepararPrimerSorteo,
  recordarSinCuentaLocal,
  sorteoPropioLocal,
} from "./celular";
import { cifrarEquipo } from "./datos";
import type { EquipoDelEnlace, SalaDeRegistro } from "./enlace";
import {
  type ConfigEquipos,
  type DatosDeEquipo,
  type EstadoEquipo,
  MAX_INTEGRANTES,
  MAX_NOMBRE_EQUIPO,
  MAX_NOMBRE_INTEGRANTE,
  MIN_INTEGRANTES,
  cuentaCorta,
  esCuenta,
  esCuentaPendiente,
  limpiarEquipo,
  limpiarNombre,
  nuevaCuentaPendiente,
} from "./modelo";
import { avisarError } from "../errores/aviso";
import type { EntornoDeAbrir } from "../ui/abrir-afuera";
import { dejarElegido } from "../ui/copiar-texto";
import type { Mandado } from "../ui/mandar";
import { montarAbrirEnEquipos } from "./abrir-afuera";

/**
 * La página de registro del celular (`equipos.html`): el encargado de un equipo lo anota con su cuenta.
 *
 * Los pasos, uno por pantalla y con una sola acción principal:
 *  1. El equipo: su nombre y hasta cinco integrantes. Es lo primero que se ve (issue 575: quien anota suele estar en
 *     una fila, con el celular). Viajan cifrados con la clave del QR (el fragmento del enlace, que ningún navegador
 *     manda a un servidor); la cuenta viaja en claro, porque es pública.
 *  2. La cuenta: la que recibe el cupón y cobra el premio. Si en ese celular ya hay una sesión abierta (Google,
 *     Freighter o la cuenta de prueba) se usa esa y este paso no aparece (`sesion.ts`). Si no, anotarse no la pide
 *     (issue 575): el equipo queda anotado con un nombre provisorio y la pantalla de su equipo dice que falta la cuenta,
 *     con Poner mi cuenta. La dirección de la página queda con el enlace propio del equipo, así se puede abrir en el
 *     navegador del teléfono (desde una app Google no deja entrar) y ponerla ahí. Una sala de antes, que no acepta
 *     equipos sin cuenta (lo dice `publico`), la pide al tocar Anotar, en el mismo toque, con Google. Nadie escribe ni
 *     pega la dirección de una cuenta: cada equipo cobra en la de Tinkazo de quien lo anota, que se crea sola al entrar.
 *     Los que se anotaron pegando una, hasta el 25 de diciembre de 2026, siguen con ella.
 *  3. En qué punto está: según cómo armó el registro quien organiza.
 *       - de reserva («cupon»): «Tu equipo quedó anotado. Tu cupón llega a tu cuenta cuando quien organiza los reparta».
 *       - con sorteo propio («sorteo»): «Pedimos participar» hasta que lo aceptan; después «Hacé tu primer sorteo con
 *         Tinkazo» (con un botón que lleva a la herramienta con la lista y el premio sugeridos), y al volver «Listo:
 *         tu equipo ya sorteó», con el enlace a su comprobante.
 *
 * Todas las dependencias entran por `DepsDelRegistro`, para probarla con un DOM de mentira y respuestas simuladas.
 */

export interface DepsDelRegistro {
  tx: (clave: string) => string;
  /** La sala que dice el enlace, o `null` si el enlace está incompleto. */
  sala: SalaDeRegistro | null;
  /** La bandera `VITE_EQUIPOS`. */
  activo: boolean;
  red: NetworkName;
  /** Hay entrada con Google en este sitio. */
  hayGoogle: boolean;
  /** Hay entrada con Google en el sitio, pero se abrió dentro del navegador de una app (Instagram, Facebook…): Google no deja entrar desde ahí y el aviso manda al navegador del teléfono. */
  enApp: boolean;
  /** La cuenta de la sesión abierta en este navegador, sea cual sea la vía (`cuentaDeLaSesion` en `sesion.ts`). */
  cuentaRecordada: () => Promise<string | null>;
  /**
   * Si en este navegador quedó algo que retomar (el tipo de sesión o la marca de Google). Solo entonces, mientras se busca
   * la cuenta, se dice Retomando tu cuenta. Sin esto, no se dice.
   */
  hayCuentaGuardada?: () => boolean;
  /** Abre Google y devuelve la cuenta. Falla con el motivo de la entrada (`popup-blocked`, `popup-closed`…). */
  entrarConGoogle: () => Promise<string>;
  /**
   * Cierra la sesión del proveedor abierta en este navegador, para entrar con otra cuenta: con ella abierta, Google
   * devuelve la misma. Vuelve `false` si al terminar el navegador ya no deja abrir la ventana con ese toque. Falla con
   * `salir-pendiente` si otra pestaña está sorteando o pagando con esa sesión.
   */
  salirParaCambiar: () => Promise<boolean>;
  leerPublico: typeof leerPublico;
  anotar: typeof anotarEquipoEnSala;
  leerEstado: typeof leerEstadoDeEquipo;
  cifrar: (clave: string, e: DatosDeEquipo) => Promise<string>;
  local: Storage;
  sesion: Storage;
  /** Lleva a la herramienta, con la sesión y el borrador de esta pestaña. */
  irAlSorteo: () => void;
  /** Cada cuánto preguntar en qué punto está el equipo. Devuelve cómo parar. */
  cada: (f: () => void, ms: number) => () => void;
  /** La página está a la vista (no en segundo plano): en segundo plano no se pregunta. */
  visible: () => boolean;
  /** El equipo que trae la dirección: el enlace propio de un equipo anotado sin cuenta (`leerEquipoDelEnlace`). */
  enlacePropio?: EquipoDelEnlace | null;
  /** Deja en la dirección de la página el enlace propio del equipo sin cuenta, o la del QR con `null`. */
  fijarEnlace?: (e: EquipoDelEnlace | null) => void;
  /** Manda el enlace propio del equipo e informa si solo se pudo copiar, o devuelve el enlace si no se pudo ni eso. */
  compartir?: (e: EquipoDelEnlace) => void | Promise<Mandado | { aMano: string }>;
  /** El navegador para Abrir en el navegador desde una app. Sin esto, el de verdad. */
  abrir?: EntornoDeAbrir;
}

/** Cada cuánto el celular pregunta en qué punto está su equipo. Una sala de cien equipos son unos seis pedidos por minuto cada uno. */
export const PREGUNTAR_CADA_MS = 15_000;

/** La sesión anterior se cerró, y hace falta otro toque para abrir la ventana de Google. */
const OTRO_TOQUE = "otro-toque";

type Vista = "cargando" | "error" | "cuenta" | "datos" | "estado";

export function montarRegistro(raiz: HTMLElement, deps: DepsDelRegistro): { detener: () => void; pintar: () => void; alVolver: () => void } {
  const tx = deps.tx;
  const q = <T extends HTMLElement>(id: string): T => raiz.querySelector<T>(`#${id}`) as T;
  let config: ConfigEquipos | null = null;
  let cuenta: string | null = null;
  /** El enlace propio a la vista, cuando no se pudo mandar ni copiar, y de qué equipo es: con otro equipo se va. */
  let aMano: { equipo: string; campo: HTMLInputElement } | null = null;
  const sacarElDeMano = (): void => {
    aMano?.campo.remove();
    aMano = null;
  };
  let estado: EstadoEquipo | null = null;
  let equipo: DatosDeEquipo | null = null;
  let vista: Vista = "cargando";
  let claveError = "";
  let pararReloj: (() => void) | null = null;
  let enviando = false;
  /** Si ya hay una lectura de la sala en curso: «Probar de nuevo» no lanza otra encima de esa. */
  let cargando = false;
  /** Cuál es la última lectura que entró, para que una respuesta vieja no pise a una nueva. */
  let cargaActual = 0;
  /** La llave de este celular para la sala: prueba ante la sala que los cambios del equipo vienen del mismo celular. */
  let llave: string | null = null;
  /**
   * El equipo del enlace propio y la llave del celular que lo anotó (issue 575). Vive solo en memoria y sirve solo para
   * ese equipo: nunca pasa a ser la llave de este navegador para la sala, que es la que anota a los equipos nuevos.
   */
  let delEnlace: EquipoDelEnlace | null = null;
  /**
   * La cuenta que el equipo tenía anotada cuando esta página sabe que corrige (issue #119): la mandamos al servidor
   * para que mueva la fila del mismo celular a la cuenta nueva en vez de sumar otra. Se pone al salir de la pantalla
   * del equipo ya anotado («Cambiar los nombres», «Usar otra cuenta») y se limpia al anotar bien, o con «Anotar otro
   * equipo», que es el camino aparte: un celular que anota a varios equipos de verdad no correige nada.
   */
  let cuentaAnterior: string | null = null;
  /**
   * Primero el equipo (issue 575): la persona escribió los nombres y salió a buscar su cuenta. Al volver con ella, el
   * formulario conserva lo escrito en vez de reponer lo guardado, y si salió desde Anotar, el equipo se anota solo.
   */
  let conservar = false;
  let anotarAlVolver = false;
  /** El botón que tiene una entrada con Google en curso: mientras tanto otro toque no abre otra. */
  let entrandoCon: HTMLButtonElement | null = null;
  /** La sala acepta equipos sin cuenta (issue 575): lo dice `publico`. Una sala de antes no, y ahí Anotar pide la cuenta. */
  let sinCuentaEnSala = false;
  /** El nombre provisorio del próximo equipo sin cuenta: el mismo en cada reintento, para no anotar dos veces al mismo. */
  let pendienteNueva: string | null = null;
  /** La cuenta de la sesión abierta en este celular cuando lo que se muestra es un equipo sin cuenta: Poner mi cuenta la usa. */
  let cuentaDeSesion: string | null = null;
  /** La cuenta que llegue es para ponérsela al equipo sin cuenta, no para elegir con cuál anotar. */
  let paraPoner = false;
  /**
   * La cuenta que la persona dejó atrás (Usar otra cuenta, Anotar otro equipo, o una que ya tiene su equipo): si su
   * sesión sigue abierta, entrar con Google la devuelve otra vez. La próxima entrada la cierra antes.
   */
  let porDejar: string | null = null;
  /** Lo escrito no se mandó porque la cuenta ya tenía otro equipo: Cambiar los nombres lo conserva en vez de reponer lo guardado. */
  let escritoSinMandar = false;
  /** De qué pantalla se vino a la de la cuenta: Volver lleva ahí. */
  let vistaAntes: Vista = "datos";
  /** El registro entero cerró con este equipo a la vista: ya no hay nada que tocar acá, y nada de lo que llegue tarde pide otra cosa. */
  let termino = false;

  /** Hay cómo conseguir una cuenta desde acá: con Google o, desde el navegador de una app, abriendo la página en el del teléfono. */
  const hayPorDonde = (): boolean => deps.hayGoogle || deps.enApp;
  /** Lo que se muestra es un equipo anotado sin cuenta. */
  const sinCuentaTodavia = (): boolean => !!cuenta && esCuentaPendiente(cuenta);

  /**
   * La llave con que se cambia al equipo `c`: la del enlace propio si es ese equipo, la que este navegador guardó para él
   * si llegó así y ya puso su cuenta, y si no, la de este navegador para la sala. `deEquipo` dice si no es la de este navegador.
   */
  function llavePara(salaId: string, c: string | null | undefined): { k: string; deEquipo: boolean } {
    if (c && delEnlace && c === delEnlace.cuenta) return { k: delEnlace.llave, deEquipo: true };
    const guardada = c ? llaveDelEquipo(salaId, c, deps.local) : null;
    if (guardada) return { k: guardada, deEquipo: true };
    llave ??= llaveDelCelular(salaId, deps.local);
    return { k: llave, deEquipo: false };
  }

  /**
   * El equipo de una llave que no es la de este navegador pasó de `desde` a `hacia`. Con una cuenta de verdad, este navegador
   * se la guarda para ese equipo, así al recargar puede cambiar sus nombres. Sin cuenta todavía la lleva el enlace propio.
   */
  function seguirLlave(salaId: string, desde: string, hacia: string, k: string): void {
    if (delEnlace && delEnlace.cuenta === desde) delEnlace = { cuenta: hacia, llave: k };
    if (!esCuentaPendiente(hacia)) guardarLlaveDelEquipo(salaId, hacia, k, deps.local);
  }

  const ver = (v: Vista): void => {
    if (v === "cuenta" && vista !== "cuenta") vistaAntes = vista === "estado" ? "estado" : "datos";
    vista = v;
    q("eqp-cuenta").hidden = v !== "cuenta";
    q("eqp-datos").hidden = v !== "datos";
    q("eqp-estado").hidden = v !== "estado";
    if (v !== "estado") sacarElDeMano();
    pintar();
  };
  /** Donde va lo que se dice sin que nadie haya tocado nada: arriba, que es lo que se ve al entrar. */
  const arriba = q("eqp-msg").previousElementSibling;
  function mensaje(clave: string, mal = true): void {
    if (termino) clave = "";
    claveError = clave;
    const m = q("eqp-msg");
    soltarElCampo();
    if (m.closest("form")) arriba?.after(m);
    m.textContent = clave ? tx(clave) : "";
    m.classList.toggle("mal", mal && !!clave);
  }

  /** Lo que se dijo era de un campo: ya no lo es. */
  function soltarElCampo(): void {
    for (const c of raiz.querySelectorAll("#eqp-form [aria-invalid]")) for (const k of ["aria-invalid", "aria-describedby"]) c.removeAttribute(k);
  }

  /** Se está mandando: se dice arriba del botón, que quedó apagado. Primero va a su lugar y después cambia, para que el lector lo diga. */
  function mandando(): void {
    const m = q("eqp-msg");
    claveError = "eqpAnotando";
    m.classList.remove("mal");
    m.textContent = "";
    q("eqp-enviar").before(m);
    m.textContent = tx(claveError);
  }

  /** Lleva a la persona a la respuesta de lo que acaba de tocar: a la vista, y ahí sigue el lector de pantalla. */
  function llevarA(el: HTMLElement | null): void {
    if (!el) return;
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: "center" });
  }

  /** Lo que contesta la sala, o la red, cuando no anota: arriba del mismo botón. Al principio de la página no se ve, y parecía que no pasaba nada. */
  function contestar(clave: string = claveError): void {
    mensaje(clave);
    if (vista !== "datos") return;
    q("eqp-enviar").before(q("eqp-msg"));
    llevarA(q("eqp-msg"));
  }

  /**
   * Lo que falta o hay que cambiar está en un campo: el mensaje va arriba de ese campo y el cursor adentro. Al lado del botón se leía bien,
   * y el campo que había que llenar quedaba fuera de la pantalla.
   */
  function pedirEn(campo: HTMLInputElement, clave: string): void {
    mensaje(clave);
    campo.before(q("eqp-msg"));
    campo.setAttribute("aria-invalid", "true");
    campo.setAttribute("aria-describedby", "eqp-msg");
    campo.focus({ preventScroll: true });
    campo.scrollIntoView?.({ block: "center" });
  }

  /** El primer campo que cumple `como`, o el primero de todos. */
  function campoQue(como: (valor: string, i: number) => boolean): HTMLInputElement {
    const campos = [q<HTMLInputElement>("eqp-nombre"), ...Array.from({ length: MAX_INTEGRANTES }, (_, i) => q<HTMLInputElement>(`eqp-i${i}`))];
    return campos.find((c, i) => como(c.value.trim(), i)) ?? (campos[0] as HTMLInputElement);
  }

  /* ------------------------------------------------------------------- pintar */

  /** Los textos que dependen de qué punto del registro está la persona. */
  function pintar(): void {
    if (claveError) q("eqp-msg").textContent = tx(claveError);
    q("eqp-tu-cuenta").textContent = cuenta && !sinCuentaTodavia() ? tx("eqpTuCuenta").replace("{c}", cuentaCorta(cuenta)) : "";
    pintarSinCuenta();
    q<HTMLInputElement>("eqp-nombre").placeholder = "";
    for (let i = 0; i < MAX_INTEGRANTES; i++) q<HTMLInputElement>(`eqp-i${i}`).placeholder = tx(i < MIN_INTEGRANTES ? "eqpIntegrante" : "eqpIntegranteMas").replace("{n}", String(i + 1));
    q("eqp-google").hidden = !deps.hayGoogle;
    const avisoApp = q("eqp-en-app");
    avisoApp.hidden = !deps.enApp;
    if (deps.enApp) avisoApp.textContent = tx("eqpEnApp");
    abrirAfuera?.repintar();
    if (vista === "estado") pintarEstado();
    // El título acompaña el punto del equipo: anotado, aceptado o con cupón. Sin estado a la vista, el de siempre.
    const h1 = raiz.querySelector("h1");
    if (h1) h1.textContent = vista === "estado" ? q("eqp-estado-t").textContent : tx("eqpTitulo");
    // Si la sala no contestó, se puede probar de nuevo sin recargar la página.
    reintentar.textContent = tx("eqpReintentar");
    // Con un enlace incompleto o un registro terminado, probar de nuevo daría lo mismo: ahí lo que sigue es salir.
    reintentar.hidden = vista !== "error" || !deps.sala || !deps.activo || claveError === "eqpCerrada";
    ir.textContent = tx("confirmarIr");
    ir.hidden = !termino && (vista !== "error" || claveError === "eqpRed");
    reintentar.disabled = cargando;
    const volver = q("eqp-volver-cuenta");
    volver.hidden = vista !== "cuenta";
    volver.textContent = tx("eqpVolverAlEquipo");
  }

  /**
   * El formulario del equipo con o sin cuenta. Sin cuenta: la línea que dice para qué es, el botón que dice que entra con
   * Google (si se puede). Con cuenta, como siempre.
   */
  function pintarSinCuenta(): void {
    // Con una sala que acepta equipos sin cuenta, Anotar no entra con Google: anota. La cuenta se pone después.
    const conGoogle = !cuenta && deps.hayGoogle && !sinCuentaEnSala;
    const real = !!cuenta && !sinCuentaTodavia();
    const enviarB = q<HTMLButtonElement>("eqp-enviar");
    if (entrandoCon !== enviarB) {
      enviarB.textContent = tx(config?.modo === "sorteo" ? (conGoogle ? "eqpPedirConGoogle" : "eqpPedir") : conGoogle ? "eqpAnotarConGoogle" : "eqpAnotar");
    }
    q("eqp-tu-cuenta").hidden = !real;
    q("eqp-otra-cuenta").hidden = !real || !hayPorDonde();
    // Una línea, antes de Anotar: para qué hace falta la cuenta y cuándo se pone. En una sala que todavía pide la
    // cuenta, desde el navegador de una app el aviso de abrirlo en el navegador va acá, antes de escribir nada.
    const linea = cuenta ? "" : sinCuentaEnSala ? "eqpPorQueDespues" : conGoogle ? "eqpPorQue" : deps.enApp ? "eqpEnApp" : "";
    const porQue = q("eqp-por-que");
    porQue.hidden = !linea;
    porQue.textContent = linea ? tx(linea) : "";
  }

  function pintarEstado(): void {
    const t = q("eqp-estado-t");
    const b = q("eqp-estado-b");
    const hacer = q<HTMLButtonElement>("eqp-sorteo");
    const hacerB = q("eqp-sorteo-b");
    const comprobante = q<HTMLAnchorElement>("eqp-comprobante");
    hacer.hidden = hacerB.hidden = comprobante.hidden = true;
    pintarOtros();
    q("eqp-cambiar").hidden = q("eqp-otro").hidden = termino;
    if (pintarSinCuentaTodavia(t, b)) return;
    let punto: EstadoEquipo = estado ?? "aceptado";
    // El sorteo que este navegador recuerda se ve enseguida; el que cuenta para el cupón lo confirma quien organiza, leyendo la red.
    const propio = cuenta && config?.modo === "sorteo" ? sorteoPropioLocal(cuenta, deps.red, deps.local) : null;
    if (config?.modo === "sorteo" && punto === "aceptado" && propio) punto = "sorteo";
    if (punto === "cupon") {
      t.textContent = tx("eqpCuponT");
      b.textContent = tx("eqpCuponB");
    } else if (config?.modo !== "sorteo") {
      t.textContent = tx("eqpListo");
      b.textContent = tx("eqpListoB");
    } else if (punto === "solicitud") {
      t.textContent = tx("eqpSolicitud");
      b.textContent = tx("eqpSolicitudB");
    } else if (punto === "aceptado") {
      t.textContent = tx("eqpAceptadoT");
      b.textContent = tx("eqpAceptadoB");
      hacer.hidden = hacerB.hidden = termino;
      hacer.textContent = tx("eqpHacerSorteo");
      hacerB.textContent = tx("eqpHacerSorteoB");
    } else {
      t.textContent = tx("eqpSorteoT");
      b.textContent = tx("eqpSorteoB");
      comprobante.hidden = false;
      comprobante.textContent = tx(propio?.porVer ? "eqpVerShow" : "eqpVerComprobante");
      comprobante.href = propio?.proof ?? "/#mis-sorteos";
    }
    if (!termino || punto === "cupon") return;
    // Quedó anotado, y es lo último que hay para decirle: lo que le faltaba hacer ya no se puede.
    if (punto === "aceptado") t.textContent = tx("eqpListo");
    b.textContent = tx("eqpTermino");
  }

  /** La sala ya no existe: se dice que terminó y queda una sola salida. Los botones de antes llevaban a un error. */
  function terminar(): void {
    pararReloj?.();
    pararReloj = null;
    termino = true;
    paraPoner = false;
    sacarElDeMano();
    mensaje("", false);
    ver("estado");
    llevarA(raiz.querySelector("h1"));
  }

  /**
   * Un equipo anotado sin cuenta (issue 575): queda anotado, y lo que falta es la cuenta. Poner mi cuenta es la acción
   * principal; desde una app, el aviso de abrir esta página en el navegador del teléfono, que lleva al equipo con ella.
   * Devuelve si pintó algo, y apaga lo suyo si no es este caso.
   */
  function pintarSinCuentaTodavia(t: HTMLElement, b: HTMLElement): boolean {
    const poner = q<HTMLButtonElement>("eqp-poner");
    const ponerB = q("eqp-poner-b");
    const compartir = q<HTMLButtonElement>("eqp-compartir");
    const si = sinCuentaTodavia();
    poner.hidden = termino || !si || !(hayPorDonde() || cuentaDeSesion);
    ponerB.hidden = compartir.hidden = termino || !si;
    if (aMano && (!si || aMano.equipo !== cuenta)) sacarElDeMano();
    if (!si) return false;
    // Con sorteo propio quien organiza lo puede aceptar antes de que tenga cuenta: se dice, aunque para sortear falte la cuenta.
    t.textContent = tx(estado === "solicitud" ? "eqpSolicitud" : config?.modo === "sorteo" && estado === "aceptado" ? "eqpAceptadoSinCuentaT" : "eqpListo");
    // Sin Google la cuenta no se crea sola, y no se promete.
    b.textContent = tx(termino ? "eqpTermino" : hayPorDonde() ? "eqpFaltaCuentaB" : "eqpFaltaCuentaSinGoogleB");
    if (termino) return true;
    if (entrandoCon !== poner) poner.textContent = tx("eqpPonerCuenta");
    ponerB.hidden = !deps.enApp;
    ponerB.textContent = deps.enApp ? tx("eqpEnAppEquipo") : "";
    compartir.hidden = !deps.compartir;
    compartir.textContent = tx("eqpCompartirEquipo");
    return true;
  }

  /**
   * Los otros equipos que este celular anotó sin cuenta en la sala (issue 575): uno por botón, que lleva a la pantalla de
   * ese equipo, con su Poner mi cuenta. Así anotar otro equipo no deja al primero sin poder poner la suya.
   */
  function pintarOtros(): void {
    const caja = q("eqp-otros");
    const otros = deps.sala && !termino ? equiposSinCuentaLocal(deps.sala.id, deps.local).filter((e) => e.cuenta !== cuenta) : [];
    caja.hidden = otros.length === 0;
    const textos = otros.map((e) => tx("eqpVerOtro").replace("{nombre}", e.nombre));
    // Se rearma solo si cambió: la pantalla se repinta cada vez que pregunta, y un botón rearmado pierde el foco.
    const firma = JSON.stringify([tx("eqpOtrosSinCuenta"), ...otros.map((e) => e.cuenta), ...textos]);
    if (caja.dataset.firma === firma) return;
    caja.dataset.firma = firma;
    const linea = document.createElement("small");
    linea.textContent = tx("eqpOtrosSinCuenta");
    const botones = otros.map((e, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ghost eqp-btn";
      b.textContent = textos[i] ?? "";
      b.addEventListener("click", () => void verOtro(e));
      return b;
    });
    caja.replaceChildren(...(otros.length ? [linea, ...botones] : []));
  }

  /** Se sale de un equipo que ya tiene su cuenta para seguir con otra: esa queda por dejar. Un nombre provisorio no es de ninguna sesión. */
  function dejarLaCuenta(): void {
    if (cuenta && !esCuentaPendiente(cuenta)) porDejar = cuenta;
  }

  /** Lleva a la pantalla de otro equipo que este celular anotó sin cuenta: la dirección queda con su enlace propio. */
  async function verOtro(e: EquipoLocal): Promise<void> {
    const sala = deps.sala;
    if (!sala || entrandoCon || enviando) return;
    pararReloj?.();
    pararReloj = null;
    dejarLaCuenta();
    estado = null;
    cuentaAnterior = null;
    pendienteNueva = null;
    conservar = anotarAlVolver = paraPoner = escritoSinMandar = false;
    deps.fijarEnlace?.({ cuenta: e.cuenta, llave: llavePara(sala.id, e.cuenta).k });
    await conCuenta(e.cuenta);
  }

  /**
   * El equipo del nombre provisorio `provisoria` quedó con la cuenta `real`: este celular lo recuerda con ella y con los
   * nombres que tenga, y deja de contarlo entre los que esperan su cuenta.
   */
  function recordarCuentaPuesta(salaId: string, provisoria: string, real: string): void {
    const mio = leerEquipoLocal(salaId, deps.local);
    const deLista = equiposSinCuentaLocal(salaId, deps.local).find((e) => e.cuenta === provisoria);
    const suyo = mio && (mio.cuenta === provisoria || mio.cuenta === real) ? mio : deLista;
    const datos = equipo ?? (suyo ? { nombre: suyo.nombre, integrantes: suyo.integrantes } : { nombre: "", integrantes: [] });
    guardarEquipoLocal({ ...datos, cuenta: real, sala: salaId }, deps.local);
    olvidarSinCuentaLocal(salaId, provisoria, deps.local);
  }

  /**
   * La sala dice que el equipo de este nombre provisorio ya tiene su cuenta: la puso desde otro navegador, con su enlace
   * propio. Este celular la adopta en vez de tomarlo por quitado, y desde acá es un equipo con cuenta como cualquiera.
   */
  function adoptarCuenta(real: string | undefined): void {
    const sala = deps.sala;
    if (!sala || !real || !cuenta || !esCuentaPendiente(cuenta) || real === cuenta) return;
    const provisoria = cuenta;
    cuenta = real;
    cuentaDeSesion = null;
    if (cuentaAnterior === provisoria) cuentaAnterior = real;
    if (delEnlace && delEnlace.cuenta === provisoria) seguirLlave(sala.id, provisoria, real, delEnlace.llave);
    recordarCuentaPuesta(sala.id, provisoria, real);
    deps.fijarEnlace?.(null);
  }

  /* ------------------------------------------------------------------- pasos */

  /** Pregunta en qué punto está el equipo de esta cuenta. */
  async function preguntar(): Promise<void> {
    if (!deps.sala || !cuenta) return;
    const r = await deps.leerEstado(deps.sala.servicio, deps.sala.id, cuenta);
    if (r === "red") return;
    if (r === null) {
      // La sala no conoce a este equipo: no se anotó nunca, quien organiza lo quitó, o el registro entero ya terminó.
      if (vista === "estado") {
        const de = cuenta, p = await deps.leerPublico(deps.sala.servicio, deps.sala.id);
        // Mientras se preguntaba tocó otra cosa, o no se supo: a nadie se le dice que lo quitaron sin saberlo.
        if (vista !== "estado" || cuenta !== de || (!p.ok && p.motivo === "red")) return;
        if (!p.ok) return terminar();
        pararReloj?.();
        pararReloj = null;
        if (deps.sala && esCuentaPendiente(cuenta)) olvidarSinCuentaLocal(deps.sala.id, cuenta, deps.local);
        mensaje("eqpQuitado");
        ver("datos");
      }
      return;
    }
    adoptarCuenta(r.cuenta);
    estado = r.estado;
    if (vista === "estado") pintar();
    if (r.estado === "cupon") {
      pararReloj?.();
      pararReloj = null;
    }
  }

  function arrancarReloj(): void {
    pararReloj?.();
    pararReloj = deps.cada(() => {
      if (deps.visible()) void preguntar();
    }, PREGUNTAR_CADA_MS);
  }

  async function conCuenta(c: string): Promise<void> {
    cuenta = c;
    mensaje("", false);
    const sala = deps.sala;
    if (!sala) return;
    const mio = leerEquipoLocal(sala.id, deps.local);
    // Un equipo sin cuenta que no es el último que anotó este celular está entre los que esperan su cuenta.
    const suyo = mio && mio.cuenta === c ? mio : esCuentaPendiente(c) ? equiposSinCuentaLocal(sala.id, deps.local).find((e) => e.cuenta === c) : undefined;
    equipo = suyo ? { nombre: suyo.nombre, integrantes: suyo.integrantes } : null;
    // Lo escrito antes de salir a buscar la cuenta sigue en el formulario (las secciones solo se esconden).
    const queda = conservar;
    const anotar = anotarAlVolver;
    conservar = anotarAlVolver = false;
    const r = await deps.leerEstado(sala.servicio, sala.id, c);
    if (r === "red") {
      mensaje("eqpRed");
      return ver("datos");
    }
    if (r) {
      // Esa cuenta ya tiene su equipo en la sala: se muestra ese, y no se anota otro encima. Si la persona había escrito
      // otro, se le dice, y lo escrito queda para Cambiar los nombres. Si era un nombre provisorio que ya tiene su
      // cuenta, se sigue con la cuenta.
      adoptarCuenta(r.cuenta);
      estado = r.estado;
      escritoSinMandar = queda && hayOtroEscrito();
      ver("estado");
      if (escritoSinMandar) mensaje("eqpYaTieneEquipo", false);
      arrancarReloj();
      return;
    }
    if (!queda) rellenar();
    ver("datos");
    // Un equipo sin cuenta que la sala ya no tiene, ni con la cuenta que haya puesto: lo quitó quien organiza. Se dice, y
    // se puede anotar otra vez.
    if (esCuentaPendiente(c) && !anotar) {
      olvidarSinCuentaLocal(sala.id, c, deps.local);
      mensaje("eqpQuitado");
    }
    if (anotar) await enviar();
  }

  /** En el formulario hay un equipo escrito que no es el que este celular tiene guardado para esa cuenta. */
  function hayOtroEscrito(): boolean {
    const nombre = q<HTMLInputElement>("eqp-nombre").value.trim();
    return nombre !== "" && nombre !== (equipo?.nombre ?? "");
  }

  /**
   * Anotar sin cuenta todavía (issue 575): con Google, la entrada sale del mismo toque y al volver se anota. Desde el navegador
   * de una app, la pantalla de la cuenta, con el botón que abre esta página en el del teléfono.
   */
  async function pedirCuenta(): Promise<void> {
    if (entrandoCon) return;
    conservar = anotarAlVolver = true;
    if (deps.hayGoogle) return google(q<HTMLButtonElement>("eqp-enviar"));
    mensaje("", false);
    ver("cuenta");
  }

  function rellenar(): void {
    q<HTMLInputElement>("eqp-nombre").value = equipo?.nombre ?? "";
    for (let i = 0; i < MAX_INTEGRANTES; i++) q<HTMLInputElement>(`eqp-i${i}`).value = equipo?.integrantes[i] ?? "";
  }

  /** El campo de un integrante que ya está escrito más arriba. Se compara como lo hace `limpiarEquipo`, que se queda con el primero. */
  function elRepetido(): HTMLInputElement | undefined {
    const campos = Array.from({ length: MAX_INTEGRANTES }, (_, i) => q<HTMLInputElement>(`eqp-i${i}`)), dicen = campos.map((c) => limpiarNombre(c.value).toLocaleLowerCase());
    return campos.find((_, i) => dicen[i] !== "" && dicen.indexOf(dicen[i] as string) < i);
  }

  async function enviar(): Promise<void> {
    const sala = deps.sala;
    if (!sala || enviando) return;
    const hecho = limpiarEquipo({
      nombre: q<HTMLInputElement>("eqp-nombre").value,
      integrantes: Array.from({ length: MAX_INTEGRANTES }, (_, i) => q<HTMLInputElement>(`eqp-i${i}`).value),
    });
    const repetido = elRepetido();
    if (!hecho.ok) {
      if (hecho.motivo === "nombre") return pedirEn(q("eqp-nombre"), "eqpErrNombre");
      if (hecho.motivo === "largo") {
        const campo = campoQue((v, i) => Array.from(v).length > (i === 0 ? MAX_NOMBRE_EQUIPO : MAX_NOMBRE_INTEGRANTE));
        return pedirEn(campo, campo.id === "eqp-nombre" ? "eqpErrLargo" : "eqpErrLargoDeUno");
      }
      return repetido ? pedirEn(repetido, "eqpErrRepetido") : pedirEn(campoQue((v, i) => i > 0 && v === ""), "eqpErrPocos");
    }
    // También si quedan dos o más: el repetido no se anotaba, y nadie lo decía.
    if (repetido) return pedirEn(repetido, "eqpErrRepetido");
    // Un enlace no se muestra en la pantalla: se avisa acá y no después, cuando ya no se puede arreglar.
    const esEnlace = (s: string): boolean => revisarTexto(s).estado === "descartar";
    if ([hecho.equipo.nombre, ...hecho.equipo.integrantes].some(esEnlace)) return pedirEn(campoQue((v) => v !== "" && esEnlace(v)), "eqpErrEnlace");
    // Sin cuenta: una sala que acepta equipos sin cuenta los anota con un nombre provisorio (issue 575), y una de antes la pide.
    if (!cuenta && !sinCuentaEnSala) return pedirCuenta();
    // El nombre provisorio de un equipo nuevo es el que quedó en vuelo si el alta anterior no se supo si entró.
    const quien = cuenta ?? (pendienteNueva ??= equipoEnVuelo(sala.id, deps.local)?.cuenta ?? nuevaCuentaPendiente());
    // Un nombre provisorio solo se corrige a sí mismo: nunca reemplaza a una cuenta.
    const correccion = cuentaAnterior && !(esCuentaPendiente(quien) && cuentaAnterior !== quien) ? cuentaAnterior : undefined;
    enviando = true;
    q<HTMLButtonElement>("eqp-enviar").disabled = true;
    mandando();
    try {
      const { k, deEquipo } = llavePara(sala.id, correccion ?? quien);
      // Antes de mandar el alta de un equipo nuevo sin cuenta, este celular guarda su nombre provisorio: si la respuesta
      // se pierde y la página se recarga, el reintento lleva el mismo.
      if (quien === pendienteNueva) guardarEnVuelo({ ...hecho.equipo, cuenta: quien, sala: sala.id }, deps.local);
      const r = await deps.anotar(sala.servicio, sala.id, quien, await deps.cifrar(sala.clave, hecho.equipo), k, {}, correccion);
      if (!r.ok) {
        decirMotivo(r);
        // El registro cerró mientras se escribía: el formulario ya no sirve, y lo que sigue es salir o probar de nuevo con lo escrito.
        if (r.motivo === "cerrada" || r.motivo === "sin-registro") {
          conservar = true;
          ver("error");
          ir.focus({ preventScroll: true });
          // La página se acortó y quien tocó estaba abajo: sin esto el mensaje quedaba fuera de la pantalla.
          q("eqp-msg").scrollIntoView?.({ block: "center" });
        } else contestar();
        return;
      }
      mensaje("", false);
      // Con el nombre provisorio de un equipo que ya puso su cuenta, la sala contesta con esa cuenta: se sigue con ella.
      const final = r.cuenta ?? quien;
      cuenta = final;
      if (quien === pendienteNueva) {
        pendienteNueva = null;
        olvidarEnVuelo(sala.id, deps.local);
      }
      if (deEquipo) seguirLlave(sala.id, correccion ?? quien, final, k);
      equipo = hecho.equipo;
      estado = r.estado;
      cuentaAnterior = null;
      escritoSinMandar = false;
      guardarEquipoLocal({ ...hecho.equipo, cuenta: final, sala: sala.id }, deps.local);
      for (const x of [quien, correccion]) if (x && x !== final && esCuentaPendiente(x)) olvidarSinCuentaLocal(sala.id, x, deps.local);
      // Sin cuenta, la dirección de la página queda con el enlace propio del equipo: abrirla en otro navegador lo trae. Y
      // este celular lo recuerda entre los que esperan su cuenta, aunque después anote a otro.
      // El equipo de un enlace propio no entra en esa lista: su llave no es de este navegador, y la lleva su enlace.
      if (esCuentaPendiente(final)) {
        if (!deEquipo) recordarSinCuentaLocal({ ...hecho.equipo, cuenta: final, sala: sala.id }, deps.local);
        deps.fijarEnlace?.({ cuenta: final, llave: k });
      } else if (esCuentaPendiente(quien)) deps.fijarEnlace?.(null);
      ver("estado");
      // El título de arriba dice cómo quedó el equipo.
      llevarA(raiz.querySelector("h1"));
      arrancarReloj();
    } catch (e) {
      // El cifrado o el pedido fallaron de una forma que no es un motivo de la sala: lo escrito queda y se puede probar de nuevo.
      avisarError("eqpErrOtro", "anotarse", e, "#eqp-msg");
      contestar("eqpErrOtro");
    } finally {
      enviando = false;
      q<HTMLButtonElement>("eqp-enviar").disabled = false;
    }
  }

  /** Lo que contesta la sala cuando no anota, dicho en llano. */
  function decirMotivo(r: { motivo: MotivoDeAlta }): void {
    if (r.motivo === "cupo-conexion") avisarError("eqpErrCupoConexion", "anotarse", undefined, "#eqp-msg");
    if (r.motivo === "origen" || r.motivo === "forma") avisarError("eqpErrOtro", "anotarse", r, "#eqp-msg");
    if (r.motivo === "ajena") return mensaje("eqpErrAjena");
    if (r.motivo === "cupo-conexion") return mensaje("eqpErrCupoConexion");
    if (r.motivo === "cupon") return mensaje("eqpErrCupon");
    if (r.motivo === "quitado") return mensaje("eqpQuitado");
    if (r.motivo === "ocupada") return mensaje("eqpErrOcupada");
    return mensaje(r.motivo === "cerrada" ? "eqpCerrada" : r.motivo === "sin-registro" ? "eqpSinRegistro" : r.motivo === "llena" ? "eqpErrLlena" : r.motivo === "rapido" ? "eqpErrRapido" : r.motivo === "red" ? "eqpRed" : "eqpErrOtro");
  }

  /**
   * Poner mi cuenta (issue 575): la cuenta va con el nombre provisorio como corrección y sin los nombres, y la sala mueve
   * al mismo equipo a la cuenta, con su punto. Si quien organiza ya lo quitó, se dice y se puede anotar otra vez.
   */
  async function ponerCuenta(c: string): Promise<void> {
    const sala = deps.sala;
    const provisoria = cuenta;
    if (!sala || !provisoria || !esCuentaPendiente(provisoria) || enviando) return;
    enviando = true;
    const poner = q<HTMLButtonElement>("eqp-poner");
    poner.disabled = true;
    mensaje("", false);
    try {
      const { k, deEquipo } = llavePara(sala.id, provisoria);
      const r = await deps.anotar(sala.servicio, sala.id, c, "", k, {}, provisoria);
      if (!r.ok) {
        if (r.motivo === "cerrada") return terminar();
        decirMotivo(r);
        if (r.motivo === "ocupada") {
          // Esa cuenta ya tiene otro equipo de este celular: no se usa sola otra vez. La pantalla de la cuenta deja entrar
          // con Google con otra, y la que llegue es para este equipo.
          cuentaDeSesion = null;
          porDejar = c;
          paraPoner = true;
          ver("cuenta");
          return;
        }
        if (r.motivo === "quitado") {
          // Ya no está: lo escrito vuelve al formulario y se puede anotar otra vez, con la cuenta que se acaba de poner.
          pararReloj?.();
          pararReloj = null;
          olvidarSinCuentaLocal(sala.id, provisoria, deps.local);
          cuenta = c;
          estado = null;
          rellenar();
          deps.fijarEnlace?.(null);
          ver("datos");
        } else ver(vista === "cuenta" ? vistaAntes : vista);
        return;
      }
      cuenta = r.cuenta ?? c;
      estado = r.estado;
      cuentaDeSesion = null;
      if (deEquipo) seguirLlave(sala.id, provisoria, cuenta, k);
      // Este navegador recuerda al equipo con su cuenta aunque no tenga sus nombres (se abrió con el enlace propio): así
      // una recarga lo muestra, aunque su sesión ya no esté.
      recordarCuentaPuesta(sala.id, provisoria, cuenta);
      deps.fijarEnlace?.(null);
      ver("estado");
      arrancarReloj();
    } catch (e) {
      avisarError("eqpErrOtro", "anotarse", e, "#eqp-msg");
      mensaje("eqpErrOtro");
    } finally {
      enviando = false;
      poner.disabled = false;
      pintar();
    }
  }

  /** La cuenta que llegó: para ponérsela al equipo sin cuenta, o para anotar con ella. */
  async function recibirCuenta(c: string): Promise<void> {
    if (paraPoner) {
      paraPoner = false;
      return ponerCuenta(c);
    }
    return conCuenta(c);
  }

  /** Entra con Google desde `b`: el botón de la cuenta, Anotar cuando todavía no hay cuenta, o Poner mi cuenta. */
  async function google(b: HTMLButtonElement = q<HTMLButtonElement>("eqp-google")): Promise<void> {
    if (entrandoCon) return;
    entrandoCon = b;
    b.disabled = true;
    b.textContent = tx("eqpEntrando");
    mensaje("", false);
    let c: string | null = null;
    try {
      if (porDejar) {
        const alcanza = await deps.salirParaCambiar();
        porDejar = null;
        // Cerrar pudo tardar más de lo que vale el toque: la ventana saldría bloqueada. Se pide otro, que ya entra directo.
        if (!alcanza) throw new Error(OTRO_TOQUE);
      }
      c = await deps.entrarConGoogle();
    } catch (e) {
      // No entró: lo escrito queda en el formulario, y el próximo toque vuelve a abrir la entrada. En la pantalla de la cuenta,
      // el próximo toque es para lo mismo: no se olvida si la cuenta era para el equipo que no la tiene ni lo escrito.
      if (b.id !== "eqp-google") conservar = anotarAlVolver = paraPoner = false;
      const m = e instanceof Error ? e.message : "";
      // Un Salir de este navegador espera a otra pestaña que está sorteando o pagando (#655): Google no falló, hay que esperar.
      if (m === OTRO_TOQUE) mensaje("eqpOtroToque", false);
      else mensaje(m === "popup-blocked" ? "eqpErrVentana" : m === "popup-closed" ? "eqpErrCerroVentana" : m === "salir-pendiente" ? "eqpEsperaOtraPestana" : "eqpErrGoogle");
    }
    try {
      // Entró. El botón sigue apagado hasta que el equipo queda anotado: un segundo toque no manda otra alta. Lo que
      // falle de acá en adelante no es de Google, y no se dice como si lo fuera.
      if (c) await recibirCuenta(c);
    } catch (e) {
      avisarError("eqpErrOtro", "anotarse", e, "#eqp-msg");
      mensaje("eqpErrOtro");
    } finally {
      entrandoCon = null;
      b.disabled = false;
      if (b.id === "eqp-google") b.textContent = tx("eqpGoogle");
      else pintar();
    }
  }

  /* --------------------------------------------------------------- eventos */

  // Sin conexión con la sala, el error no es un callejón: se prueba de nuevo desde acá.
  const reintentar = document.createElement("button");
  reintentar.type = "button";
  reintentar.id = "eqp-reintentar";
  reintentar.className = "ghost eqp-btn";
  reintentar.hidden = true;
  reintentar.addEventListener("click", () => void cargar());
  /** Por dónde seguir cuando acá no hay nada que anotar. */
  const ir = document.createElement("a");
  ir.id = "eqp-ir";
  ir.className = "ghost eqp-btn";
  ir.href = "/";
  ir.hidden = true;
  raiz.querySelector(".eqp-tarjeta")?.append(reintentar, ir);
  // Desde el navegador de una app, Google no deja entrar: debajo del aviso, Abrir en el navegador en un toque.
  const abrirAfuera = deps.enApp ? montarAbrirEnEquipos(q("eqp-en-app"), deps.abrir) : null;

  q("eqp-google").addEventListener("click", () => void google());
  // Volver desde la pantalla de la cuenta: a donde se estaba, con lo escrito. Nada sale solo.
  q("eqp-volver-cuenta").addEventListener("click", () => {
    if (entrandoCon) return;
    conservar = anotarAlVolver = paraPoner = false;
    // Si se había salido con Usar otra cuenta, se vuelve con la de antes.
    if (!cuenta && cuentaAnterior) cuenta = cuentaAnterior;
    if (cuenta === porDejar) porDejar = null;
    mensaje("", false);
    // Sin cuenta no hay equipo anotado que mostrar (se salió con Anotar otro equipo): se vuelve al formulario.
    ver(vistaAntes === "estado" && !cuenta ? "datos" : vistaAntes);
  });
  // Poner mi cuenta, para un equipo anotado sin cuenta: la sesión abierta en este celular si la hay, si no Google, y si
  // Google no deja entrar desde esta app, abrir la página en el navegador del teléfono, que trae al equipo con ella.
  q("eqp-poner").addEventListener("click", () => {
    if (entrandoCon || enviando) return;
    if (cuentaDeSesion) return void ponerCuenta(cuentaDeSesion);
    paraPoner = true;
    if (deps.hayGoogle) return void google(q<HTMLButtonElement>("eqp-poner"));
    mensaje("", false);
    ver("cuenta");
    raiz.querySelector<HTMLElement>("#eqp-abrir-afuera")?.focus();
  });
  q("eqp-compartir").addEventListener("click", async () => {
    if (!cuenta || !esCuentaPendiente(cuenta) || !deps.sala || !deps.compartir) return;
    const equipo = cuenta;
    const salida = await deps.compartir({ cuenta, llave: llavePara(deps.sala.id, cuenta).k });
    if (cuenta !== equipo || vista !== "estado" || termino) return;
    sacarElDeMano();
    if (salida === "copy") mensaje("eqpEnlaceCopiado", false);
    else if (salida && typeof salida === "object") {
      mensaje("", false);
      aMano = { equipo, campo: dejarElegido(salida.aMano, tx("eqpCompartirEquipo"), q("eqp-compartir")) };
    }
  });
  q("eqp-form").addEventListener("submit", (e) => {
    e.preventDefault();
    void enviar();
  });
  q("eqp-otra-cuenta").addEventListener("click", () => {
    // Con el cupón ya entregado la cuenta no se cambia: lo dice la página y lo resuelve quien organiza (issue #119).
    if (estado === "cupon") return mensaje("eqpErrCupon");
    // Si el equipo ya está anotado con esta cuenta, lo que sigue es una corrección: la página se acuerda de a quién.
    if (estado && cuenta) cuentaAnterior = cuenta;
    pararReloj?.();
    // Lo escrito queda en el formulario al volver con la otra cuenta.
    conservar = true;
    dejarLaCuenta();
    cuenta = null;
    estado = null;
    mensaje("", false);
    ver("cuenta");
  });
  q("eqp-cambiar").addEventListener("click", () => {
    pararReloj?.();
    // Lo que este celular ya guardó manda: si la página se recargó, en memoria no hay nada pero sigue guardado.
    if (!equipo && cuenta && deps.sala) {
      const mio = leerEquipoLocal(deps.sala.id, deps.local);
      if (mio && mio.cuenta === cuenta) equipo = { nombre: mio.nombre, integrantes: mio.integrantes };
    }
    // Salir de la pantalla del equipo anotado para reescribirlo es corregir: si la cuenta cambia, la fila se mueve.
    if (cuenta) cuentaAnterior = cuenta;
    // Lo que se escribió y no se mandó (la cuenta ya tenía otro equipo) queda: es lo que se quiere poner.
    if (!escritoSinMandar) rellenar();
    escritoSinMandar = false;
    mensaje("", false);
    ver("datos");
  });
  // Anotar otro equipo desde este celular: acción aparte y explícita, fuera del camino de la corrección (issue #119).
  q("eqp-otro").addEventListener("click", () => {
    pararReloj?.();
    dejarLaCuenta();
    cuenta = null;
    estado = null;
    equipo = null;
    cuentaAnterior = null;
    cuentaDeSesion = null;
    conservar = anotarAlVolver = paraPoner = escritoSinMandar = false;
    mensaje("", false);
    // En una sala que acepta equipos sin cuenta, el siguiente equipo empieza por sus nombres, como el primero.
    if (sinCuentaEnSala) {
      pendienteNueva = null;
      rellenar();
      deps.fijarEnlace?.(null);
      return ver("datos");
    }
    ver("cuenta");
  });
  q("eqp-sorteo").addEventListener("click", () => {
    // Guarda la lista y el premio sugeridos en esta pestaña y abre la herramienta, que repone el borrador.
    prepararPrimerSorteo(equipo ?? { nombre: "", integrantes: [] }, tx("eqpPremio"), deps.sesion);
    deps.irAlSorteo();
  });

  /* ---------------------------------------------------------------- arranque */

  /**
   * La sesión abierta en este celular, retomada sin detener la pantalla de un equipo sin cuenta: cuando llega, Poner mi
   * cuenta la usa sin abrir nada.
   */
  function sesionParaPoner(miCarga: number): void {
    cuentaDeSesion = null;
    void deps
      .cuentaRecordada()
      .catch(() => null)
      .then((s) => {
        if (miCarga === cargaActual && s && esCuenta(s) && sinCuentaTodavia()) {
          cuentaDeSesion = s;
          pintar();
        }
      });
  }

  /**
   * La sesión llegó después de mostrar el formulario. Si la persona todavía no tocó nada que la lleve a otra parte, se
   * sigue con esa cuenta, con lo que haya escrito. Si hay un equipo en vuelo sin cuenta, ese equipo sigue sin cuenta (así
   * el reintento no lo anota dos veces) y Poner mi cuenta la usa después.
   */
  function sesionTardia(s: string | null, miCarga: number): void {
    if (miCarga !== cargaActual || !s || !esCuenta(s)) return;
    if (pendienteNueva) {
      cuentaDeSesion = s;
      return;
    }
    if (vista !== "datos" || cuenta || enviando || entrandoCon) return;
    conservar = true;
    void conCuenta(s);
  }

  /**
   * Un equipo sin cuenta que se mandó a anotar y no se supo si entró (la página se recargó antes de la respuesta). Si la sala
   * lo tiene, es el equipo de este celular y se muestra. Si no, lo escrito vuelve al formulario y el reintento lleva el mismo
   * nombre provisorio. Devuelve si mostró al equipo.
   */
  async function retomarEnVuelo(e: EquipoLocal, miCarga: number): Promise<boolean> {
    const sala = deps.sala;
    if (!sala) return false;
    const r = await deps.leerEstado(sala.servicio, sala.id, e.cuenta);
    if (miCarga !== cargaActual) return true;
    if (r && r !== "red") {
      olvidarEnVuelo(sala.id, deps.local);
      guardarEquipoLocal(e, deps.local);
      recordarSinCuentaLocal(e, deps.local);
      deps.fijarEnlace?.({ cuenta: e.cuenta, llave: llavePara(sala.id, e.cuenta).k });
      sesionParaPoner(miCarga);
      await conCuenta(e.cuenta);
      return true;
    }
    pendienteNueva = e.cuenta;
    equipo = { nombre: e.nombre, integrantes: e.integrantes };
    rellenar();
    equipo = null;
    return false;
  }

  /** Lee la sala y lleva a la cuenta o al equipo. Se llama al abrir y al tocar «Probar de nuevo». */
  async function cargar(): Promise<void> {
    if (cargando) return;
    cargando = true;
    const miCarga = ++cargaActual;
    reintentar.disabled = true;
    try {
      if (!deps.sala) {
        mensaje("eqpIncompleto");
        return ver("error");
      }
      if (!deps.activo) {
        mensaje("eqpSinRegistro");
        return ver("error");
      }
      mensaje("eqpCargando", false);
      const p = await deps.leerPublico(deps.sala.servicio, deps.sala.id);
      // Entró una lectura más nueva mientras esta esperaba: la vieja no pisa lo que se ve.
      if (miCarga !== cargaActual) return;
      if (!p.ok) {
        mensaje(p.motivo === "cerrada" ? "eqpCerrada" : "eqpRed");
        return ver("error");
      }
      if (!p.config) {
        mensaje("eqpSinRegistro");
        return ver("error");
      }
      config = p.config;
      sinCuentaEnSala = p.sinCuenta === true;
      const sala = deps.sala;
      const guardada = leerEquipoLocal(sala.id, deps.local)?.cuenta ?? null;
      // Un equipo anotado sin cuenta, el de este celular o el del enlace propio, se muestra primero aunque haya una sesión
      // abierta: es el equipo de quien abrió la página, y Poner mi cuenta usa esa sesión sin abrir nada. Su llave queda solo
      // en memoria y solo para ese equipo.
      const propio = deps.enlacePropio ?? null;
      delEnlace = propio;
      const provisoria = propio?.cuenta ?? (guardada && esCuentaPendiente(guardada) ? guardada : null);
      if (provisoria) {
        sesionParaPoner(miCarga);
        return await conCuenta(provisoria);
      }
      // En una sala que acepta equipos sin cuenta, anotarse no espera a la sesión (retomarla puede tardar varios
      // segundos): el equipo se ve enseguida y la sesión se retoma mientras tanto.
      if (sinCuentaEnSala && !(guardada && esCuenta(guardada))) {
        const enVuelo = equipoEnVuelo(sala.id, deps.local);
        if (enVuelo && (await retomarEnVuelo(enVuelo, miCarga))) return;
        if (miCarga !== cargaActual) return;
        mensaje("", false);
        ver("datos");
        void deps
          .cuentaRecordada()
          .catch(() => null)
          .then((s) => sesionTardia(s, miCarga));
        return;
      }
      // Retomar la cuenta de Google puede tardar hasta 8 segundos con la red lenta: mientras, se dice qué pasa. Sin nada
      // guardado no hay nada que retomar, la búsqueda termina enseguida y el aviso era un parpadeo de más.
      mensaje(deps.hayCuentaGuardada?.() ? "eqpRetomando" : "", false);
      const sesion = await deps.cuentaRecordada().catch(() => null);
      if (miCarga !== cargaActual) return;
      mensaje("", false);
      const conocida = sesion ?? guardada;
      if (conocida && esCuenta(conocida)) return await conCuenta(conocida);
      // Sin sesión en este celular, lo primero es el equipo: la cuenta se pide al tocar Anotar (issue 575).
      ver("datos");
    } finally {
      if (miCarga === cargaActual) {
        cargando = false;
        reintentar.disabled = false;
      }
    }
  }

  void cargar();

  return {
    detener: () => pararReloj?.(),
    pintar,
    alVolver: () => void preguntar(),
  };
}
