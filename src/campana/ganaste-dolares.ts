/**
 * Lo que Ganaste suma en una campaña de personas con el premio en dólares. Quien gana le muestra su código a quien organiza y le
 * pasa la dirección donde recibe dólares digitales: acá va la línea que lo dice y, para quien no tiene dónde recibirlos, un
 * plegado con tres pasos y el enlace que abre la herramienta.
 *
 * El momento del sorteo no se interrumpe (docs/ux.md): mientras la sala festeja, Ganaste dice quién ganó y qué ganó, con su
 * código, y nada más. Cómo cobrar llega solo cuando termina el anuncio, en el mismo lugar y sin pintar de nuevo la pantalla.
 * Quien vuelve a abrir su enlace después del sorteo, o a quien ya llamaron del stand, lo ve enseguida.
 *
 * Con `VITE_CUENTA_DEL_PREMIO=1` (issue 584) nadie pasa una dirección: abajo va una sola acción, Recibir mi premio, que abre la
 * herramienta con la sala de esta campaña. Ahí entra con Google y su cuenta le llega sola a quien organiza (`ui/cobro.ts`). Para quien
 * prefiere otra app, debajo queda un plegado que dice qué mandarle.
 *
 * Cuando la marca escribe el código en su compu, este celular lo dice solo (`codigo-visto.ts`, issue 848) y el anuncio se da por
 * terminado: quien ganó ya está adelante, así que cómo cobrar aparece en ese momento.
 *
 * Se baja con lo de Ganaste (`premio.ts`, que lo vuelve a exportar) mientras la persona espera el sorteo: la entrada de la página
 * no lo carga, y al llegar el resultado ya está. Sus textos van en un diccionario propio (`textos-ganaste-dolares.ts`).
 */

import type { DepsDelCelular } from "./celular";
import { lineaDeVisto, vigilarElCodigo } from "./codigo-visto";
import { TEXTOS_GANASTE_DOLARES } from "./textos-ganaste-dolares";

/**
 * A dónde lleva Abrir Tinkazo: la herramienta, en el modo de la red de esta campaña. Nunca la entrada de recibir un premio: esa
 * entrada espera un acceso que en una campaña de personas no llega.
 */
export const destinoDeAbrirTinkazo = (red: "mainnet" | "testnet"): string => (red === "mainnet" ? "/?red=oficial" : "/?red=prueba");

/**
 * A dónde lleva Recibir mi premio: la entrada de quien ganó, con la sala donde queda su cuenta. En el fragmento va la clave del evento, la
 * misma que trae el enlace de esta página: con ella la herramienta lee el nombre con que se anotó y dice de quién es el premio.
 */
export function destinoDeCobrar(sala: string, enlace: string): string {
  const clave = /#([A-Za-z0-9_-]{22})$/.exec(enlace)?.[1];
  return `${destinoDeAbrirTinkazo("mainnet")}&premio=1&cobrar=${encodeURIComponent(sala)}${clave === undefined ? "" : `#cobrar=${clave}`}`;
}

/**
 * Lo que dura el anuncio en el celular de quien ganó, desde que Ganaste llega con su festejo: el resultado le llega cuando la
 * pantalla grande corona, y en ese rato la sala festeja.
 */
export const DURA_EL_ANUNCIO_MS = 30_000;

function parrafo(texto: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.className = "cmp-apoyo";
  p.textContent = texto;
  return p;
}

/**
 * La memoria que guarda quien llama, fuera del bloque que se repinta, para que el plegado nuevo nazca como estaba el anterior.
 */
export interface MemoriaDelPlegado {
  /** Si quien ganó dejó abierto el plegado. Sin anotar, nace cerrado. */
  abierto?: boolean;
  /**
   * Cuándo festejó Ganaste (reloj de la página): ahí empieza el anuncio. Lo anota la página al festejar, en el mismo turno en que
   * pinta Ganaste. Sin anotar, Ganaste llegó sin festejo: quien vuelve a abrir su enlace después del sorteo, que ya lo vio.
   */
  festejo?: number;
  /**
   * Hasta cuándo dura el anuncio (reloj de la página), o 0 si no hay anuncio: Ganaste llegó sin festejo porque ya se había
   * visto, o el anuncio ya terminó. Sin decidir mientras no se completó ningún Ganaste.
   */
  anuncioHasta?: number;
  /** Ya se pidió decidir si hay anuncio, al terminar el turno en que se pintó Ganaste. */
  decidiendo?: boolean;
  /** El reloj que completa el bloque al terminar el anuncio: uno solo, aunque Ganaste se pinte de nuevo. */
  reloj?: ReturnType<typeof setTimeout>;
  /** La marca ya escribió el código de esta persona. */
  visto?: boolean;
  /** Cómo parar lo que le pregunta a la sala si ya lo escribió. Uno solo, aunque Ganaste se pinte de nuevo. */
  parar?: () => void;
}

/**
 * Si Ganaste llegó en vivo: la página festeja en el mismo turno en que lo pinta y lo completa (`celular.ts`), así que se mira al
 * terminar ese turno. Con el festejo anotado, el anuncio dura desde ese momento. Se mira en la memoria y no en la pantalla: si lo
 * de los dólares baja tarde, Ganaste pudo pintarse de nuevo y el papel picado ya no está, pero la sala sigue festejando. Sin
 * festejo es quien vuelve a abrir su enlace, que ya lo vio.
 */
function decidirElAnuncio(raiz: HTMLElement, deps: DepsDelCelular, memoria: MemoriaDelPlegado): void {
  if (memoria.decidiendo) return;
  memoria.decidiendo = true;
  queueMicrotask(() => {
    memoria.anuncioHasta = memoria.festejo === undefined ? 0 : memoria.festejo + DURA_EL_ANUNCIO_MS;
    completarEnDolares(raiz, deps, memoria);
  });
}

/** Un plegado con su línea, que nace como lo dejó quien ganó en el repintado anterior. */
function crearPlegado(resumen: string, memoria: MemoriaDelPlegado | undefined): HTMLDetailsElement {
  const plegado = document.createElement("details");
  if (memoria) {
    // El evento toggle no burbujea, por eso el oyente va en el propio details. Se dispara también al abrirse por código, con el mismo valor.
    plegado.open = memoria.abierto === true;
    plegado.addEventListener("toggle", () => {
      memoria.abierto = plegado.open;
    });
  }
  const linea = document.createElement("summary");
  linea.className = "cmp-suave";
  linea.textContent = resumen;
  plegado.append(linea);
  return plegado;
}

/** Saca el reloj del anuncio, si había uno. */
function soltarElReloj(memoria: MemoriaDelPlegado): void {
  if (memoria.reloj !== undefined) clearTimeout(memoria.reloj);
  delete memoria.reloj;
}

/** Con el código en la pantalla, el lugar de la línea que dice que la marca ya lo vio y, hasta que lo vea, preguntarle a la sala. */
function seguirElCodigo(raiz: HTMLElement, bloque: HTMLElement, deps: DepsDelCelular, memoria: MemoriaDelPlegado): void {
  const visto = deps.persona?.visto;
  if (!visto || !raiz.isConnected || !bloque.querySelector(".cmp-codigo")) return;
  lineaDeVisto(bloque, deps, memoria.visto === true);
  if (memoria.visto || memoria.parar) return;
  memoria.parar = vigilarElCodigo({
    preguntar: visto,
    sigue: () => raiz.isConnected && raiz.querySelector(".cmp-gano .cmp-codigo") !== null,
    visible: deps.visible,
    alVolver: deps.alVolver,
    ahora: deps.ahora,
    alVerlo: () => {
      memoria.visto = true;
      deps.vibrar([60, 40, 60]);
      const ahora = raiz.querySelector<HTMLElement>(".cmp-gano .cmp-hero");
      if (ahora) lineaDeVisto(ahora, deps, true);
      completarEnDolares(raiz, deps, memoria);
    },
  });
}

/** Mientras dura el anuncio, deja un solo reloj que vuelve a completar el bloque cuando termina. Dice si el anuncio sigue. */
function esperarAlAnuncio(raiz: HTMLElement, deps: DepsDelCelular, memoria: MemoriaDelPlegado): boolean {
  // Quien organiza ya la llamó al stand, o ya vio su código: el anuncio quedó atrás.
  const llamada = memoria.visto === true || raiz.querySelector("#cmp-estado.cmp-gano .cmp-cartel") !== null;
  const falta = llamada ? 0 : (memoria.anuncioHasta ?? 0) - deps.ahora();
  if (falta <= 0) {
    memoria.anuncioHasta = 0;
    soltarElReloj(memoria);
    return false;
  }
  if (memoria.reloj === undefined) {
    memoria.reloj = setTimeout(() => {
      // El reloj manda: cumplido, el anuncio terminó aunque el reloj de la página diga otra cosa.
      delete memoria.reloj;
      memoria.anuncioHasta = 0;
      completarEnDolares(raiz, deps, memoria);
    }, falta);
  }
  return true;
}

/**
 * Completa el bloque de Ganaste que ya está pintado. Solo en una campaña de personas sin premio en mano: en las demás no hace
 * nada. Un bloque ya completado tampoco se toca. Con memoria (la de la página), espera a que termine el anuncio, y el plegado
 * nace abierto si estaba abierto en el repintado anterior.
 * La línea va justo después de la del código (o de la última línea de apoyo, si el código todavía no llegó) y el plegado justo
 * debajo: el enlace para ver cómo se eligió queda donde estaba, al final del bloque.
 */
export function completarEnDolares(raiz: HTMLElement, deps: DepsDelCelular, memoria?: MemoriaDelPlegado): void {
  if (!deps.persona || deps.campana.premioEnMano !== undefined) return;
  const bloque = raiz.querySelector<HTMLElement>(".cmp-gano .cmp-hero");
  if (!bloque) return;
  if (memoria) seguirElCodigo(raiz, bloque, deps, memoria);
  if (raiz.querySelector("[data-cmp-dolares]")) return;
  if (memoria) {
    // Sin la página (se cerró, o lo bajado llegó cuando ya no estaba) no queda nadie que lo vea: ni reloj ni tarea pendiente.
    if (!raiz.isConnected) {
      soltarElReloj(memoria);
      return;
    }
    if (memoria.anuncioHasta === undefined) {
      decidirElAnuncio(raiz, deps, memoria);
      return;
    }
    if (esperarAlAnuncio(raiz, deps, memoria)) return;
  }
  const tx = (clave: string): string => TEXTOS_GANASTE_DOLARES[deps.idioma()][clave] ?? "";
  // Solo en la red principal: en la de prueba no se manda ningún premio desde el panel.
  if (import.meta.env.VITE_CUENTA_DEL_PREMIO === "1" && deps.campana.red === "mainnet") {
    // Una sola acción por pantalla: con Probar de nuevo (el código no llegó) lo de cobrar espera al próximo dibujo.
    if (raiz.querySelector("#cmp-estado > .cmp-accion")) return;
    const accion = document.createElement("div");
    accion.className = "cmp-accion";
    accion.dataset.cmpDolares = "";
    const recibir = document.createElement("a");
    recibir.className = "primary";
    recibir.href = destinoDeCobrar(deps.sala, deps.enlace());
    // En otra pestaña: quien ganó no pierde la pantalla de su código.
    recibir.target = "_blank";
    recibir.rel = "noopener noreferrer";
    recibir.textContent = tx("gdRecibir");
    const otraApp = crearPlegado(tx("gdOtraApp"), memoria);
    otraApp.append(parrafo(tx("gdOtraAppPaso")));
    // La barra queda pegada abajo: solo lleva el botón. Con algo más tapaba, en un celular chico, el código que se muestra en el stand.
    accion.append(recibir);
    (bloque.closest("#cmp-estado") ?? bloque).append(accion, otraApp);
    return;
  }
  const direccion = parrafo(tx("gdDireccion"));
  direccion.dataset.cmpDolares = "";
  const plegado = crearPlegado(tx("gdSinDonde"), memoria);
  const abrir = document.createElement("a");
  abrir.className = "cmp-suave";
  abrir.href = destinoDeAbrirTinkazo(deps.campana.red);
  // En otra pestaña: quien ganó no pierde la pantalla de su código.
  abrir.target = "_blank";
  abrir.rel = "noopener noreferrer";
  abrir.textContent = tx("gdAbrir");
  plegado.append(parrafo(tx("gdPaso1")), parrafo(tx("gdPaso2")), parrafo(tx("gdPaso3")), abrir);
  const apoyos = bloque.querySelectorAll<HTMLElement>(":scope > p.cmp-apoyo");
  const ancla = bloque.querySelector<HTMLElement>(":scope > .cmp-visto") ?? bloque.querySelector<HTMLElement>(":scope > .cmp-codigo-linea") ?? apoyos[apoyos.length - 1] ?? bloque.querySelector<HTMLElement>(":scope > .cmp-premio-resultado");
  if (ancla) ancla.after(direccion, plegado);
  else bloque.append(direccion, plegado);
}
