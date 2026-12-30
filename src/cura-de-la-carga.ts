import { cargaOpcional } from "./carga-opcional";
import { recargarPagina } from "./se-va";
import { EN_EL_MOMENTO } from "./ui/tapa-la-sala";
import { isStaleChunkError, yaSeDijo } from "./version-nueva";

/**
 * Un corte de un segundo mientras baja la herramienta se resuelve solo, sin aviso y sin que la persona toque nada (issue 999). Le pasa a quien
 * abre un enlace con el navegador cerrado: Chrome recién abierto cambia su verificador de certificados y corta los pedidos en camino.
 *
 * - Una hoja de estilos que falla se vuelve a pedir en su misma etiqueta. Quien la espera (el ayudante de Vite) oye un solo final, que llegó o
 *   que no. Pedirla con otro `import()` no serviría: ese ayudante ve la etiqueta puesta y ya no la espera.
 * - Un módulo que falla no se puede volver a pedir en todos lados: hay navegadores que lo recuerdan roto hasta recargar. Ahí la página vuelve a
 *   cargarse, una sola vez por pestaña, y solo antes de que la herramienta arranque, o de que se vea el sorteo que trae un enlace en vivo: no hay lista, ni
 *   sorteo en curso, ni nada escrito que perder.
 *
 * Si tampoco así, sale el aviso con Recargar de siempre, que pone el vigía (`vigia-de-carga.js`). Los archivos de la página misma son suyos.
 */

/** La pestaña que ya volvió a cargarse sola. Queda hasta que se cierre: con Atrás, o en una pestaña duplicada, no lo hace de nuevo. */
export const YA_SE_CURO = "tinkazo.se-curo";
/** Cuántas veces se pide algo sin que conteste nadie, una por segundo. */
export const VECES = 4;
/**
 * Lo más que se espera a que se cure algo. Una hoja que se pide con la herramienta abierta la puede estar esperando un show, que tiene su
 * respaldo. Las demás pueden tardar con una red lenta y sana, y terminan antes de los 25 segundos con que avisa el vigía.
 */
export const TOPE_DEL_SITIO_MS = 6_000;
export const TOPE_DE_UN_SHOW_MS = 4_000;
export const TOPE_DE_UNA_HOJA_MS = 20_000;

const unSegundo = (): Promise<unknown> => new Promise((listo) => setTimeout(listo, 1000));

/** Si un `import()` falló porque un archivo no llegó, y no porque el código se rompió o el navegador es viejo. */
export const noLlego = (error: unknown): boolean => isStaleChunkError(error) || (error instanceof Error && error.message.startsWith("Unable to preload CSS"));

/** Pide algo del sitio hasta que conteste. Una respuesta mala también es una respuesta. */
async function insistir(ruta: string, opciones: RequestInit, veces: number): Promise<Response> {
  try {
    return await fetch(ruta, opciones);
  } catch (e) {
    if (veces < 2 || opciones.signal?.aborted) throw e;
    await unSegundo();
    return insistir(ruta, opciones, veces - 1);
  }
}

/**
 * Si la persona ya se está yendo a otra página: recargar esta le cortaría el camino. Se mira desde el principio, porque pudo tocar un enlace antes de
 * que fallara el archivo. En el iPhone el navegador no avisa (`se-va.ts`), y ahí cuenta el toque en un enlace que sale de la página.
 */
let seVa = false;
function mirarSiSeVa(): void {
  for (const que of ["beforeunload", "pagehide"]) window.addEventListener(que, () => (seVa = true));
  // Volvió con Atrás, y la página sigue viva.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) seVa = false;
  });
  window.addEventListener("click", (e) => {
    const enlace = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!(enlace instanceof HTMLAnchorElement) || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if ((enlace.target && enlace.target !== "_self") || enlace.hasAttribute("download") || !enlace.protocol.startsWith("http")) return;
    if (enlace.origin + enlace.pathname + enlace.search !== location.origin + location.pathname + location.search) seVa = true;
  });
}

/**
 * Vuelve a cargar la página, si todavía no lo hizo y el sitio contesta: sin señal, quedaría la página de error del navegador. Devuelve `false` si
 * no se pudo. `antes` guarda lo que haga falta, en el momento de irse. `puede` se mira recién ahí: si la persona pasó a otra cosa, no se recarga.
 * Con un sorteo en marcha, nunca.
 * La dirección queda entera, con su ancla, y no se escribe en ningún lado.
 */
export async function recargarUnaVez(antes: () => void, puede = (): boolean => true): Promise<boolean> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), TOPE_DEL_SITIO_MS);
  try {
    if (sessionStorage.getItem(YA_SE_CURO)) return false;
    const { ok } = await insistir("/", { method: "HEAD", cache: "no-store", signal: corte.signal }, VECES);
    // Con el aviso a la vista, la persona decide.
    if (!ok || seVa || !puede() || document.querySelector(`#aviso-carga, [${EN_EL_MOMENTO}]`)) return false;
    // Sin dónde anotarlo, no se recarga: nunca puede dar vueltas.
    sessionStorage.setItem(YA_SE_CURO, "1");
    antes();
    recargarPagina();
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Lo que muestra un enlace en vivo baja con la herramienta ya andando, y si no llega no hay otra cosa que ver. Se pide una vez más y, si el
 * navegador recuerda el fallo, la página vuelve a cargarse sola. Si tampoco, el aviso con Recargar lo pone el vigía.
 *
 * Mientras baja, la portada está a la vista y sus botones andan. A quien se fue a otra cosa no se le recarga ni se le avisa nada, y con algo
 * abierto encima se espera a que lo cierre.
 */
export async function traerLoDelEnlace<T>(pedir: () => Promise<T>, otraVez = true, enlace = location.hash): Promise<T> {
  const sigue = (): boolean => location.hash === enlace;
  const abierto = (): boolean => document.querySelector(`dialog[open], .modal-back, .ent-velo, [${EN_EL_MOMENTO}]`) !== null;
  const sinNadaEncima = async (): Promise<boolean> => {
    while (sigue() && abierto()) await unSegundo();
    return sigue();
  };
  const carga = pedir();
  // Sin esto salía además la cinta de versión nueva.
  void cargaOpcional(carga);
  try {
    return await carga;
  } catch (e) {
    if (!noLlego(e)) throw e;
    if (otraVez) {
      await unSegundo();
      if (sigue()) return traerLoDelEnlace(pedir, false, enlace);
    } else if ((await sinNadaEncima()) && !(await recargarUnaVez(() => {}, () => sigue() && !abierto())) && (await sinNadaEncima())) {
      // Un aviso solo: si la cinta de versión nueva estaba, este dice lo mismo.
      yaSeDijo();
      document.dispatchEvent(new CustomEvent("tinkazo:baja", { detail: Promise.reject(e) }));
    }
    return new Promise(() => {});
  }
}

function curarLasHojas(): void {
  const deLaPagina = new Set<EventTarget>(document.querySelectorAll("link[rel=stylesheet]"));
  const lista = document.querySelector<HTMLElement>("script[data-herramienta]")?.dataset;
  const suyas = `${lista?.herramienta} ${lista?.despues}`.split(" ");
  const curar = async (hoja: HTMLLinkElement, nombre: string, ruta: string): Promise<void> => {
    // Antes de abrir, y las que la herramienta pide al arrancar, se insiste. Las demás, una sola vez: las puede estar esperando un show.
    const insiste = document.body.dataset.vista !== "app" || suyas.includes(nombre);
    const corte = new AbortController();
    const fallar = (): void => void hoja.dispatchEvent(new Event("error"));
    // Quien la espera siempre oye un final, aunque la red se quede colgada. Con el primero, sea cual sea, no queda nada andando.
    const reloj = setTimeout(fallar, insiste ? TOPE_DE_UNA_HOJA_MS : TOPE_DE_UN_SHOW_MS);
    const terminar = (): void => {
      clearTimeout(reloj);
      corte.abort();
    };
    hoja.addEventListener("load", terminar, { once: true });
    hoja.addEventListener("error", terminar, { once: true });
    try {
      const r = await insistir(ruta, { cache: "reload", signal: corte.signal }, insiste ? VECES : 1);
      if (!r.ok) throw r.status;
      await r.arrayBuffer();
      if (corte.signal.aborted) return;
      // Poner la dirección la pide otra vez, y ahora está guardada. Primero se saca: Firefox no vuelve a pedir la misma, y no avisa nada.
      hoja.removeAttribute("href");
      hoja.href = ruta;
    } catch {
      if (!corte.signal.aborted) fallar();
    }
  };
  // En la ventana, que oye antes que nadie.
  window.addEventListener("error", (e) => {
    const hoja = e.target;
    if (!(hoja instanceof HTMLLinkElement) || hoja.rel !== "stylesheet" || deLaPagina.has(hoja) || hoja.dataset.otraVez !== undefined) return;
    const nombre = hoja.href.split("/").pop() ?? "";
    const ruta = `/assets/${encodeURIComponent(nombre)}`;
    if (new URL(ruta, location.href).href !== hoja.href) return;
    hoja.dataset.otraVez = "";
    e.stopImmediatePropagation();
    void curar(hoja, nombre, ruta);
  }, true);
}

if (typeof window !== "undefined") {
  mirarSiSeVa();
  curarLasHojas();
}
