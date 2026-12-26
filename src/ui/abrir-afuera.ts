/**
 * Abrir en el navegador: la salida de un toque desde el navegador de una app (Instagram, Facebook, TikTok, LinkedIn y los de
 * `enNavegadorDeApp` en `src/navegador.ts`), donde Google no deja entrar. Es un solo ayudante para todos los lugares que lo
 * necesitan, con su icono.
 *
 * - En Android, un enlace `intent://` que abre la misma dirección en Chrome. Si Chrome no está, el propio enlace trae la dirección
 *   de respaldo, que es esta misma página: si el navegador de la app la carga de nuevo, el intento queda anotado en la pestaña y
 *   la página vuelve con Compartir el enlace, o Copiar el enlace si no hay compartir (`RecuerdoDeAbrir`).
 * - En iPhone y iPad, `x-safari-https://` solo con iOS 17 o más y dentro de las apps que lo dejan (Instagram y las de Facebook).
 *   En las demás, el compartir del teléfono, que tiene Abrir en Safari.
 * - Copiar el enlace es el último respaldo: cuando no hay otro camino, cuando el otro navegador no se abrió (la página siguió a la
 *   vista) y no hay compartir del teléfono, o cuando el compartir falló. Nunca es la acción principal si hay otra.
 *
 * Por confirmar en aparatos de verdad: que el intent abra Chrome desde Instagram, Facebook, TikTok y LinkedIn en Android, y que
 * x-safari abra Safari desde Instagram y Facebook en iPhone con iOS 17 y 18. Si alguna app no lo deja, la página sigue a la vista,
 * el botón pasa a Copiar el enlace y nadie queda sin salida.
 *
 * Todo lo del navegador entra por `EntornoDeAbrir`, así se prueba sin abrir nada. Ir al otro navegador, compartir o copiar salen en
 * el mismo toque, antes de cualquier espera: varios navegadores solo lo dejan con el gesto de la persona.
 */
import { getLang } from "../idioma";
import { textoDeAbrir, type ClaveDeAbrir } from "./abrir-afuera-textos";
import { copiarTexto } from "./copiar-texto";
import { irAPagina } from "../se-va";

export type { ClaveDeAbrir } from "./abrir-afuera-textos";

/** Cómo se abre afuera en este aparato. */
export type ViaParaAbrir = "chrome" | "safari" | "compartir" | "copiar";

/**
 * Lo que pasó al tocar: `salio` (la página quedó oculta, se abrió el otro navegador), `no-salio` (siguió a la vista), `no-seguro` (la
 * página perdió el foco y no lo recuperó hasta el tope, pero nunca se ocultó: quizá se abrió el otro navegador y quizá solo hay un
 * diálogo o la cortina de avisos abiertos), `compartio` o `cancelo` (el compartir del teléfono), y `copiado` o `no-copio` (el respaldo).
 */
export type ResultadoDeAbrir = "salio" | "no-salio" | "no-seguro" | "compartio" | "cancelo" | "copiado" | "no-copio";

/** Lo que se supo de la página: `true` se fue, `false` sigue a la vista o se descargó, `"no-seguro"` perdió el foco sin ocultarse. */
export type SalidaDeLaPagina = boolean | "no-seguro";

export interface EntornoDeAbrir {
  ua: string;
  /** Va a un enlace del sistema (el intent de Android o el de Safari). */
  ir(enlace: string): void;
  /** El compartir del teléfono, si hay. */
  compartir?: (url: string) => Promise<void>;
  copiar(texto: string): Promise<boolean>;
  /** Espera hasta `ms` a que la página quede oculta. Contesta si se fue, si no, o si no se sabe (`SalidaDeLaPagina`). */
  seFue(ms: number): Promise<SalidaDeLaPagina>;
  /** Recuerda en la pestaña que un intento de salir volvió a cargar esta página. Sin esto, no se recuerda nada. */
  intento?: RecuerdoDeAbrir;
}

/**
 * Si el navegador de la app no puede abrir el otro, puede seguir la dirección de respaldo (esta misma página) o mostrar su página de
 * error. En los dos casos esta página se descarga y la persona vuelve a ver Abrir en el navegador, que haría lo mismo otra vez. Por
 * eso el intento se anota antes de salir y se borra si de verdad salió: si la página vuelve a cargar con la marca, ya no se intenta
 * y queda Copiar el enlace.
 */
export interface RecuerdoDeAbrir {
  anotar(url: string): void;
  olvidar(): void;
  /** Si un intento de abrir esta dirección hace poco terminó con la página cargada de nuevo acá. */
  volvio(url: string): boolean;
}

/**
 * El plazo cuenta hasta que empieza la navegación de respaldo, no hasta que termina de cargar.
 * Si la recarga empieza medio minuto después del toque, se intenta abrir de nuevo.
 */
export const VALE_LA_MARCA_MS = 30_000;

const CLAVE_DE_LA_MARCA = "tinkazo-abrir-afuera";

/** La marca en el almacén de la pestaña. Sin almacén (bloqueado o lleno), no recuerda nada y nada se rompe. */
export function recuerdoDeLaPestana(almacen: () => Storage | null = () => sessionStorage, ahora: () => number = Date.now): RecuerdoDeAbrir {
  const con = (f: (a: Storage) => void): void => {
    try {
      const a = almacen();
      if (a) f(a);
    } catch {
      // Sin almacén no hay marca: a lo sumo se intenta otra vez.
    }
  };
  return {
    anotar: (url) => con((a) => a.setItem(CLAVE_DE_LA_MARCA, JSON.stringify({ url, t: ahora() }))),
    olvidar: () => con((a) => a.removeItem(CLAVE_DE_LA_MARCA)),
    volvio: (url) => {
      let si = false;
      con((a) => {
        const m = JSON.parse(a.getItem(CLAVE_DE_LA_MARCA) ?? "null") as { url?: unknown; t?: unknown } | null;
        if (m?.url !== url || typeof m.t !== "number") return;
        const now = ahora();
        const age = now - m.t;
        si = age >= 0 && age < VALE_LA_MARCA_MS;
        if (!si) {
          // Si el navegador no da una hora de inicio válida, queda el plazo desde el toque.
          const start = globalThis.performance?.timeOrigin;
          si = Number.isFinite(start) && start > m.t && start <= now && start - m.t < VALE_LA_MARCA_MS;
        }
      });
      return si;
    },
  };
}

/**
 * Lo más que se espera a que el otro navegador tape la página antes de ofrecer otro camino. Chrome en frío, en un celular lento,
 * tarda más de tres segundos en pasar al frente.
 */
export const TOPE_PARA_SALIR_MS = 5_000;

/** Las apps de iPhone donde x-safari-https abre Safari: Instagram y las de Facebook (Facebook y Messenger). */
const SAFARI_DESDE = /\bInstagram\b|FBAN\/|FBAV\//u;

/** El separador de las partes de un intent de Android. */
const SEPARADOR_DEL_INTENT = String.fromCharCode(59);

/** La dirección, si es https. Cualquier otra (http, javascript:, data:) no se abre afuera. */
function direccionSegura(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/**
 * Lo que va después del servidor: la ruta, y la consulta y el fragmento detrás de su propio signo. Así lo que trae el enlace (los
 * datos de una campaña o un cupón) solo puede quedar en la consulta o en el fragmento, nunca cambiar a qué servidor se va.
 */
function despuesDelServidor(u: URL): string {
  const consulta = u.search.length > 1 ? `?${u.search.slice(1)}` : "";
  const fragmento = u.hash.length > 1 ? `#${u.hash.slice(1)}` : "";
  return `${u.pathname}${consulta}${fragmento}`;
}

/**
 * El intent de Android que abre la dirección en Chrome. El intent se lee desde el último numeral, así que el de la dirección (la
 * clave de una campaña o un cupón) queda adentro de ella. El respaldo va codificado entero: ni su numeral ni sus punto y coma
 * cortan el intent.
 */
export function enlaceParaChrome(url: string): string | null {
  const u = direccionSegura(url);
  if (!u) return null;
  // Las partes del intent van separadas por un punto y coma, que no es texto para leer: se juntan acá.
  const partes = ["Intent", "scheme=https", "package=com.android.chrome", `S.browser_fallback_url=${encodeURIComponent(`https://${u.host}${despuesDelServidor(u)}`)}`, "end"];
  return `intent://${u.host}${despuesDelServidor(u)}#${partes.join(SEPARADOR_DEL_INTENT)}`;
}

/** El enlace que abre la dirección en Safari desde otra app (iOS 17 o más). */
export function enlaceParaSafari(url: string): string | null {
  const u = direccionSegura(url);
  return u ? `x-safari-https://${u.host}${despuesDelServidor(u)}` : null;
}

/** La versión de iOS o iPadOS, o null si no es un iPhone, un iPad ni un iPod. */
function versionDeIos(ua: string): number | null {
  if (!/\b(?:iPhone|iPad|iPod)\b/u.test(ua)) return null;
  const v = /\bOS (\d+)_/u.exec(ua);
  return v ? Number(v[1]) : 0;
}

/** El camino de este aparato, del mejor al último respaldo. */
export function viaParaAbrir(ua: string, puedeCompartir: boolean): ViaParaAbrir {
  if (/\bAndroid\b/iu.test(ua)) return "chrome";
  const ios = versionDeIos(ua);
  if (ios !== null && ios >= 17 && SAFARI_DESDE.test(ua)) return "safari";
  return puedeCompartir ? "compartir" : "copiar";
}

/** Abre la dirección afuera por el mejor camino de este aparato y dice qué pasó. */
export function abrirAfuera(url: string, e: EntornoDeAbrir = entornoDelNavegador()): Promise<ResultadoDeAbrir> {
  const via = viaParaAbrir(e.ua, typeof e.compartir === "function");
  // Si un intento ya volvió a cargar esta página, no se repite: se pasa al compartir o a copiar.
  const enlace = e.intento?.volvio(url) ? null : via === "chrome" ? enlaceParaChrome(url) : via === "safari" ? enlaceParaSafari(url) : null;
  if (enlace) {
    e.intento?.anotar(url);
    try {
      e.ir(enlace);
    } catch {
      return Promise.resolve("no-salio");
    }
    return e.seFue(TOPE_PARA_SALIR_MS).then(
      (si): ResultadoDeAbrir => {
        // Solo lo seguro borra la marca: si no se sabe, queda, y la página que vuelva a cargar no repite el intento.
        if (si === true) e.intento?.olvidar();
        return si === true ? "salio" : si === "no-seguro" ? "no-seguro" : "no-salio";
      },
      (): ResultadoDeAbrir => "no-salio",
    );
  }
  return compartirOCopiar(url, e);
}

/** El compartir del teléfono, que tiene Abrir en el navegador, y si no hay o falla, copiar. Sale en el mismo toque. */
export function compartirOCopiar(url: string, e: EntornoDeAbrir): Promise<ResultadoDeAbrir> {
  const copiar = (): Promise<ResultadoDeAbrir> =>
    e.copiar(url).then(
      (si) => (si ? "copiado" : "no-copio"),
      () => "no-copio",
    );
  if (e.compartir) {
    let compartido: Promise<void>;
    try {
      compartido = e.compartir(url);
    } catch (error) {
      compartido = Promise.reject(error);
    }
    return compartido.then(
      () => "compartio",
      // Cerrar el compartir llega como AbortError. En algunos navegadores DOMException no es un Error: se mira el nombre.
      (error: unknown) => ((error as { name?: unknown } | null)?.name === "AbortError" ? "cancelo" : copiar()),
    );
  }
  return copiar();
}

/**
 * Espera a que la página quede oculta, con tope, y dice qué se supo (`SalidaDeLaPagina`).
 *
 * - `true`: la página quedó oculta y sigue viva, el otro navegador la tapó. Una página que se descarga (`pagehide`) también queda
 *   oculta, antes o después de `pagehide` según el navegador: por eso la oculta se confirma en la vuelta siguiente, cuando ya habría
 *   llegado `pagehide`. Si se descarga, el navegador de la app se quedó y cargó otra cosa en su lugar (la dirección de respaldo o su
 *   página de error), y eso no es salir.
 * - `false`: la página se descargó, o el foco se fue y volvió antes del tope sin ocultarse (un diálogo o un selector de apps que se
 *   cerró), o llegó el tope sin que pasara nada.
 * - `true` también cuando el foco se fue y volvió pasado el tope sin que la página se ocultara: la persona estuvo afuera más que el
 *   tope y volvió, y decirle que no se abrió sería un falso fracaso.
 * - `"no-seguro"`: el foco se fue y sigue sin volver al llegar el tope, sin que la página se ocultara. Varios navegadores de apps no
 *   ocultan la página cuando otra app pasa al frente, pero sí le sacan el foco. Eso puede ser el otro navegador o un diálogo del
 *   sistema o la cortina de avisos que siguen abiertos: no se toma por salida. Quien lo usa deja a la vista otro camino, con una
 *   línea que dice si no se abrió, sin afirmarlo, y no borra la marca del intento. Cuando el foco vuelve, esa línea se retira
 *   (`vigilarQueSePaseAlOtro`): la persona volvió y no sabemos qué vio afuera.
 *
 * El tope se mide también con la hora de verdad: un navegador de app puede congelar sus relojes mientras la página no se ve, y el
 * tope no suena. Al volver el foco o la vista se compara con la hora de verdad: pasado el tope, el foco que vuelve cuenta como salida
 * y la vista que vuelve, sin foco perdido, como que no se abrió.
 */
export function seFueLaPagina(ms: number): Promise<SalidaDeLaPagina> {
  return new Promise((listo) => {
    const inicio = Date.now();
    let reloj: ReturnType<typeof setTimeout> | undefined;
    let hecho = false;
    // Perder el foco es un indicio, no una confirmación.
    let sinFoco = false;
    // La página estuvo oculta: un navegador de app que congela sus relojes no deja sonar el aviso de que se ocultó antes de volver.
    let estuvoOculta = false;
    const terminar = (salida: SalidaDeLaPagina): void => {
      if (hecho) return;
      hecho = true;
      clearTimeout(reloj);
      document.removeEventListener("visibilitychange", alCambiar);
      window.removeEventListener("pagehide", alIrse);
      window.removeEventListener("blur", alPerderElFoco);
      window.removeEventListener("focus", alVolverElFoco);
      listo(salida);
    };
    const alTope = (): void => terminar(sinFoco ? "no-seguro" : false);
    const pasoElTope = (): boolean => Date.now() - inicio >= ms;
    const alCambiar = (): void => {
      if (document.visibilityState === "hidden") {
        estuvoOculta = true;
        setTimeout(() => terminar(true), 0);
      } else if (estuvoOculta) terminar(true);
      else if (pasoElTope()) alTope();
    };
    const alPerderElFoco = (): void => {
      sinFoco = true;
    };
    const alVolverElFoco = (): void => {
      if (!sinFoco || document.visibilityState === "hidden") return;
      // Si el foco volvió antes del tope, no se fue. Si volvió pasado el tope (el reloj estaba congelado), la persona estuvo afuera más
      // que el tope y volvió: casi seguro fue al otro navegador, y decirle que no se abrió sería un falso fracaso.
      terminar(pasoElTope());
    };
    const alIrse = (): void => terminar(false);
    document.addEventListener("visibilitychange", alCambiar);
    window.addEventListener("pagehide", alIrse);
    window.addEventListener("blur", alPerderElFoco);
    window.addEventListener("focus", alVolverElFoco);
    reloj = setTimeout(alTope, ms);
  });
}

/** Cuánto se vigila, después del aviso de que no se abrió, que el otro navegador pase al frente (Chrome lento). */
export const VIGILA_EL_AVISO_MS = 10_000;

/**
 * Con el aviso de que no se abrió a la vista, vigila si la persona pasó al otro navegador o volvió de él, y entonces llama a `alPasar`
 * para que retire el aviso. Devuelve cómo soltarla, que quien la usa llama en el primer toque de sus botones.
 *
 * - Si de verdad no se abrió (`sinSaberlo` falso), con Chrome lento el otro navegador puede pasar al frente un poco después: se mira
 *   que la página pierda el foco o se oculte, solo por un rato (`VIGILA_EL_AVISO_MS`). Pasado ese rato el aviso es de la persona y no
 *   se borra por cualquier cosa, como bajar la cortina de avisos.
 * - Si no se sabía (`sinSaberlo`, la página ya había perdido el foco), el aviso se puso con la persona afuera: se retira cuando el
 *   foco o la vista vuelven, sin plazo. Volver no dice que no se abrió.
 */
export function vigilarQueSePaseAlOtro(sinSaberlo: boolean, alPasar: () => void): () => void {
  const evento = sinSaberlo ? "focus" : "blur";
  const estado: DocumentVisibilityState = sinSaberlo ? "visible" : "hidden";
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const soltar = (): void => {
    clearTimeout(reloj);
    window.removeEventListener(evento, pasar);
    document.removeEventListener("visibilitychange", alCambiar);
  };
  function pasar(): void {
    soltar();
    alPasar();
  }
  function alCambiar(): void {
    if (document.visibilityState === estado) pasar();
  }
  window.addEventListener(evento, pasar);
  document.addEventListener("visibilitychange", alCambiar);
  if (!sinSaberlo) reloj = setTimeout(soltar, VIGILA_EL_AVISO_MS);
  return soltar;
}

/** El entorno de verdad: el texto del navegador, la dirección de la página, el compartir del teléfono y el portapapeles. */
export function entornoDelNavegador(copiar: (texto: string) => Promise<boolean> = copiarTexto): EntornoDeAbrir {
  const compartir = typeof navigator !== "undefined" && typeof navigator.share === "function" ? (url: string) => navigator.share({ url }) : undefined;
  return {
    ua: typeof navigator === "undefined" ? "" : navigator.userAgent,
    ir: irAPagina,
    ...(compartir ? { compartir } : {}),
    copiar,
    seFue: seFueLaPagina,
    intento: recuerdoDeLaPestana(),
  };
}

const SVG = "http://www.w3.org/2000/svg";

/** El icono de abrir afuera: un recuadro con la salida arriba a la derecha. El lector de pantalla no lo lee. */
function icono(): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "abrir-afuera-icono");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.style.flexShrink = "0";
  svg.style.verticalAlign = "-4px";
  svg.style.marginInlineEnd = "8px";
  for (const d of ["M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"]) {
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

/** Pone el icono al principio del botón, una sola vez. */
export function ponerIconoDeAbrir(boton: HTMLElement): void {
  if (!boton.querySelector(":scope > svg.abrir-afuera-icono")) boton.prepend(icono());
}

/** Cambia el texto del botón sin perder el icono. */
function rotular(boton: HTMLElement, texto: string): void {
  const svg = boton.querySelector<SVGSVGElement>(":scope > svg.abrir-afuera-icono") ?? icono();
  boton.replaceChildren(svg, texto);
}

/** El enlace a la vista, en un solo campo de solo lectura con su nombre y ya elegido: se copia manteniéndolo apretado. */
function mostrarElEnlace(lugar: HTMLElement, enlace: string, nombre: string): void {
  let campo = lugar.querySelector<HTMLInputElement>("input[data-abrir-enlace]");
  if (!campo) {
    campo = document.createElement("input");
    campo.type = "url";
    campo.readOnly = true;
    campo.dataset.abrirEnlace = "";
    campo.addEventListener("focus", () => campo?.select());
    lugar.append(campo);
  }
  campo.setAttribute("aria-label", nombre);
  campo.value = enlace;
  campo.focus();
  campo.select();
}

export interface OpcionesDeAbrir {
  boton: HTMLButtonElement;
  /** La línea donde se dice qué pasó (con `role="status"` puesto por quien la arma). */
  estado?: HTMLElement | null;
  /** Dónde queda el enlace a la vista si nada copió. Por defecto, junto al botón. */
  lugar?: HTMLElement | null;
  /** La dirección que se abre. Por defecto, la de esta página. */
  enlace?: () => string;
  /** Los textos de quien lo pone. Por defecto, los de este ayudante en el idioma de la página. */
  tx?: (clave: ClaveDeAbrir) => string;
  entorno?: EntornoDeAbrir;
  alTerminar?: (r: ResultadoDeAbrir) => void;
}

/**
 * Arma el botón Abrir en el navegador: su icono, su texto y lo que hace al tocarlo. Si el otro navegador no se abrió, el mismo
 * botón pasa a Compartir el enlace donde hay compartir del teléfono y, si no, a Copiar el enlace, y si nada copia, el enlace queda a la vista para copiarlo a mano. Sin otro camino que copiar, el
 * botón dice Copiar el enlace desde el principio: no promete abrir lo que no puede.
 */
export interface ControlDeAbrir {
  /** Vuelve a escribir el botón y la última línea en el idioma de ahora, sin cambiar en qué quedó. */
  repintar(): void;
}

export function montarAbrirAfuera(o: OpcionesDeAbrir): ControlDeAbrir {
  const e = o.entorno ?? entornoDelNavegador();
  const tx = o.tx ?? ((c: ClaveDeAbrir) => textoDeAbrir(c, getLang() === "en" ? "en" : "es"));
  const enlace = o.enlace ?? (() => location.href);
  const b = o.boton;
  b.type = "button";
  const volvio = e.intento?.volvio(enlace()) === true;
  /** Lo que hace el próximo toque: abrir afuera, el compartir del teléfono (si no se abrió y hay) o copiar. */
  const via = viaParaAbrir(e.ua, typeof e.compartir === "function");
  let modo: "abrir" | "compartir" | "copiar" = via === "copiar" ? "copiar" : "abrir";
  /** Donde lo único que hay es el compartir del teléfono: el botón dice Abrir en el navegador, pero no hay nada que esperar. */
  const soloCompartir = via === "compartir";
  let ocupado = false;
  let dicho: ClaveDeAbrir | null = null;
  /** Lo que dice el botón: Abriendo el navegador mientras se espera, y si no, lo que hace el próximo toque. */
  const etiqueta = (): ClaveDeAbrir => (ocupado && modo === "abrir" && !soloCompartir ? "abriendo" : modo);
  const decir = (clave: ClaveDeAbrir | null): void => {
    dicho = clave;
    if (o.estado) o.estado.textContent = clave ? tx(clave) : "";
  };
  const rotularElBoton = (): void => {
    if (ocupado && modo === "abrir" && !soloCompartir) b.setAttribute("aria-busy", "true");
    else b.removeAttribute("aria-busy");
    rotular(b, tx(etiqueta()));
  };
  /** No se abrió, o no se sabe: el compartir del teléfono va antes que copiar, porque tiene Abrir en el navegador. */
  const pasarAlRespaldo = (): void => {
    modo = e.compartir ? "compartir" : "copiar";
    decir(modo === "compartir" ? "noSalioCompartir" : "noSalio");
  };
  // Con Chrome lento el aviso de que no se abrió llega aunque sí se abrió, un poco después, y quien abrió el otro navegador y vuelve
  // no tiene que ver que no se abrió. Si la página se oculta o pierde el foco poco después del aviso, o el foco vuelve cuando no se
  // sabía, la línea se borra, el botón vuelve a Abrir en el navegador y la marca del intento se olvida (`vigilarQueSePaseAlOtro`).
  let soltarElAviso: (() => void) | null = null;
  const vigilarElAviso = (sinSaberlo: boolean): void => {
    soltarElAviso?.();
    soltarElAviso = vigilarQueSePaseAlOtro(sinSaberlo, () => {
      soltarElAviso = null;
      // Si el botón ya salió de la página (se cerró el diálogo), no hay nada que retirar ni marca que borrar.
      if (!b.isConnected || ocupado || (dicho !== "noSalio" && dicho !== "noSalioCompartir")) return;
      modo = "abrir";
      decir(null);
      rotularElBoton();
      e.intento?.olvidar();
    });
  };
  // La página volvió a cargar después de intentar salir: no se abrió, y se dice.
  if (volvio) pasarAlRespaldo();
  rotularElBoton();
  const terminar = (r: ResultadoDeAbrir, url: string): void => {
    ocupado = false;
    if (dicho === "abriendo") decir(null);
    if (r === "no-salio" || r === "no-seguro") {
      pasarAlRespaldo();
      vigilarElAviso(r === "no-seguro");
    } else if (r === "cancelo" && soloCompartir && modo === "abrir") {
      // Cerró el compartir del teléfono sin elegir nada: la línea dice qué hacer, y el botón sigue siendo el mismo.
      decir("noSalioCompartir");
    } else if (modo !== "copiar" && (r === "copiado" || r === "no-copio")) {
      // El compartir falló y ya se copió, o la marca de un intento anterior mandó a copiar: el botón queda en Copiar el enlace, que
      // es lo que anda en este aparato.
      modo = "copiar";
    }
    rotularElBoton();
    if (r === "copiado") decir("copiado");
    else if (r === "no-copio") {
      decir("noCopio");
      const lugar = o.lugar ?? b.parentElement;
      if (lugar) mostrarElEnlace(lugar, url, tx("enlace"));
    }
    o.alTerminar?.(r);
  };
  b.addEventListener("click", () => {
    if (ocupado) return;
    ocupado = true;
    // Con un toque la persona ya hizo su parte: el aviso de antes no se retira solo.
    soltarElAviso?.();
    soltarElAviso = null;
    const url = enlace();
    // Abrir puede tardar hasta el tope: el botón y su línea lo dicen desde el toque. Ir al otro navegador sale en este mismo toque.
    if (modo === "abrir" && !soloCompartir) {
      rotularElBoton();
      decir("abriendo");
    }
    const hecho =
      modo === "copiar"
        ? e.copiar(url).then(
            (si): ResultadoDeAbrir => (si ? "copiado" : "no-copio"),
            (): ResultadoDeAbrir => "no-copio",
          )
        : modo === "compartir"
          ? compartirOCopiar(url, e)
          : abrirAfuera(url, e);
    void hecho.then((r) => terminar(r, url));
  });
  return {
    repintar: () => {
      rotularElBoton();
      if (dicho) decir(dicho);
    },
  };
}
