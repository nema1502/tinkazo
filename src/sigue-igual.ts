import { getLang } from "./idioma";

/**
 * Una dirección de este sitio con el idioma y el tema que trae la de esta página, si trae alguno. Quien llegó con `?lang=en` y no eligió
 * nada sigue leyendo en inglés en la que se abre. Si después cambió de idioma con el botón, vale el de ahora.
 */
export function sigueIgual(a: string): string {
  const u = new URL(a, location.origin), q = new URLSearchParams(location.search), idioma = q.get("lang"), tema = q.get("theme");
  if (idioma === "es" || idioma === "en") u.searchParams.set("lang", getLang());
  if (tema === "light") u.searchParams.set("theme", "light");
  else if (tema === "dark") u.searchParams.set("theme", "dark");
  return u.pathname + u.search + u.hash;
}
