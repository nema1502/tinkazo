import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * La guardia cubre la herramienta de quien organiza y la página del celular de quien se anota (`src/participar.ts`,
 * `src/campana/` y lo que comparten las dos). Lee como texto los archivos de esos caminos, sin sus comentarios ni
 * sus cadenas, y falla si vuelve a aparecer `Object.hasOwn`, `.at(`, `replaceAll(` o `AbortSignal.timeout`.
 *
 * Límite aceptado: `.at(` también marca un método propio que se llame `at` (por ejemplo `crown.at(t)` en `src/games/`).
 * Si un archivo vigilado llega a tener uno, se renombra el método: no se agrega una excepción.
 *
 * El recorrido mira carpetas enteras y, además, todo lo que `src/participar.ts` importa, también con `import()` y también
 * de `workers/`: un archivo nuevo queda cubierto solo. En lo que importa la página del celular tampoco puede haber una
 * expresión regular que mire hacia atrás, `(?<=` o `(?<!`: antes de Safari 16.4 es un error de sintaxis, y el trozo entero no carga.
 * La herramienta todavía tiene algunas, y por eso pide 16.4.
 *
 * Lo que no mira: los juegos y sus sonidos, la llave del aparato (`src/llave/`), los archivos sueltos de `src/` y de
 * `workers/` que solo usa la herramienta y las librerías de `node_modules`. Desde qué navegador anda cada página, con las
 * librerías contadas, está en `docs/architecture.md`.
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

/** Solo en lo que importa la página del celular. Se busca con las expresiones regulares y las cadenas (`new RegExp("...")`) intactas. */
const MIRA_HACIA_ATRAS: Prohibido = { buscar: /\(\?<[=!]/, usar: "una función en el reemplazo, o un recorrido a mano," };

/** Archivos sueltos de la herramienta que se miran además de las carpetas. */
const SUELTOS: readonly string[] = ["logo-guardado.ts", "pedido-con-plazo.ts", "../workers/cuenta/src/pagos.ts"];

/** Un import sin `import()` y sin `type`, y un `import("./algo")` que no es un tipo: los mismos de `campana/partes-del-celular.test.ts`. */
const ESTATICO = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gmu;
const DINAMICO = /(?<!typeof\s+)\bimport\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/gu;

/** Todo lo que la página del celular puede llegar a bajar de nuestro código: `participar.ts` y lo que importa, de un import en otro. */
function delCelular(): string[] {
  const vistos = new Set([join(SRC, "participar.ts")]);
  // Un `Set` se sigue recorriendo con lo que se le suma en el camino.
  for (const archivo of vistos) {
    const texto = readFileSync(archivo, "utf8");
    for (const m of [...texto.matchAll(ESTATICO), ...texto.matchAll(DINAMICO)]) {
      const base = resolve(dirname(archivo), m[1] ?? "");
      const ruta = [base, `${base}.ts`, join(base, "index.ts")].find((r) => existsSync(r) && statSync(r).isFile());
      if (ruta?.endsWith(".ts")) vistos.add(ruta);
    }
  }
  return [...vistos];
}

/** Un import de un paquete, sin `import()` y sin `type`. */
const PAQUETE = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["']([^."'][^"']*)["']/gmu;

/** Lo que baja junto con `entrada`, sin `import()`: nuestros archivos, y cada paquete con el archivo que lo pide. */
function alAbrir(entrada: string): { archivos: string[]; paquetes: Map<string, string> } {
  const vistos = new Set([join(SRC, entrada)]);
  const paquetes = new Map<string, string>();
  for (const archivo of vistos) {
    const texto = readFileSync(archivo, "utf8");
    for (const m of texto.matchAll(PAQUETE)) paquetes.set(m[1] ?? "", relative(SRC, archivo));
    for (const m of texto.matchAll(ESTATICO)) {
      const base = resolve(dirname(archivo), m[1] ?? "");
      const ruta = [base, `${base}.ts`, join(base, "index.ts")].find((r) => existsSync(r) && statSync(r).isFile());
      if (ruta?.endsWith(".ts")) vistos.add(ruta);
    }
  }
  return { archivos: [...vistos], paquetes };
}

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
 * regulares se siguen quitando. Con `soloSinComentarios` se quitan los comentarios y nada más.
 */
function soloCodigo(texto: string, conservarCadenas = false, soloSinComentarios = false): string {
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
    const clave = soloSinComentarios || esClave();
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
    const sale = (c: string): string => (soloSinComentarios ? c : " ");
    escribir(sale("/"));
    i++;
    let clase = false;
    while (i < n) {
      const c = texto[i] as string;
      if (c === "\n") return;
      escribir(sale(c));
      i++;
      if (c === "\\") {
        if (i < n && texto[i] !== "\n") {
          escribir(sale(texto[i] as string));
          i++;
        }
      } else if (c === "[") clase = true;
      else if (c === "]") clase = false;
      else if (c === "/" && !clase) break;
    }
    while (i < n && /[a-z]/i.test(texto[i] as string)) {
      escribir(sale(texto[i] as string));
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
        const clave = soloSinComentarios || (esClave() && plantillaSinInterpolar(i));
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

/** Los usos prohibidos de un texto, cada uno como `renglón: usa X en lugar de Y`. Con `celular`, también lo que ese camino no admite. */
function usosProhibidos(texto: string, celular = false): string[] {
  const sinCadenas = soloCodigo(texto).split("\n");
  const conCadenas = soloCodigo(texto, true).split("\n");
  const usos: string[] = [];
  for (const { buscar, usar, conCadenas: leeCadenas } of PROHIBIDOS) {
    (leeCadenas ? conCadenas : sinCadenas).forEach((linea, i) => {
      if (buscar.test(linea)) usos.push(`${i + 1}: usa ${usar} en lugar de ${buscar.source}`);
    });
  }
  if (celular) {
    soloCodigo(texto, true, true).split("\n").forEach((linea, i) => {
      if (MIRA_HACIA_ATRAS.buscar.test(linea)) usos.push(`${i + 1}: usa ${MIRA_HACIA_ATRAS.usar} en lugar de ${MIRA_HACIA_ATRAS.buscar.source}`);
    });
  }
  return usos;
}

/** Los archivos que mira la guardia, con rutas relativas a `src/`. */
function archivosVigilados(): string[] {
  return [...new Set([
    ...archivosTs(join(SRC, "ui")),
    ...archivosTs(join(SRC, "foto")),
    ...archivosTs(join(SRC, "stellar")),
    ...archivosTs(join(SRC, "sala")),
    ...archivosTs(join(SRC, "equipos")),
    ...archivosTs(join(SRC, "campana")),
    ...archivosTs(join(SRC, "errores")),
    ...SUELTOS.map((nombre) => join(SRC, nombre)),
    ...delCelular(),
  ])].sort();
}

describe("los métodos que los Safari viejos no traen", () => {
  it("no aparecen en las carpetas vigiladas ni en la página del celular de quien se anota", () => {
    const encontrados: string[] = [];
    const celular = new Set(delCelular());
    for (const ruta of archivosVigilados()) {
      const relativa = relative(SRC, ruta).split(sep).join("/");
      encontrados.push(...usosProhibidos(readFileSync(ruta, "utf8"), celular.has(ruta)).map((uso) => `${relativa}:${uso}`));
    }
    expect(encontrados, encontrados.join("\n")).toEqual([]);
  });

  it("lo que se mira del celular llega a lo que la página baja después y a lo que viene de workers", () => {
    const rutas = delCelular().map((ruta) => relative(SRC, ruta).split(sep).join("/"));
    for (const ruta of ["participar.ts", "invisibles.ts", "paginas-cobro.ts", "stellar/wallet-pollar.ts", "../workers/enlaces/src/conteo.ts"]) {
      expect(rutas).toContain(ruta);
    }
  });

  it("en el celular marca las expresiones regulares que miran hacia atrás, y no las que solo ponen nombre a un grupo", () => {
    const usos = (muestra: string): number => usosProhibidos(muestra, true).length;
    expect(usos("const a = /(?<!x)y/g;")).toBe(1);
    expect(usos('const a = s.split(/(?<=[-"/])|(?=@)/);')).toBe(1);
    expect(usos('const a = new RegExp("(?<!x)y");')).toBe(1);
    expect(usos("const a = new RegExp(`(?<=${x})y`);")).toBe(1);
    expect(usos("const a = /(?<nombre>x)(?!y)(?=z)(?:w)/;")).toBe(0);
    expect(usos("// Antes era /(?<!x)y/\nconst a = 1; /* (?<=x) */")).toBe(0);
    // Fuera del celular no se mira: la herramienta pide Safari 16.4.
    expect(usosProhibidos("const a = /(?<!x)y/g;")).toEqual([]);
  });

  it("lo que abre un enlace con nombre y lo que baja el celular que sigue la noche tampoco miran hacia atrás: en un iPhone viejo no cargarían", () => {
    for (const entrada of ["n.ts", "vivo.ts", "noche.ts", "juntos/mundo/noche.ts"]) {
      const { archivos } = alAbrir(entrada);
      const encontrados = archivos.flatMap((ruta) =>
        soloCodigo(readFileSync(ruta, "utf8"), true, true).split("\n").flatMap((linea, i) => (MIRA_HACIA_ATRAS.buscar.test(linea) ? [`${relative(SRC, ruta).split(sep).join("/")}:${i + 1}`] : [])),
      );
      expect(archivos.length, entrada).toBeGreaterThan(3);
      expect(encontrados, `${entrada}: usa ${MIRA_HACIA_ATRAS.usar}`).toEqual([]);
    }
  });

  it("lo que se baja al abrir la herramienta y la página del celular no llega al SDK de Stellar, ni de un import en otro: son casi 700 KB", () => {
    for (const entrada of ["main.ts", "participar.ts", "stellar/wallet-lite.ts"]) {
      const { archivos, paquetes } = alAbrir(entrada);
      expect([...paquetes].filter(([p]) => p.startsWith("@stellar/stellar-")), entrada).toEqual([]);
      // Que el recorrido vea de verdad: la herramienta llega a wallet-lite, y wallet-lite al paquete de la billetera.
      if (entrada !== "participar.ts") {
        expect(archivos.map((ruta) => relative(SRC, ruta).split(sep).join("/")), entrada).toContain("stellar/wallet-lite.ts");
        expect([...paquetes.keys()], entrada).toContain("@stellar/freighter-api");
      }
    }
    // Y que lo encontraría: la carga de una cuenta que ya existe sí lo trae, y por eso se baja a pedido.
    expect([...alAbrir("stellar/recarga-de-prueba.ts").paquetes.keys()]).toContain("@stellar/stellar-sdk");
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
 * note: si cambia el `target` del armado, el texto se vuelve a medir.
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

  it("nombra los archivos que miran hacia atrás, todos y ninguno más, en la fila de la herramienta y en la nota", () => {
    const miran = archivosTs(SRC)
      .filter((ruta) => MIRA_HACIA_ATRAS.buscar.test(soloCodigo(readFileSync(ruta, "utf8"), true, true)))
      .map((ruta) => `src/${relative(SRC, ruta).split(sep).join("/")}`).sort();
    const lineas = seccion().split("\n");
    const nombra = (texto: string | undefined): string[] => [...(texto ?? "").matchAll(/`(src\/[\w/-]+\.ts)`/g)].map((m) => m[1] ?? "").sort();
    // La fila nombra después la prueba que vigila los métodos, que es otra cosa.
    expect(nombra(lineas.find((l) => l.startsWith("| Herramienta"))?.split("al pagar un premio")[0])).toEqual(miran);
    expect(nombra(lineas.find((l) => l.startsWith("- **Por qué la herramienta pide"))?.split("La página del celular")[0])).toEqual(miran);
    // Y es cierto cuál baja al abrirla y cuál después.
    const alAbrirla = new Set(alAbrir("main.ts").archivos.map((ruta) => `src/${relative(SRC, ruta).split(sep).join("/")}`));
    expect(miran.filter((ruta) => alAbrirla.has(ruta))).toEqual(["src/ui/premio-publico.ts"]);
  });

  it("la tabla da una versión de Safari, de Chrome y de Firefox en cada fila", () => {
    const filas = seccion().split("\n").filter((linea) => /^\| (Celular|El mismo|Herramienta|La misma|Quien mira|Lectura)/.test(linea));
    expect(filas.length).toBeGreaterThanOrEqual(5);
    expect(filas.some((fila) => fila.startsWith("| Quien mira") && fila.includes("vivo.html"))).toBe(true);
    expect(filas.some((fila) => fila.startsWith("| Lectura") && fila.includes("juegos.html"))).toBe(true);
    for (const fila of filas) {
      const celdas = fila.split("|").map((c) => c.trim());
      expect(celdas[2], fila).toMatch(/^\d+(\.\d+)?$/);
      expect(celdas[3], fila).toMatch(/^\d+$/);
      expect(celdas[4], fila).toMatch(/^\d+$/);
    }
  });
});
