// La tabla de códigos (issue 525): que ningún texto de error quede sin decidir, que cada código diga dónde nace, y que el
// documento y las listas sean los que corresponden.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CODIGOS, FORMA_DEL_CODIGO, PAGINAS, PISTAS, codigoDeLaClave } from "../../workers/enlaces/src/errores";
import { CATALOGO } from "../../workers/enlaces/src/errores-catalogo";
import { ERRORES as DEL_CONTADOR, ERRORES_DEL_PORTERO } from "../../workers/enlaces/src/conteo";
import { documentoDeErrores } from "../../scripts/lib/errores-documento.mjs";
import { SIN_CODIGO } from "./sin-codigo";
import { TABLAS } from "./motivos";

const codigos = Object.entries(CODIGOS).map(([codigo, r]) => ({ codigo, claves: r.claves as readonly string[] }));
const archivos = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? archivos(`${dir}/${d.name}`) : /\.ts$/.test(d.name) && !/\.test\.ts$/.test(d.name) ? [`${dir}/${d.name}`] : []));
const fuentes = new Map(archivos("src").map((f) => [f, readFileSync(f, "utf8")]));
const sinComentarios = (f: string): string => f.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

/** Los códigos que ya salieron al sitio. Solo se le suma: uno que falta es un código borrado o con otro número. */
const PUBLICADOS =
  "SELLO-01 SELLO-02 SELLO-03 SELLO-04 SELLO-05 SELLO-06 SELLO-07 SELLO-08 SELLO-99 RED-01 RED-02 RED-03 RED-04 CUENTA-01 CUENTA-02 CUENTA-03 CUENTA-04 CUENTA-05 CUENTA-06 CUENTA-07 CUENTA-08 CUENTA-09 CUENTA-10 CUENTA-11 CUENTA-12 ENTRAR-01 ENTRAR-02 ENTRAR-03 ENTRAR-04 ENTRAR-05 ENTRAR-06 ENTRAR-99 CUPON-01 PAGO-01 PAGO-02 PAGO-03 PAGO-04 PREMIO-01 PREMIO-02 PREMIO-03 PREMIO-04 PREMIO-05 SALA-01 SALA-02 SALA-03 SALA-04 CEL-01 CEL-02 CEL-03 CEL-04 CEL-05 CEL-06 CEL-07 EQUIPO-01 CREAR-01 ENLACE-01 ENLACE-02 LLAVE-01 LLAVE-02 LLAVE-03 LLAVE-04 LLAVE-05 LLAVE-06 LLAVE-07 LLAVE-08 VER-01 SITIO-01 SITIO-02 SITIO-03 SITIO-04 SITIO-05 SITIO-06 SITIO-07 SITIO-99";

describe("los códigos", () => {
  it("tienen la forma, su ficha y ninguna clave repetida", () => {
    expect(codigos.map((c) => c.codigo).sort()).toEqual(Object.keys(CATALOGO).sort());
    for (const c of codigos) expect(c.codigo).toMatch(FORMA_DEL_CODIGO);
    const claves = codigos.flatMap((c) => c.claves);
    expect(claves.filter((k, i) => claves.indexOf(k) !== i)).toEqual([]);
  });

  it("ninguno de los publicados cambió de número ni se borró", () => {
    expect(PUBLICADOS.split(" ").filter((c) => !Object.hasOwn(CODIGOS, c))).toEqual([]);
    expect(codigos.map((c) => c.codigo).filter((c) => !PUBLICADOS.split(" ").includes(c)), "sumalo a PUBLICADOS").toEqual([]);
  });

  it("cada uno nace en un archivo que existe y que lo nombra, por su código o por una de sus claves", () => {
    const mal = codigos.filter(({ codigo, claves }) => {
      const { archivo } = CATALOGO[codigo as keyof typeof CATALOGO];
      if (!existsSync(archivo)) return true;
      const texto = readFileSync(archivo, "utf8");
      return ![codigo, ...claves].some((k) => texto.includes(k) || texto.includes(k.replace(/^cel-(?:carga-|entrar-)?/, "")));
    });
    expect(mal.map((c) => `${c.codigo}: ${CATALOGO[c.codigo as keyof typeof CATALOGO].archivo}`)).toEqual([]);
  });

  it("docs/errores.md es el que sale del catálogo", () => {
    expect(readFileSync("docs/errores.md", "utf8").replace(/\r\n/g, "\n"), "corré node scripts/errores-tabla.mjs").toBe(documentoDeErrores(CODIGOS, CATALOGO));
  });
});

describe("nada queda sin decidir", () => {
  it("toda causa de las que cuenta el contador, o tiene código o dice por qué no", () => {
    for (const k of DEL_CONTADOR) {
      if ((ERRORES_DEL_PORTERO as readonly string[]).includes(k)) continue;
      expect(codigoDeLaClave(k) !== null || k in SIN_CODIGO, k).toBe(true);
    }
  });

  it("los motivos de cada parte del sitio llevan a un código de verdad", () => {
    for (const [tabla, claves] of Object.entries(TABLAS)) for (const [motivo, clave] of Object.entries(claves)) if (clave !== null) expect(codigoDeLaClave(clave), `${tabla}.${motivo}`).not.toBeNull();
  });

  it("todo texto que dice un error está en el catálogo o en SIN_CODIGO, con su motivo", () => {
    const faltan = new Set<string>();
    for (const [archivo, texto] of fuentes) {
      if (!/i18n|textos/.test(archivo)) continue;
      for (const m of texto.matchAll(/^\s*"?([A-Za-z][\w.]*)"?:\s*(?:\n\s*)?(["'`])(.*?)(?<!\\)\2,?\s*$/gm)) {
        const clave = (m[1] ?? "").replace(/^errAnchor\./, "");
        const frase = m[3] ?? "";
        const esDeError = /(?:^|[a-z])Err(?:[A-Z]|$)|Fall[oó](?:$|[A-Z])|NoSalio|SinRed(?:$|[A-Z])|NoCargo/.test(clave) || /^errAnchor\./.test(m[1] ?? "") || /No pudimos|[Nn]o se pudo|Algo falló/.test(frase);
        if (esDeError && codigoDeLaClave(clave) === null && !(clave in SIN_CODIGO)) faltan.add(`${clave} (${archivo})`);
      }
    }
    expect([...faltan], "dale un código en workers/enlaces/src/errores.ts, o su motivo en src/errores/sin-codigo.ts").toEqual([]);
  });

  it("ninguna clave está en los dos lados", () => {
    expect(Object.keys(SIN_CODIGO).filter((k) => codigoDeLaClave(k) !== null)).toEqual([]);
  });

  it("todo error propio (`new Error(\"palabra\")`) tiene su pista", () => {
    const faltan = new Set<string>();
    for (const [archivo, texto] of fuentes) {
      if (archivo.startsWith("src/prueba-llave/")) continue;
      for (const m of sinComentarios(texto).matchAll(/new Error\(["']([a-z][a-z0-9-]+)["']\)/g)) if (!PISTAS.includes(m[1] ?? "")) faltan.add(m[1] ?? "");
    }
    expect([...faltan], "sumalo a PISTAS").toEqual([]);
  });

  it("todo lo que el sitio avisa es un código o una clave que se conoce", () => {
    const raros: string[] = [];
    for (const [archivo, texto] of fuentes) {
      for (const m of sinComentarios(texto).matchAll(/\bavisarError\(\s*"([^"]+)"/g)) if (codigoDeLaClave(m[1] ?? "") === null) raros.push(`${m[1]} (${archivo})`);
    }
    expect(raros).toEqual([]);
  });

  it("las páginas son las entradas del armado", () => {
    const vite = readFileSync("vite.config.ts", "utf8");
    const entradas = [...vite.matchAll(/resolve\(__dirname, "([a-z-]+)\.html"\)/g)].map((m) => m[1] as string);
    expect([...new Set(entradas)].sort()).toEqual(PAGINAS.filter((p) => p !== "otra").sort());
  });
});
