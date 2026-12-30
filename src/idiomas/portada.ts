import { cargaOpcional } from "../carga-opcional";
import { getLang, idiomaPreferido, onLangChange, pintarMetas, pintarTextos, recordarIdioma, setLang, textos, type Idioma, type Lang, type Textos } from "../idioma";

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
  reponer();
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

type Pedir = (l: Lang) => Promise<Textos | undefined>;
let pedido: Pedir | undefined;
/**
 * Los textos de la portada que ya bajaron, por idioma. El diccionario de la página puede cambiar debajo: con el primer roce en Entrar baja
 * la cuenta, que registra el suyo, sin los textos de la cara nueva. Por eso se vuelven a poner antes de cada pintada, y no se mira el
 * diccionario para saber si están.
 */
const traidos: Partial<Record<Lang, Textos>> = {};
function reponer(): void {
  if (!pedido) return;
  for (const l of ["es", "en"] as const) if (traidos[l]) Object.assign(textos(l), traidos[l]);
}
let turno = 0;
let observando = false;
let enCamino: Idioma | undefined;

/** Con la herramienta abierta ya están todos. Mientras tanto se conserva el idioma anterior, entero, hasta tener el nuevo. */
function cuandoEste(l: Idioma, pintar: () => void): void | Promise<void> {
  const base = l === "en" ? "en" : "es";
  const este = ++turno;
  reponer();
  if (!pedido || traidos[base]) return pintar();
  return pedido(base).then((datos) => {
    if (!datos) return; // La herramienta toma el relevo con el diccionario completo.
    traidos[base] = datos;
    // Si la herramienta llegó antes, o la persona ya eligió otro, no se pinta encima.
    if (este !== turno) return;
    reponer();
    pintar();
  });
}

/** Lo que pasa al elegir un idioma de la lista: se cambia y se recuerda. */
export function elegirIdioma(l: Idioma): void {
  // La intención ya es firme aunque sus textos demoren. Una navegación no debe reponer el ?lang anterior.
  recordarIdioma(l);
  enCamino = l;
  void cuandoEste(l, () => {
    enCamino = undefined;
    if (l !== "pt") return setLang(l);
    if (getLang() !== "es") setLang("es");
    quiere = true;
    acomodar();
  });
}

/** El idioma con que arranca la página de la portada y la herramienta. */
export function arrancarIdioma(pedir?: Pedir): void | Promise<void> {
  pedido = pedir;
  const idioma = enCamino ?? (observando ? (quiere ? "pt" : getLang()) : idiomaPreferido());
  return cuandoEste(idioma, () => {
    enCamino = undefined;
    setLang(idioma === "en" ? "en" : "es");
    quiere = idioma === "pt";
    // La herramienta repinta con su diccionario completo sin duplicar la escucha.
    if (!observando) new MutationObserver(acomodar).observe(document.body, { attributes: true, attributeFilter: ["data-vista"] });
    observando = true;
    acomodar();
  });
}
