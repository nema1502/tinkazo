import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Qué regla gana de verdad, para las pruebas: jsdom aplica las hojas por orden y no mira cuánto pesa cada selector, así que una regla nueva
 * que le gana sin querer a otra se le escapa. Lee las hojas como las baja la página, en ese orden, y contesta el valor que le queda a un
 * elemento. Entiende lo que usan estas hojas: listas, `:is`, `:not`, `:has`, `:where` y, de `@media`, los tamaños, la forma y lo fino de la pantalla.
 */

export interface Pantalla {
  ancho: number;
  alto: number;
  /** Cuántos puntos de la pantalla hacen uno de la página: 1 si no se dice. */
  dppx?: number;
}

interface Regla {
  selector: string;
  peso: number;
  orden: number;
  dice: readonly (readonly [propiedad: string, valor: string, manda: boolean])[];
}

/** Corta por comas o por punto y coma sin entrar en paréntesis ni en comillas. */
function cortar(texto: string, por: string): string[] {
  const van: string[] = [];
  let hondo = 0, comilla = "", desde = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i] as string;
    if (comilla) comilla = c === comilla ? "" : comilla;
    else if (c === '"' || c === "'") comilla = c;
    else if (c === "(" || c === "[") hondo++;
    else if (c === ")" || c === "]") hondo--;
    else if (c === por && hondo === 0) {
      van.push(texto.slice(desde, i));
      desde = i + 1;
    }
  }
  return [...van, texto.slice(desde)].map((x) => x.trim()).filter(Boolean);
}

/** Hasta dónde llega el paréntesis que se abre en `desde`. */
function cierre(texto: string, desde: number): number {
  let hondo = 0;
  for (let i = desde; i < texto.length; i++) {
    if (texto[i] === "(") hondo++;
    else if (texto[i] === ")" && --hondo === 0) return i;
  }
  return texto.length;
}

/** Cuánto pesa un selector suelto: ids, después clases, atributos y estados, después etiquetas. */
export function pesoDe(selector: string): number {
  let peso = 0;
  for (let i = 0; i < selector.length; ) {
    const resto = selector.slice(i), funcion = /^:(is|not|has|where)\(/.exec(resto);
    if (funcion) {
      const fin = cierre(selector, i + funcion[0].length - 1);
      if (funcion[1] !== "where") peso += Math.max(...cortar(selector.slice(i + funcion[0].length, fin), ",").map(pesoDe));
      i = fin + 1;
      continue;
    }
    const pieza = /^(?:(#[\w-]+)|(\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+(?:\([^)]*\))?)|(::[\w-]+|[a-z][\w-]*))/i.exec(resto);
    peso += pieza?.[1] ? 10_000 : pieza?.[2] ? 100 : pieza?.[3] ? 1 : 0;
    i += pieza ? pieza[0].length : 1;
  }
  return peso;
}

const CUMPLE: Readonly<Record<string, (px: number, p: Pantalla) => boolean>> = {
  "min-width": (px, p) => p.ancho >= px,
  "max-width": (px, p) => p.ancho <= px,
  "min-height": (px, p) => p.alto >= px,
  "max-height": (px, p) => p.alto <= px,
  "min-aspect-ratio": (forma, p) => p.ancho / p.alto >= forma,
  "max-aspect-ratio": (forma, p) => p.ancho / p.alto <= forma,
  "min-resolution": (dppx, p) => (p.dppx ?? 1) >= dppx,
};
/** Lo que no es un tamaño (el movimiento, el tema del aparato, lo impreso) acá no se cumple. */
const vale = (pregunta: string, p: Pantalla): boolean =>
  cortar(pregunta, ",").some((una) => !una.startsWith("print") && [...una.matchAll(/\(([^)]*)\)/g)].every(({ 1: x = "" }) => {
    const [que = "", cuanto = ""] = x.split(":").map((y) => y.trim());
    if (que === "orientation") return (cuanto === "portrait") === (p.alto >= p.ancho);
    const [a = 0, b = 1] = cuanto.split("/").map((n) => Number.parseFloat(n));
    return CUMPLE[que]?.(a / b, p) ?? false;
  }));

function reglas(css: string, p: Pantalla, van: Regla[]): void {
  for (let i = 0; i < css.length; ) {
    const abre = css.indexOf("{", i);
    if (abre < 0) return;
    let hondo = 1, fin = abre + 1;
    for (; fin < css.length && hondo > 0; fin++) hondo += css[fin] === "{" ? 1 : css[fin] === "}" ? -1 : 0;
    const cabeza = css.slice(i, abre).trim(), adentro = css.slice(abre + 1, fin - 1);
    i = fin;
    if (cabeza.startsWith("@media")) {
      if (vale(cabeza.slice(6), p)) reglas(adentro, p, van);
    } else if (!cabeza.startsWith("@")) {
      const dice = cortar(adentro, ";").map((d) => {
        const dos = d.indexOf(":"), valor = d.slice(dos + 1).trim();
        return [d.slice(0, dos).trim(), valor.replace(/\s*!important$/, ""), valor.endsWith("!important")] as const;
      });
      for (const selector of cortar(cabeza, ",")) van.push({ selector, peso: pesoDe(selector), orden: van.length, dice });
    }
  }
}

/**
 * Lee las hojas (desde la raíz del repositorio) y devuelve quién pregunta. Los estados que jsdom no tiene se piden con una clase:
 * `con-dedo` por `:hover`, `con-foco` por `:focus-visible`. Con `pieza` (`::before`) contesta por ese dibujo del elemento.
 */
export function cascada(hojas: readonly string[], pantalla: Pantalla, pieza: "" | "::before" | "::after" = ""): (el: Element, ...propiedades: string[]) => string | null {
  const van: Regla[] = [];
  for (const hoja of hojas) {
    const css = readFileSync(resolve(process.cwd(), hoja), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split(":hover").join(".con-dedo").split(":focus-visible").join(".con-foco");
    reglas(css, pantalla, van);
  }
  const toca = (el: Element, selector: string): boolean => {
    try {
      return pieza ? selector.endsWith(pieza) && el.matches(selector.slice(0, -pieza.length)) : !selector.includes("::") && el.matches(selector);
    } catch {
      return false;
    }
  };
  /** El valor que queda, de la última de `propiedades` que gane: así `background` y `background-color` se miran juntas. */
  return (el, ...propiedades) => {
    let mejor: { nota: readonly number[]; valor: string } | null = null;
    for (const r of van) {
      const dichas = r.dice.filter(([p]) => propiedades.includes(p));
      if (dichas.length === 0 || !toca(el, r.selector)) continue;
      for (const [, valor, manda] of dichas) {
        const nota = [manda ? 1 : 0, r.peso, r.orden];
        const a = mejor?.nota;
        if (!a || (nota[0] as number) > (a[0] as number) || (nota[0] === a[0] && ((nota[1] as number) > (a[1] as number) || (nota[1] === a[1] && (nota[2] as number) >= (a[2] as number))))) mejor = { nota, valor };
      }
    }
    // Lo que puso el código en el elemento le gana a las hojas, salvo a un !important.
    const puesto = propiedades.map((p) => (el as HTMLElement).style?.getPropertyValue(p)).find(Boolean);
    return puesto && mejor?.nota[0] !== 1 ? puesto : (mejor?.valor ?? null);
  };
}
