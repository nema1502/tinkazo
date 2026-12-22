// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aplicarMundo, mundoActivo, mundoListo, TOPE_DEL_MUNDO_MS } from "./bandera";

/**
 * Sin la bandera (`?mundo=1` o `VITE_MUNDO=1`) no pasa nada: la página queda igual y el código del mundo, el de los personajes y el de
 * los premios dibujados no viajan con la herramienta. Bajan con `import()` y solo con la bandera prendida.
 */
const RAIZ = process.cwd();

/** Lo que una entrada baja de una, con sus imports estáticos. */
function loQueBaja(entrada: string): string[] {
  const vistos = new Set<string>(), pendientes = [resolve(RAIZ, entrada)];
  while (pendientes.length) {
    const f = pendientes.pop() as string;
    if (vistos.has(f)) continue;
    vistos.add(f);
    if (!f.endsWith(".ts")) continue;
    for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gm)) {
      const base = resolve(dirname(f), m[1] as string);
      const r = [base, `${base}.ts`, resolve(base, "index.ts")].find((x) => existsSync(x) && statSync(x).isFile());
      if (r) pendientes.push(r);
    }
  }
  return [...vistos].map((f) => relative(RAIZ, f).split("\\").join("/"));
}
const DEL_MUNDO = /^src\/(?:ui\/mundo|premios-vivos|personajes)\//;

beforeEach(() => {
  sessionStorage.clear();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
});
afterEach(() => void vi.useRealTimers());

describe("la bandera del mundo", () => {
  it("nace apagada, y solo 1 la prende", () => {
    expect(mundoActivo(undefined, "")).toBe(false);
    expect(mundoActivo("0", "")).toBe(false);
    expect(mundoActivo("1", "")).toBe(true);
    expect(mundoActivo("", "?mundo=no")).toBe(false);
    expect(mundoActivo("", "?mundo=1")).toBe(true);
  });

  it("se recuerda en la pestaña, porque entrar con la cuenta es irse y volver, y otro valor la olvida", () => {
    mundoActivo("", "?mundo=1");
    expect(mundoActivo("", "")).toBe(true);
    expect(mundoActivo("", "?mundo=0")).toBe(false);
    expect(mundoActivo("", "")).toBe(false);
  });

  it("apagada no toca la página: ni una marca ni una línea de estilos", () => {
    const antes = document.documentElement.outerHTML;
    expect(aplicarMundo("", "")).toBe(false);
    expect(document.documentElement.outerHTML).toBe(antes);
    expect(sessionStorage.length).toBe(0);
  });

  it("prendida arma la mesa debajo, y la herramienta espera al mundo con un tope", () => {
    vi.useFakeTimers();
    expect(aplicarMundo("", "?mundo=1")).toBe(true);
    expect(document.body.dataset.mundo).toBe("1");
    expect(document.body.dataset.ficha).toBe("momentos");
    expect(document.body.dataset.mundoListo).toBeUndefined();
    vi.advanceTimersByTime(TOPE_DEL_MUNDO_MS);
    expect(document.body.dataset.mundoListo).toBe("1");
    delete document.body.dataset.mundoListo;
    mundoListo();
    expect(document.body.dataset.mundoListo).toBe("1");
  });
});

describe("sin la bandera, no baja nada del mundo", () => {
  it.each(["src/main.ts", "src/herramienta-estilos.ts", "src/participar.ts", "src/evento.ts", "src/verify.ts"])("%s no lo importa de una", (entrada) => {
    // Lo único que viaja con la herramienta es la pregunta: ¿está prendida?
    expect(loQueBaja(entrada).filter((f) => DEL_MUNDO.test(f))).toEqual(entrada === "src/main.ts" ? ["src/ui/mundo/bandera.ts"] : []);
  });

  it("la herramienta lo pide aparte, y solo con la bandera", () => {
    const main = readFileSync(join(RAIZ, "src/main.ts"), "utf8");
    expect(main.split('import("./ui/mundo/mundo")')).toHaveLength(2);
    expect(main).toMatch(/if \(conMundo\) \{[^}]*import\("\.\/ui\/mundo\/mundo"\)/);
    expect(loQueBaja("src/ui/mundo/bandera.ts")).toEqual(["src/ui/mundo/bandera.ts"]);
  });

  it("y con la bandera llega entero, con sus dibujos y sus hojas", () => {
    const baja = loQueBaja("src/ui/mundo/mundo.ts");
    for (const f of ["src/ui/mundo/mundo.css", "src/ui/mundo/ventanas.css", "src/premios-vivos/premios-vivos.css", "src/premios-vivos/svg.ts", "src/personajes/svg.ts"]) expect(baja, f).toContain(f);
  });
});
