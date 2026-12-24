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

const rehaceTodo = (selector: string): boolean => {
  const piezas = partir(selector.replace(/\s+/g, " "), " >+~");
  return piezas.slice(0, -1).some((p) => p.includes(":has(")) && valeParaTodos(piezas.at(-1) ?? "*");
};

const selectoresDe = (css: string): string[] => {
  const limpio = css.replace(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//g, " ");
  return [...limpio.matchAll(/([^{};]+)\{/g)].flatMap((m) => partir(m[1] ?? "", ","));
};

describe("los :has() no rehacen la página entera", () => {
  it("reconoce los que sí y los que no", () => {
    for (const malo of ["body:has(.a) *", ".a:has(.b) > :not(.c)", "body:is([data-x], :has(dialog)) .m ::before", ".a:not(:has(#b)) :is(.c, .d > :not(.e))"]) expect(rehaceTodo(malo), malo).toBe(true);
    for (const bueno of ["body:has(.a) .b", ".a:has(.b)", ".a > *", "body:has(.a) :is(.b, #c)", ".a:has(.b) > .c:not(.d)", ".a:has(> .b) header"]) expect(rehaceTodo(bueno), bueno).toBe(false);
  });

  it("ninguna hoja de estilos del sitio tiene uno", () => {
    const hojas = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css"));
    expect(hojas.length).toBeGreaterThan(20);
    const malos = hojas.flatMap((f) => selectoresDe(readFileSync(`src/${f}`, "utf8")).filter(rehaceTodo).map((s) => `${f}: ${s.replace(/\s+/g, " ")}`));
    expect(malos).toEqual([]);
  });
});
