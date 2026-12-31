import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSync } from "vite";
import { T } from "./i18n";
import { clavesDeOtrasPaginas, CON_EL_DICCIONARIO, DICCIONARIOS_QUE_SE_SUMAN, lasQueLoBajanSinEstar, leerElSitio, loQueCorreConEl, noContados, pideSacadas, SE_RECORTA, sinEsasClaves } from "./textos-de-la-herramienta-en-el-build";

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

describe("quién la nombra", () => {
  const con = (entrada: string, ...claves: string[]): string => `<script type="module" src="/src/${entrada}.ts"></script>${claves.map((k) => `<p data-i="${k}"></p>`).join("")}`;
  const PAGINAS = { "index.html": con("herramienta", "heroT"), "verificar.html": con("verify", "vTitulo") };
  const CODIGO = {
    "src/i18n.ts": "export const T = {};",
    "src/herramienta.ts": 'import { T } from "./i18n";\nconst v = () => import("./ventana");',
    "src/ventana.ts": 't("ventanaT")',
    "src/verify.ts": 'import {\n  comun,\n} from "./comun";\ntexto("vListo");\nvoid import("./volver-a-sellar");',
    "src/comun.ts": 'texto("vComun")',
    "src/volver-a-sellar.ts": 'import { t } from "./i18n";\nt("vSellar")',
  };

  it("lo que una página dice sola no cuenta: lo trae en su HTML", () => {
    expect([...clavesDeOtrasPaginas(PAGINAS, CODIGO)].sort()).toEqual(["vComun", "vListo", "vTitulo"]);
  });

  it("lo que esa página baja ya abierta sí: corre con el diccionario", () => {
    const deVerificar = 'texto("vSellar"); void import("./volver-a-sellar");';
    expect(clavesDeOtrasPaginas(PAGINAS, { ...CODIGO, "src/verify.ts": deVerificar }).has("vSellar")).toBe(false);
  });

  it("lo que también usa la herramienta, tampoco se saca: ni suyo, ni bajado después, ni de un grupo", () => {
    for (const [archivo, texto] of [["src/herramienta.ts", 't("vListo")'], ["src/ventana.ts", 'const c = "vListo";']] as const) {
      expect(clavesDeOtrasPaginas(PAGINAS, { ...CODIGO, [archivo]: `${CODIGO[archivo]}\n${texto}` }).has("vListo"), archivo).toBe(false);
    }
    const enGrupo = { ...CODIGO, "src/ventana.ts": 'import.meta.glob("./juegos/*-3d.ts")', "src/juegos/sapo-3d.ts": 't("vListo")', "src/juegos/otro.ts": 't("vComun")' };
    expect([...clavesDeOtrasPaginas(PAGINAS, enGrupo)].sort()).toEqual(["vComun", "vTitulo"]);
  });

  it("un import solo de tipos o en un comentario no trae nada, y uno escrito en varios renglones sí", () => {
    const de = (texto: string): boolean => loQueCorreConEl(PAGINAS, { ...CODIGO, "src/ventana.ts": texto }).has("src/comun.ts");
    expect(de('import type { X } from "./comun";')).toBe(false);
    expect(de('/**\n * Ver "./comun".\n */')).toBe(false);
    expect(de('import {\n  x,\n  type X,\n} from "./comun";')).toBe(true);
  });

  it("una página que arranca con el diccionario no trae los suyos: cuenta entera", () => {
    const codigo = { ...CODIGO, "src/verify.ts": 'import { t } from "./i18n";\nt("vListo");' };
    expect([...clavesDeOtrasPaginas(PAGINAS, codigo)]).toEqual([]);
  });

  it("si el armado alcanza un archivo que acá no se contó, se nota", () => {
    const cuentan = loQueCorreConEl(PAGINAS, CODIGO);
    const pide = (ruta: string) => ({
      importa: ({ "src/herramienta.ts": ["src/i18n.ts"], "src/verify.ts": ["src/comun.ts"] } as Record<string, string[]>)[ruta] ?? [],
      baja: ({ "src/herramienta.ts": ["src/ventana.ts"], "src/verify.ts": ["src/volver-a-sellar.ts"] } as Record<string, string[]>)[ruta] ?? [],
    });
    expect(noContados(PAGINAS, cuentan, pide)).toEqual([]);
    const conOtro = (ruta: string) => (ruta === "src/ventana.ts" ? { importa: ["src/escondido.ts", "node_modules/x.js"], baja: [] } : pide(ruta));
    expect(noContados(PAGINAS, cuentan, conOtro)).toEqual(["src/escondido.ts"]);
  });

  it("si la herramienta armada pide una que se sacó, se nota", () => {
    expect(pideSacadas('<p data-i="vListo"></p><p data-i-aria="heroT"></p>', new Set(["vListo", "vTitulo"]))).toEqual(["vListo"]);
  });
});

describe("en el sitio de verdad", () => {
  it("salen los términos, la marca y las páginas de lectura", () => {
    expect(sacadas.size).toBeGreaterThan(1500);
    // También lo que dicen la que verifica, el celular de quien se anota, la de armar una campaña y la de cada equipo.
    for (const clave of ["tmGoogleB", "maSpD100", "sgOpenD", "clasePrivB", "vFinish", "cpGratisCorto", "ccPaso1", "crAviso"]) expect(sacadas.has(clave), clave).toBe(true);
  });

  it("ninguna la pide un archivo que corre con el diccionario, ni con t() ni con otro nombre", () => {
    const usadas = new Set<string>();
    for (const ruta of loQueCorreConEl(paginas, codigo)) for (const m of (codigo[ruta] ?? "").matchAll(/\b(?:t|tx|texto|frase)\(\s*(["'`])([\w.]+)\1/g)) usadas.add(m[2] as string);
    expect(usadas.size).toBeGreaterThan(1500);
    expect([...usadas].filter((k) => sacadas.has(k))).toEqual([]);
  });

  it("los diccionarios que se suman son esos, solo los importa i18n.ts y quedan con lo que la herramienta usa", () => {
    for (const [archivo, nombre] of Object.entries(DICCIONARIOS_QUE_SE_SUMAN)) {
      expect(SE_RECORTA.test(resolve(RAIZ, archivo)), archivo).toBe(true);
      const quien = Object.entries(codigo).filter(([ruta, texto]) => ruta !== archivo && !/-falso\.ts$/.test(ruta) && new RegExp(`import[^;]*\\b${nombre}\\b`).test(texto)).map(([ruta]) => ruta);
      expect(quien, archivo).toEqual(["src/i18n.ts"]);
      const antes = readFileSync(resolve(RAIZ, archivo), "utf8");
      const despues = sinEsasClaves(antes, sacadas, nombre, archivo);
      expect(parseSync(archivo, despues).errors, archivo).toEqual([]);
      const sinEspacios = (texto: string): number => texto.replace(/\s+/g, "").length;
      expect(sinEspacios(despues), archivo).toBeLessThan(sinEspacios(antes));
    }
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
