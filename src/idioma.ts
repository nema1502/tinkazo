import { cargaOpcional } from "./carga-opcional";
import { ponerHtml } from "./textos-html";

/** Los dos idiomas que están enteros: en uno de los dos está escrito todo. */
export type Lang = "es" | "en";

/** Los que se pueden elegir. El portugués está solo en la portada y va encima del español (`src/idiomas/portada.ts`, #673). */
export type Idioma = Lang | "pt";

/** Lo que una página puede mostrar, en un idioma: cadenas y, en la herramienta, funciones y variantes. */
export type Textos = Record<string, unknown>;

/**
 * El idioma, sin el diccionario.
 *
 * Elegir idioma, recordarlo y pintar los `data-i` no necesita las ~870 claves
 * de `i18n.ts`, que eran el 94 % del código común de cada página: las de
 * lectura y la de verificar bajaban la narración de doce juegos para mostrar
 * unos cuantos títulos. Ahora cada una trae en su HTML solo los textos que usa
 * (`<script id="textos">`, lo arma `vite.config.ts` al construir) y este
 * archivo los pinta. La herramienta registra el diccionario entero desde
 * `i18n.ts`, y ahí `T` y `t()` siguen igual.
 */

let dicts: Record<Lang, Textos> = { es: {}, en: {} };
let current: Lang = "es";
const listeners: Array<(l: Lang) => void> = [];

/** El idioma en que está la página. Con la portada en portugués, el español: ahí van las fechas y los números. */
export const getLang = (): Lang => current;

/** El diccionario con que se pinta. `i18n.ts` registra el entero; una página, el suyo. */
export function usarTextos(d: Record<Lang, Textos>): void {
  dicts = d;
}

/** Los textos de la página en un idioma (por defecto, el de ahora). */
export const textos = (l: Lang = current): Textos => dicts[l];

/**
 * Los textos que vienen en el HTML de la página, en `<script type="application/json" id="textos">`.
 * Sin ese bloque la página queda con el texto del markup, en español.
 */
export function textosDeLaPagina(): void {
  const el = document.getElementById("textos");
  // Solo el bloque de datos que pone el armado: otro elemento con el mismo id no trae los textos.
  if (!(el instanceof HTMLScriptElement) || el.type !== "application/json" || !el.textContent) return;
  try {
    usarTextos(JSON.parse(el.textContent) as Record<Lang, Textos>);
  } catch {
    /* sin textos, el markup */
  }
}

/** Cadena del diccionario de la página. Si falta, la clave misma (y se avisa en desarrollo). */
export function texto(key: string): string {
  const v = dicts[current][key];
  if (typeof v === "string") return v;
  if (import.meta.env.DEV) console.warn(`[idioma] falta "${key}" en los textos de esta página`);
  return key;
}

/** Se ejecuta después de cada cambio de idioma (textos que no viven en `data-i`). */
export function onLangChange(fn: (l: Lang) => void): void {
  listeners.push(fn);
}

const LANG_KEY = "tinkazo.lang";

/** Si quien abre la página es un rastreador de buscador o de vista previa (por el nombre con que se presenta el navegador). */
export function esRastreador(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  return /google(bot|other|-inspect)|bingbot|bingpreview|duckduckbot|slurp|baiduspider|yandex(bot|images)?|applebot|facebookexternalhit|twitterbot|linkedinbot|slackbot|telegrambot|chrome-lighthouse|petalbot|semrushbot|ahrefsbot/i.test(ua);
}

/** El idioma del sitio que dice una marca como "pt-BR" o "en", o nada si no es ninguno de los tres. */
const conocido = (marca: string | null): Idioma | undefined => /^(?:es|en|pt)(?![a-z])/i.exec(marca ?? "")?.[0].toLowerCase() as Idioma | undefined;

/**
 * El idioma que prefiere quien abre la página: el de la URL (`?lang=`), si no
 * el que eligió, si no el que pidió la URL con que entró a esta pestaña, y si
 * no el del navegador. Antes "/" solo
 * miraba la URL y las páginas de lectura solo el navegador, así que quien
 * apretaba EN en la portada volvía al español al entrar a Juegos.
 */
export function idiomaPreferido(): Idioma {
  const q = conocido(new URLSearchParams(location.search).get("lang"));
  if (q) {
    // Los enlaces del sitio no lo llevan: lo recuerda esta pestaña, para quien todavía no eligió ninguno. Una página metida adentro
    // de otra (la vista previa de una campaña) comparte la pestaña y no le cambia el idioma a la de afuera.
    try {
      if (parent === window) sessionStorage.setItem(LANG_KEY, q);
    } catch {
      /* vale igual en esta página */
    }
    return q;
  }
  // Quien rastrea el sitio para el buscador abre con un navegador en inglés: sin esto, la portada y las páginas de
  // lectura le saldrían en inglés en la misma dirección en que las personas la leen en español. Los rastreadores
  // reciben el español, que es el idioma de la dirección limpia; el inglés lo piden con `?lang=en` y el portugués, con `?lang=pt`.
  if (esRastreador()) return "es";
  try {
    const s = conocido(localStorage.getItem(LANG_KEY)) ?? conocido(sessionStorage.getItem(LANG_KEY));
    if (s) return s;
  } catch {
    /* sin almacenamiento, el navegador decide */
  }
  return conocido(navigator.language) ?? "es";
}

/**
 * El idioma con que arranca cualquier página, siempre uno de los que están enteros: quien prefiere portugués la lee en español,
 * y no a medias. La portada, que sí está traducida, lo pone encima después (`src/idiomas/portada.ts`).
 */
export const initialLang = (): Lang => (idiomaPreferido() === "en" ? "en" : "es");

/**
 * Guarda lo que la persona eligió, para las otras páginas y la próxima visita. Por acá pasan todos los lugares donde se elige: la
 * dirección deja de pedir el idioma con que se entró, o al recargar volvería el que la persona acaba de cambiar.
 */
export function recordarIdioma(l: Idioma): void {
  try {
    const u = new URL(location.href);
    if (u.searchParams.has("lang")) {
      u.searchParams.delete("lang");
      history.replaceState(history.state, "", u);
    }
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* se cambia igual, solo que no se recuerda */
  }
}

/** Lo que pasa al elegir un idioma: se cambia y se recuerda para las otras páginas. */
export function chooseLang(l: Lang): void {
  recordarIdioma(l);
  setLang(l);
}

/**
 * El botón del idioma de la cabecera (`#l-btn`), en todas las páginas. La lista baja recién al tocarlo (`src/ui/idiomas.ts`):
 * la página del celular está en su tope de peso. Mientras baja el botón lo dice, y otro toque no cuenta: abriría la lista para
 * cerrarla enseguida. Con mala señal se espera: el idioma no cambia solo por tardar, y a los ocho segundos el botón queda libre
 * para tocarlo de nuevo. Solo si la lista no se puede bajar el toque hace lo único que queda: pasa al inglés, y de cualquier
 * otro idioma al español.
 */
export function iniciarSelector(elegir: (l: Lang) => void = chooseLang): void {
  const boton = document.getElementById("l-btn");
  boton?.addEventListener("click", () => {
    if (boton.ariaBusy) return;
    boton.ariaBusy = "true";
    // Safari no le da el foco a un botón tocado, y la lista se abre solo si la persona sigue en él.
    boton.focus();
    void Promise.race([cargaOpcional(import("./ui/idiomas")), new Promise<null>((r) => setTimeout(r, 8000, null))]).then((m) => {
      boton.ariaBusy = null;
      if (m) m.alternarIdiomas(boton);
      else if (m !== null && document.activeElement === boton) elegir(boton.textContent === "es" ? "en" : "es");
    });
  });
}

/**
 * El título y la descripción que una página de sorteo dice de sí misma en un
 * idioma. Su `<html>` pide las claves (`data-titulo-clave` y `data-desc-clave`)
 * y el diccionario las trae en los dos idiomas. Una página sin claves no dice
 * nada, y queda como está escrita.
 */
export function metasDePagina(dict: Textos, ds: DOMStringMap): { titulo?: string; desc?: string } {
  const titulo = ds.tituloClave ? dict[ds.tituloClave] : undefined;
  const desc = ds.descClave ? dict[ds.descClave] : undefined;
  return {
    ...(typeof titulo === "string" ? { titulo } : {}),
    ...(typeof desc === "string" ? { desc } : {}),
  };
}

/** Pone el `content` de una etiqueta `meta` si la página la trae. */
function fijarMeta(selector: string, valor: string): void {
  document.querySelector<HTMLMetaElement>(selector)?.setAttribute("content", valor);
}

/** Escribe en la página los textos de `de`, o solo en lo que está adentro de `zona`. */
export function pintarTextos(de: Textos, zona?: string): void {
  // Las claves con variantes se saltan: el markup nunca las usa.
  const pintar = (atributo: string, poner: (el: HTMLElement, v: string) => void): void =>
    document.querySelectorAll<HTMLElement>(`[${atributo}]`).forEach((el) => {
      const v = de[el.getAttribute(atributo) ?? ""];
      if (typeof v === "string" && (!zona || el.closest(zona))) poner(el, v);
    });
  pintar("data-i", (el, v) => void (el.textContent = v));
  pintar("data-i-html", ponerHtml);
  pintar("data-i-ph", (el, v) => void ((el as HTMLInputElement).placeholder = v));
  pintar("data-i-title", (el, v) => void (el.title = v));
  pintar("data-i-aria", (el, v) => el.setAttribute("aria-label", v));
  pintar("data-i-alt", (el, v) => void ((el as HTMLImageElement).alt = v));
}

/** Lo que la página dice de sí misma afuera de ella: su título, su descripción y el idioma de lo que se comparte. */
export function pintarMetas(de: Textos, locale: string, alternativa: string): void {
  // La etiqueta og:locale dice el idioma de la página y la alternativa, el otro.
  fijarMeta('meta[property="og:locale"]', locale);
  fijarMeta('meta[property="og:locale:alternate"]', alternativa);
  // Las páginas de sorteo dicen su título y su descripción en el idioma de la
  // página. Las etiquetas og: y twitter: no se tocan: la vista previa al
  // compartir queda como está escrita en el HTML, en español, porque quien la
  // lee (un chat, un foro) no corre el script.
  const { titulo, desc } = metasDePagina(de, document.documentElement.dataset);
  if (titulo !== undefined) document.title = titulo;
  if (desc !== undefined) fijarMeta('meta[name="description"]', desc);
}

export function setLang(l: Lang): void {
  current = l;
  document.documentElement.lang = l;
  const boton = document.getElementById("l-btn");
  if (boton) boton.textContent = l;
  pintarTextos(dicts[l]);
  if (l === "en") pintarMetas(dicts[l], "en_US", "es_BO");
  else pintarMetas(dicts[l], "es_BO", "en_US");
  for (const fn of listeners) fn(l);
}
