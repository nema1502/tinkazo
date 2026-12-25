import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Ningún `:has()` le hace rehacer la página entera al navegador (#851).
 *
 * El navegador junta todas las reglas del estilo `X:has(Y) Z`: cada vez que algo cambia adentro de una X, vuelve a calcular el estilo de
 * los Z que encuentre. Si un solo Z no tiene nombre (`*`, `:not(.a)`, `::before` a secas), son todos: con la herramienta abierta cada
 * texto que cambiaba costaba quinientos elementos, y en un celular de gama media eso es un cuarto de segundo. Lo que se mueve bajo un
 * `:has()` lleva una clase, un id, un atributo o su etiqueta. Para «todos los hijos», el `:has()` pone una variable en el padre y una
 * regla aparte, sin `:has()`, la usa en los hijos.
 *
 * Una etiqueta alcanza, salvo las que el viaje de la espera pone de a decenas (#854). El navegador guarda en una sola bolsa en qué termina
 * cada regla con `:has()`, de todas las hojas: un `X:has(Y) b` de cualquier ventana, abierta o no, rehacía todas las `b` de la página con
 * cada persona que saluda. Esas llevan una clase.
 */
const partir = (texto: string, separa: string): string[] => {
  const partes: string[] = [];
  let hondo = 0, junta = "";
  for (const c of texto) {
    if (c === "(" || c === "[") hondo++;
    if (c === ")" || c === "]") hondo--;
    if (hondo === 0 && separa.includes(c)) {
      partes.push(junta);
      junta = "";
    } else junta += c;
  }
  return [...partes, junta].map((p) => p.trim()).filter(Boolean);
};

/** Lo último de un selector no tiene nada por donde buscarlo: vale para cualquier elemento. */
function valeParaTodos(compuesto: string): boolean {
  const opciones: string[] = [];
  let suelto = "";
  for (let i = 0; i < compuesto.length; ) {
    if (compuesto[i] !== ":") {
      suelto += compuesto[i++];
      continue;
    }
    const nombre = /^::?[a-z-]+/i.exec(compuesto.slice(i))?.[0] ?? ":";
    i += nombre.length;
    if (compuesto[i] !== "(") continue;
    const desde = i + 1;
    for (let hondo = 0; i < compuesto.length; ) {
      if (compuesto[i] === "(") hondo++;
      if (compuesto[i++] === ")" && --hondo === 0) break;
    }
    if (nombre === ":is" || nombre === ":where") opciones.push(compuesto.slice(desde, i - 1));
  }
  if (/[.#[a-z]/i.test(suelto)) return false;
  return !opciones.some((o) => partir(o, ",").every((s) => !valeParaTodos(partir(s, " >+~").at(-1) ?? "*")));
}

/** Lo que se mueve bajo un `:has()`, si el selector tiene uno. */
const loQueRehace = (selector: string): string | null => {
  const piezas = partir(selector.replace(/\s+/g, " "), " >+~");
  return piezas.slice(0, -1).some((p) => p.includes(":has(")) ? (piezas.at(-1) ?? "*") : null;
};
const rehaceTodo = (selector: string): boolean => valeParaTodos(loQueRehace(selector) ?? "a");
/** Termina en una de las etiquetas que el viaje pone de a decenas, sin nada más que la distinga. */
const rehaceElViaje = (selector: string): boolean => /^(b|i|img|svg|div|canvas)(?![\w-])[^.#[]*$/i.test((loQueRehace(selector) ?? "a").replace(/:(?:has|not)\(.*$/, ""));

const selectoresDe = (css: string): string[] => {
  const limpio = css.replace(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//g, " ");
  return [...limpio.matchAll(/([^{};]+)\{/g)].flatMap((m) => partir(m[1] ?? "", ","));
};

describe("los :has() no rehacen la página entera", () => {
  it("reconoce los que sí y los que no", () => {
    for (const malo of ["body:has(.a) *", ".a:has(.b) > :not(.c)", "body:is([data-x], :has(dialog)) .m ::before", ".a:not(:has(#b)) :is(.c, .d > :not(.e))"]) expect(rehaceTodo(malo), malo).toBe(true);
    for (const bueno of ["body:has(.a) .b", ".a:has(.b)", ".a > *", "body:has(.a) :is(.b, #c)", ".a:has(.b) > .c:not(.d)", ".a:has(> .b) header"]) expect(rehaceTodo(bueno), bueno).toBe(false);
  });

  it("reconoce los que terminan en una etiqueta de las que el viaje tiene muchas", () => {
    for (const malo of [".a:has(.b) b", ".a:has(.b) > i::after", ".a:has(+ .a) img", ".a:has(.b) svg:not(.c)"]) expect(rehaceElViaje(malo), malo).toBe(true);
    for (const bueno of [".a:has(.b) .c", ".a b", ".a:has(b)", ".a:has(.b) b.c", ".a:has(.b) i[data-c]", ".a:has(.b) button", ".a:has(.b) h2"]) expect(rehaceElViaje(bueno), bueno).toBe(false);
  });

  it("ninguna hoja de estilos del sitio tiene uno", () => {
    const hojas = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css"));
    expect(hojas.length).toBeGreaterThan(20);
    const malos = hojas.flatMap((f) => selectoresDe(readFileSync(`src/${f}`, "utf8")).filter((s) => rehaceTodo(s) || rehaceElViaje(s)).map((s) => `${f}: ${s.replace(/\s+/g, " ")}`));
    expect(malos).toEqual([]);
  });
});
