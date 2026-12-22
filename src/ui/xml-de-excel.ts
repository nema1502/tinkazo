/**
 * Lee el XML que guarda Excel como lo que es, datos: elementos, atributos y texto. No usa el lector del navegador a propósito.
 * Lo que trae un archivo de afuera nunca se convierte en un documento, y una lista de miles de personas se lee en un instante.
 *
 * Tira un error con lo que Excel nunca escribe: definiciones propias (con ellas un archivo chico puede volverse enorme al
 * leerlo), una etiqueta que no cierra o algo que no es XML.
 */

export interface Nodo {
  /** Sin el prefijo: cada programa escribe el suyo. */
  readonly nombre: string;
  readonly padre: Nodo | null;
  readonly hijos: Nodo[];
  readonly atributos: ReadonlyMap<string, string>;
  /** Lo escrito adentro, sin lo de sus hijos. */
  texto: string;
}

const NINGUNO: ReadonlyMap<string, string> = new Map();
const ENTIDADES: ReadonlyMap<string, string> = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"]]);

const mal = (): Error => new Error("adentro no tiene lo que guarda Excel");
const sinPrefijo = (nombre: string): string => nombre.slice(nombre.indexOf(":") + 1);
/** Un espacio, un tabulador o un cambio de renglón. */
const blanco = (c: number): boolean => c === 32 || c === 9 || c === 10 || c === 13;

function sinEntidades(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(?:#x([0-9a-fA-F]{1,6})|#([0-9]{1,7})|(amp|lt|gt|quot|apos));/g, (todo, hexa?: string, decimal?: string, nombre?: string) => {
    if (nombre) return ENTIDADES.get(nombre) ?? todo;
    const n = hexa ? parseInt(hexa, 16) : Number(decimal);
    return n <= 0x10ffff ? String.fromCodePoint(n) : todo;
  });
}

/** El elemento de afuera, con todo adentro. */
export function leerXml(s: string): Nodo {
  const afuera: Nodo = { nombre: "", padre: null, hijos: [], atributos: NINGUNO, texto: "" };
  /** El nombre entero, con su prefijo, de cada elemento abierto. */
  const abiertos: string[] = [];
  let en = afuera;
  let i = 0;
  const hasta = (que: string, desde: number): number => {
    const j = s.indexOf(que, desde);
    if (j < 0) throw mal();
    return j;
  };
  while (i < s.length) {
    const a = s.indexOf("<", i);
    if (a !== i) en.texto += sinEntidades(s.slice(i, a < 0 ? s.length : a));
    if (a < 0) break;
    const c = s[a + 1];
    if (c === "?") {
      i = hasta("?>", a) + 2;
      continue;
    }
    if (c === "!") {
      if (s.startsWith("<!--", a)) i = hasta("-->", a + 4) + 3;
      else if (s.startsWith("<![CDATA[", a)) {
        const z = hasta("]]>", a);
        en.texto += s.slice(a + 9, z);
        i = z + 3;
      } else throw mal();
      continue;
    }
    if (c === "/") {
      const z = hasta(">", a);
      if (!en.padre || s.slice(a + 2, z).trim() !== abiertos.pop()) throw mal();
      en = en.padre;
      i = z + 1;
      continue;
    }
    let z = a + 1;
    while (z < s.length && s[z] !== ">" && s[z] !== "/" && !blanco(s.charCodeAt(z))) z++;
    const nombre = s.slice(a + 1, z);
    if (!nombre) throw mal();
    let atributos: Map<string, string> | null = null;
    let cerrado = false;
    for (;;) {
      while (blanco(s.charCodeAt(z))) z++;
      if (s[z] === ">") break;
      if (s[z] === "/" && s[z + 1] === ">") {
        cerrado = true;
        z++;
        break;
      }
      const igual = hasta("=", z);
      let q = igual + 1;
      while (blanco(s.charCodeAt(q))) q++;
      const comilla = s[q];
      if (comilla !== '"' && comilla !== "'") throw mal();
      const fin = hasta(comilla, q + 1);
      (atributos ??= new Map()).set(s.slice(z, igual).trim(), sinEntidades(s.slice(q + 1, fin)));
      z = fin + 1;
    }
    const nodo: Nodo = { nombre: sinPrefijo(nombre), padre: en, hijos: [], atributos: atributos ?? NINGUNO, texto: "" };
    en.hijos.push(nodo);
    if (!cerrado) {
      abiertos.push(nombre);
      en = nodo;
    }
    i = z + 1;
  }
  const raiz = afuera.hijos[0];
  if (en !== afuera || !raiz || afuera.hijos.length > 1) throw mal();
  return raiz;
}

/** Los hijos directos con ese nombre. */
export const hijosDe = (de: Nodo, nombre: string): Nodo[] => de.hijos.filter((h) => h.nombre === nombre);

/** Los de adentro con ese nombre, a cualquier altura y en su orden. Sin recursión: un archivo armado a propósito puede tener miles de niveles. */
export function adentro(de: Nodo, nombre: string): Nodo[] {
  const salida: Nodo[] = [];
  const faltan = [...de.hijos].reverse();
  for (let n = faltan.pop(); n; n = faltan.pop()) {
    if (n.nombre === nombre) salida.push(n);
    for (let i = n.hijos.length - 1; i >= 0; i--) faltan.push(n.hijos[i] as Nodo);
  }
  return salida;
}

/** Un atributo, sin mirar su prefijo, o `null` si no está. */
export function atributo(de: Nodo | undefined, nombre: string): string | null {
  for (const [k, v] of de?.atributos ?? NINGUNO) if (sinPrefijo(k) === nombre) return v;
  return null;
}
