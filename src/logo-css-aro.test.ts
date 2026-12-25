import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * El cuadro Logo vive en Opciones de la ficha, que a todos sus cuadros les saca la sombra con una regla de mucho peso
 * (`ficha.css`). El aro que marca Deshacer, Reintentar y una imagen arrastrada (`ui/logo-cuadro.css`) tiene que ganarle: si no, el
 * cuadro cambia de estado sin que se vea.
 */

type Peso = [number, number, number];
const suma = (a: Peso, b: Peso): Peso => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mayor = (a: Peso, b: Peso): boolean => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];

/** Separa por comas de primer nivel, sin cortar adentro de paréntesis ni corchetes. */
function partir(s: string): string[] {
  const out: string[] = [];
  let nivel = 0, desde = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(" || c === "[") nivel++;
    else if (c === ")" || c === "]") nivel--;
    else if (c === "," && nivel === 0) {
      out.push(s.slice(desde, i).trim());
      desde = i + 1;
    }
  }
  out.push(s.slice(desde).trim());
  return out;
}

/** La especificidad de un selector, con :is y :not (la del más pesado de adentro) y :where (nada). */
function peso(sel: string): Peso {
  let p: Peso = [0, 0, 0];
  let i = 0;
  while (i < sel.length) {
    const c = sel[i]!;
    if (c === "#") {
      p = suma(p, [1, 0, 0]);
      i++;
      while (i < sel.length && /[\w-]/.test(sel[i]!)) i++;
    } else if (c === ".") {
      p = suma(p, [0, 1, 0]);
      i++;
      while (i < sel.length && /[\w-]/.test(sel[i]!)) i++;
    } else if (c === "[") {
      p = suma(p, [0, 1, 0]);
      i = sel.indexOf("]", i) + 1;
    } else if (c === ":") {
      const dos = sel[i + 1] === ":";
      i += dos ? 2 : 1;
      const ini = i;
      while (i < sel.length && /[\w-]/.test(sel[i]!)) i++;
      const nombre = sel.slice(ini, i);
      let adentro: string | null = null;
      if (sel[i] === "(") {
        let nivel = 0;
        const desde = i + 1;
        for (; i < sel.length; i++) {
          if (sel[i] === "(") nivel++;
          else if (sel[i] === ")" && --nivel === 0) break;
        }
        adentro = sel.slice(desde, i);
        i++;
      }
      if (dos) p = suma(p, [0, 0, 1]);
      else if (nombre === "where") continue;
      else if ((nombre === "is" || nombre === "not" || nombre === "has") && adentro !== null) {
        p = suma(p, partir(adentro).map(peso).reduce((a, b) => (mayor(b, a) ? b : a), [0, 0, 0] as Peso));
      } else p = suma(p, [0, 1, 0]);
    } else if (/[a-zA-Z]/.test(c)) {
      p = suma(p, [0, 0, 1]);
      while (i < sel.length && /[\w-]/.test(sel[i]!)) i++;
    } else i++;
  }
  return p;
}

/** Los selectores de cada regla de la hoja que declara `propiedad`, con @media aplanado. */
function reglasCon(hoja: string, propiedad: RegExp): string[] {
  const out: string[] = [];
  const sinComentarios = hoja.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of sinComentarios.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const sel = m[1]!.trim();
    if (sel.startsWith("@") || !propiedad.test(m[2]!)) continue;
    out.push(...partir(sel));
  }
  return out;
}

const ficha = readFileSync("src/ficha.css", "utf8");
const logo = readFileSync("src/ui/logo-cuadro.css", "utf8");

describe("el aro del cuadro Logo le gana a la ficha", () => {
  const quitaSombra = reglasCon(ficha, /box-shadow:\s*none/).filter((s) => s.includes(".cuadro-op"));
  const masPesada = quitaSombra.map(peso).reduce((a, b) => (mayor(b, a) ? b : a), [0, 0, 0] as Peso);

  it("la ficha le saca la sombra a los cuadros de Opciones", () => {
    expect(quitaSombra.length).toBeGreaterThan(0);
  });

  for (const estado of ["#logo-poner.deshacer", "#logo-poner.fallo", "html.logo-soltando"]) {
    it(`el aro de ${estado} pesa más`, () => {
      const propios = reglasCon(logo, /box-shadow:\s*inset 0 0 0 3px/).filter((s) => s.includes(estado));
      expect(propios.length).toBeGreaterThan(0);
      for (const s of propios) expect(mayor(peso(s), masPesada), `${s} ${peso(s).join(",")} contra ${masPesada.join(",")}`).toBe(true);
    });
  }
});
