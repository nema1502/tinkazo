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
 *  - la usa otra página, que la trae en su propio HTML: la pide ese HTML o la nombra el código que esa página baja al abrirse,
 *  - no la pide el HTML de la herramienta, y
 *  - ningún archivo que pueda correr con este diccionario la nombra, ni entera ni armada por partes (`game${x}`). Los renglones de
 *    comentario no cuentan.
 *
 * Cuáles pueden correr con él (`loQueCorreConEl`) sale de seguir los `import` desde la herramienta, y desde lo que las otras páginas de
 * `CON_EL_DICCIONARIO` bajan después de abrirse. Lo que solo corre en otra página no cuenta: el código de la que verifica nombra sus más
 * de cien textos, y los lee de su HTML. El armado comprueba esa cuenta contra lo que de verdad quedó en el sitio (`noContados`).
 *
 * Ante la duda, queda: una clave de más pesa unos bytes y una de menos se vería escrita en la pantalla.
 */

/**
 * Los otros diccionarios que `src/i18n.ts` suma al suyo y que casi enteros son de otras páginas: la de armar una campaña, el celular de quien
 * se anota, el de cada equipo y la de la marca. Se recortan igual. Solo los importa `i18n.ts` (lo comprueba la prueba).
 */
export const DICCIONARIOS_QUE_SE_SUMAN: Readonly<Record<string, string>> = {
  "src/campana/textos-crear.ts": "TEXTOS_CREAR_CAMPANA",
  "src/campana/textos.ts": "TEXTOS_CAMPANA",
  "src/equipos/textos.ts": "TEXTOS_EQUIPOS",
  "src/i18n-modo-oficial.ts": "TEXTOS_MODO_OFICIAL",
  "src/marca-creadores-textos.ts": "TEXTOS_CREADORES",
};

/**
 * Las páginas que bajan el diccionario, al abrirse o después. Si otra empieza a bajarlo, el armado frena y pide sumarla acá. Crear campaña
 * lo baja con el editor del logo, que muestra la foto que se comparte dibujada de verdad.
 */
export const CON_EL_DICCIONARIO: readonly string[] = ["index.html", "crear-campana.html", "escucha.html", "evento.html", "verificar.html", "vivo.html"];

export const ES_EL_DICCIONARIO = /[\\/]src[\\/]i18n\.ts$/;

/** El de siempre y los que se le suman: los que el armado recorta. */
export const SE_RECORTA = /[\\/]src[\\/](?:i18n|i18n-modo-oficial|marca-creadores-textos|campana[\\/]textos|campana[\\/]textos-crear|equipos[\\/]textos)\.ts$/;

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

type Archivos = Readonly<Record<string, string>>;

/** Lo que un archivo importa para arrancar: ni `import()` ni los tipos. Con esto arma también cada página sus textos (`vite.config.ts`). */
export const AL_ARRANCAR = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gm;
/** Cualquier ruta relativa escrita en el código: además de lo de arriba, `import()`, un trabajador o un grupo (`import.meta.glob`). */
const CUALQUIER_RUTA = /["'`](\.{1,2}\/[^"'`\s]+)["'`]/g;
/** Lo que se importa para los tipos no llega al navegador. */
const SOLO_TIPOS = /^\s*(?:import|export)\s+type\b[^"';]*?\sfrom\s*["'][^"']+["']/gm;
/** La entrada de una página. */
const SU_CODIGO = /<script[^>]*\bsrc="\/(src\/[^"]+\.ts)"/g;
/** Lo que escribe la portada nueva sobre el HTML de la herramienta: sus claves no están en el `index.html` de la raíz. */
const ESCRIBE_LA_PORTADA = ["src/sitio/paginas/portada.ts", "src/sitio/textos.ts", "src/sitio/textos-pt.ts"];

/** Los archivos que nombra `ruta` con `cuales`. */
function pideA(ruta: string, codigo: Archivos, cuales: RegExp): string[] {
  const carpeta = ruta.split("/").slice(0, -1);
  return [...(codigo[ruta] ?? "").replace(COMENTARIOS, "").replace(SOLO_TIPOS, "").matchAll(cuales)].flatMap((m) => {
    const partes = [...carpeta];
    for (const parte of (m[1] as string).replace(/\?.*$/, "").split("/")) {
      if (parte === "..") partes.pop();
      else if (parte !== ".") partes.push(parte);
    }
    const base = partes.join("/");
    if (base.includes("*")) {
      const [antes = "", despues = ""] = [base.slice(0, base.indexOf("*")), base.slice(base.lastIndexOf("*") + 1)];
      return Object.keys(codigo).filter((f) => f.startsWith(antes) && f.endsWith(despues));
    }
    return [base, `${base}.ts`, `${base}/index.ts`].filter((f) => f in codigo).slice(0, 1);
  });
}

/** `desde` y todo lo que se alcanza por esas rutas. */
function alcanzados(desde: readonly string[], codigo: Archivos, cuales: RegExp): Set<string> {
  const vistos = new Set(desde.filter((f) => f in codigo));
  for (const ruta of vistos) for (const otro of pideA(ruta, codigo, cuales)) vistos.add(otro);
  return vistos;
}

const suCodigo = (html: string): string[] => [...html.matchAll(SU_CODIGO)].map((m) => m[1] as string);

/** Las páginas que traen sus textos en su HTML: las que tienen código y no arrancan con el diccionario. Con lo que bajan al abrirse. */
function conSusTextos(paginas: Archivos, codigo: Archivos): Map<string, Set<string>> {
  return new Map(
    Object.entries(paginas).flatMap(([nombre, html]) => {
      const alAbrir = alcanzados(suCodigo(html), codigo, AL_ARRANCAR);
      return nombre === "index.html" || alAbrir.size === 0 || alAbrir.has("src/i18n.ts") ? [] : [[nombre, alAbrir] as const];
    }),
  );
}

/**
 * Los archivos que pueden correr con el diccionario puesto: todo lo de la herramienta, y lo que las otras páginas de la lista bajan ya
 * abiertas. Una que no trae sus textos cuenta entera. Sin la herramienta entre las páginas no se puede saber, y cuentan todos.
 */
export function loQueCorreConEl(paginas: Archivos, codigo: Archivos): Set<string> {
  const deLaHerramienta = suCodigo(paginas["index.html"] ?? "");
  if (!deLaHerramienta.some((f) => f in codigo)) return new Set(Object.keys(codigo));
  const conLosSuyos = conSusTextos(paginas, codigo);
  const desde = CON_EL_DICCIONARIO.flatMap((nombre) => {
    const alAbrir = conLosSuyos.get(nombre);
    if (!alAbrir) return suCodigo(paginas[nombre] ?? "");
    return [...alAbrir].flatMap((ruta) => {
      const arranca = new Set(pideA(ruta, codigo, AL_ARRANCAR));
      return pideA(ruta, codigo, CUALQUIER_RUTA).filter((f) => !arranca.has(f));
    });
  });
  // Lo que escribe la portada corre en el armado: de ahí cuenta lo que ese archivo importa, y no las demás páginas que nombran sus tipos.
  const escriben = alcanzados(ESCRIBE_LA_PORTADA, codigo, AL_ARRANCAR);
  return new Set([...escriben, ...alcanzados([...deLaHerramienta, ...desde], codigo, CUALQUIER_RUTA)]);
}

/**
 * Las claves que se sacan. `paginas` es el HTML de la raíz por nombre, y `codigo`, los archivos de `src/` por su ruta, sin las pruebas.
 */
export function clavesDeOtrasPaginas(paginas: Archivos, codigo: Archivos): Set<string> {
  const pedidas = new Set<string>();
  const nombradas = new Set<string>();
  const conLosSuyos = conSusTextos(paginas, codigo);
  const cuentan = loQueCorreConEl(paginas, codigo);
  for (const [nombre, html] of Object.entries(paginas)) {
    const donde = CON_EL_DICCIONARIO.includes(nombre) && !conLosSuyos.has(nombre) ? nombradas : pedidas;
    for (const m of html.matchAll(PEDIDAS)) donde.add(m[1] as string);
  }
  // Las que una página escribe desde su código, enteras y entre comillas: así las encuentra el armado para ponerlas en su HTML.
  for (const ruta of new Set([...conLosSuyos.values()].flatMap((archivos) => [...archivos]))) {
    for (const m of (codigo[ruta] ?? "").matchAll(/(["'`])([A-Za-z][A-Za-z0-9]*)\1/g)) pedidas.add(m[2] as string);
  }
  const formas = new Map<string, Armada>();
  for (const [ruta, entero] of Object.entries(codigo)) {
    if (!cuentan.has(ruta)) continue;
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
 * El código de `src/i18n.ts` sin esas claves en `T.es` ni en `T.en`, o el de otro diccionario con su nombre. Lo que se saca queda en blanco y con sus renglones, así el mapa de
 * fuentes sigue valiendo sin tocarlo. Si el archivo cambió de forma y no se encuentra el diccionario, frena.
 */
export function sinEsasClaves(codigo: string, claves: ReadonlySet<string>, diccionario = "T", archivo = "src/i18n.ts"): string {
  const programa = parseSync("i18n.ts", codigo).program as unknown as { readonly body: readonly { readonly declaration?: { readonly declarations?: readonly { readonly id: { readonly name?: string }; readonly init?: Propiedad["value"] }[] } }[] };
  const T = programa.body.flatMap((n) => n.declaration?.declarations ?? []).find((d) => d.id.name === diccionario)?.init;
  const idiomas = ["es", "en"].map((l) => T?.properties?.find((p) => nombreDe(p) === l)?.value?.properties);
  if (idiomas.some((p) => !p?.length)) throw new Error(`No se encontró el diccionario en ${archivo}: cambió de forma, y src/textos-de-la-herramienta-en-el-build.ts lo lee como \`${diccionario} = { es: { ... }, en: { ... } }\`.`);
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

/**
 * Los archivos de `src/` que el armado sí alcanza desde la herramienta, o desde lo que otra página baja ya abierta, y que `cuentan` no
 * tiene: la lectura de los `import` se quedó corta y podría faltar un texto. `pide` da lo que trae cada módulo del armado, por su ruta
 * desde la raíz: lo que importa y lo que baja con `import()`.
 */
export function noContados(paginas: Archivos, cuentan: ReadonlySet<string>, pide: (ruta: string) => { readonly importa: readonly string[]; readonly baja: readonly string[] }): string[] {
  const seguir = (desde: readonly string[], conLoQueBaja: boolean): Set<string> => {
    const vistos = new Set(desde);
    for (const ruta of vistos) {
      const { importa, baja } = pide(ruta);
      for (const otro of conLoQueBaja ? [...importa, ...baja] : importa) vistos.add(otro);
    }
    return vistos;
  };
  const desde = CON_EL_DICCIONARIO.flatMap((nombre) => {
    const suyo = suCodigo(paginas[nombre] ?? "");
    const alAbrir = seguir(suyo, false);
    return nombre === "index.html" || alAbrir.has("src/i18n.ts") ? suyo : [...alAbrir].flatMap((ruta) => pide(ruta).baja);
  });
  return [...seguir(desde, true)].filter((ruta) => /^src\/.*\.ts$/.test(ruta) && !cuentan.has(ruta)).sort();
}

/** Las claves que pide un HTML ya armado y que se sacaron: tiene que dar vacío para el de la herramienta. */
export const pideSacadas = (html: string, sacadas: ReadonlySet<string>): string[] => [...new Set([...html.matchAll(PEDIDAS)].map((m) => m[1] as string))].filter((k) => sacadas.has(k));
