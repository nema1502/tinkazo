import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSync } from "vite";
import { T } from "./i18n";
import { clavesDeOtrasPaginas, CON_EL_DICCIONARIO, lasQueLoBajanSinEstar, leerElSitio, sinEsasClaves } from "./textos-de-la-herramienta-en-el-build";

/**
 * El diccionario que baja la herramienta va sin los textos que son solo de otras páginas. Lo que no puede pasar es que falte uno que la
 * herramienta muestra: saldría la clave escrita en la pantalla.
 */

const RAIZ = resolve(import.meta.dirname, "..");
const { paginas, codigo } = leerElSitio(RAIZ);
const sacadas = clavesDeOtrasPaginas(paginas, codigo);

describe("qué claves se sacan", () => {
  const pagina = (...claves: string[]): string => claves.map((k) => `<p data-i="${k}"></p>`).join("");

  it("las que pide una página que no baja el diccionario y nadie más nombra", () => {
    expect([...clavesDeOtrasPaginas({ "terminos.html": pagina("tmUno", "tmDos"), "index.html": pagina("heroT") }, { "src/a.ts": 't("tmDos")' })]).toEqual(["tmUno"]);
  });

  it("no las que también pide una que sí lo baja", () => {
    for (const con of CON_EL_DICCIONARIO) expect(clavesDeOtrasPaginas({ "terminos.html": pagina("navUno"), [con]: pagina("navUno") }, {}).size, con).toBe(0);
  });

  it("mira todos los atributos que pintan un texto", () => {
    const html = ["i", "i-html", "i-ph", "i-title", "i-aria", "i-alt", "label-i"].map((a, n) => `<p data-${a}="clave${n}"></p>`).join("");
    expect(clavesDeOtrasPaginas({ "marca.html": html }, {}).size).toBe(7);
    expect(clavesDeOtrasPaginas({ "marca.html": html, "index.html": html }, {}).size).toBe(0);
  });

  it("no una que no pide ninguna página: puede armarse de una forma que acá no se ve", () => {
    expect(clavesDeOtrasPaginas({ "terminos.html": "" }, { "src/i18n.ts": 'export const T = { es: { suelta: "a" }, en: { suelta: "b" } };' }).size).toBe(0);
  });

  it("no las que el código arma por partes", () => {
    const de = (texto: string): string[] => [...clavesDeOtrasPaginas({ "juegos.html": pagina("gameSapo", "jgSapoT", "otraT") }, { "src/a.ts": texto })];
    expect(de("t(`game${c}`)")).toEqual(["jgSapoT", "otraT"]);
    expect(de('t("game" + c)')).toEqual(["jgSapoT", "otraT"]);
    // Con una sola letra fija no alcanza para reconocerla: vale si lo del hueco está nombrado.
    expect(de("t(`${c}T`)")).toEqual(["gameSapo", "jgSapoT", "otraT"]);
    expect(de('for (const c of ["jgSapo"]) t(`${c}T`)')).toEqual(["gameSapo", "otraT"]);
  });

  it("un renglón de comentario no la usa, y el código de al lado sí", () => {
    const de = (texto: string): number => clavesDeOtrasPaginas({ "marca.html": pagina("maUna") }, { "src/a.ts": texto }).size;
    expect(de("/**\n * El de `maUna`, en marca.html.\n */\n// maUna\nconst a = 1;")).toBe(1);
    expect(de("/** El de la marca. */\nt(\"maUna\"); // el de siempre")).toBe(0);
  });

  it("en un archivo de textos, definir una clave no es usarla, y leerla sí", () => {
    const de = (texto: string): number => clavesDeOtrasPaginas({ "marca.html": pagina("maUna") }, { "src/marca-textos.ts": texto }).size;
    expect(de('export const X = { maUna: "hola" };')).toBe(1);
    expect(de('export const X = { "maUna": "hola" };')).toBe(1);
    expect(de("T.es.maUna")).toBe(0);
    expect(de('T.es["maUna"]')).toBe(0);
  });
});

describe("en el sitio de verdad", () => {
  it("salen los términos, la marca y las páginas de lectura", () => {
    expect(sacadas.size).toBeGreaterThan(600);
    for (const clave of ["tmGoogleB", "maSpD100", "sgOpenD", "clasePrivB"]) expect(sacadas.has(clave), clave).toBe(true);
  });

  it("ninguna la pide el código, ni con t() ni con otro nombre", () => {
    const usadas = new Set<string>();
    for (const texto of Object.values(codigo)) for (const m of texto.matchAll(/\b(?:t|tx|texto|frase)\(\s*(["'`])([\w.]+)\1/g)) usadas.add(m[2] as string);
    expect(usadas.size).toBeGreaterThan(1500);
    expect([...usadas].filter((k) => sacadas.has(k))).toEqual([]);
  });

  it("ninguna está en el HTML de la herramienta", () => {
    const html = readFileSync(resolve(RAIZ, "index.html"), "utf8");
    expect([...sacadas].filter((k) => html.includes(`"${k}"`))).toEqual([]);
  });

  it("el diccionario queda sin ellas en los dos idiomas, con todo lo demás y en los mismos renglones", () => {
    const antes = readFileSync(resolve(RAIZ, "src/i18n.ts"), "utf8");
    const despues = sinEsasClaves(antes, sacadas);
    expect(despues.length).toBe(antes.length);
    expect(despues.split("\n").length).toBe(antes.split("\n").length);
    const claves = (texto: string): Record<string, string[]> => {
      const programa = parseSync("i18n.ts", texto);
      expect(programa.errors).toEqual([]);
      type P = { type: string; key?: { name?: string; value?: string }; value: { properties: P[] } };
      const nombre = (p: P): string => p.key?.name ?? p.key?.value ?? p.type;
      const body = programa.program.body as unknown as { declaration?: { declarations?: { id: { name: string }; init: { properties: P[] } }[] } }[];
      const dicc = body.flatMap((n) => n.declaration?.declarations ?? []).find((d) => d.id.name === "T");
      return Object.fromEntries((dicc?.init.properties ?? []).map((p) => [nombre(p), p.value.properties.map(nombre)]));
    };
    const de = claves(antes);
    const a = claves(despues);
    for (const l of ["es", "en"]) {
      expect(a[l]).toEqual(de[l]?.filter((k) => !sacadas.has(k)));
      expect((de[l]?.length ?? 0) - (a[l]?.length ?? 0)).toBeGreaterThan(600);
    }
    // El de las pruebas y el de las demás páginas sigue entero.
    expect(T.es.tmGoogleB).toBeTypeOf("string");
  });

  it("si el diccionario cambia de forma, el armado frena", () => {
    expect(() => sinEsasClaves("export const OTRO = {};", sacadas)).toThrow(/No se encontró el diccionario/);
  });
});

describe("qué páginas lo bajan", () => {
  const armado = {
    "terminos.js": { type: "chunk", isEntry: true, facadeModuleId: "/x/terminos.html", imports: ["comun.js"], dynamicImports: [] },
    "index.js": { type: "chunk", isEntry: true, facadeModuleId: "/x/index.html", imports: ["i18n.js"] },
    "comun.js": { type: "chunk", imports: [], dynamicImports: ["tarde.js"] },
    "tarde.js": { type: "chunk", imports: ["comun.js"] },
    "i18n.js": { type: "chunk", modules: { "/x/src/i18n.ts": {} } },
    "a.css": { type: "asset" },
  };
  const nombre = (id: string): string => id.replace("/x/", "");

  it("las de la lista pueden", () => {
    expect(lasQueLoBajanSinEstar(armado, nombre)).toEqual([]);
  });

  it("otra que lo baja, también tarde, frena el armado", () => {
    expect(lasQueLoBajanSinEstar({ ...armado, "tarde.js": { type: "chunk", imports: ["i18n.js"] } }, nombre)).toEqual(["terminos.html"]);
  });
});
