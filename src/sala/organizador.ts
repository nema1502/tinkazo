import { esc } from "../dom";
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
} from "./cliente";
import { enlaceDeParticipante, ganadoresDe } from "./participante";
import type { RondaDeSala } from "../../workers/sala/src/logica";
import { avisarError } from "../errores/aviso";
import { mantenerDespierta, soltarDespierta } from "../ui/despierta";
import { contarTresDosUno } from "../momento/tres-dos-uno";

/** Lo que mantiene la pantalla encendida mientras se muestra el QR de la sala. */
const MOTIVO = "sala-interactiva";

/**
 * El panel del organizador de los juegos interactivos: la misma sala del stand
 * (`workers/sala`, nombres cifrados con la clave del QR) usada para el flujo
 * completo. Quien organiza abre la sala, muestra el QR del participante (el
 * enlace de esta misma página, con el id y la clave en el fragmento), ve la
 * lista en vivo, cierra la lista desde acá y sortea. La pantalla juega de
 * verdad (`ui/show-de-ejemplo.ts`) y, recién cuando dice quién salió, comparte
 * la ronda que decide (el número y la huella de la lista) para que cada celular
 * calcule y vea su resultado personal (`sala/participante.ts`): nadie se entera
 * por su celular antes que por la pantalla.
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
  /**
   * El show de la ronda. `alCoronar` corre cuando la pantalla dice quién salió, y contesta si llegó a decirlo. Sin esto, o si dice que no
   * (donde los juegos no se muestran, o uno que no bajó), el panel cuenta 3, 2, 1 y lo dice él. `alEmpezar` corre cuando el show va a tapar
   * la pantalla, y contesta si todavía va: hasta ahí el panel sigue a la vista y dice que lo está preparando.
   */
  jugar?: (nombres: readonly string[], ganadores: readonly number[], ronda: RondaDeSala, alCoronar: () => void, alEmpezar: () => boolean) => Promise<boolean>;
  /** La lista se cerró: se puede ir bajando el show. */
  preparar?: (nombres: readonly string[]) => void;
}

/** Cuántas veces le avisa sola a la sala antes de pedir un toque, y cada cuánto: en el salón la red va y viene. */
export const VECES_QUE_AVISA = 4, ENTRE_AVISOS_MS = 1_500;
/** Lo más que se espera al código del show, que baja desde que se cierra la lista. Si no llega, el panel cuenta 3, 2, 1. */
export const TOPE_DE_LA_BAJADA_MS = 8_000;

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
    `<p class="ji-cuenta"></p>` +
    `<ol class="ji-nombres"></ol>` +
    `<div class="ji-revisar" hidden><h4>${esc(tx("standSalaRevisarT"))}</h4>` +
    `<p class="note">${esc(tx("standSalaRevisarB"))}</p><ol class="ji-revisar-lista"></ol></div>` +
    `<p class="ji-error" hidden></p>` +
    `<div class="ji-acciones"><button class="ghost ji-cerrar-lista" type="button">${esc(tx("jiCerrarLista"))}</button>` +
    `<button class="primary ji-sellar" type="button" aria-live="polite">${esc(tx("jiSellar"))}</button></div>` +
    `<p class="ji-cerrada" hidden>${esc(tx("jiListaCerrada"))}</p>` +
    `<div class="ji-resultado" hidden><p class="ji-res-t" role="status" tabindex="-1"></p><p class="ji-tres" aria-hidden="true" hidden></p><ul class="ji-res-nombres"></ul>` +
    `<p class="note ji-ejemplo">${esc(tx("jiRondaEjemplo"))}</p></div>` +
    `</div></div>` +
    `<div class="ji-pie"><button class="ghost ji-cerrar-sala" type="button">${esc(tx("standSalaCerrar"))}</button></div>` +
    `</div>`;

  const q = <T extends HTMLElement>(sel: string): T => raiz.querySelector<T>(sel) as T;

  let sala: Sala | null = null;
  let escucha: { parar: () => void } | null = null;
  const entradas = new Map<number, Entrada>();
  /** Los que quien atiende dejó pasar con «Mostrar». */
  const dejados = new Set<number>();
  const ilegibles = new Set<number>();
  let estadoRed: EstadoDeConexion = "conectando";
  let abierta = false;
  let volverA: HTMLElement | null = null;
  let cerrada = false;
  let compartida: RondaDeSala | null = null;
  /** Quiénes salieron, desde que la pantalla lo dijo: antes no están en ningún lado de la página. */
  let resultado: string[] | null = null;
  /** La ronda que la pantalla ya mostró. Si no llegó a los celulares, es la que se les vuelve a mandar. */
  let ronda: RondaDeSala | null = null;
  let sellando = false;
  /** Se está preparando el show, o ya tapa todo. El panel no se cierra: atrás está la herramienta, y no es momento de tocarla. */
  let jugando = false;
  /** Sin show: el número del 3, 2, 1, o cero antes de que empiece. */
  let contando: number | null = null;
  let mensajeError = "";
  let siguienteRonda = 1;
  let qrDe = "";
  /** La sala contestó 404 al cierre o a la ronda: ese paso no existe acá, así que no se sigue probando. */
  let sinJuego = false;

  const claveDe = (nombre: string): string => nombre.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase();

  /** Los nombres que van a la lista sellada: los ok, en el orden en que entraron. */
  function nombresEnLista(): string[] {
    return [...entradas.entries()].filter(([, e]) => e.estado === "ok").sort((a, b) => a[0] - b[0]).map(([, e]) => e.nombre);
  }

  async function llego(n: number, dato: string): Promise<void> {
    const s = sala;
    if (!s || entradas.has(n) || compartida) return;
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
    if (!s || !e) return;
    alQuitado(n);
    const bien = await quitarNombreEnSala(s, n, deps.dep);
    if (!bien) {
      // No se pudo sacar del objeto: vuelve a la lista y se avisa, para no perder el nombre en silencio.
      entradas.set(n, e);
      mensajeError = tx("standSalaErrQuitar");
      avisarError("standSalaErrQuitar", "sala", undefined, ".ji-error:not([hidden])");
      pintar();
    }
  }

  function mostrar(n: number): void {
    const e = entradas.get(n);
    if (!e || e.estado === "ok") return;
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
        alNombre: (n, d) => void llego(n, d),
        alQuitado: alQuitado,
        alEstado: (e) => {
          estadoRed = e;
          pintar();
        },
        alCerrada: () => {
          // Venció (10 h) o la cerró otra pestaña: no hay más que escuchar.
          mensajeError = tx("standSalaVencida");
          olvidar();
          pintar();
        },
        alRonda: (r) => {
          // La que se acaba de compartir, que vuelve, o la de otra pestaña. Lo que esta pantalla está por mostrar no se adelanta.
          compartida = r;
          if (!sellando) resultado ??= ganadoresDe(nombresEnLista(), r);
          pintar();
        },
        alCierreLista: () => {
          cerrada = true;
          pintar();
        },
      },
      deps.dep,
    );
  }

  function olvidar(): void {
    escucha?.parar();
    escucha = null;
    sala = null;
    entradas.clear();
    dejados.clear();
    ilegibles.clear();
    cerrada = false;
    compartida = null;
    resultado = null;
    ronda = null;
    sellando = false;
    contando = null;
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

  async function cerrarLaLista(): Promise<void> {
    const s = sala;
    if (!s || cerrada || sinJuego) return;
    const boton = q<HTMLButtonElement>(".ji-cerrar-lista");
    boton.disabled = true;
    const bien = await cerrarListaEnSala(s, deps.dep);
    boton.disabled = false;
    if (bien === "no-existe") return noDisponible();
    if (!bien) {
      mensajeError = tx("standSalaErrCerrar");
      avisarError("standSalaErrCerrar", "sala", undefined, ".ji-error:not([hidden])");
      pintar();
      return;
    }
    cerrada = true;
    deps.preparar?.(canonicalList(nombresEnLista().join("\n")));
    pintar();
  }

  /** La semilla de la ronda de ejemplo: 32 bytes del navegador, sin red y sin `Math.random`. */
  function semillaNueva(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function sellar(): Promise<void> {
    const s = sala;
    if (!s || !cerrada || compartida || sellando || sinJuego) return;
    // Ya se jugó y los celulares no se enteraron: se les vuelve a mandar la misma, sin sortear otra vez.
    if (ronda) return avisarALosCelulares(s, ronda);
    const lista = canonicalList(nombresEnLista().join("\n"));
    if (lista.length < 2) {
      mensajeError = tx("jiPocos");
      pintar();
      return;
    }
    sellando = true;
    mensajeError = "";
    pintar();
    // Lo que sigue en «Para revisar» no va a la lista sellada, pero los celulares lo ven en la sala y lo sumarían a la suya:
    // se quita de la sala antes de compartir la ronda, para que todos lleguen a la misma lista.
    for (const [n] of [...entradas.entries()].filter(([, e]) => e.estado === "revisar")) {
      const quitado = await quitarNombreEnSala(s, n, deps.dep);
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
    const nueva: RondaDeSala = {
      r: siguienteRonda++,
      randomness: semillaNueva(),
      listHash: Array.from(listHash(lista), (b) => b.toString(16).padStart(2, "0")).join(""),
      k: 1,
    };
    const salen = ganadoresDe(lista, nueva) ?? [];
    /** La pantalla lo dijo: recién ahora lo saben el panel y los celulares. */
    const seDijo = (): void => {
      if (ronda || sala !== s) return;
      ronda = nueva;
      resultado = salen;
      void avisarALosCelulares(s, nueva);
    };
    // Mientras juega el panel no está: el show es la pantalla entera. Hasta que empieza queda, y dice Preparando el show.
    const alEmpezar = (): boolean => {
      if (sala === s) raiz.hidden = true;
      return sala === s;
    };
    const alIrse = (): void => despedirse(s, nueva);
    addEventListener("pagehide", alIrse);
    ponerJugando(true);
    const seVio = await (deps.jugar?.(lista, salen.map((n) => lista.indexOf(n)), nueva, seDijo, alEmpezar) ?? Promise.resolve(false)).catch(() => false);
    ponerJugando(false);
    raiz.hidden = !abierta;
    if (sala === s && !seVio && !ronda) await contarAca(s);
    removeEventListener("pagehide", alIrse);
    if (sala !== s) return;
    sellando = false;
    contando = null;
    seDijo();
    pintar();
    if (abierta) q<HTMLElement>(".ji-res-t").focus({ preventScroll: true });
  }

  function ponerJugando(si: boolean): void {
    jugando = si;
    for (const b of raiz.querySelectorAll<HTMLButtonElement>(".ji-panel-cerrar, .ji-cerrar-sala")) b.disabled = si;
  }

  /**
   * La página se va con la ronda sorteada. La sala vive en ella y no se puede retomar: sin esto los celulares esperaban diez horas. Si la
   * pantalla ya dijo quién salió, se les manda. Si no llegó, la sala se cierra: ven que terminó, y nadie se entera por su celular.
   */
  function despedirse(s: Sala, r: RondaDeSala): void {
    if (sala !== s || compartida) return;
    const pedir = deps.dep?.fetch ?? fetch, dep: Dependencias = { fetch: (a, b) => pedir(a, { ...b, keepalive: true }) };
    void (ronda ? compartirRonda(s, r, dep) : cerrarSala(s, dep));
  }

  /** Sin show, el 3, 2, 1 en el panel: quieto, y se vive igual. */
  function contarAca(s: Sala): Promise<void> {
    contando = 0;
    pintar();
    return new Promise((listo) => contarTresDosUno({
      // Si la sala se va en el medio no queda nada que contar. Con el panel cerrado o la pestaña escondida, espera.
      sigue: () => sala === s || (listo(), false),
      visible: () => abierta && !document.hidden,
      alDecir: (n) => {
        contando = n;
        pintar();
      },
      alTerminar: listo,
    }));
  }

  /** Comparte la ronda ya jugada. Si la red falla prueba sola unas veces, y después queda el botón. */
  async function avisarALosCelulares(s: Sala, r: RondaDeSala): Promise<void> {
    mensajeError = "";
    pintar();
    for (let vez = 1; ; vez++) {
      const bien = await compartirRonda(s, r, deps.dep);
      if (sala !== s || compartida) return;
      // La sala no tiene este paso: reintentar daría lo mismo. Lo que la pantalla ya mostró queda a la vista.
      if (bien === "no-existe") return noDisponible();
      if (bien) {
        compartida = r;
        return pintar();
      }
      if (vez >= VECES_QUE_AVISA) break;
      await new Promise((ya) => setTimeout(ya, ENTRE_AVISOS_MS));
      if (sala !== s || compartida) return;
    }
    mensajeError = tx("jiErrRonda");
    pintar();
  }

  async function cerrarLaSala(): Promise<void> {
    const s = sala;
    if (!s) return;
    const boton = q<HTMLButtonElement>(".ji-cerrar-sala");
    boton.disabled = true;
    const bien = await cerrarSala(s, deps.dep);
    boton.disabled = false;
    if (!bien) {
      mensajeError = tx("standSalaErrCerrar");
      avisarError("standSalaErrCerrar", "sala", undefined, ".ji-error:not([hidden])");
      pintar();
      return;
    }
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
        m.addEventListener("click", () => mostrar(n));
        li.append(m);
      }
      // Sellada la lista no se quita nadie: los celulares calculan con ella.
      if (!compartida && !ronda && !sellando) {
        const bq = document.createElement("button");
        bq.type = "button";
        bq.className = "mini ji-quitar";
        bq.textContent = tx("standSalaQuitar");
        bq.setAttribute("aria-label", tx("standSalaQuitarAria").replace("{nombre}", e.nombre));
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
    q<HTMLElement>(".ji-viva").hidden = !haySala;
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
    q<HTMLElement>(".ji-cuenta").textContent = ok.length === 1 ? tx("standSalaCuenta1") : ok.length ? tx("standSalaCuentaN").replace("{n}", String(ok.length)) : tx("standSalaVacia");
    fila(q<HTMLOListElement>(".ji-nombres"), ok, false);
    const revisar = enOrden.filter(([, e]) => e.estado === "revisar");
    const cajaRevisar = q<HTMLElement>(".ji-revisar");
    cajaRevisar.hidden = revisar.length === 0;
    fila(q<HTMLOListElement>(".ji-revisar-lista"), revisar, true);
    q<HTMLButtonElement>(".ji-cerrar-lista").disabled = cerrada || !!compartida || sinJuego;
    const sellar = q<HTMLButtonElement>(".ji-sellar");
    // Con el resultado a la vista el botón sirve solo si los celulares no se enteraron.
    sellar.disabled = !cerrada || !!compartida || sellando || sinJuego || (ronda !== null && !mensajeError);
    sellar.textContent = tx(ronda && mensajeError && !sinJuego ? "jiAvisar" : sellando ? "jiAnunciando" : "jiSellar");
    q<HTMLElement>(".ji-cerrada").hidden = !cerrada || resultado !== null || contando !== null;
    const cajaRes = q<HTMLElement>(".ji-resultado"), tres = q<HTMLElement>(".ji-tres");
    cajaRes.hidden = resultado === null && contando === null;
    tres.hidden = contando === null;
    tres.textContent = contando ? String(contando) : "\u00a0";
    if (contando !== null) q<HTMLElement>(".ji-res-t").textContent = tx("jiQuien");
    else if (resultado) {
      const lista = canonicalList(nombresEnLista().join("\n"));
      q<HTMLElement>(".ji-res-t").textContent = tx("jiResultadoT").replace("{n}", String(lista.length));
      const ul = q<HTMLUListElement>(".ji-res-nombres");
      ul.replaceChildren(...resultado.map((nombre) => {
        const li = document.createElement("li");
        li.textContent = nombre;
        return li;
      }));
    }
  }

  const tecla = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape" && abierta && !jugando) cerrar();
  };

  function abrir(desde: HTMLElement | null = null): void {
    if (abierta) return;
    if (!raiz.isConnected) document.body.append(raiz);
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
    removeEventListener("keydown", tecla);
    // La sala sigue: el organizador puede reabrir el panel con la lista que había. Si el botón que lo abrió quedó adentro de
    // un panel que se escondió (Más formas, en la ficha), el foco va al botón que abre ese panel y no se pierde.
    destinoDelFoco(volverA)?.focus({ preventScroll: true });
  }

  // El foco llega ahí para que el lector de pantalla siga desde quién salió. No es algo para tocar, y no lleva el recuadro de los botones.
  Object.assign(q<HTMLElement>(".ji-res-t").style, { outline: "none", boxShadow: "none" });
  q<HTMLButtonElement>(".ji-abrir").addEventListener("click", () => void abrirSala());
  q<HTMLButtonElement>(".ji-cerrar-lista").addEventListener("click", () => void cerrarLaLista());
  q<HTMLButtonElement>(".ji-sellar").addEventListener("click", () => void sellar());
  q<HTMLButtonElement>(".ji-cerrar-sala").addEventListener("click", () => void cerrarLaSala());
  q<HTMLButtonElement>(".ji-panel-cerrar").addEventListener("click", () => cerrar());
  pintar();

  return { raiz, abierta: () => abierta, abrir, cerrar, pintar };
}

/** Adónde vuelve el foco: el botón, o el que abre el panel escondido donde quedó (su `aria-controls`). */
function destinoDelFoco(boton: HTMLElement | null): HTMLElement | null {
  const escondido = boton?.closest<HTMLElement>("[hidden]");
  if (!boton || !escondido?.id) return boton;
  return document.querySelector<HTMLElement>(`[aria-controls="${escondido.id}"]`) ?? boton;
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
      panel = crearPanelInteractivo({
        tx: t,
        qr: pintarQr,
        jugar: async (nombres, ganadores, { r, randomness }, alCoronar, alEmpezar) => {
          const m = await Promise.race([import("../ui/show-de-ejemplo"), new Promise<null>((ya) => setTimeout(ya, TOPE_DE_LA_BAJADA_MS, null))]);
          return m !== null && m.showDeEjemplo(nombres, ganadores, { round: r, randomness, signature: "0".repeat(96) }, alCoronar, alEmpezar);
        },
        preparar: (nombres) => void import("../ui/show-de-ejemplo").then((m) => m.prepararElShowDeEjemplo(nombres)).catch(() => undefined),
        ...deps,
      });
      onLangChange(() => panel?.pintar());
    }
    panel.abrir(boton);
  });
}
