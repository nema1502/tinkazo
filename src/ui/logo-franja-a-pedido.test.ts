import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BAJAN_CON_LOS_TEXTOS_DE_LA_PAGINA } from "../campana/partes-del-celular";

/**
 * La página de comprobar la abren con el QR todos los de la sala a la vez, con datos. El logo de la comunidad sale ahí solo si
 * el enlace corto trajo uno, así que su código (la franja, la pieza, su apoyo y su hoja de estilos) baja
 * aparte y solo entonces. Lo mismo en la página del evento. Se mira en la fuente, con la misma lectura de los imports que usa
 * el armado de los textos.
 */

const ESTATICO = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gmu;
const DINAMICO = /(?<!typeof\s+)\bimport\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/gu;

function resolver(desde: string, especificador: string): string | null {
  const base = resolve(dirname(desde), especificador);
  for (const c of [base, `${base}.ts`, resolve(base, "index.ts")]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}
const comoRuta = (a: string): string => relative(resolve("."), a).split("\\").join("/");

/** Lo que una entrada importa sin `import()`, entero. */
function estaticos(entrada: string): Set<string> {
  const vistos = new Set<string>();
  const pendientes = [resolve(entrada)];
  while (pendientes.length) {
    const f = pendientes.pop() as string;
    if (vistos.has(f) || !f.endsWith(".ts")) continue;
    vistos.add(f);
    for (const m of readFileSync(f, "utf8").matchAll(ESTATICO)) {
      const r = resolver(f, m[1] as string);
      if (r) pendientes.push(r);
    }
  }
  return new Set([...vistos].map(comoRuta));
}

/**
 * La franja, la pieza (que trae la hoja de estilos del logo) y lo que mira el archivo para ponerle su apoyo. La tabla de
 * lugares no está: la usa también la foto para compartir, que esta página dibuja con o sin logo.
 */
const DEL_LOGO = ["src/ui/logo-franja.ts", "src/ui/logo-pieza.ts", "src/logo-apoyo.ts"];

describe("el logo en la página de comprobar y en la del evento baja solo si el enlace trajo uno", () => {
  for (const entrada of ["src/verify.ts", "src/evento.ts"]) {
    it(`${entrada} no trae el código del logo al abrir`, () => {
      const con = estaticos(entrada);
      expect(DEL_LOGO.filter((f) => con.has(f))).toEqual([]);
    });

    it(`${entrada} pide la franja con import(), solo con un logo, y pinta con el último veredicto`, () => {
      const fuente = readFileSync(entrada, "utf8");
      const pedidos = [...fuente.matchAll(DINAMICO)].map((m) => m[1]);
      expect(pedidos).toContain("./ui/logo-franja");
      expect(fuente).toMatch(/if \(!logoDelEnlace\) return;\n\s*void import\("\.\/ui\/logo-franja"\)\.then\(\(m\) => m\.pintarFranja\(logoDelEnlace, estado\w+\)\)\.catch\(\(\) => undefined\);/);
    });

    it(`los textos de la franja siguen llegando con ${entrada}`, () => {
      expect(BAJAN_CON_LOS_TEXTOS_DE_LA_PAGINA[entrada]).toContain("src/ui/logo-franja.ts");
    });
  }
});
