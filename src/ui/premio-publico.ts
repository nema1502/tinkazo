import { sinGrabar } from "../ensayo-modo";
import { onLangChange, T, getLang } from "../i18n";
import { canonicalList } from "../protocol/canonical";
import { describirCon } from "./describir";
import { fijoPorCampana } from "./ganadores";

/**
 * El premio se sella y queda a la vista de todos. Si lo escrito trae un dato de una persona (un correo, un teléfono o un
 * documento, una dirección con número o el nombre de alguien de la lista), lo dice una línea corta debajo de ese campo, y se
 * va cuando deja de pasar. Sin un dato así no se ve nada. No frena el sello.
 *
 * Una sola línea por vez: la del primer campo que lo trae, y nunca junto con la de que los premios no entran (`premios.ts`).
 * Solo donde el campo es un premio y se va a publicar: no en un orden de turnos, en un Amigo secreto, en el premio que puso
 * una campaña ni en una ronda de ejemplo.
 */

export type DatoDePersona = "correo" | "numero" | "direccion" | "nombre";

const CORREO = /[^\s@]+@[^\s@]+\.\p{L}{2,}/u;
/** Siete cifras seguidas o más. Con la moneda al lado es un monto. */
const CIFRAS = /(?<![\p{L}\d$.,])(?<!(?:\$|\b(?:bs|usd)\.?)\s*)\+?\d{7,13}(?![\d.,]*\d)(?!\s*(?:bs|usd|us\$|\$|d[oó]lares|bolivianos|pesos)(?!\p{L}))/iu;
/** Un celular de Bolivia con las cifras separadas, o un número con el código de su país. */
const SEPARADO = /(?<![\d.,])(?:\+\d{1,3}(?:[\s().-]*\d){6,12}|[67]\d{0,3}(?:[\s.-]\d{2,4}){2,3}|[67]\d{3}[\s.-]\d{4})(?!\d)/gu;
const CON_ROTULO = /(?<!\p{L})(?:cel|celular|tel|tel[eé]fono|whatsapp|wsp|fono|phone|ci|dni|carnet)(?!\p{L})[\s.:#nº°-]*\d(?:[\s.-]?\d){5,}/iu;
const CALLE = /(?<!\p{L})(?:calle|avenida|avda|av|pasaje|psje|barrio|edificio|edif|condominio)(?!\p{L})[^\d]{0,40}\d/iu;
const STREET = /\d+\s+(?:[\p{L}.']+\s+){1,4}(?:street|avenue|road)(?!\p{L})/iu;

const PALABRA = /[\p{L}\p{M}]+/gu;
const PARTICULAS = new Set("de del la las los el san santa van von y".split(" "));
/** Para comparar palabras: sin tildes ni mayúsculas. */
const clave = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Ocho cifras de un celular separadas («700 12 345»), y no un monto con miles («70.000.000») ni una fecha. */
const esTelefono = (s: string): boolean => {
  if (s.startsWith("+")) return true;
  return s.replace(/\D/g, "").length === 8 && !/^\d{1,3}(?:\.\d{3})+$/.test(s);
};

/** Antes de un nombre de una sola palabra, dicen que el premio es de esa persona o para ella. */
const PARA = /^(?:para|for|to)$/i;
const DE = /^(?:de|del|con|from|with|by)$/i;
const MAYUSCULA = /^\p{Lu}/u;

/**
 * ¿Lo escrito nombra a alguien de la lista? Con dos palabras de su nombre alcanza (María Gutiérrez por María Fernanda
 * Gutiérrez Villarroel). Quien está anotado con una sola palabra cuenta si el premio es solo esa palabra, si va detrás de
 * «para», o con mayúscula detrás de «de» o «con» y sin otro nombre propio después: «Luz» en «Lámpara de luz» no es la
 * persona, y «Juan» en «Libro de Juan Rulfo» o en «Café Juan Valdez» tampoco.
 */
function nombraAAlguien(premio: string, nombres: readonly string[]): boolean {
  const escritas = premio.match(PALABRA) ?? [];
  if (!escritas.length) return false;
  const todas = new Set(escritas.map(clave));
  const sueltas = new Set(
    escritas
      .filter((p, i) => {
        const antes = escritas[i - 1] ?? "";
        return escritas.length === 1 || PARA.test(antes) || (DE.test(antes) && MAYUSCULA.test(p) && !MAYUSCULA.test(escritas[i + 1] ?? ""));
      })
      .map(clave),
  );
  return nombres.some((nombre) => {
    const limpio = nombre.replace(/\s*\(\d+\/\d+\)$/, "");
    if (/\d/.test(limpio)) return false;
    const suyas = [...new Set((limpio.match(PALABRA) ?? []).map(clave))].filter((p) => p.length >= 2 && !PARTICULAS.has(p));
    const [unica] = suyas;
    if (suyas.length === 1 && unica) return unica.length >= 3 && sueltas.has(unica);
    return suyas.filter((p) => todas.has(p)).length >= 2;
  });
}

/** Qué dato de una persona trae lo escrito, o null. `nombres`: la lista de ahora. */
export function datoDePersona(premio: string, nombres: readonly string[] = []): DatoDePersona | null {
  if (!premio.trim()) return null;
  if (CORREO.test(premio)) return "correo";
  if (CIFRAS.test(premio) || CON_ROTULO.test(premio) || (premio.match(SEPARADO) ?? []).some(esTelefono)) return "numero";
  if (CALLE.test(premio) || STREET.test(premio)) return "direccion";
  return nombraAAlguien(premio, nombres) ? "nombre" : null;
}

/* ---------------------------------------------------------------- pantalla */

const CLASE = "premio-publico";
/** Cuánto después del último cambio se mira: un nombre a medias no es nadie. */
const DEJO_DE_ESCRIBIR_MS = 600;
let luego = 0;

const campos = (): HTMLInputElement[] =>
  [document.getElementById("prize"), ...document.querySelectorAll("#prize-lugares input[data-lugar]")].filter((c): c is HTMLInputElement => c instanceof HTMLInputElement);

const idDeLinea = (campo: HTMLInputElement): string => `prize-publico-${campo.dataset.lugar ?? "1"}`;

/**
 * La línea de un campo, vacía. Está en la página desde el principio y sin esconder: un lector de pantalla anuncia lo que
 * cambia en una región que ya estaba, no una que aparece con el texto puesto. Vacía no ocupa lugar (styles.css).
 */
export function lineaDelCampo(campo: HTMLInputElement): HTMLParagraphElement {
  const linea = document.createElement("p");
  linea.id = idDeLinea(campo);
  linea.className = `note aviso-premio ${CLASE}`;
  linea.dataset.ico = "info";
  linea.setAttribute("role", "status");
  return linea;
}

/** ¿El campo es un premio que se va a publicar y todavía se puede cambiar? */
const esUnPremio = (): boolean =>
  (document.getElementById("modo-botones")?.dataset.modo ?? "sorteo") === "sorteo" &&
  !fijoPorCampana() &&
  !sinGrabar() &&
  document.getElementById("prize-largo")?.hidden !== false;

/** Pone la línea debajo del primer campo con un dato de una persona, y vacía las demás. */
export function mirarPremio(): void {
  window.clearTimeout(luego);
  const ta = document.getElementById("ta");
  let nombres: string[] | null = null;
  let dicho = !esUnPremio();
  for (const campo of campos()) {
    const linea = document.getElementById(idDeLinea(campo));
    if (!linea) continue;
    let dato: DatoDePersona | null = null;
    if (!dicho && !campo.disabled && campo.value.trim()) {
      nombres ??= ta instanceof HTMLTextAreaElement ? canonicalList(ta.value) : [];
      dato = datoDePersona(campo.value, nombres);
    }
    const texto = dato ? T[getLang()].premioPublico(dato) : "";
    if (linea.textContent !== texto) linea.textContent = texto;
    // Se suma a lo que ya describa el campo, como la cuenta de letras de premios.ts, y al irse saca solo la suya.
    describirCon(campo, linea.id, !!texto);
    dicho ||= !!dato;
  }
}

/** Cambió un premio, la lista o el modo: lo que ya no vale se va en el acto, y lo nuevo se dice al dejar de escribir. */
export function mirarPremioPronto(): void {
  window.clearTimeout(luego);
  if (!document.querySelector(`.${CLASE}`)) return;
  if (document.querySelector(`.${CLASE}:not(:empty)`)) {
    mirarPremio();
    return;
  }
  luego = window.setTimeout(() => {
    if (typeof document !== "undefined") mirarPremio();
  }, DEJO_DE_ESCRIBIR_MS);
}

onLangChange(() => {
  if (document.querySelector(`.${CLASE}:not(:empty)`)) mirarPremio();
});
