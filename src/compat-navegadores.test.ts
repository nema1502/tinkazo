import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * La guardia contra los métodos que los Safari viejos no traen en la herramienta de quien organiza (la portada, el
 * panel, la espera, el sello, el pago y la sala). Lee como texto los archivos de esos caminos, sin sus comentarios ni
 * sus cadenas, y falla si vuelve a aparecer `Object.hasOwn`, `.at(`, `replaceAll(` o `AbortSignal.timeout`.
 *
 * Límite aceptado: `.at(` también marca un método propio que se llame `at` (por ejemplo `crown.at(t)` en `src/games/`).
 * Si un archivo vigilado llega a tener uno, se renombra el método: no se agrega una excepción.
 *
 * El recorrido mira carpetas enteras, no un archivo por archivo: un archivo nuevo queda cubierto solo. La página del
 * celular de quien se anota queda afuera (`participar.html`): sus archivos se arreglan en otros pedidos y van como
 * excepciones con su razón escrita. Los archivos de `src/sala/` se vigilan todos: los dos que entran en esa página no usan
 * ninguno de los métodos.
 */

const SRC = fileURLToPath(new URL(".", import.meta.url));

/** Qué no puede aparecer, dónde se busca y qué usar en su lugar. */
interface Prohibido {
  readonly buscar: RegExp;
  readonly usar: string;
  /** Se busca en el código con las cadenas intactas (para `Object["hasOwn"]`, que con la cadena tapada no se ve). */
  readonly conCadenas?: boolean;
}

const PROHIBIDOS: readonly Prohibido[] = [
  { buscar: /\bObject\.hasOwn\b(?!Property)/, usar: "Object.prototype.hasOwnProperty.call(o, k)" },
  // `hasOwn` suelto, como en `const { hasOwn } = Object`. Lo de `Object.hasOwn` ya lo marca la línea de arriba.
  { buscar: /(?<!\bObject\.)\bhasOwn\b/, usar: "Object.prototype.hasOwnProperty.call(o, k)" },
  { buscar: /\bObject\s*\[\s*["'`]hasOwn["'`]\s*\]/, usar: "Object.prototype.hasOwnProperty.call(o, k)", conCadenas: true },
  { buscar: /\bAbortSignal\.timeout\b/, usar: "senalConPlazo(ms)" },
  { buscar: /\}\s*=\s*AbortSignal\b/, usar: "senalConPlazo(ms)" },
  { buscar: /\bAbortSignal\s*\[\s*["'`]timeout["'`]\s*\]/, usar: "senalConPlazo(ms)", conCadenas: true },
  { buscar: /\breplaceAll\s*\(/, usar: "texto.split(buscado).join(nuevo)" },
  { buscar: /\[\s*["'`]replaceAll["'`]\s*\]/, usar: "texto.split(buscado).join(nuevo)", conCadenas: true },
  { buscar: /\.at\s*(<[^>]*>)?\s*\(/, usar: "arr[arr.length - 1]" },
];

/**
 * Los siete archivos de `src/stellar/` que entran en la página del celular de quien se anota: se arreglan en sus propios
 * pedidos (el de la activación de la cuenta) y no pueden recibir el módulo nuevo sin subir el peso de esa página.
 */
const EXCEPCIONES_STELLAR: ReadonlySet<string> = new Set([
  "stellar/alta-api.ts",
  "stellar/alta-oferta.ts",
  "stellar/cofirma-regla.ts",
  "stellar/pago-portero.ts",
  "stellar/patrocinador.ts",
  "stellar/wallet-lite.ts",
  "stellar/wallet-pollar.ts",
]);

/** Archivos sueltos que se miran además de las carpetas. */
const SUELTOS: readonly string[] = ["logo-guardado.ts", "pedido-con-plazo.ts"];

/** Todas las `.ts` que no son prueba debajo de `dir`, con rutas relativas a `src/` y separadores normales. */
function archivosTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) return archivosTs(ruta);
    return entrada.name.endsWith(".ts") && !entrada.name.endsWith(".test.ts") ? [ruta] : [];
  });
}

/**
 * El código sin sus comentarios ni sus cadenas, recorrido de a un carácter. Lo que se quita se reemplaza por espacios,
 * para que los renglones no se corran y se pueda decir el número de renglón exacto. Lo de `${}` dentro de una plantilla
 * se recorre como código, para no dejar pasar un uso escondido ahí.
 *
 * Una `/` abre una expresión regular (y se quita entera, hasta la `/` sin escape, saltando las clases `[...]`) cuando
 * viene después de `(`, `,`, `=`, `:`, `[`, `!`, `&`, `|`, `?`, `{`, `}`, `;`, `=>`, `return` o del inicio. En cualquier
 * otro lugar es una división. Sin esto, una comilla dentro de una expresión regular (`/"/g`) abría una cadena que no cerraba
 * y la guardia quedaba ciega hasta la próxima comilla.
 *
 * Con `conservarCadenas` se dejan como están solo los literales que se usan como clave, los de `x["clave"]` y
 * ``x[`clave`]`` (una plantilla sin interpolación también), y el resto de las cadenas se quita igual: sirve para ver
 * `Object["hasOwn"]` sin marcar una cadena que solo trae ese texto de ejemplo. Los comentarios y las expresiones
 * regulares se siguen quitando.
 */
function soloCodigo(texto: string, conservarCadenas = false): string {
  const n = texto.length;
  let i = 0;
  const salida: string[] = [];
  const escribir = (s: string): void => void salida.push(s);
  const vacio = (c: string): string => (c === "\n" ? "\n" : " ");
  /** Lo último que se vio en el código (sin espacios ni comentarios) y la palabra que termina ahí. */
  let ultimo = "";
  let palabra = "";
  /** Penúltimo carácter de código, para reconocer la flecha `=>`. */
  let antes = "";
  /** El último `[` visto abre un acceso (`x[`, `f()[`, `a[0][`) y no una lista (`= [`, `return [`). */
  let corcheteDeAcceso = false;
  /** Acaba de cerrarse un valor (cadena, plantilla o expresión regular): lo que sigue es una división. */
  const valor = (): void => {
    antes = ultimo;
    ultimo = "v";
    palabra = "";
  };
  /** Escribe un carácter de código y lo anota como lo último visto. */
  const codigo = (c: string): void => {
    escribir(c);
    if (/\s/.test(c)) return;
    if (c === "[") corcheteDeAcceso = /[\w$)\]]/.test(ultimo) && palabra !== "return";
    antes = ultimo;
    ultimo = c;
    palabra = /[\w$]/.test(c) ? palabra + c : "";
  };
  const abreRegex = (): boolean =>
    palabra === "return" || ultimo === "" || "(,=:[!&|?{};".includes(ultimo) || (ultimo === ">" && antes === "=");
  /** Lo que sigue es el literal de una clave, como en `x["clave"]`: solo ahí se conserva el contenido. */
  const esClave = (): boolean => conservarCadenas && ultimo === "[" && corcheteDeAcceso;

  /** Una cadena de comillas simples o dobles: se quita entera, conservando los saltos de línea. */
  function cadena(comilla: string): void {
    const clave = esClave();
    const sale = (c: string): string => (clave ? c : vacio(c));
    escribir(clave ? comilla : " ");
    i++;
    while (i < n) {
      const c = texto[i] as string;
      if (c === "\\") {
        escribir(sale(c));
        i++;
        if (i < n) {
          escribir(sale(texto[i] as string));
          i++;
        }
      } else if (c === comilla) {
        escribir(clave ? comilla : " ");
        i++;
        break;
      } else {
        escribir(sale(c));
        i++;
      }
    }
    valor();
  }

  /** Una expresión regular que empieza en la `/` de `i`: se quita entera, con sus banderas. */
  function regex(): void {
    escribir(" ");
    i++;
    let clase = false;
    while (i < n) {
      const c = texto[i] as string;
      if (c === "\n") return;
      escribir(" ");
      i++;
      if (c === "\\") {
        if (i < n && texto[i] !== "\n") {
          escribir(" ");
          i++;
        }
      } else if (c === "[") clase = true;
      else if (c === "]") clase = false;
      else if (c === "/" && !clase) break;
    }
    while (i < n && /[a-z]/i.test(texto[i] as string)) {
      escribir(" ");
      i++;
    }
    valor();
  }

  /** La plantilla que abre en `desde` se cierra sin que haya un `${` adentro. */
  function plantillaSinInterpolar(desde: number): boolean {
    for (let j = desde + 1; j < n; j++) {
      const c = texto[j] as string;
      if (c === "\\") j++;
      else if (c === "`") return true;
      else if (c === "$" && texto[j + 1] === "{") return false;
    }
    return false;
  }

  /** El código desde `i`. Con `hastaLlave` se detiene en la llave que cierra el `${}` que lo abrió. */
  function recorrer(hastaLlave: boolean): void {
    let abiertas = 0;
    while (i < n) {
      const c = texto[i] as string;
      const d = texto[i + 1];
      if (c === "/" && d === "/") {
        escribir("  ");
        i += 2;
        while (i < n && texto[i] !== "\n") {
          escribir(" ");
          i++;
        }
      } else if (c === "/" && d === "*") {
        escribir("  ");
        i += 2;
        while (i < n && !(texto[i] === "*" && texto[i + 1] === "/")) {
          escribir(vacio(texto[i] as string));
          i++;
        }
        if (i < n) {
          i += 2;
          escribir("  ");
        }
      } else if (c === "/" && abreRegex()) {
        regex();
      } else if (c === '"' || c === "'") {
        cadena(c);
      } else if (c === "`") {
        // La plantilla de una clave sin ninguna interpolación se conserva entera; con una, la clave no se puede leer.
        const clave = esClave() && plantillaSinInterpolar(i);
        const sale = (x: string): string => (clave ? x : vacio(x));
        escribir(clave ? c : " ");
        i++;
        while (i < n) {
          const p = texto[i] as string;
          if (p === "\\") {
            escribir(sale(p));
            i++;
            if (i < n) {
              escribir(sale(texto[i] as string));
              i++;
            }
          } else if (p === "`") {
            escribir(clave ? p : " ");
            i++;
            valor();
            break;
          } else if (p === "$" && texto[i + 1] === "{") {
            escribir("  ");
            i += 2;
            ultimo = "(";
            palabra = "";
            recorrer(true);
            if (texto[i] === "}") {
              escribir(" ");
              i++;
            }
          } else {
            escribir(sale(p));
            i++;
          }
        }
      } else if (c === "\\") {
        // Una barra escapada (dentro de una expresión regular): el carácter que sigue no abre ni cierra nada.
        escribir(c);
        i++;
        if (i < n) {
          escribir(texto[i] as string);
          i++;
        }
      } else if (hastaLlave && c === "}" && abiertas === 0) {
        return;
      } else {
        if (c === "{") abiertas++;
        else if (c === "}") abiertas--;
        codigo(c);
        i++;
      }
    }
  }

  recorrer(false);
  return salida.join("");
}

/** Los usos prohibidos de un texto, cada uno como `renglón: usa X en lugar de Y`. */
function usosProhibidos(texto: string): string[] {
  const sinCadenas = soloCodigo(texto).split("\n");
  const conCadenas = soloCodigo(texto, true).split("\n");
  const usos: string[] = [];
  for (const { buscar, usar, conCadenas: leeCadenas } of PROHIBIDOS) {
    (leeCadenas ? conCadenas : sinCadenas).forEach((linea, i) => {
      if (buscar.test(linea)) usos.push(`${i + 1}: usa ${usar} en lugar de ${buscar.source}`);
    });
  }
  return usos;
}

/** Los archivos que mira la guardia, con rutas relativas a `src/`. */
function archivosVigilados(): string[] {
  const relativa = (ruta: string): string => relative(SRC, ruta).split(sep).join("/");
  return [
    ...archivosTs(join(SRC, "ui")),
    ...archivosTs(join(SRC, "stellar")).filter((ruta) => !EXCEPCIONES_STELLAR.has(relativa(ruta))),
    ...archivosTs(join(SRC, "sala")),
    ...archivosTs(join(SRC, "equipos")),
    ...SUELTOS.map((nombre) => join(SRC, nombre)),
  ].sort();
}

describe("los métodos que los Safari viejos no traen, en la herramienta de quien organiza", () => {
  it("no aparecen en los archivos de la portada, el panel, la espera, el sello, el pago ni la sala", () => {
    const encontrados: string[] = [];
    for (const ruta of archivosVigilados()) {
      const relativa = relative(SRC, ruta).split(sep).join("/");
      encontrados.push(...usosProhibidos(readFileSync(ruta, "utf8")).map((uso) => `${relativa}:${uso}`));
    }
    expect(encontrados, encontrados.join("\n")).toEqual([]);
  });

  it("wallet-lite no importa el SDK de Stellar: la entrada de la herramienta no baja sus casi 700 KB", () => {
    const texto = readFileSync(join(SRC, "stellar/wallet-lite.ts"), "utf8");
    expect(texto).not.toContain("@stellar/stellar-sdk");
  });

  it("las excepciones de src/stellar/ solo nombran archivos que existen", () => {
    for (const excepcion of EXCEPCIONES_STELLAR) {
      expect(existsSync(join(SRC, excepcion)), `la excepción ${excepcion} ya no existe`).toBe(true);
    }
  });

  it("la guardia ignora los comentarios y las cadenas al buscar", () => {
    const muestra = [
      'const a = x.replaceAll("a", "b"); // comentario con AbortSignal.timeout',
      "/* Object.hasOwn y .at( en un comentario de bloque */",
      'const texto = "replaceAll( y .at( no son usos";',
      "const g = arr.at(-1);",
    ].join("\n");
    const lineas = soloCodigo(muestra).split("\n");
    expect(lineas[0]).not.toContain("AbortSignal.timeout");
    expect(lineas[1]).not.toContain("Object.hasOwn");
    expect(lineas[2]).not.toContain("replaceAll(");
    expect(lineas[3]).toContain(".at(");
  });

  it("la guardia no queda ciega después de una expresión regular que lleva una comilla", () => {
    const final = "const b = arr.at(-1);";
    const regexes = [
      'const a = s.replace(/"/g, "x");',
      "const a = s.replace(/'/g, `x`);",
      'const a = s.match(/[^"]+/);',
      'const a = s.match(/[/"]+/);',
      "const a = s.match(/\\//g);",
      'const a = [/"/, /\'/];',
      'const a = ok ? /"/ : /\'/;',
      'function f(s: string) {\n  return /"/.test(s);\n}',
    ];
    for (const regex of regexes) {
      expect(usosProhibidos(`${regex}\n${final}`), regex).toHaveLength(1);
    }
    expect(usosProhibidos('const a = s.replace(/"/g, "x"); x.replaceAll("a", "b");')).toHaveLength(1);
  });

  it("la guardia no queda ciega después de una expresión regular que viene justo tras una flecha", () => {
    const final = "const b = arr.at(-1);";
    const flechas = [
      'const f = (s: string) => /"/.test(s);',
      "const f = (s: string) => /'/.test(s);",
      'const f = async (s: string) => /"/.test(s);',
      'const f = (s: string): boolean =>\n  /"/.test(s);',
    ];
    for (const flecha of flechas) {
      expect(usosProhibidos(`${flecha}\n${final}`), flecha).toHaveLength(1);
    }
  });

  it("la guardia ve las claves escritas con plantillas sin interpolación, y no las que llevan una interpolación", () => {
    expect(usosProhibidos("Object[`hasOwn`](o, k);")).toHaveLength(1);
    expect(usosProhibidos('x[`replaceAll`]("a", "b");')).toHaveLength(1);
    expect(usosProhibidos("AbortSignal[`timeout`](5000);")).toHaveLength(1);
    expect(usosProhibidos("Object[ `hasOwn` ](o, k);")).toHaveLength(1);
    // Con una interpolación la clave se arma en tiempo de ejecución: no se puede leer.
    expect(usosProhibidos("Object[`has${'Own'}`](o, k);")).toEqual([]);
  });

  it("una cadena que solo trae un ejemplo no se toma por un uso, ni en comillas ni en plantillas", () => {
    expect(usosProhibidos('const s = \'Object["hasOwn"](o, k)\';')).toEqual([]);
    expect(usosProhibidos('const s = "x[\'replaceAll\'](a, b)";')).toEqual([]);
    expect(usosProhibidos("const s = `Object[\"hasOwn\"](o, k)`;")).toEqual([]);
    expect(usosProhibidos("const s = `AbortSignal['timeout']`;")).toEqual([]);
    // Una lista de nombres tampoco es un acceso.
    expect(usosProhibidos('const nombres = ["hasOwn", "replaceAll"];')).toEqual([]);
    // Pero la clave de verdad, en cualquier forma de acceso, sigue marcándose.
    expect(usosProhibidos('const f = () => Object["hasOwn"](o, k);')).toHaveLength(1);
    expect(usosProhibidos('(o as any)["replaceAll"]("a", "b");')).toHaveLength(1);
    expect(usosProhibidos('lista[0]["replaceAll"]("a", "b");')).toHaveLength(1);
  });

  it("una división no se toma por una expresión regular", () => {
    const muestra = ["const m = (a + b) / 2 / 3;", 'const h = x["a"] / y.length;', "const g = arr.at(-1);"].join("\n");
    expect(usosProhibidos(muestra)).toEqual([expect.stringMatching(/^3: /)]);
  });

  it("la guardia ve los patrones con espacios, genéricos, corchetes y desestructuración", () => {
    const usos = (muestra: string): number => usosProhibidos(muestra).length;
    expect(usos("x.at (1)")).toBe(1);
    expect(usos("x.at<number>(1)")).toBe(1);
    expect(usos('Object["hasOwn"](o, k)')).toBe(1);
    expect(usos("const { hasOwn } = Object;")).toBe(1);
    expect(usos("const { timeout } = AbortSignal;")).toBe(1);
    expect(usos('x["replaceAll"]("a", "b")')).toBe(1);
    expect(usos("Object.hasOwn(o, k)")).toBe(1);
  });

  it("lo seguro no se marca: hasOwnProperty, nombres que solo contienen 'at' y un comentario con corchetes", () => {
    expect(usosProhibidos("Object.prototype.hasOwnProperty.call(o, k);")).toEqual([]);
    expect(usosProhibidos("o.hasOwnProperty(k); const dat = 1; format(x); x.attr(1); y.data(2);")).toEqual([]);
    expect(usosProhibidos('// Object["hasOwn"](o, k)')).toEqual([]);
  });
});

/**
 * `docs/architecture.md` dice desde qué navegadores anda cada página. Lo que dice no se puede quedar viejo sin que nadie lo
 * note: si cambia el `target` del armado, o si una de las excepciones de `src/stellar/` deja de usar un método que los Safari
 * viejos no traen (o suma uno), el texto se vuelve a medir.
 */
describe("docs/architecture.md: desde qué navegadores anda cada página", () => {
  const raiz = join(SRC, "..");
  const documento = (): string => readFileSync(join(raiz, "docs", "architecture.md"), "utf8").split("\r\n").join("\n");
  const seccion = (): string => {
    const texto = documento();
    const desde = texto.indexOf("### Navegadores que soportan cada página");
    expect(desde).toBeGreaterThanOrEqual(0);
    const hasta = texto.indexOf("\n### ", desde + 5);
    return texto.slice(desde, hasta === -1 ? undefined : hasta);
  };

  it("dice el target del armado tal como está en vite.config.ts", () => {
    const config = readFileSync(join(raiz, "vite.config.ts"), "utf8");
    const target = /build:\s*\{[^}]*?target:\s*"([^"]+)"/.exec(config)?.[1];
    expect(target, "el target de build en vite.config.ts").toBeDefined();
    expect(seccion()).toContain(`build.target: "${target}"`);
  });

  it("nombra cada archivo excepcionado de src/stellar/ que todavía usa un método que los Safari viejos no traen", () => {
    const sinNombrar = [...EXCEPCIONES_STELLAR].filter((ruta) => {
      const usos = usosProhibidos(readFileSync(join(SRC, ruta), "utf8")).filter((uso) => !uso.includes("replaceAll"));
      return usos.length > 0 && !seccion().includes(`src/${ruta}`);
    });
    expect(sinNombrar).toEqual([]);
  });

  it("la tabla da una versión de Safari, de Chrome y de Firefox en cada fila", () => {
    const filas = seccion().split("\n").filter((linea) => /^\| (Celular|El mismo|Herramienta|La misma)/.test(linea));
    expect(filas.length).toBeGreaterThanOrEqual(5);
    for (const fila of filas) {
      const celdas = fila.split("|").map((c) => c.trim());
      expect(celdas[2], fila).toMatch(/^\d+(\.\d+)?$/);
      expect(celdas[3], fila).toMatch(/^\d+$/);
      expect(celdas[4], fila).toMatch(/^\d+$/);
    }
  });
});
