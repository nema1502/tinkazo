// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../vite.config";
import { T } from "./i18n";
import { TEXTOS_DE_LA_NOCHE } from "./noche-textos";
import { CLAVES_DE_LA_NOCHE } from "./noche-vista";

/**
 * Sin la bandera (`?noche=1`), la noche completa a la vista no pesa nada: las páginas que la usan (el evento, Comprobar y
 * Sorteo verificable) no bajan su código, su hoja de estilos ni sus textos, y la página del celular de quien se anota
 * tampoco. Todo eso baja con `import()` solo con la bandera prendida.
 */

const RAIZ = process.cwd();
/** Una fuente del código con los saltos de línea de Linux: en la copia de Windows los archivos llegan con \r\n. */
const fuente = (f: string): string => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

/** Resuelve un import relativo a un archivo del proyecto, o null si no es código nuestro. */
function resolver(desde: string, spec: string): string | null {
  const base = resolve(dirname(desde), spec);
  for (const f of [base, `${base}.ts`, resolve(base, "index.ts")]) if (existsSync(f) && statSync(f).isFile()) return f;
  return null;
}

/**
 * Todo lo que una entrada baja de una, con sus imports estáticos (no `import()` ni `import type`), también las hojas de
 * estilos. La misma regla con que el armado arma los textos de cada página (`textosPorPagina`).
 */
function loQueBaja(entrada: string): string[] {
  const vistos = new Set<string>();
  const pendientes = [resolve(RAIZ, entrada)];
  while (pendientes.length) {
    const f = pendientes.pop() as string;
    if (vistos.has(f)) continue;
    vistos.add(f);
    if (!f.endsWith(".ts")) continue;
    for (const m of fuente(f).matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gm)) {
      const r = resolver(f, m[1] as string);
      if (r) pendientes.push(r);
    }
  }
  return [...vistos].map((f) => relative(RAIZ, f).split("\\").join("/"));
}

const DE_LA_NOCHE = ["src/noche.ts", "src/noche-buscar.ts", "src/noche-vista.ts", "src/noche-pagina.ts", "src/noche-textos.ts", "src/noche.css", "src/stellar/historial-noche.ts"];

describe("sin la bandera, las páginas no bajan el código de la noche", () => {
  it.each(["src/evento.ts", "src/verify.ts", "src/sorteo-verificable.ts", "src/participar.ts", "src/main.ts"])("%s no lo importa de una", (entrada) => {
    const baja = loQueBaja(entrada);
    // La prueba mira lo que de verdad baja: la entrada trae su propio código y el de las páginas de lectura.
    expect(baja.length).toBeGreaterThan(entrada === "src/sorteo-verificable.ts" ? 3 : 10);
    expect(baja.filter((f) => DE_LA_NOCHE.includes(f))).toEqual([]);
  });

  it("con la bandera, la página del evento y Comprobar lo bajan entero de un solo módulo", () => {
    const baja = loQueBaja("src/noche-pagina.ts");
    for (const f of ["src/noche.ts", "src/noche-buscar.ts", "src/noche-vista.ts", "src/noche-textos.ts", "src/noche.css"]) expect(baja, f).toContain(f);
    for (const f of ["src/evento.ts", "src/verify.ts"]) expect(fuente(f), f).toContain('import("./noche-pagina")');
  });

  it("de la noche, todas bajan solo la forma de los campos: chica, sin textos y sin importar nada", () => {
    // `src/protocol/noche.ts` limpia `noche` y `otras` al leer un enlace, con la bandera o sin ella (protocolo, §7.4): por
    // eso baja siempre con el comprobante. Es solo la forma de los dos campos, sin textos ni lecturas de la red.
    for (const entrada of ["src/evento.ts", "src/verify.ts", "src/main.ts"]) {
      const deNoche = loQueBaja(entrada).filter((f) => f.includes("noche"));
      expect(deNoche, entrada).toContain("src/protocol/noche.ts");
      // Lo demás que lleva noche en el nombre es la bandera, que solo lee la dirección.
      expect(deNoche.filter((f) => f !== "src/protocol/noche.ts" && f !== "src/noche-bandera.ts"), entrada).toEqual([]);
    }
    expect(loQueBaja("src/protocol/noche.ts")).toEqual(["src/protocol/noche.ts"]);
    const forma = fuente("src/protocol/noche.ts");
    expect(forma).not.toMatch(/fetch|import\(|textos?\b/);
    expect(forma.length).toBeLessThan(6_000);
  });

  it("los estilos de la noche no están en la hoja de todo el sitio, que baja también la página del celular", () => {
    const sitio = fuente("src/styles.css");
    expect(sitio).not.toContain(".check.falta");
    expect(sitio).not.toContain(".ev-noche");
    expect(loQueBaja("src/participar.ts")).toContain("src/styles.css");
  });
});

/** Los textos que el armado mete en la página (`<script id="textos">`), con el mismo plugin de Vite que usan dev y build. */
async function textosDelArmado(f: string): Promise<{ es: Record<string, string>; en: Record<string, string> }> {
  const plugins = config.plugins as Array<{ name: string; transformIndexHtml?: { handler: Function } }>;
  const plugin = plugins.find((p) => p.name === "tinkazo:textos-por-pagina");
  const html = readFileSync(join(RAIZ, f), "utf8");
  const avisar = (s: string): never => {
    throw new Error(s);
  };
  const r = (await plugin?.transformIndexHtml?.handler.call({ warn: avisar }, html, { filename: join(RAIZ, f), path: `/${f}` })) as
    | Array<{ children: string }>
    | undefined;
  const json = r?.[0]?.children;
  if (!json) throw new Error(`${f}: el armado no le puso el bloque de textos`);
  return JSON.parse(json) as { es: Record<string, string>; en: Record<string, string> };
}

describe("los textos de la noche", () => {
  it.each(["evento.html", "verificar.html", "sorteo-verificable.html"])("no van en el bloque de textos de %s", async (f) => {
    const textos = await textosDelArmado(f);
    // El bloque sigue trayendo los textos de la página.
    expect(Object.keys(textos.es).length).toBeGreaterThan(5);
    for (const l of ["es", "en"] as const) {
      expect(Object.keys(textos[l]).filter((k) => k in TEXTOS_DE_LA_NOCHE.es), `${f} ${l}`).toEqual([]);
    }
  }, 30_000);

  it("están en los dos idiomas, con las reglas de escritura, y la herramienta no los tiene en su diccionario", () => {
    expect(Object.keys(TEXTOS_DE_LA_NOCHE.en).sort()).toEqual(Object.keys(TEXTOS_DE_LA_NOCHE.es).sort());
    for (const k of CLAVES_DE_LA_NOCHE) expect(TEXTOS_DE_LA_NOCHE.es, k).toHaveProperty(k);
    const marcas = (s: string): string[] => [...s.matchAll(/\{[a-z]+\}/g)].map((m) => m[0]).sort();
    for (const [k, es] of Object.entries(TEXTOS_DE_LA_NOCHE.es)) {
      const en = TEXTOS_DE_LA_NOCHE.en[k] as string;
      expect(marcas(en), k).toEqual(marcas(es));
      for (const s of [es, en]) expect(s, k).not.toMatch(/[;«»·—→]|\b(rifa|raffle|loter[ií]a|lottery|ticket|boleto|apuesta)\b/i);
      // eslint-disable-next-line no-control-regex
      expect(en, k).toMatch(/^[\x20-\x7e]*$/);
      // La herramienta no usa ninguno: si estuvieran en `i18n.ts`, bajarían siempre con ella, con la bandera o sin ella.
      expect(T.es[k], k).toBeUndefined();
      expect(T.en[k], k).toBeUndefined();
    }
  });
});

/** El cuerpo de la página como sale del armado: sin sus scripts de código y con su bloque de textos. */
async function montarPagina(f: string): Promise<void> {
  const leida = new DOMParser().parseFromString(readFileSync(join(RAIZ, f), "utf8"), "text/html");
  for (const s of Array.from(leida.getElementsByTagName("script"))) s.remove();
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify(await textosDelArmado(f));
  document.body.replaceChildren(...Array.from(leida.body.childNodes, (n) => document.importNode(n, true)), textos);
}

describe("Sorteo verificable de verdad", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem("tinkazo.lang", "es");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, "", "/");
  });

  const n1 = (): HTMLElement | null => document.querySelector<HTMLElement>('li[data-i^="verifN1"]');

  it("con la bandera dice lo de la noche, también al cambiar de idioma", async () => {
    history.replaceState(null, "", "/sorteo-verificable.html?noche=1");
    await montarPagina("sorteo-verificable.html");
    const { listo } = await import("./sorteo-verificable");
    await listo;
    expect(n1()?.dataset.i).toBe("verifN1Noche");
    expect(n1()?.textContent).toBe(TEXTOS_DE_LA_NOCHE.es.verifN1Noche);
    const { setLang } = await import("./idioma");
    setLang("en");
    expect(n1()?.textContent).toBe(TEXTOS_DE_LA_NOCHE.en.verifN1Noche);
  }, 30_000);

  it("sin la bandera dice lo de siempre, en los dos idiomas", async () => {
    history.replaceState(null, "", "/sorteo-verificable.html");
    await montarPagina("sorteo-verificable.html");
    const { listo } = await import("./sorteo-verificable");
    await listo;
    expect(n1()?.dataset.i).toBe("verifN1");
    expect(n1()?.textContent).toBe(T.es.verifN1);
    const { setLang } = await import("./idioma");
    setLang("en");
    expect(n1()?.textContent).toBe(T.en.verifN1);
  }, 30_000);
});
