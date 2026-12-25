import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSync } from "vite";

/**
 * El diccionario que baja la herramienta, sin los textos que son solo de otras páginas.
 *
 * `src/i18n.ts` tiene todo lo que dice el sitio, también los términos, la página de marca y las de lectura. Esas páginas no lo bajan: el
 * armado les pone sus textos en su propio HTML (`textosPorPagina`, en `vite.config.ts`). Pero la portada sí lo bajaba entero, y casi 60 KB
 * comprimidos eran textos que no muestra nunca. Acá se decide cuáles son y se sacan del código que va al navegador. El archivo no cambia, así
 * que las pruebas, los tipos y las demás páginas siguen leyendo el diccionario completo.
 *
 * Una clave se saca solo si se cumplen las tres cosas:
 *  - la pide el HTML de una página que no baja el diccionario,
 *  - no la pide el HTML de ninguna de las que sí lo bajan (`CON_EL_DICCIONARIO`), y
 *  - ningún archivo de `src/` la nombra, ni entera ni armada por partes (`game${x}`). Los renglones de comentario no cuentan.
 *
 * Ante la duda, queda: una clave de más pesa unos bytes y una de menos se vería escrita en la pantalla.
 */

/**
 * Las páginas que bajan el diccionario, al abrirse o después. Si otra empieza a bajarlo, el armado frena y pide sumarla acá. Crear campaña
 * lo baja con el editor del logo, que muestra la foto que se comparte dibujada de verdad.
 */
export const CON_EL_DICCIONARIO: readonly string[] = ["index.html", "crear-campana.html", "escucha.html", "evento.html", "verificar.html", "vivo.html"];

export const ES_EL_DICCIONARIO = /[\\/]src[\\/]i18n\.ts$/;

/** Dónde pide un texto el HTML: los atributos que pintan `idioma.ts` y el armado. */
const PEDIDAS = /\bdata-(?:i|i-html|i-ph|i-title|i-aria|i-alt|i-con-comision|i-con-evento|i-con-retiro|label-i|titulo-clave|desc-clave)="([^"]+)"/g;

/** Los archivos que definen textos: ahí `clave:` es la definición y no un uso. */
const ES_DE_TEXTOS = /(?:textos|i18n)[^/\\]*\.ts$/;

/** Los renglones que son solo comentario: explican qué texto va en qué página, y eso no es usarlo. */
const COMENTARIOS = /^[ \t]*(?:\/\/|\/\*\*|\*(?=[ /\r\n])).*$/gm;

const HUECO = /\$\{[^`{}]*\}/;

interface Armada {
  readonly forma: RegExp;
  /** Con tres letras fijas o más se reconoce sola. Con menos (`${x}T`), lo que va en el hueco tiene que estar nombrado en el código. */
  readonly sola: boolean;
}

/** Las claves que el código arma por partes: en una plantilla o sumando una cadena. */
function armadas(codigo: string): Map<string, Armada> {
  const formas = new Map<string, Armada>();
  const sumar = (partes: readonly string[]): void => {
    const fijo = partes.join("");
    if (!/\w/.test(fijo)) return;
    const fuente = partes.map((p) => p.replaceAll(".", "\\.")).join("([\\w.]+)");
    formas.set(fuente, { forma: new RegExp(`^${fuente}$`), sola: fijo.length >= 3 });
  };
  for (const m of codigo.matchAll(/`((?:[\w.]|\$\{[^`{}]*\})+)`/g)) {
    const partes = (m[1] as string).split(HUECO);
    if (partes.length > 1) sumar(partes);
  }
  for (const m of codigo.matchAll(/(["'])([A-Za-z][\w.]*)\1\s*\+/g)) sumar([m[2] as string, ""]);
  for (const m of codigo.matchAll(/\+\s*(["'])([\w.]+)\1/g)) sumar(["", m[2] as string]);
  return formas;
}

/**
 * Las claves que se sacan. `paginas` es el HTML de la raíz por nombre, y `codigo`, los archivos de `src/` por su ruta, sin las pruebas.
 */
export function clavesDeOtrasPaginas(paginas: Readonly<Record<string, string>>, codigo: Readonly<Record<string, string>>): Set<string> {
  const pedidas = new Set<string>();
  const nombradas = new Set<string>();
  for (const [nombre, html] of Object.entries(paginas)) {
    const donde = CON_EL_DICCIONARIO.includes(nombre) ? nombradas : pedidas;
    for (const m of html.matchAll(PEDIDAS)) donde.add(m[1] as string);
  }
  const formas = new Map<string, Armada>();
  for (const [ruta, entero] of Object.entries(codigo)) {
    const texto = entero.replace(COMENTARIOS, "");
    if (ES_DE_TEXTOS.test(ruta)) {
      for (const m of texto.matchAll(/\.([A-Za-z_]\w*)|(["'`])([A-Za-z_][\w.]*)\2(?!\s*:)/g)) nombradas.add((m[1] ?? m[3]) as string);
    } else {
      for (const m of texto.matchAll(/[A-Za-z_]\w*(?:\.\w+)*/g)) {
        nombradas.add(m[0]);
        if (m[0].includes(".")) for (const parte of m[0].split(".")) nombradas.add(parte);
      }
    }
    for (const [fuente, armada] of armadas(texto)) formas.set(fuente, armada);
  }
  const seArma = (clave: string): boolean =>
    [...formas.values()].some(({ forma, sola }) => {
      const huecos = forma.exec(clave)?.slice(1);
      return huecos !== undefined && (sola || huecos.every((h) => nombradas.has(h)));
    });
  return new Set([...pedidas].filter((clave) => !nombradas.has(clave) && !seArma(clave)));
}

interface Nodo {
  readonly type: string;
  readonly start: number;
  readonly end: number;
}
interface Propiedad extends Nodo {
  readonly key?: { readonly name?: string; readonly value?: unknown };
  readonly value?: Nodo & { readonly properties?: readonly Propiedad[] };
}

const nombreDe = (p: Propiedad): string => p.key?.name ?? String(p.key?.value ?? "");

/**
 * El código de `src/i18n.ts` sin esas claves en `T.es` ni en `T.en`. Lo que se saca queda en blanco y con sus renglones, así el mapa de
 * fuentes sigue valiendo sin tocarlo. Si el archivo cambió de forma y no se encuentra el diccionario, frena.
 */
export function sinEsasClaves(codigo: string, claves: ReadonlySet<string>): string {
  const programa = parseSync("i18n.ts", codigo).program as unknown as { readonly body: readonly { readonly declaration?: { readonly declarations?: readonly { readonly id: { readonly name?: string }; readonly init?: Propiedad["value"] }[] } }[] };
  const T = programa.body.flatMap((n) => n.declaration?.declarations ?? []).find((d) => d.id.name === "T")?.init;
  const idiomas = ["es", "en"].map((l) => T?.properties?.find((p) => nombreDe(p) === l)?.value?.properties);
  if (idiomas.some((p) => !p?.length)) throw new Error("No se encontró el diccionario en src/i18n.ts: cambió de forma, y src/textos-de-la-herramienta-en-el-build.ts lo lee como `T = { es: { ... }, en: { ... } }`.");
  let hecho = "";
  let desde = 0;
  for (const p of idiomas.flatMap((props) => props ?? [])) {
    if (p.type !== "Property" || !claves.has(nombreDe(p))) continue;
    // La coma que sigue se va con ella. Entre las dos puede haber un comentario, y ahí se queda la coma: la siguiente también la tiene.
    const coma = /^\s*,/.exec(codigo.slice(p.end, p.end + 200))?.[0];
    if (coma === undefined) continue;
    const hasta = p.end + coma.length;
    hecho += codigo.slice(desde, p.start) + codigo.slice(p.start, hasta).replace(/[^\r\n]/g, " ");
    desde = hasta;
  }
  return hecho + codigo.slice(desde);
}

/** Nombra claves en sus explicaciones: no cuenta como uso. */
const ESTE_ARCHIVO = "textos-de-la-herramienta-en-el-build.ts";

/** Las páginas de `raiz` y el código de su `src/`, como los pide `clavesDeOtrasPaginas`. */
export function leerElSitio(raiz: string): { paginas: Record<string, string>; codigo: Record<string, string> } {
  const leer = (ruta: string): string => readFileSync(resolve(raiz, ruta), "utf8");
  const paginas = Object.fromEntries(readdirSync(raiz).filter((f) => f.endsWith(".html")).map((f) => [f, leer(f)]));
  const codigo = Object.fromEntries(
    (readdirSync(resolve(raiz, "src"), { recursive: true }) as string[])
      .filter((f) => /\.m?ts$/.test(f) && !/\.(?:test|d)\.ts$/.test(f) && f !== ESTE_ARCHIVO)
      .map((f) => [`src/${f.replaceAll("\\", "/")}`, leer(`src/${f}`)]),
  );
  return { paginas, codigo };
}

interface Trozo {
  readonly type: string;
  readonly isEntry?: boolean;
  readonly facadeModuleId?: string | null;
  readonly imports?: readonly string[];
  readonly dynamicImports?: readonly string[];
  readonly modules?: Readonly<Record<string, unknown>>;
}

/** Las páginas armadas que bajan el diccionario, al abrirse o después, y no están en `CON_EL_DICCIONARIO`. `nombre` da su ruta desde la raíz. */
export function lasQueLoBajanSinEstar(bundle: Readonly<Record<string, Trozo>>, nombre: (id: string) => string): string[] {
  const loBaja = (entrada: string): boolean => {
    const vistos = new Set([entrada]);
    for (const actual of vistos) {
      const trozo = bundle[actual];
      if (Object.keys(trozo?.modules ?? {}).some((id) => ES_EL_DICCIONARIO.test(id))) return true;
      for (const sigue of [...(trozo?.imports ?? []), ...(trozo?.dynamicImports ?? [])]) vistos.add(sigue);
    }
    return false;
  };
  return Object.entries(bundle).flatMap(([archivo, t]) => {
    if (!t.isEntry || !t.facadeModuleId?.endsWith(".html")) return [];
    const pagina = nombre(t.facadeModuleId);
    return !CON_EL_DICCIONARIO.includes(pagina) && loBaja(archivo) ? [pagina] : [];
  });
}
