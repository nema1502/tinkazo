import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Stellar reinicia la red de prueba de vez en cuando y avisa con al menos dos semanas, pero ninguna fecha vale para
 * siempre: el reinicio que el sitio daba por hecho para el 16 de diciembre de 2026 salió del calendario oficial. Esta
 * prueba falla si algún archivo del proyecto vuelve a decir que la red de prueba se borra ese día.
 *
 * Qué busca: ese día escrito de cualquier forma (con letras o con números, en español o en inglés, partido en dos
 * renglones o con marcas de HTML en el medio) y, a menos de 300 caracteres, alguna palabra que hable del reinicio o de
 * la red de prueba. Un 16 de diciembre que habla de otra cosa, como el día de un evento o de una publicación, no la
 * dispara.
 *
 * Dónde busca: en todos los archivos de texto versionados. Un apunte suelto en la carpeta de trabajo no es parte del
 * proyecto y no tiene que hacerla fallar. Donde no hay git, por ejemplo en una copia descomprimida, recorre la carpeta
 * entera. Quedan afuera `docs/epics.md`, que cuenta lo que se hizo en su momento, y las pruebas, que nombran la fecha
 * justamente para afirmar que no está. Tampoco se miran `node_modules`, `dist*` ni las carpetas ocultas, salvo
 * `.github`: no se versionan o no se publican.
 */

/** Lo que puede haber entre dos palabras de la fecha: espacios, saltos de renglón, espacios duros y marcas de HTML. */
const SEP = String.raw`(?:\s|&nbsp;|&#160;|<[^>]+>)+`;
const SEP0 = String.raw`(?:\s|&nbsp;|&#160;|<[^>]+>)*`;
const FORMAS = [
  // 16 de diciembre, 16 de dic, 16 dic, 16-dic, 16º de diciembre, 16 al 18 de diciembre, 16-17 de diciembre
  String.raw`\b16(?:\.?[º°ª])?(?:\s*(?:-|al|y)\s*\d{1,2})?(?:${SEP}de|\s*-)?${SEP0}dic(?:iembre)?\b`,
  // diciembre 16, dic. 16 (y no una hora, como diciembre 16:30)
  String.raw`\bdic(?:iembre)?\.?${SEP}16\b(?!:\d)`,
  // December 16, Dec 16, Dec. 16, December 16th
  String.raw`\bdec(?:ember)?\.?${SEP}16(?:th)?\b(?!:\d)`,
  // 16 December, 16 Dec, 16th of December
  String.raw`\b16(?:th)?(?:${SEP}of)?${SEP}dec(?:ember)?\b`,
  // 2026-12-16, también con la hora pegada
  String.raw`\b2026-12-16(?!\d)`,
  // 16/12/2026, 16/12/26, 12/16/2026 y 12/16/26
  String.raw`\b16[/.-]12[/.-](?:20)?26\b`,
  String.raw`\b12[/.-]16[/.-](?:20)?26\b`,
].join("|");

/** Si un texto nombra ese día, de cualquier forma. */
const nombraElDia = (texto: string): boolean => new RegExp(FORMAS, "i").test(texto);

/** Las palabras que dicen que se habla del reinicio o de la red de prueba, en los dos idiomas. */
const TEMA =
  /reinici|\bre-?set|\bborr(?:a(?:n|r|rse|ba|do|da|rá|rán)?|e|en|ó)(?![a-záéíóúñ])|\bwip(?:e|ed|es|ing)\b|testnet|red(?:es)?\s+de\s+prueba|test\s+network|futurenet/i;
/** Hasta cuántos caracteres antes o después de la fecha se busca una de esas palabras. */
const CERCA = 300;

/** Las veces que un texto nombra ese día hablando del reinicio o de la red de prueba. */
function menciones(texto: string): string[] {
  const halladas: string[] = [];
  for (const m of texto.matchAll(new RegExp(FORMAS, "gi"))) {
    const desde = Math.max(0, m.index - CERCA);
    if (TEMA.test(texto.slice(desde, m.index + m[0].length + CERCA))) halladas.push(m[0]);
  }
  return halladas;
}

const RAIZ = fileURLToPath(new URL("../", import.meta.url));

const leer = (ruta: string): string => readFileSync(join(RAIZ, ruta), "utf8");

/** Las carpetas que no se recorren: las dependencias, lo construido y las ocultas, salvo la de la integración continua. */
const SALTADAS = (nombre: string): boolean =>
  nombre === "node_modules" || nombre.startsWith("dist") || (nombre.startsWith(".") && nombre !== ".github");

/** Todos los archivos de una carpeta y de sus subcarpetas, con su ruta desde la raíz del repositorio. */
function recorrer(carpeta: string): string[] {
  const rutas: string[] = [];
  const base = carpeta === "" ? "" : `${carpeta}/`;
  for (const entrada of readdirSync(join(RAIZ, carpeta), { withFileTypes: true })) {
    const ruta = `${base}${entrada.name}`;
    if (entrada.isDirectory()) {
      if (!SALTADAS(entrada.name)) rutas.push(...recorrer(ruta));
    } else rutas.push(ruta);
  }
  return rutas;
}

/** Los archivos versionados, o `null` si no hay git a mano. Deja afuera las mismas carpetas que el recorrido. */
function versionados(): string[] | null {
  try {
    const salida = execFileSync("git", ["ls-files", "-z"], {
      cwd: RAIZ,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
    const rutas = salida.split("\0").filter((r) => r !== "" && !r.split("/").slice(0, -1).some(SALTADAS));
    return rutas.length > 0 ? rutas : null;
  } catch {
    return null;
  }
}

/** Los archivos que se leen como texto. Un tipo nuevo de documento entra solo si su extensión está acá. */
const DE_TEXTO = /\.(?:html|md|ts|tsx|mts|js|mjs|cjs|json|css|txt|xml|toml|yml|yaml|svg|webmanifest|sh|py|rs|tpl|vtt)$/;
const esPrueba = (ruta: string): boolean => /\.test\.(?:ts|tsx|mts|js|mjs)$/.test(ruta);
/** Lo que cuenta lo que se hizo en su momento, con la fecha que entonces se esperaba. */
const HISTORIA = new Set(["docs/epics.md"]);

const TODOS = versionados() ?? recorrer("");
const REVISADOS = TODOS.filter((r) => DE_TEXTO.test(r) && !esPrueba(r) && !HISTORIA.has(r));

describe("ningún archivo vuelve a decir que la red de prueba se borra el 16 de diciembre", () => {
  it("mira las páginas, los documentos, los textos del código, los servicios, los guiones y la integración continua", () => {
    // Si la lista quedara vacía o corta, la prueba de abajo pasaría sin mirar nada.
    for (const ruta of [
      "index.html",
      "terminos.html",
      "public/404.html",
      "public/verificado.html",
      "muestras/llama.html",
      "prueba/llave/index.html",
      "README.md",
      "README.es.md",
      "SECURITY.md",
      "CONTRIBUTING.md",
      "docs/amenazas.md",
      "docs/threat-model.en.md",
      "docs/deployments.md",
      "src/i18n.ts",
      "src/i18n-modo-oficial.ts",
      "src/campana/regla-de-hoy-textos.base.json",
      "scripts/check-verificacion.mjs",
      "scripts/verificar-archivo.mjs",
      ".github/workflows/ci.yml",
    ]) {
      expect(REVISADOS, ruta).toContain(ruta);
    }
    expect(REVISADOS.some((r) => /^workers\/[^/]+\/src\/.+\.ts$/.test(r))).toBe(true);
    expect(REVISADOS.some((r) => esPrueba(r))).toBe(false);
    expect(REVISADOS).not.toContain("docs/epics.md");
    expect(REVISADOS.length).toBeGreaterThan(1000);
  });

  it("reconoce las formas en que se escribe ese día, también partido en dos renglones o con marcas en el medio", () => {
    const formas = [
      "16 de diciembre",
      "16 de dic",
      "16 de dic.",
      "16-dic",
      "16 dic",
      "16 diciembre",
      "16º de diciembre",
      "16 al 18 de diciembre",
      "16-17 de diciembre",
      "diciembre 16",
      "dic. 16",
      "December 16",
      "Dec 16",
      "Dec. 16",
      "December 16th",
      "16 December",
      "16 Dec",
      "16th of December",
      "2026-12-16",
      "2026-12-16T17:00:00Z",
      "16/12/2026",
      "16/12/26",
      "12/16/2026",
      "12/16/26",
      "16 de\n  diciembre",
      "December\n16",
      "16th\nof\nDecember",
      "16&nbsp;de&nbsp;diciembre",
      "16 de <strong>diciembre</strong>",
      "<b>16</b> de diciembre",
    ];
    for (const f of formas) expect(nombraElDia(f), JSON.stringify(f)).toBe(true);
  });

  it("no confunde otros días ni palabras parecidas", () => {
    const otras = [
      "15 de diciembre",
      "17 de diciembre",
      "116 de diciembre",
      "16 de enero",
      "December 15",
      "Dec 160",
      "16 decimales",
      "16 diccionarios",
      "diciembre a las 16:00",
      "December 16:30",
      "2026-12-17",
      "2026-12-160",
      "16/11/2026",
      "v16.12.26",
    ];
    for (const o of otras) expect(nombraElDia(o), JSON.stringify(o)).toBe(false);
  });

  it("cuenta ese día solo cuando se habla del reinicio o de la red de prueba", () => {
    const hablan = [
      "Stellar borra esa red el 16 de diciembre de 2026.",
      "El modo Prueba se borrará entero el 16 de diciembre.",
      "Testnet resets on December 16, 2026.",
      "That network gets wiped on Dec 16.",
      "El próximo reinicio es el 2026-12-16 a las 17:00 UTC.",
      `<p>La red de prueba</p>${" ".repeat(200)}<p>se va el <strong>16</strong> de diciembre</p>`,
    ];
    for (const t of hablan) expect(menciones(t), JSON.stringify(t)).toHaveLength(1);
    const noHablan = [
      "El evento es el 16 de diciembre de 2026 en La Paz.",
      'export const FECHA_DEL_ANUNCIO = "2026-12-16";',
      "El borrador se entrega el 16 de diciembre.",
      `Stellar borra esa red cada tanto.${" ".repeat(400)}El evento es el 16 de diciembre.`,
    ];
    for (const t of noHablan) expect(menciones(t), JSON.stringify(t)).toEqual([]);
  });

  it("ningún archivo revisado dice que la red de prueba se borra ese día", () => {
    // Un archivo versionado que se borró sin anotarlo todavía figura en la lista: no hay nada que leerle.
    const conFecha = REVISADOS.filter((ruta) => existsSync(join(RAIZ, ruta)) && menciones(leer(ruta)).length > 0);
    expect(conFecha, `Dicen que la red de prueba se borra el 16 de diciembre: ${conFecha.join(", ")}`).toEqual([]);
  });
});
