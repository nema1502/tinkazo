/**
 * Lo que se puede decir de un error sin decir nada de la persona (issue 525): su tipo, una palabra de una lista cerrada y
 * en qué guion del sitio pasó. El mensaje no sale nunca, ni entero ni un pedazo: se lee para buscar una palabra conocida, y
 * lo que sale es la palabra de la lista.
 */
import { FORMA_DEL_GUION, MAX_LUGARES, PISTAS, TIPOS, esPista } from "../../workers/enlaces/src/errores";

/** Lee un campo de un error ajeno: un objeto raro puede lanzar al leerlo. */
function campo(x: unknown, nombre: string): unknown {
  try {
    return (x as Record<string, unknown> | null | undefined)?.[nombre];
  } catch {
    return undefined;
  }
}
const textoDe = (x: unknown): string => (typeof x === "string" ? x : "");

/** El tipo del error, si es uno de los del lenguaje. Un nombre propio es `Error`, y lo que no es un error, `otro`. */
export function tipoDe(e: unknown): string {
  try {
    if (typeof DOMException !== "undefined" && e instanceof DOMException) return "DOMException";
    const nombre = textoDe(campo(e, "name"));
    if ((TIPOS as readonly string[]).includes(nombre)) return nombre;
    return e instanceof Error ? "Error" : "otro";
  } catch {
    return "otro";
  }
}

/** Las pistas que se buscan adentro de un texto: solo las que nadie escribe por casualidad. */
const DISTINTIVAS = PISTAS.filter((p) => /[_-]/.test(p) && !/^(?:http|contrato)-/.test(p)).sort((a, b) => b.length - a.length);

/** La pista de un valor suelto: él mismo si está en la lista, o el estado de un servicio. */
function pistaDelValor(x: unknown): string {
  if (typeof x === "number") return esPista(`http-${x}`) ? `http-${x}` : "";
  const t = textoDe(x);
  if (t.length > 60 || t === "otra") return "";
  return esPista(t) ? t : /^\d{3}$/.test(t) && esPista(`http-${t}`) ? `http-${t}` : "";
}

function pistaDelTexto(t: string): string {
  const entera = pistaDelValor(t);
  if (entera) return entera;
  const corto = t.slice(0, 4000);
  const contrato = /Error\(Contract,\s*#(\d{1,2})\)/.exec(corto);
  if (contrato && esPista(`contrato-${contrato[1]}`)) return `contrato-${contrato[1]}`;
  for (const p of DISTINTIVAS) {
    const i = corto.indexOf(p);
    if (i >= 0 && !/[\w-]/.test(corto.charAt(i - 1)) && !/[\w-]/.test(corto.charAt(i + p.length))) return p;
  }
  const http = /\b(?:HTTP|status code|corto-)\s*(\d{3})\b/.exec(corto);
  return http && esPista(`http-${http[1]}`) ? `http-${http[1]}` : "";
}

/** La pista del error: una palabra de la lista, buscada en lo que trae y en su causa. `otra` si traía algo que no está. */
export function pistaDe(e: unknown): string {
  let algo = false;
  let x: unknown = e;
  for (let nivel = 0; nivel < 3 && x !== null && x !== undefined; nivel++) {
    for (const n of ["motivo", "razon", "code", "resultCode", "status", "estado"]) {
      const p = pistaDelValor(campo(x, n));
      if (p) return p;
    }
    const respuesta = pistaDelValor(campo(campo(x, "response"), "status"));
    if (respuesta) return respuesta;
    const mensaje = typeof x === "string" ? x : textoDe(campo(x, "message"));
    if (mensaje) algo = true;
    const p = pistaDelTexto(mensaje) || pistaDelTexto(textoDe(campo(x, "details")));
    if (p) return p;
    x = campo(x, "cause");
  }
  return algo ? "otra" : "";
}

/** Un renglón de la traza, de punta a punta: `at f (dirección:1:2)`, `at dirección:1:2`, `f@dirección:1:2` o `dirección:1:2`. */
const CUADRO = /^\s*(?:at (?:.* \()?|[^@\n]*@)?((?:[a-z][a-z-]*:\/\/|<|\[)[^\s()]*?):(\d+):(\d+)\)?$/;
/** Un renglón que es de la traza y no trae dirección (`at Array.map (<anonymous>)`, `at async f`). */
const CUADRO_SIN_LUGAR = /^\s*at [^\n]*\((?:<anonymous>|native|index \d+)\)$|^[^@\n]*@\[native code\]$/;
const esCuadro = (r: string): boolean => CUADRO.test(r) || CUADRO_SIN_LUGAR.test(r);

export interface Lugar {
  /** Hasta tres `guion:línea:columna` del sitio publicado, separados por espacio. Vacío si no se puede asegurar. */
  u: string;
  /** La traza tiene renglones y ninguno es de este sitio: es de una extensión o de la aplicación que abrió la página. */
  ajeno: boolean;
}

/**
 * En qué guion del sitio pasó. Se leen solo los renglones que son un cuadro de la traza de punta a punta, con la dirección
 * entera de este sitio y un guion que esta página cargó. Chrome repite el mensaje al principio de la traza, y un mensaje
 * puede traer renglones con forma de cuadro: si lo de antes del primer cuadro no es exactamente el mensaje, o el mensaje
 * trae uno, no se dice ningún lugar.
 */
export function lugarDe(e: unknown, origen: string, cargados: ReadonlySet<string>): Lugar {
  const nada: Lugar = { u: "", ajeno: false };
  const traza = textoDe(campo(e, "stack")).slice(0, 20_000);
  if (!traza) return nada;
  const mensaje = textoDe(campo(e, "message"));
  if (mensaje.split("\n").some(esCuadro)) return nada;
  const renglones = traza.split("\n").map((r) => r.replace(/\r$/, ""));
  const primero = renglones.findIndex(esCuadro);
  if (primero < 0) return nada;
  const cabeza = renglones.slice(0, primero).join("\n");
  if (cabeza !== "" && !(mensaje === "" ? /^[A-Za-z]{1,40}$/.test(cabeza) : new RegExp(`^(?:[A-Za-z]{1,40}: )?$`).test(cabeza.slice(0, -mensaje.length)) && cabeza.endsWith(mensaje))) return nada;
  const lugares: string[] = [];
  const base = `${origen}/assets/`;
  let nuestro = false;
  for (const r of renglones.slice(primero)) {
    if (!esCuadro(r)) break;
    const m = CUADRO.exec(r);
    if (!m?.[1] || !m[2] || !m[3]) continue;
    if (!m[1].startsWith(`${origen}/`)) continue;
    nuestro = true;
    const guion = m[1].startsWith(base) ? m[1].slice(base.length) : "";
    if (!FORMA_DEL_GUION.test(guion) || !cargados.has(guion) || m[2].length > 4 || m[3].length > 7) continue;
    if (lugares.length < MAX_LUGARES) lugares.push(`${guion}:${m[2]}:${m[3]}`);
  }
  return { u: lugares.join(" "), ajeno: !nuestro };
}

/** Los guiones de este sitio que la página cargó de verdad, por su nombre. */
export function guionesCargados(origen: string): Set<string> {
  const base = `${origen}/assets/`;
  const direcciones = [
    ...performance.getEntriesByType("resource").map((x) => x.name),
    ...Array.from(document.querySelectorAll<HTMLScriptElement>("script[src]"), (x) => x.src),
    ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]'), (x) => x.href),
  ];
  return new Set(direcciones.filter((d) => d.startsWith(base)).map((d) => d.slice(base.length)).filter((g) => FORMA_DEL_GUION.test(g)));
}

/** Si el error dice por dónde pasó. Un rechazo con un texto suelto no, y no se puede saber de quién es. */
export const conTraza = (e: unknown): boolean => textoDe(campo(e, "stack")) !== "";

/** Para saber si un error ya pasó en esta página, sin analizarlo. Se compara en memoria: no sale ni se guarda. */
export function firmaDe(e: unknown): string {
  return `${textoDe(campo(e, "name"))} ${(textoDe(campo(e, "stack")) || textoDe(campo(e, "message")) || textoDe(e)).slice(0, 1000)}`;
}

/** Un corte de la red, por la forma: el `fetch` que no llegó, en las palabras de cada navegador. */
export function esCorteDeRed(e: unknown): boolean {
  const m = textoDe(campo(e, "message"));
  return tipoDe(e) === "TypeError" && /^(?:Failed to fetch|Load failed|NetworkError when attempting|The network connection was lost|The Internet connection appears|cancelled$|cancelado$)/.test(m);
}

/** Lo que no es una falla: lo que se canceló, lo que el navegador no deja sin un toque y el aviso de `ResizeObserver`. */
export function esIgnorable(e: unknown): boolean {
  return ["AbortError", "NotAllowedError"].includes(textoDe(campo(e, "name"))) || /^ResizeObserver loop/.test(textoDe(campo(e, "message")));
}
