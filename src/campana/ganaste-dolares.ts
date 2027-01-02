/**
 * Lo que Ganaste suma en una campaña de personas con el premio en dólares: una sola acción, Recibir mi premio, que abre la herramienta con
 * la sala de esta campaña. Ahí entra con Google y su cuenta le llega sola a quien organiza (`ui/cobro.ts`). El premio llega siempre a su
 * cuenta de Tinkazo: no se ofrece otra cosa ni se pide una dirección, que a quien recibe dólares digitales por primera vez lo confunde.
 *
 * Aparece donde esa cuenta puede llegar sola: con `VITE_CUENTA_DEL_PREMIO=1` (issue 584) y en la red principal. En lo demás queda el código.
 *
 * El momento del sorteo no se interrumpe (docs/ux.md): mientras la sala festeja, Ganaste dice quién ganó y qué ganó, con su
 * código, y nada más. Cómo cobrar llega solo cuando termina el anuncio, en el mismo lugar y sin pintar de nuevo la pantalla.
 * Quien vuelve a abrir su enlace después del sorteo, o a quien ya llamaron del stand, lo ve enseguida.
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
 * A dónde lleva Recibir mi premio: la entrada de quien ganó, con la sala donde queda su cuenta. En el fragmento va la clave del evento, la
 * misma que trae el enlace de esta página: con ella la herramienta lee el nombre con que se anotó y dice de quién es el premio.
 */
export function destinoDeCobrar(sala: string, enlace: string): string {
  const clave = /#([A-Za-z0-9_-]{22})$/.exec(enlace)?.[1];
  return `/?red=oficial&premio=1&cobrar=${encodeURIComponent(sala)}${clave === undefined ? "" : `#cobrar=${clave}`}`;
}

/**
 * Lo que dura el anuncio en el celular de quien ganó, desde que Ganaste llega con su festejo: el resultado le llega cuando la
 * pantalla grande corona, y en ese rato la sala festeja.
 */
export const DURA_EL_ANUNCIO_MS = 30_000;

/** Cómo va el anuncio. La guarda quien llama, fuera del bloque que se repinta. */
export interface MemoriaDelAnuncio {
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
function decidirElAnuncio(raiz: HTMLElement, deps: DepsDelCelular, memoria: MemoriaDelAnuncio): void {
  if (memoria.decidiendo) return;
  memoria.decidiendo = true;
  queueMicrotask(() => {
    memoria.anuncioHasta = memoria.festejo === undefined ? 0 : memoria.festejo + DURA_EL_ANUNCIO_MS;
    completarEnDolares(raiz, deps, memoria);
  });
}

/** Saca el reloj del anuncio, si había uno. */
function soltarElReloj(memoria: MemoriaDelAnuncio): void {
  if (memoria.reloj !== undefined) clearTimeout(memoria.reloj);
  delete memoria.reloj;
}

/** Con el código en la pantalla, el lugar de la línea que dice que la marca ya lo vio y, hasta que lo vea, preguntarle a la sala. */
function seguirElCodigo(raiz: HTMLElement, bloque: HTMLElement, deps: DepsDelCelular, memoria: MemoriaDelAnuncio): void {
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
function esperarAlAnuncio(raiz: HTMLElement, deps: DepsDelCelular, memoria: MemoriaDelAnuncio): boolean {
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
 * nada. Un bloque ya completado tampoco se toca. Con memoria (la de la página), espera a que termine el anuncio.
 */
export function completarEnDolares(raiz: HTMLElement, deps: DepsDelCelular, memoria?: MemoriaDelAnuncio): void {
  if (!deps.persona || deps.campana.premioEnMano !== undefined || deps.persona.codigoEnOtro?.()) return;
  const bloque = raiz.querySelector<HTMLElement>(".cmp-gano .cmp-hero");
  if (!bloque) return;
  if (memoria) seguirElCodigo(raiz, bloque, deps, memoria);
  // Solo en la red principal: en la de prueba no se manda ningún premio desde el panel.
  if (import.meta.env.VITE_CUENTA_DEL_PREMIO !== "1" || deps.campana.red !== "mainnet") return;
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
  recibir.textContent = TEXTOS_GANASTE_DOLARES[deps.idioma()].gdRecibir ?? "";
  // La barra queda pegada abajo: solo lleva el botón. Con algo más tapaba, en un celular chico, el código que se muestra en el stand.
  accion.append(recibir);
  (bloque.closest("#cmp-estado") ?? bloque).append(accion);
}
