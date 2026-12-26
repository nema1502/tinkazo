/**
 * El contrato entre el sitio y el servicio de comisiones para el nombre y el correo de quien organiza (issue 861).
 *
 * - Al entrar, el sitio dice en la consulta qué renglón mostró (`?aviso=1&idioma=es&aparato=celular`, y `&novedades=1` si marcó la
 *   casilla). Va en la consulta y no en el cuerpo porque un servicio de antes la ignora, y un cuerpo con un campo de más lo rechaza. Sin
 *   ese dato el servicio atiende igual y no guarda nada: nunca se guarda de quien no lo leyó.
 * - `GET /v1/llave/novedades` (con la sesión) dice si su nombre y su correo están guardados y si pidió novedades. `POST` con
 *   `{novedades, frase}` lo cambia.
 * - `POST /v1/llave/contacto` hace las dos cosas para quien entró con el código del proveedor de cuentas, que no tiene sesión propia: el
 *   token de esa sesión va en el cuerpo (`pollar`, como al unir), con `leido` al entrar, con `cambio` desde Tu cuenta, o solo para mirar.
 *   Con `leido` va `hace`: cuántos milisegundos pasaron desde que lo leyó. Un envío que sale tarde cuenta así con su hora: no vuelve a
 *   prender unas novedades que se apagaron después, ni a guardar a quien después pidió que se borre.
 *
 * Funciones puras, sin red ni DOM. Lo importan el sitio y el servicio.
 */

/** Lo que se lee, por versión: si cambia una palabra, es otra versión y la de antes queda acá, para saber qué leyó cada persona. */
export const LO_QUE_SE_LEE = {
  "1": {
    renglon: { es: "Con Google o Correo guardamos tu nombre y correo, para ayudarte.", en: "With Google or Email we keep your name and email, to help you." },
    novedades: { es: "Avisame de novedades", en: "Send me news" },
  },
} as const;

export type VersionDelRenglon = keyof typeof LO_QUE_SE_LEE;
/** La que muestra hoy el sitio. */
export const RENGLON_DE_HOY: VersionDelRenglon = "1";

/** Lo que el sitio dice de cómo se entró. `novedades`: marcó la casilla. Sin marcar no apaga un sí de antes: eso se hace en Tu cuenta. */
export interface RenglonLeido {
  version: VersionDelRenglon;
  idioma: "es" | "en";
  aparato: "celular" | "compu";
  novedades: boolean;
}

export const esVersion = (x: unknown): x is VersionDelRenglon => typeof x === "string" && Object.hasOwn(LO_QUE_SE_LEE, x);

/** Lo que va en la consulta de entrar. */
export const consultaDelRenglon = (r: RenglonLeido): Record<string, string> => ({ aviso: r.version, idioma: r.idioma, aparato: r.aparato, ...(r.novedades ? { novedades: "1" } : {}) });

function armarRenglon(version: unknown, idioma: unknown, aparato: unknown, novedades: boolean): RenglonLeido | null {
  if (!esVersion(version) || (idioma !== "es" && idioma !== "en") || (aparato !== "celular" && aparato !== "compu")) return null;
  return { version, idioma, aparato, novedades };
}
/** Lo que trae la consulta, o null si falta algo o no se entiende: entonces no se guarda nada. */
export const leerRenglon = (q: URLSearchParams): RenglonLeido | null => armarRenglon(q.get("aviso"), q.get("idioma"), q.get("aparato"), q.get("novedades") === "1");

export const CAMINO_DE_NOVEDADES = "/v1/llave/novedades";
export const CAMINO_DEL_PROVEEDOR = "/v1/llave/contacto";

/** `guardado`: su nombre y su correo están guardados. Sin eso no hay a dónde mandarle nada, y no se ofrece cambiarlo. */
export interface Novedades {
  guardado: boolean;
  novedades: boolean;
}
/** Lo que pide cambiar, y con qué frase a la vista. */
export interface CambioDeNovedades {
  novedades: boolean;
  frase: VersionDelRenglon;
}

const objeto = (x: unknown): Record<string, unknown> | null => (typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/** El pedido de cambiarlas, con sus dos claves y ninguna más. null si está mal armado. */
export function leerCambio(x: unknown): CambioDeNovedades | null {
  const o = objeto(x);
  return o && Object.keys(o).length === 2 && typeof o.novedades === "boolean" && esVersion(o.frase) ? { novedades: o.novedades, frase: o.frase } : null;
}

/** Cuánto vale lo leído que no llegó a salir: más viejo, ni se manda ni se acepta. */
export const VALE_LO_LEIDO_MS = 7 * 86_400_000;

/** Lo que pide quien entró con el código del proveedor: guardarla (`leido`), cambiar sus novedades (`cambio`) o solo mirar. */
export type LoDelProveedor = { leido: RenglonLeido; hace: number } | { cambio: CambioDeNovedades } | Record<string, never>;

/** Ese pedido, con el token de su sesión. null si está mal armado. */
export function leerPedidoDelProveedor(x: unknown): { pollar: string; pide: LoDelProveedor } | null {
  const o = objeto(x);
  if (!o || typeof o.pollar !== "string") return null;
  const { pollar, ...resto } = o, claves = Object.keys(resto).sort().join();
  if (claves === "") return { pollar, pide: {} };
  if (claves === "cambio") {
    const cambio = leerCambio(o.cambio);
    return cambio && { pollar, pide: { cambio } };
  }
  const { hace } = o;
  if (claves !== "hace,leido" || typeof hace !== "number" || !Number.isSafeInteger(hace) || hace < 0 || hace > VALE_LO_LEIDO_MS) return null;
  const l = objeto(o.leido);
  const leido = l && Object.keys(l).length === 4 && typeof l.novedades === "boolean" ? armarRenglon(l.version, l.idioma, l.aparato, l.novedades) : null;
  return leido && { pollar, pide: { leido, hace } };
}

/** La respuesta de las tres, o null si no se entiende. */
export function leerNovedades(x: unknown): Novedades | null {
  const o = objeto(x);
  return o && typeof o.guardado === "boolean" && typeof o.novedades === "boolean" ? { guardado: o.guardado, novedades: o.novedades } : null;
}
