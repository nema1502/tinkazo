/**
 * Contar visitas, nunca personas ni nombres.
 *
 * Es la analítica de Vercel: qué página se abrió, desde qué país y en qué tipo
 * de equipo, sin cookies. Su script manda la dirección entera, y en el
 * comprobante y en la lista la dirección lleva los nombres después del `#`.
 * Por eso la dirección se corta antes de mandarse: queda el origen y la ruta,
 * sin `?…` ni `#…`. Si no se puede cortar, la visita no se cuenta.
 *
 * Solo corre en tinkazo.app: ni en localhost, ni en las vistas previas, ni en
 * las pruebas (el script de Vercel tampoco cuenta a un navegador automatizado).
 * Si el navegador pide que no lo sigan, no se carga. Los términos lo dicen en
 * "Y además"; si esto cambia, cambian ellos.
 */

import { cargaOpcional } from "./carga-opcional";
import { noContar, puedeContar as shouldCount } from "./no-contar";
export { shouldCount };
const SCRIPT = "/_vercel/insights/script.js";

/**
 * La dirección hasta la ruta: lo que va después (`?…`, `#…`) no sale. Un
 * enlace corto (`/c/<id>`) se cuenta como `/c/`: su id no tiene por qué
 * quedar anotado en ningún lado. Una dirección con nombre (`/<nombre>`), como
 * `/n/`: el nombre abre un evento y lo eligió otra persona. Las páginas
 * llevan punto en su ruta, menos las de esta lista.
 */
export function cleanUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname.replace(/^\/([cv])\/.*/, "/$1/").replace(/^\/(?!(en|blog|prueba|c|v|vivo)\/?$)[^/.]+[/.]?$/, "/n/");
  } catch {
    return "";
  }
}

/** El filtro que ve cada visita antes de salir. `null` la descarta. */
export function beforeSend<T extends { url: string }>(visit: T): T | null {
  if (noContar()) return null;
  const url = cleanUrl(visit.url);
  return url ? { ...visit, url } : null;
}

type Va = (command: string, arg?: unknown) => void;

/** Si esta página está dentro de un marco de otra. Si el navegador no deja mirarlo, se toma por sí. */
function estaEnUnMarco(): boolean {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

/** Carga el contador, con el filtro puesto antes de que corra. */
export function countVisits(): void {
  if (!shouldCount(location, navigator, estaEnUnMarco())) return;
  // Una página prerenderizada (las de lectura se adelantan cuando el mouse se
  // posa sobre su enlace) todavía no la vio nadie: se cuenta si se muestra.
  if ((document as Document & { prerendering?: boolean }).prerendering) {
    document.addEventListener("prerenderingchange", () => countVisits(), { once: true });
    return;
  }
  const w = window as unknown as { va?: Va; vaq?: unknown[][] };
  // La cola que lee el script al cargar: el filtro tiene que estar antes de la
  // primera visita, que se manda apenas el script corre.
  w.va ??= (...args: unknown[]) => {
    (w.vaq ??= []).push(args);
  };
  w.va("beforeSend", beforeSend);
  if (document.head.querySelector(`script[src="${SCRIPT}"]`)) return;
  const s = document.createElement("script");
  s.src = SCRIPT;
  s.defer = true;
  document.head.appendChild(s);
  // Nuestro propio conteo, apagado (#855). Va acá para que cada visita se cuente una sola vez, con las mismas reglas.
  if (import.meta.env.VITE_VISITAS === "1") void cargaOpcional(import("./visitas").then((m) => m.recordVisit(cleanUrl(location.href))));
}
