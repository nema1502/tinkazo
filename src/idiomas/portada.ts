import { cargaOpcional } from "../carga-opcional";
import { chooseLang, getLang, idiomaPreferido, initialLang, onLangChange, pintarMetas, pintarTextos, recordarIdioma, setLang, textos, type Idioma, type Textos } from "../idioma";

/**
 * La portada en portugués (#673).
 *
 * El portugués está solo en la portada, así que solo se pone mientras ella está a la vista: con su cabecera y su pie. Al abrir la
 * herramienta, que vive en la misma dirección, todo vuelve al español, y al volver a la portada se pone de nuevo. Las demás
 * páginas no cargan este archivo y se leen enteras en español, también para quien lo eligió. Así nadie lee una pantalla a medias.
 *
 * Va encima del español: `getLang()` sigue en "es" y los avisos de `onLangChange` no se disparan, porque la herramienta no cambió
 * y puede estar en uso cuando el portugués termina de bajar. Lo que se arma en la cabecera escucha `alPintarLaPortada`.
 */

/** Dónde se pinta. */
const ZONA = ".portada-only,body>header,body>footer";

/** Si la persona lee en portugués cuando se puede: lo eligió, lo pide la dirección o lo dice su navegador. */
let quiere = false;
let modulo: typeof import("./pt") | undefined;
/** Los textos en portugués, mientras están puestos. */
let encima: Textos | undefined;
const oyentes: Array<() => void> = [];

/** Si lo que está a la vista tiene su versión en portugués. */
export const hayPortugues = (): boolean => document.body.dataset.vista === "portada";

/** El idioma en que se lee lo que está a la vista. */
export const getIdioma = (): Idioma => (quiere && hayPortugues() ? "pt" : getLang());

/** Lo que dice una clave en portugués, si está puesto, la tiene y `donde` está en la portada, su cabecera o su pie. */
export function deEncima(key = "", donde?: Element): string | undefined {
  const v = encima && donde?.closest(ZONA) ? encima[key] : undefined;
  return typeof v === "string" ? v : undefined;
}

/** Se ejecuta cada vez que el portugués se pone o se saca. */
export function alPintarLaPortada(fn: () => void): void {
  oyentes.push(fn);
}

/** Pone o saca el portugués según lo que la persona quiere y lo que está a la vista. */
function acomodar(): void {
  const va = getIdioma() === "pt";
  const boton = document.getElementById("l-btn");
  if (boton) boton.textContent = getIdioma();
  if (va && !modulo) {
    // Mientras baja se lee en español. Si no baja, queda en español y se puede volver a elegir.
    void cargaOpcional(import("./pt")).then((m) => {
      modulo = m;
      if (!m) quiere = false;
      acomodar();
    });
    return;
  }
  if (va === !!encima) return;
  encima = va ? modulo?.textosPt(textos()) : undefined;
  const de = { ...textos(), ...encima };
  pintarTextos(de, ZONA);
  if (va) pintarMetas(de, "pt_BR", "es_BO");
  else if (getLang() === "en") pintarMetas(de, "en_US", "es_BO");
  else pintarMetas(de, "es_BO", "en_US");
  modulo?.marcarIdiomas(encima);
  for (const fn of oyentes) fn();
}

// Elegir español o inglés, desde donde sea, saca el portugués. Este oyente es el primero: `i18n.ts` importa este archivo.
onLangChange(() => {
  quiere = false;
  acomodar();
});

/** Lo que pasa al elegir un idioma de la lista: se cambia y se recuerda. */
export function elegirIdioma(l: Idioma): void {
  if (l !== "pt") return chooseLang(l);
  recordarIdioma(l);
  if (getLang() !== "es") setLang("es");
  quiere = true;
  acomodar();
}

/** El idioma con que arranca la página de la portada y la herramienta. */
export function arrancarIdioma(): void {
  setLang(initialLang());
  quiere = idiomaPreferido() === "pt";
  // Abrir la herramienta o volver a la portada cambia lo que está a la vista.
  new MutationObserver(acomodar).observe(document.body, { attributes: true, attributeFilter: ["data-vista"] });
  acomodar();
}
