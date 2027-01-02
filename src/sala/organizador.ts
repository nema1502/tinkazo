import "./organizador.css";
import { conEspera, PLAZO_DE_LA_PANTALLA_MS } from "../con-espera";
import { esc } from "../dom";
import { nombresCortosDe } from "../games/formas-de-nombre";
import { onLangChange, t } from "../i18n";
import { canonicalList, listHash } from "../protocol/canonical";
import { pintarQr, precargarQr } from "../ui/qr";
import { seAgranda } from "../ui/qr-tocar";
import { descifrarNombre } from "./cifra";
import { comprobarNombre } from "./filtro";
import { HOLGURA_DE_LA_PANTALLA } from "./nombre-de-sala";
import {
  type Dependencias,
  type EstadoDeConexion,
  type Sala,
  cerrarListaEnSala,
  cerrarSala,
  compartirRonda,
  crearSala,
  escucharSala,
  quitarNombreEnSala,
  reabrirListaEnSala,
} from "./cliente";
import { destinoDelFoco } from "./organizador-boton";
import { enlaceDeParticipante, ganadoresDe } from "./participante";
import type { RondaDeSala } from "../../workers/sala/src/logica";
import { avisarError } from "../errores/aviso";
import { mantenerDespierta, soltarDespierta } from "../ui/despierta";
import { preguntarAntesDeSalir } from "../ui/stand-sala-salida";

/** Lo que mantiene la pantalla encendida mientras se muestra el QR de la sala. */
const MOTIVO = "sala-interactiva";

/**
 * El panel del organizador de los juegos interactivos: la misma sala del stand
 * (`workers/sala`, nombres cifrados con la clave del QR) usada para el flujo
 * completo. Quien organiza abre la sala, muestra el QR del participante (el
 * enlace de esta misma página, con el id y la clave en el fragmento), ve la
 * lista en vivo y sortea: la lista se cierra sola (o antes, con su botón) y se
 * comparte la ronda que decide (el número y la huella de la lista) para que cada
 * celular calcule y vea su resultado personal (`sala/participante.ts`). Otra ronda
 * vuelve a abrir la lista, con el mismo QR y la misma gente.
 *
 * Es una ronda de ejemplo, como el modo stand: el número no es público y no
 * queda comprobante — el panel lo dice cuando anuncia. La lista que se sella
 * es exactamente la de la sala (los nombres en el orden en que entraron): por
 * eso no se puede quitar nadie después de sellar, y los celulares que la
 * reconstruyen llegan a la misma huella o no afirman nada.
 *
 * La lista que ve el organizador corre por el mismo filtro de nombres del
 * stand (`sala/filtro.ts`): lo descartado se quita de la sala solo, y lo que
 * coincide con una palabra fea espera en «Para revisar». Todo entra por
 * `DepsDePanel`, para probarlo con una sala de mentira.
 */

export interface DepsDePanel {
  /** El idioma de ahora: las claves del diccionario, ya resueltas. */
  tx: (clave: string) => string;
  /** El QR para el enlace del participante. */
  qr: (img: HTMLImageElement, enlace: string, lado: number) => Promise<boolean>;
  /** El enlace que va en el QR (por defecto, esta página con el fragmento `#participante=…`). */
  enlaceDeParticipante?: (d: { id: string; clave: string }) => string;
  /** El servicio de la sala (por defecto, el de siempre: `sala/cliente.ts`). */
  servicio?: string;
  /** Las dependencias de la sala: en las pruebas, la sala de mentira. */
  dep?: Dependencias;
}

export interface PanelInteractivo {
  raiz: HTMLElement;
  abierta: () => boolean;
  abrir: (desde?: HTMLElement | null) => void;
  cerrar: () => void;
  /** Vuelve a pintar con lo último (un nombre, la ronda compartida, otro idioma). */
  pintar: () => void;
}

interface Entrada {
  nombre: string;
  estado: "ok" | "revisar";
  /** Igual a un nombre que ya estaba: espera en «Para revisar». */
  repetido?: boolean;
}

/** Lo que la sala no contesta a tiempo vale lo mismo que sin señal: ningún botón se queda esperando para siempre. */
const aTiempo = <T>(pedir: () => Promise<T>): Promise<T | false> => conEspera<T | false>(PLAZO_DE_LA_PANTALLA_MS, pedir).catch(() => false as const);

/** Otra ronda queda en el lugar de Sortear. Quien sigue tocando mientras sortea la tocaba apenas salía el resultado, y lo borraba. */
export const PAUSA_TRAS_EL_RESULTADO_MS = 2_500;
/** Cuántos de los que entraron se leen al lado del botón, el último primero. */
const ULTIMOS = 6;

export function crearPanelInteractivo(deps: DepsDePanel): PanelInteractivo {
  const tx = deps.tx;
  const armarEnlace = deps.enlaceDeParticipante ?? ((d: { id: string; clave: string }) => enlaceDeParticipante(d));

  const raiz = document.createElement("div");
  raiz.className = "ji-capa";
  raiz.setAttribute("role", "dialog");
  raiz.setAttribute("aria-modal", "true");
  raiz.setAttribute("aria-label", tx("jiT"));
  raiz.hidden = true;
  raiz.innerHTML =
    `<div class="ji-caja">` +
    `<div class="ji-arriba"><h2 class="ji-t">${esc(tx("jiT"))}</h2>` +
    `<button class="ghost mini ji-panel-cerrar" type="button" aria-label="${esc(tx("salaCerrar"))}">✕</button></div>` +
    `<p class="note ji-b">${esc(tx("jiB"))}</p>` +
    `<div class="ji-inicio"><button class="primary ji-abrir" type="button">${esc(tx("jiAbrir"))}</button>` +
    `<p class="ji-error" hidden></p></div>` +
    `<div class="ji-viva" hidden>` +
    `<div class="ji-qr-fila"><div class="ji-qr"><img alt="" /><p class="ji-qr-sub">${esc(tx("jiQrSub"))}</p></div>` +
    `<div class="ji-lado"><p class="ji-estado" data-estado="conectando"></p>` +
    `<p class="ji-cuenta"><span></span><span class="ji-falta-una" role="status"></span></p>` +
    `<ol class="ji-nombres"></ol>` +
    `<div class="ji-revisar" hidden><h4>${esc(tx("standSalaRevisarT"))}</h4>` +
    `<p class="note">${esc(tx("standSalaRevisarB"))}</p><ol class="ji-revisar-lista"></ol></div>` +
    `<p class="ji-cerrada" hidden>${esc(tx("jiListaCerrada"))}</p>` +
    `<div class="ji-resultado" role="group" tabindex="-1" hidden><p class="ji-res-t"></p><ul class="ji-res-nombres"></ul>` +
    `<p class="note ji-ejemplo">${esc(tx("jiRondaEjemplo"))}</p></div>` +
    `</div></div></div>` +
    // Lo que se toca, con lo que dice de eso, va aparte del QR y de la lista, que son lo que se desplaza.
    // Los últimos que entraron van también acá: en el celular el pie tapa la lista. Para el lector de pantalla ya está la lista.
    `<div class="ji-fijo" hidden><p class="ji-error" hidden></p><p class="ji-ultimos" aria-hidden="true" hidden></p>` +
    `<div class="ji-acciones"><button class="ghost ji-cerrar-lista" type="button">${esc(tx("jiCerrarLista"))}</button>` +
    `<button class="primary ji-sellar" type="button" aria-describedby="ji-falta">${esc(tx("jiSellar"))}</button></div>` +
    `<p class="note ji-falta" id="ji-falta" role="status" tabindex="-1" hidden></p></div>` +
    `<div class="ji-pie"><button class="ghost ji-cerrar-sala" type="button">${esc(tx("standSalaCerrar"))}</button></div>` +
    `</div>`;

  const q = <T extends HTMLElement>(sel: string): T => raiz.querySelector<T>(sel) as T;

  let sala: Sala | null = null;
  let escucha: ReturnType<typeof escucharSala> | null = null;
  /** Los nombres que llegaron y todavía se están leyendo. */
  const leyendo = new Set<Promise<void>>();
  const entradas = new Map<number, Entrada>();
  /** Los que quien atiende dejó pasar con «Mostrar». */
  const dejados = new Set<number>();
  const ilegibles = new Set<number>();
  let estadoRed: EstadoDeConexion = "conectando";
  let abierta = false;
  let volverA: HTMLElement | null = null;
  let cerrada = false;
  /** Con la lista ya cerrada, se leyó de la sala a todos los que entraron. Sin eso no se sortea: faltaría gente que en su celular está adentro. */
  let leida = false;
  /** Al tocar Sortear apareció un nombre para revisar que no estaba a la vista, y por eso no se sorteó. */
  let entroOtro = false;
  /** La lista la cerró Sortear, y al final no se sorteó: quien organiza no pidió cerrarla, así que la puede abrir. */
  let cerroAlSortear = false;
  let compartida: RondaDeSala | null = null;
  /** Quién salió y entre cuántos, como quedó al compartir la ronda: quien llega después es de la que sigue. */
  let resultado: string[] | null = null, cuantos = 0;
  /** La última ronda que se mandó. Si no se supo si llegó y la lista es la misma, se manda esa: nunca sale otro resultado por reintentar. */
  let mandada: RondaDeSala | null = null;
  /** La lista con la que salió esa ronda: quién ganó se lee de ahí, aunque después cambie la que se ve. */
  let conEsta: string[] = [];
  let sellando = false;
  /** Los nombres que se están sacando de la sala. Si uno no se puede sacar, vuelve: antes de sortear se espera a saberlo. */
  const quitando = new Set<Promise<boolean>>();
  /** Se está abriendo la lista otra vez. No es un sorteo: el botón se apaga y dice lo mismo que decía. */
  let reabriendo = false;
  /** Una sala de antes, que no sabe volver a abrir la lista: no se ofrece de nuevo. */
  let noReabre = false;
  /** Se pidió abrir la lista y no se supo si se abrió: puede estar entrando gente, así que antes de sortear se cierra otra vez. */
  let quizasAbierta = false;
  /** Cuántas veces se pidió abrir la lista, o cerrarla sin saber si estaba abierta: lo que se leyó antes de la última no vale para sortear. */
  let aperturas = 0;
  /** El resultado acaba de salir: Otra ronda todavía no se puede tocar. */
  let recienSalio: ReturnType<typeof setTimeout> | undefined;
  let mensajeError = "";
  let siguienteRonda = 1;
  let qrDe = "";
  /** La sala contestó 404 al cierre o a la ronda: ese paso no existe acá, así que no se sigue probando. */
  let sinJuego = false;
  /** Quien organiza está cerrando el QR: el aviso de la sala puede llegar antes que su respuesta, y no es que haya vencido. */
  let cerrandoLaSala = false;

  const claveDe = (nombre: string): string => nombre.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase();

  /** Los nombres que van a la lista sellada: los ok, en el orden en que entraron. */
  function nombresEnLista(): string[] {
    return [...entradas.entries()].filter(([, e]) => e.estado === "ok").sort((a, b) => a[0] - b[0]).map(([, e]) => e.nombre);
  }

  /** Lo que espera que alguien lo mire, en el orden en que llegó. */
  const porRevisar = (): [number, Entrada][] => [...entradas.entries()].filter(([, e]) => e.estado === "revisar").sort((a, b) => a[0] - b[0]);

  async function llego(n: number, dato: string): Promise<void> {
    const s = sala;
    // Vale también con el resultado a la vista: la sala pudo abrirse otra vez antes de que esta pantalla lo sepa, y cada número se avisa una sola vez.
    if (!s || entradas.has(n)) return;
    const claro = await descifrarNombre(s.clave, dato);
    if (sala !== s) return;
    if (claro === null) {
      // De otra clave, o roto: no se muestra, y tampoco queda ocupando un lugar de los 400 de la sala.
      ilegibles.add(n);
      void quitarNombreEnSala(s, n, deps.dep);
      pintar();
      return;
    }
    const v = comprobarNombre(claro, HOLGURA_DE_LA_PANTALLA);
    if (v.estado === "descartar") {
      void quitarNombreEnSala(s, n, deps.dep);
      return;
    }
    const repetido = !dejados.has(n) && [...entradas.values()].some((x) => claveDe(x.nombre) === claveDe(v.nombre));
    entradas.set(n, { nombre: v.nombre, estado: (v.estado === "revisar" || repetido) && !dejados.has(n) ? "revisar" : "ok", repetido });
    pintar();
  }

  function alQuitado(n: number): void {
    entradas.delete(n);
    dejados.delete(n);
    ilegibles.delete(n);
    pintar();
  }

  async function quitar(n: number): Promise<void> {
    const s = sala;
    const e = entradas.get(n);
    // Mientras sortea la lista no cambia: los celulares ya la tienen, y con otra nadie sabría quién salió.
    if (!s || !e || sellando) return;
    alQuitado(n);
    // Con la lista cerrada y menos de dos personas no se puede sortear: se abre otra vez para que entre alguien.
    if (cerrada && !compartida && !sellando && !noReabre && paraSortear().length < 2) void otra();
    const pedido = aTiempo(() => quitarNombreEnSala(s, n, deps.dep));
    quitando.add(pedido);
    const bien = await pedido;
    quitando.delete(pedido);
    if (!bien && sala === s) {
      // No se pudo sacar del objeto: vuelve a la lista y se avisa, para no perder el nombre en silencio.
      entradas.set(n, e);
      mensajeError = tx("standSalaErrQuitar");
      avisarError("standSalaErrQuitar", "sala", undefined, ".ji-error:not([hidden])");
      pintar();
    }
  }

  function mostrar(n: number): void {
    const e = entradas.get(n);
    if (!e || e.estado === "ok" || sellando) return;
    e.estado = "ok";
    dejados.add(n);
    pintar();
  }

  function empezarAEscuchar(s: Sala): void {
    escucha?.parar();
    estadoRed = "conectando";
    escucha = escucharSala(
      s,
      {
        alNombre: (n, d) => {
          const p: Promise<void> = llego(n, d).finally(() => leyendo.delete(p));
          leyendo.add(p);
        },
        alQuitado: alQuitado,
        alEstado: (e) => {
          estadoRed = e;
          pintar();
        },
        alCerrada: () => {
          // Venció (10 h) o la cerró otra pestaña: no hay más que escuchar.
          mensajeError = cerrandoLaSala ? "" : tx("standSalaVencida");
          olvidar();
          pintar();
        },
        alRonda: (r) => {
          // Al reconectar, la sala repite la última: si ya está a la vista o ya se pidió otra, no cambia nada.
          if (r.r >= siguienteRonda) anunciar(r);
        },
        alCierreLista: () => {
          cerrada = true;
          quizasAbierta = false;
          pintar();
        },
      },
      deps.dep,
    );
  }

  /** El resultado, con la lista con que se mandó esa ronda. Una que mandó otra pantalla sale con la de este momento. */
  function anunciar(r: RondaDeSala): void {
    siguienteRonda = r.r + 1;
    compartida = r;
    const lista = mandada?.listHash === r.listHash ? conEsta : paraSortear();
    resultado = ganadoresDe(lista, r);
    cuantos = lista.length;
    clearTimeout(recienSalio);
    recienSalio = setTimeout(() => {
      recienSalio = undefined;
      pintar();
    }, PAUSA_TRAS_EL_RESULTADO_MS);
    pintar();
    // El botón estuvo apagado mientras sorteaba y el foco se perdió: va a quién salió, que así se ve y se oye.
    if (abierta) q<HTMLElement>(".ji-resultado").focus();
  }

  function olvidar(): void {
    escucha?.parar();
    escucha = null;
    clearTimeout(recienSalio);
    recienSalio = undefined;
    sala = null;
    entradas.clear();
    dejados.clear();
    ilegibles.clear();
    cerrada = leida = entroOtro = cerroAlSortear = false;
    compartida = resultado = mandada = null;
    sellando = reabriendo = noReabre = quizasAbierta = false;
    siguienteRonda = 1;
    qrDe = "";
    sinJuego = false;
    soltarDespierta(MOTIVO);
  }

  /** El servicio no tiene este paso (o la sala ya no está): se dice una vez y los botones del juego quedan quietos. */
  function noDisponible(): void {
    sinJuego = true;
    mensajeError = tx("jiErrNoDisponible");
    pintar();
  }

  async function abrirSala(): Promise<void> {
    const boton = q<HTMLButtonElement>(".ji-abrir");
    boton.disabled = true;
    mensajeError = tx("standSalaCreando");
    pintar();
    void precargarQr();
    try {
      sala = await crearSala(deps.dep, deps.servicio);
      // Quien cerró el panel mientras la sala se creaba ya no mira el QR: ahí no se pide nada.
      if (abierta) mantenerDespierta(MOTIVO);
      mensajeError = "";
      empezarAEscuchar(sala);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : "otro";
      const clave = motivo === "red" ? "standSalaErrRed" : motivo === "cupo-ip" ? "standSalaErrCupoIp" : motivo === "cupo-dia" ? "standSalaErrCupoDia" : "standSalaErrOtro";
      mensajeError = tx(clave);
      avisarError(clave, "sala", e, ".ji-error:not([hidden])");
    }
    boton.disabled = false;
    pintar();
  }

  /** Cierra la lista en la sala. Si no se pudo, lo dice. */
  async function cerrarEnLaSala(): Promise<void> {
    const s = sala;
    if (!s || (cerrada && !quizasAbierta) || sinJuego) return;
    if (quizasAbierta) aperturas++;
    const boton = q<HTMLButtonElement>(".ji-cerrar-lista");
    boton.disabled = true;
    const bien = await aTiempo(() => cerrarListaEnSala(s, deps.dep));
    boton.disabled = false;
    if (bien === "no-existe") return noDisponible();
    // Pudo cerrarse y perderse solo la respuesta: si la sala ya avisó que cerró, se sigue.
    if (!bien && (!cerrada || quizasAbierta)) {
      const clave = sellando ? "jiErrRonda" : "standSalaErrCerrar";
      mensajeError = tx(clave);
      avisarError(clave, "sala", undefined, ".ji-error:not([hidden])");
      pintar();
      return;
    }
    cerrada = true;
    quizasAbierta = false;
    pintar();
  }

  /** Quien entró justo antes del cierre ya está en su celular: tiene que estar también acá, o las listas no serían la misma. */
  async function leerLoUltimo(): Promise<void> {
    const de = escucha, esta = aperturas;
    if (!de || leida) return;
    const bien = await aTiempo(() => de.consultar());
    while (leyendo.size > 0) await Promise.allSettled([...leyendo]);
    // Mientras se leía pudo cerrarse la sala, o abrirse otra vez la lista.
    if (escucha === de && cerrada && !quizasAbierta && esta === aperturas) leida = bien;
  }

  async function cerrarLaLista(): Promise<void> {
    cerroAlSortear = false;
    await cerrarEnLaSala();
    if (!cerrada) return;
    await leerLoUltimo();
    pintar();
  }

  /** La lista quedó cerrada con menos de dos personas y no se pudo abrir: el botón la abre, que es lo único que falta. */
  const hayQueAbrir = (): boolean => cerrada && !compartida && !sellando && !reabriendo && !noReabre && paraSortear().length < 2;

  /** La gente que entra al sorteo ahora: los nombres de la lista, sin repetidos. */
  const paraSortear = (): string[] => canonicalList(nombresEnLista().join("\n"));

  /** El botón de cerrar la lista la abre: la cerró Sortear y no salió nadie. Con menos de dos personas eso ya lo hace el otro botón. */
  const seReabre = (): boolean => cerroAlSortear && cerrada && !compartida && !sellando && !reabriendo && !noReabre && !sinJuego && !hayQueAbrir();

  /** Otra ronda con el mismo QR: la lista se vuelve a abrir. Con una sala de antes, que no sabe abrirla, se juega con la misma gente. */
  async function otra(): Promise<void> {
    const s = sala;
    if (!s || sellando || reabriendo || sinJuego || recienSalio !== undefined) return;
    const conResultado = compartida !== null;
    reabriendo = true;
    aperturas++;
    pintar();
    const bien = await aTiempo(() => reabrirListaEnSala(s, deps.dep));
    if (sala !== s) return;
    reabriendo = false;
    mensajeError = bien ? "" : tx("jiErrAbrir");
    quizasAbierta = !bien;
    if (quizasAbierta) leida = false;
    if (bien) {
      compartida = resultado = mandada = null;
      leida = entroOtro = cerroAlSortear = false;
      cerrada = noReabre = bien === "no-existe";
    }
    pintar();
    if (bien && conResultado) mostrarElQr();
  }

  /** El resultado había bajado el panel, y el código quedaba cortado justo cuando tiene que sumarse gente nueva. */
  function mostrarElQr(): void {
    q<HTMLElement>(".ji-caja").scrollTop = 0;
    q<HTMLElement>(".ji-qr img").scrollIntoView?.({ block: "nearest" });
  }

  /** La semilla de la ronda de ejemplo: 32 bytes del navegador, sin red y sin `Math.random`. */
  function semillaNueva(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function sellar(): Promise<void> {
    const s = sala;
    if (!s || compartida || sellando || reabriendo || sinJuego || paraSortear().length < 2) return;
    // Lo que espera revisión y ya estaba a la vista, con su aviso al lado del botón: de eso ya se decidió.
    const vistos = new Set(porRevisar().map(([n]) => n));
    if (!cerrada) cerroAlSortear = true;
    sellando = true;
    entroOtro = false;
    mensajeError = "";
    pintar();
    await cerrarEnLaSala();
    if (sala !== s) return;
    if (!cerrada || quizasAbierta) {
      sellando = false;
      return pintar();
    }
    await leerLoUltimo();
    if (sala !== s) return;
    if (!leida) {
      // Puede faltar alguien que en su celular ya está adentro: no se sortea, y el próximo toque vuelve a leer.
      sellando = false;
      mensajeError = tx("jiErrRonda");
      return pintar();
    }
    // Lo que sigue en «Para revisar» no va a la lista sellada, pero los celulares lo ven en la sala y lo sumarían a la suya:
    // se quita de la sala antes de compartir la ronda, para que todos lleguen a la misma lista.
    // Si uno entró justo antes del cierre, quien organiza no lo vio: queda a la vista y se sortea con otro toque.
    if (porRevisar().some(([n]) => !vistos.has(n))) {
      sellando = false;
      entroOtro = true;
      pintar();
      if (abierta) q<HTMLElement>(".ji-falta").focus();
      return;
    }
    for (const [n] of porRevisar()) {
      const quitado = await aTiempo(() => quitarNombreEnSala(s, n, deps.dep));
      if (sala !== s) return;
      if (!quitado) {
        sellando = false;
        mensajeError = tx("standSalaErrQuitar");
        avisarError("standSalaErrQuitar", "sala", undefined, ".ji-error:not([hidden])");
        pintar();
        return;
      }
      alQuitado(n);
    }
    // Uno que se quitó justo antes y no se pudo sacar vuelve a la lista, con su aviso: se sortea con otro toque.
    const sacados = await Promise.all([...quitando]);
    if (sala !== s) return;
    if (sacados.includes(false)) {
      sellando = false;
      return pintar();
    }
    const lista = paraSortear();
    if (lista.length < 2) {
      sellando = false;
      mensajeError = tx("jiPocos");
      return pintar();
    }
    const huella = Array.from(listHash(lista), (b) => b.toString(16).padStart(2, "0")).join("");
    const ronda: RondaDeSala = mandada?.listHash === huella ? mandada : { r: siguienteRonda, randomness: semillaNueva(), listHash: huella, k: 1 };
    mandada = ronda;
    conEsta = lista;
    const envio = compartirRonda(s, ronda, deps.dep), bien = await aTiempo(() => envio);
    if (sala !== s) return;
    // Venció la espera, pero el pedido sigue: si la sala lo tomó, los celulares ya dicen quién salió, y acá se ve también.
    if (bien === false) {
      void envio.then((llego) => {
        if (llego !== true || sala !== s || compartida || sellando || mandada !== ronda || !ganadoresDe(nombresEnLista(), ronda)) return;
        mensajeError = "";
        anunciar(ronda);
      });
    }
    sellando = false;
    // La sala ya la avisó por el otro camino: llegó, aunque se haya perdido la respuesta.
    if (compartida) return pintar();
    // La ronda no llegó a nadie: reintentar daría el mismo 404.
    if (bien === "no-existe") return noDisponible();
    if (!bien) {
      mensajeError = tx("jiErrRonda");
      pintar();
      return;
    }
    anunciar(ronda);
  }

  async function cerrarLaSala(): Promise<void> {
    const s = sala;
    if (!s) return;
    const boton = q<HTMLButtonElement>(".ji-cerrar-sala");
    boton.disabled = true;
    cerrandoLaSala = true;
    const bien = await aTiempo(() => cerrarSala(s, deps.dep));
    cerrandoLaSala = boton.disabled = false;
    if (sala !== s) return;
    if (!bien) {
      mensajeError = tx("standSalaErrCerrar");
      avisarError("standSalaErrCerrar", "sala", undefined, ".ji-error:not([hidden])");
      pintar();
      return;
    }
    mensajeError = "";
    olvidar();
    pintar();
  }

  /** Una fila de nombres con su botón (y el de «Mostrar» para lo que espera revisión). */
  function fila(ol: HTMLElement, items: [number, Entrada][], conMostrar: boolean): void {
    const nuevo = document.createDocumentFragment();
    for (const [n, e] of items) {
      const li = document.createElement("li");
      const nombre = document.createElement("span");
      nombre.className = "ji-nombre";
      nombre.textContent = e.nombre;
      li.append(nombre);
      if (e.repetido) {
        const r = document.createElement("em");
        r.className = "ji-rep";
        r.textContent = tx("standSalaRepetido");
        li.append(r);
      }
      if (conMostrar) {
        const m = document.createElement("button");
        m.type = "button";
        m.className = "mini ji-mostrar";
        m.textContent = tx("standSalaMostrar");
        m.setAttribute("aria-label", `${tx("standSalaMostrar")}: ${e.nombre}`);
        m.disabled = sellando;
        m.addEventListener("click", () => mostrar(n));
        li.append(m);
      }
      // Sellada la lista no se quita nadie: los celulares ya calcularon con ella. Con una sala que no la vuelve a abrir, siguen en esa ronda.
      if (!compartida && !noReabre) {
        const bq = document.createElement("button");
        bq.type = "button";
        bq.className = "mini ji-quitar";
        bq.textContent = tx("standSalaQuitar");
        bq.setAttribute("aria-label", tx("standSalaQuitarAria").replace("{nombre}", e.nombre));
        bq.disabled = sellando;
        bq.addEventListener("click", () => void quitar(n));
        li.append(bq);
      }
      nuevo.append(li);
    }
    ol.replaceChildren(nuevo);
  }

  function pintar(): void {
    const haySala = sala !== null;
    q<HTMLElement>(".ji-inicio").hidden = haySala;
    q<HTMLElement>(".ji-viva").hidden = q<HTMLElement>(".ji-fijo").hidden = !haySala;
    q<HTMLElement>(".ji-cerrar-sala").hidden = !haySala;
    for (const el of raiz.querySelectorAll<HTMLElement>(".ji-error")) {
      const aviso = mensajeError || (haySala && ilegibles.size > 20 ? tx("standSalaIlegibles") : "");
      el.textContent = aviso;
      el.hidden = !aviso;
    }
    if (!sala) return;
    const enlace = armarEnlace({ id: sala.id, clave: sala.clave });
    const img = q<HTMLImageElement>(".ji-qr img");
    seAgranda(img, "anotarse");
    if (qrDe !== enlace) {
      qrDe = enlace;
      void deps.qr(img, enlace, 300);
    }
    q<HTMLElement>(".ji-estado").textContent = tx(estadoRed === "en-vivo" ? "standSalaEnVivo" : estadoRed === "sondeo" ? "standSalaSondeo" : "standSalaConectando");
    // En el orden en que se anotaron, que es el que se sella: el descifrado de uno puede terminar antes que el del anterior.
    const enOrden = [...entradas.entries()].sort((a, b) => a[0] - b[0]), ok = enOrden.filter(([, e]) => e.estado === "ok");
    q<HTMLElement>(".ji-cuenta > span").textContent = ok.length === 1 ? tx("standSalaCuenta1") : ok.length ? tx("standSalaCuentaN").replace("{n}", String(ok.length)) : tx("standSalaVacia");
    fila(q<HTMLOListElement>(".ji-nombres"), ok, false);
    const revisar = porRevisar();
    const cajaRevisar = q<HTMLElement>(".ji-revisar");
    cajaRevisar.hidden = revisar.length === 0;
    fila(q<HTMLOListElement>(".ji-revisar-lista"), revisar, true);
    // Apagado, dice por qué: cuánta gente falta. Con la gente que hace falta, sortear cierra la lista solo.
    const faltan = compartida ? 0 : 2 - paraSortear().length;
    const cerrar = q<HTMLButtonElement>(".ji-cerrar-lista");
    cerrar.disabled = !seReabre() && (cerrada || sellando || reabriendo || sinJuego || faltan > 0);
    cerrar.textContent = tx(seReabre() ? "jiAbrirLista" : "jiCerrarLista");
    cerrar.hidden = compartida !== null;
    // Con el resultado a la vista, Cerrar el QR va al lado de Otra ronda: abajo de todo quedaba cortado.
    const fin = q<HTMLElement>(".ji-cerrar-sala"), donde = q<HTMLElement>(compartida ? ".ji-acciones" : ".ji-pie");
    if (fin.parentElement !== donde) donde.prepend(fin);
    const sellar = q<HTMLButtonElement>(".ji-sellar");
    sellar.disabled = sellando || reabriendo || sinJuego || (faltan > 0 && !hayQueAbrir()) || recienSalio !== undefined;
    sellar.textContent = tx(compartida ? "standOtra" : sellando ? "jiAnunciando" : hayQueAbrir() ? "jiAbrirLista" : "jiSellar");
    // Con gente para sortear queda pegado abajo. Antes no: lo que toca es mostrar el QR.
    q<HTMLElement>(".ji-fijo").toggleAttribute("data-listo", faltan <= 0);
    const ultimos = q<HTMLElement>(".ji-ultimos"), nombres = nombresEnLista();
    ultimos.hidden = compartida !== null || nombres.length === 0;
    ultimos.textContent = nombres.slice(-ULTIMOS).reverse().map(nombresCortosDe(nombres, [])).join(", ");
    const falta = q<HTMLElement>(".ji-falta");
    // Encendido, dice qué pasa con quien espera revisión: sortear lo deja afuera.
    const sobran = compartida ? 0 : revisar.length;
    // Con alguien en la lista y el pie sin pegar, su renglón empuja esto fuera de la pantalla: se lee al lado de cuántos hay.
    const arriba = faltan > 0 && ok.length > 0 && !sinJuego;
    falta.hidden = (faltan <= 0 && sobran === 0) || sinJuego || arriba;
    falta.textContent =
      sobran > 0 && entroOtro && faltan <= 0 ? tx("jiEntroOtro") : faltan === 1 ? tx("standSalaFalta1") : faltan > 0 ? tx("standSalaFaltanN").replace("{n}", String(faltan)) : sobran === 1 ? tx("jiSobra1") : tx("jiSobranN").replace("{n}", String(sobran));
    q<HTMLElement>(".ji-falta-una").textContent = arriba ? `. ${falta.textContent}` : "";
    q<HTMLElement>(".ji-cerrada").hidden = !cerrada || !!compartida;
    const cajaRes = q<HTMLElement>(".ji-resultado");
    cajaRes.hidden = compartida === null;
    if (compartida) {
      q<HTMLElement>(".ji-res-t").textContent = tx("jiResultadoT").replace("{n}", String(cuantos));
      const ul = q<HTMLUListElement>(".ji-res-nombres");
      ul.replaceChildren(...(resultado ?? []).map((nombre) => {
        const li = document.createElement("li");
        li.textContent = nombre;
        return li;
      }));
      cajaRes.setAttribute("aria-label", `${tx("jiResultadoT").replace("{n}", String(cuantos))} ${(resultado ?? []).join(", ")}`);
    }
  }

  const tecla = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape" && abierta) cerrar();
  };

  function abrir(desde: HTMLElement | null = null): void {
    if (abierta) return;
    // Se pone de nuevo cada vez, y al cerrar se saca: así la ventana que estaba abierta (Tu gente) le deja el lugar y después vuelve.
    document.body.append(raiz);
    abierta = true;
    if (sala !== null) mantenerDespierta(MOTIVO);
    volverA = desde;
    raiz.hidden = false;
    addEventListener("keydown", tecla);
    pintar();
    (abierta && sala === null ? q<HTMLButtonElement>(".ji-abrir") : q<HTMLButtonElement>(".ji-panel-cerrar")).focus({ preventScroll: true });
  }

  function cerrar(): void {
    if (!abierta) return;
    abierta = false;
    soltarDespierta(MOTIVO);
    raiz.hidden = true;
    raiz.remove();
    removeEventListener("keydown", tecla);
    // La sala sigue: el organizador puede reabrir el panel con la lista que había. Si el botón que lo abrió quedó adentro de
    // un panel que se escondió (Más formas, en la ficha), el foco va al botón que abre ese panel y no se pierde.
    destinoDelFoco(volverA)?.focus({ preventScroll: true });
  }

  q<HTMLButtonElement>(".ji-abrir").addEventListener("click", () => void abrirSala());
  q<HTMLButtonElement>(".ji-cerrar-lista").addEventListener("click", () => void (seReabre() ? otra() : cerrarLaLista()));
  q<HTMLButtonElement>(".ji-sellar").addEventListener("click", () => void (compartida || hayQueAbrir() ? otra() : sellar()));
  q<HTMLButtonElement>(".ji-cerrar-sala").addEventListener("click", () => void cerrarLaSala());
  q<HTMLButtonElement>(".ji-panel-cerrar").addEventListener("click", () => cerrar());
  // La sala vive en esta página. Si se va, también con el resultado a la vista, la ronda que sigue sale con otro QR y quienes se anotaron
  // esperan una que no llega: se pregunta antes y, si se va igual, la sala se cierra y sus celulares lo dicen.
  preguntarAntesDeSalir(() => sala !== null && entradas.size > 0);
  addEventListener("pagehide", (ev) => {
    // Con `persisted` el navegador guarda la página entera: quien vuelve atrás la encuentra con su sala y su gente.
    if (!sala || ev.persisted) return;
    // `keepalive`: el pedido sale aunque la página ya no esté.
    void cerrarSala(sala, { ...deps.dep, fetch: (u, i) => (deps.dep?.fetch ?? fetch)(u, { ...i, keepalive: true }) });
    olvidar();
    pintar();
  });
  pintar();

  return { raiz, abierta: () => abierta, abrir, cerrar, pintar };
}

/**
 * El botón de la portada (`#btn-interactivos`): abre el panel la primera vez
 * que se lo pide y lo reutiliza después. Con otro idioma, el panel se repinta
 * con los textos de ese idioma.
 */
export function initOrganizadorInteractivo(deps: Partial<DepsDePanel> = {}): void {
  const boton = document.getElementById("btn-interactivos");
  if (!boton) return;
  let panel: PanelInteractivo | null = null;
  boton.addEventListener("click", () => {
    if (!panel) {
      panel = crearPanelInteractivo({ tx: t, qr: pintarQr, ...deps });
      onLangChange(() => panel?.pintar());
    }
    // Si tardó en bajar, el foco ya está de vuelta en el botón que se ve: al cerrar vuelve ahí, y no a este, que puede estar escondido.
    const foco = document.activeElement;
    panel.abrir(foco instanceof HTMLElement && foco !== document.body ? foco : boton);
  });
}
