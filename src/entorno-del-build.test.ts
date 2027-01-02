import { readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cobroPorUso } from "./stellar/cobro-oficial";
import { cuentaAlSorteo } from "./stellar/cuenta-al-sorteo";
import { entornoDeCuenta } from "./stellar/cuenta-config";
import { ingresoPlanB, ingresoPlanBPrendida } from "./stellar/ingreso-bandera";
import { pagosActivos } from "./stellar/pagos-bandera";
import { entornoDelBuild } from "./stellar/venta-piloto";

/** Solo estas variables llegan a las funciones que reciben el entorno armado por `entornoDelBuild`. */
const VARIABLES_DEL_BUILD = [
  "VITE_ALTA",
  "VITE_ALTA_LIBRE",
  "VITE_SORTEO_SERVIDOR",
  "VITE_PATROCINIO_URL_MAINNET",
  "VITE_ALTA_PAGO",
  "VITE_PAGO_CON_SALDO",
  "VITE_COMPRA_QR",
  "VITE_VENTA_ABIERTA",
  "VITE_GRATIS_MES",
  "VITE_GRATIS_MES_SORTEOS",
  "VITE_EVENTO_EMPRESA_PRECIO",
  "VITE_EVENTO_EMPRESA_PERSONAS",
  "VITE_EVENTO_EMPRESA_BS",
  "VITE_COMISION_CUENTA",
  "VITE_RETIRO_COSTO",
  "VITE_RETIRO_CUENTA",
  "VITE_PREMIO_COSTO",
  "VITE_RETIRO_COSTO_ANTES",
] as const;
/** Las de los precios nuevos viajan solo con su llave en `1`: sin ella, el armado no lleva ni su nombre. */
const DEL_PRECIO_NUEVO = {
  VITE_PRECIO_EMPRESA: ["VITE_PRECIO_EMPRESA", "VITE_COSTO_PREMIO", "VITE_PREMIO_MINIMO"],
  VITE_PLANES: ["VITE_PLANES", "VITE_PRECIOS", "VITE_PLAN_EMPRESA"],
} as const;

const SRC = fileURLToPath(new URL("./", import.meta.url));

/**
 * Pedir el entorno entero, que Vite resuelve escribiendo todas las variables del armado en el sitio: `import.meta.env` sin
 * nombrar una propiedad (guardado en una variable, pasado a una función, con `??`), o con una clave que no es un texto
 * escrito ahí mismo (`import.meta.env[variable]`). Se admiten `.NOMBRE`, `?.NOMBRE` y `["NOMBRE"]` con el texto literal.
 */
const ENTORNO_ENTERO = /import\s*\.\s*meta\s*\.\s*env(?![\w$])(?!\s*\??\.\s*[A-Za-z_$])(?!\s*\[\s*(["'])[\w$]+\1\s*\])/;
/**
 * Tomar `import.meta` por otro camino que no sea una de sus propiedades conocidas (`env`, `url`, `glob`, `hot`): la
 * desestructuración (`const { env } = import.meta`), `import.meta["env"]` o pasarlo entero. Lo de `env` lo mira la de arriba.
 */
const META_SUELTO = /import\s*\.\s*meta(?!\s*\.\s*(?:env|url|glob|hot|dirname|filename)(?![\w$]))/;

/** ¿Este código pide el entorno entero de alguna de las formas que Vite resuelve con todas las variables del armado? */
const pideElEntornoEntero = (codigo: string): boolean => ENTORNO_ENTERO.test(codigo) || META_SUELTO.test(codigo);

/** Las palabras después de las cuales una barra abre una expresión regular y no es una división. */
const ANTES_DE_UNA_REGULAR = new Set(["return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "else", "do", "yield", "await"]);

/**
 * ¿Una barra que viene después de este código abre una expresión regular? Sí si lo anterior es el principio, un operador
 * o un signo que pide un valor (como `(`, `,`, `=`, `:`, `!`, `?`, `{` o `}`) o una palabra como `return`. Después de un
 * nombre, un número, una cadena, `)` o `]` es una división. Es una regla, no un analizador: el límite que se conoce es
 * `if (a) /[/*]/.test(b)`, donde la barra viene después de un `)` y se lee como división.
 */
function regularPosible(anterior: string): boolean {
  const previo = anterior.trimEnd();
  const ultimo = previo.slice(-1);
  if (ultimo === "") return true;
  if (/[\w$]/.test(ultimo)) return ANTES_DE_UNA_REGULAR.has(/[\w$]+$/.exec(previo)?.[0] ?? "");
  return !`)]"'\``.includes(ultimo);
}

/**
 * El código sin sus comentarios, recorrido de a un carácter para no tocar lo que parece comentario dentro de una cadena
 * (`"a//b"`, una dirección) ni dentro de una expresión regular (`\/\/`, `[/*]`). Las cadenas y las plantillas, con lo que llevan
 * adentro en `${}`, quedan como están: un comentario que no se reconoce solo hace que se mire de más, nunca de menos.
 */
function sinComentarios(codigo: string): string {
  const n = codigo.length;
  let i = 0;

  /** Una cadena de comillas simples o dobles: termina en su cierre o en el fin de la línea. */
  function cadena(comilla: string): string {
    let j = i + 1;
    while (j < n && codigo[j] !== comilla && codigo[j] !== "\n") j += codigo[j] === "\\" ? 2 : 1;
    const texto = codigo.slice(i, j + 1);
    i = Math.min(j + 1, n);
    return texto;
  }

  /**
   * Una expresión regular que empieza en `i`: termina en la primera barra que no está escapada ni dentro de una clase
   * `[...]`, así que `/[/*]/` y `/[//]/` no abren un comentario. Si la línea se acaba antes de cerrar no era una regular:
   * se toma solo la barra y se sigue como código.
   */
  function regular(): string {
    let j = i + 1;
    let enClase = false;
    while (j < n && codigo[j] !== "\n") {
      const c = codigo[j];
      if (c === "\\") j++;
      else if (c === "[") enClase = true;
      else if (c === "]") enClase = false;
      else if (c === "/" && !enClase) {
        const texto = codigo.slice(i, j + 1);
        i = j + 1;
        return texto;
      }
      j++;
    }
    i++;
    return "/";
  }

  /** Una plantilla de comillas invertidas: el código de sus `${}` se recorre como el resto. */
  function plantilla(): string {
    let texto = "`";
    i++;
    while (i < n) {
      const c = codigo[i] ?? "";
      if (c === "\\") {
        texto += codigo.slice(i, i + 2);
        i += 2;
      } else if (c === "`") {
        i++;
        return `${texto}\``;
      } else if (c === "$" && codigo[i + 1] === "{") {
        i += 2;
        texto += `\${${recorrer(true)}}`;
        i++;
      } else {
        texto += c;
        i++;
      }
    }
    return texto;
  }

  /** El código desde `i`, sin comentarios. Con `dentroDeLlaves` se detiene en la llave que cierra el `${}` que lo abrió. */
  function recorrer(dentroDeLlaves: boolean): string {
    let texto = "";
    let abiertas = 0;
    while (i < n) {
      const c = codigo[i] ?? "";
      const d = codigo[i + 1];
      if (c === "\\") {
        texto += codigo.slice(i, i + 2);
        i += 2;
      } else if (c === "/" && d === "/") {
        while (i < n && codigo[i] !== "\n") i++;
      } else if (c === "/" && d === "*") {
        const fin = codigo.indexOf("*/", i + 2);
        i = fin < 0 ? n : fin + 2;
        texto += " ";
      } else if (c === "/" && regularPosible(texto)) {
        texto += regular();
      } else if (c === '"' || c === "'") {
        texto += cadena(c);
      } else if (c === "`") {
        texto += plantilla();
      } else if (dentroDeLlaves && c === "}" && abiertas === 0) {
        return texto;
      } else {
        if (c === "{") abiertas++;
        else if (c === "}") abiertas--;
        texto += c;
        i++;
      }
    }
    return texto;
  }

  return recorrer(false);
}

/** Los archivos del sitio que se publican (TypeScript y JavaScript), sin pruebas ni declaraciones, con rutas iguales en todos los sistemas. */
function archivosDelSitio(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .map((ruta) => ruta.split(sep).join("/"))
    .filter((ruta) => /\.(?:ts|tsx|mts|js|mjs)$/.test(ruta) && !ruta.includes(".test.") && !ruta.endsWith(".d.ts"));
}

afterEach(() => vi.unstubAllEnvs());

describe("el entorno compartido del build tiene una lista cerrada", () => {
  it("devuelve exactamente las 21 variables que usan sus consumidores", () => {
    const esperado: Record<string, string> = {};
    for (const nombre of VARIABLES_DEL_BUILD) {
      const valor = `valor-${nombre}`;
      vi.stubEnv(nombre, valor);
      esperado[nombre] = valor;
    }
    vi.stubEnv("VITE_VERCEL_GIT_COMMIT_MESSAGE", "mensaje de prueba");
    vi.stubEnv("VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME", "autor de prueba");
    vi.stubEnv("VITE_OTRA_COSA", "x");

    const actual = entornoDelBuild();
    expect(actual).toEqual(esperado);
    expect(Object.keys(actual).sort()).toEqual([...VARIABLES_DEL_BUILD].sort());
  });

  it.each(Object.entries(DEL_PRECIO_NUEVO))("con %s en 1 suma las suyas, y con cualquier otro valor ninguna", (llave, suyas) => {
    for (const nombre of suyas) vi.stubEnv(nombre, `valor-${nombre}`);
    for (const valor of ["", "0", " 1", "true"]) {
      vi.stubEnv(llave, valor);
      expect(Object.keys(entornoDelBuild()).sort(), valor).toEqual([...VARIABLES_DEL_BUILD].sort());
    }
    vi.stubEnv(llave, "1");
    const actual = entornoDelBuild();
    expect(Object.keys(actual).sort()).toEqual([...VARIABLES_DEL_BUILD, ...suyas].sort());
    for (const nombre of suyas) expect(actual[nombre]).toBe(nombre === llave ? "1" : `valor-${nombre}`);
  });
});

describe("cada bandera mínima lee su variable y deja ganar al entorno recibido", () => {
  it("pagosActivos lee VITE_PAGOS", () => {
    vi.stubEnv("VITE_PAGOS", "1");
    expect(pagosActivos()).toBe(true);
    expect(pagosActivos({ VITE_PAGOS: "0" })).toBe(false);
    vi.stubEnv("VITE_PAGOS", "");
    expect(pagosActivos()).toBe(false);
  });

  it("el ingreso del plan B lee VITE_INGRESO_PLAN_B", () => {
    vi.stubEnv("VITE_INGRESO_PLAN_B", "1");
    expect(ingresoPlanBPrendida()).toBe(true);
    expect(ingresoPlanBPrendida({ VITE_INGRESO_PLAN_B: "0" })).toBe(false);
    expect(ingresoPlanB(undefined, "testnet")).toBe(true);
    expect(ingresoPlanB(undefined, "mainnet")).toBe(false);
    vi.stubEnv("VITE_INGRESO_PLAN_B", "");
    expect(ingresoPlanBPrendida()).toBe(false);
  });

  it("cuentaAlSorteo lee VITE_CUENTA_AL_SORTEO solo en la red principal", () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    expect(cuentaAlSorteo("mainnet")).toBe(true);
    expect(cuentaAlSorteo("testnet")).toBe(false);
    expect(cuentaAlSorteo("mainnet", { VITE_CUENTA_AL_SORTEO: "0" })).toBe(false);
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "");
    expect(cuentaAlSorteo("mainnet")).toBe(false);
  });

  it("cobroPorUso lee VITE_ALTA y un entorno recibido no se mezcla con el build", () => {
    const principal = { red: "mainnet", billetera: { submitsItself: true } };
    vi.stubEnv("VITE_ALTA", "1");
    expect(cobroPorUso(principal)).toBe(true);
    vi.stubEnv("VITE_ALTA", "");
    expect(cobroPorUso(principal)).toBe(false);
    vi.stubEnv("VITE_ALTA", "1");
    expect(cobroPorUso({ ...principal, env: { VITE_ALTA: "" } })).toBe(false);
  });

  it("entornoDeCuenta lee VITE_MONEDAS y VITE_RAMPA", () => {
    vi.stubEnv("VITE_MONEDAS", "1");
    vi.stubEnv("VITE_RAMPA", "premios");
    expect(entornoDeCuenta().monedas).toBe("1");
    expect(entornoDeCuenta().rampa).toBe("premios");
    vi.stubEnv("VITE_MONEDAS", "");
    vi.stubEnv("VITE_RAMPA", "");
    expect(entornoDeCuenta().monedas).toBe("");
    expect(entornoDeCuenta().rampa).toBe("");
  });
});

describe("el código del sitio no pide el entorno completo", () => {
  it("ningún archivo publicable usa la expresión sin nombrar una propiedad", () => {
    const archivos = archivosDelSitio();
    expect(archivos.length).toBeGreaterThan(50);
    const lecturas = archivos.filter((ruta) => pideElEntornoEntero(sinComentarios(readFileSync(join(SRC, ruta), "utf8"))));
    expect(lecturas).toEqual([]);
  });

  it("reconoce los usos completos y admite las lecturas por nombre", () => {
    const completos = [
      "const e = import.meta.env;",
      "(import.meta.env ?? {})",
      "f(import.meta.env as X)",
      "const { VITE_A } = import.meta.env;",
      "import.meta.env[variable]",
      "import.meta.env[`VITE_${x}`]",
      "import.meta.env[nombres[0]]",
      'import.meta.env["VITE_A" + x]',
      "const { env } = import.meta;",
      "const m = import.meta;",
      'import.meta["env"]',
      "import.meta?.env",
      "import . meta . env",
      "Object.keys(import.meta.env)",
    ];
    for (const codigo of completos) expect(pideElEntornoEntero(codigo), codigo).toBe(true);
    const porNombre = [
      "import.meta.env.VITE_A",
      "import.meta.env?.MODE",
      "import.meta.env.DEV",
      'import.meta.env["VITE_A"]',
      "import.meta.env['VITE_A']",
      "import.meta.url",
      'import.meta.glob("./x/*.ts")',
      "import.meta.hot",
    ];
    for (const codigo of porNombre) expect(pideElEntornoEntero(codigo), codigo).toBe(false);
  });

  it("al saltear comentarios no borra pedazos de cadenas, direcciones ni expresiones regulares", () => {
    const comentarios = "// import.meta.env;\n/* import.meta.env ?? {} */\nconst a = 1;";
    expect(pideElEntornoEntero(sinComentarios(comentarios))).toBe(false);
    // Un texto con // adentro, una dirección y una regular con barras escapadas no empiezan un comentario.
    const trampas = [
      "const a = 'x//y', f(import.meta.env);",
      'const a = "x//y"; f(import.meta.env);',
      "const u = 'https://tinkazo.app'; f(import.meta.env);",
      "const re = /https?:\\/\\//; f(import.meta.env);",
      "const t = `a//b ${f(import.meta.env)}`;",
      "const t = `a ${'//'} ${f(`b`)} c`; f(import.meta.env);",
      // Una regular con `/*` o `//` adentro de una clase de caracteres, o con comillas, no abre un comentario ni una cadena.
      "const re = /[/*]/; f(import.meta.env);",
      "const re = /[//]/; f(import.meta.env);",
      "const re = /[/*]/g, otra = 1; f(import.meta.env);",
      "const ok = /[/*]/.test(s) ? f(import.meta.env) : 0;",
      "f(/[/*]/, import.meta.env);",
      "return /[/*]/.test(s) && f(import.meta.env);",
      "if (!/[/*]/.test(s)) f(import.meta.env);",
      "const re = /https?:\\/\\//; f(import.meta.env);",
      "const re = /^https?:[/][/]/i; f(import.meta.env);",
      "const re = /[\"'`]/; f(import.meta.env);",
      "const re = /a\\/*b/; f(import.meta.env);",
      "const t = `${/[/*]/.test(s)}`; f(import.meta.env);",
    ];
    for (const codigo of trampas) expect(pideElEntornoEntero(sinComentarios(codigo)), codigo).toBe(true);
    // Una división no es una regular: lo que sigue a una división se lee como código y un comentario se va.
    expect(sinComentarios("const m = a / b; // nota / aparte\nf(a / b / c);")).toBe("const m = a / b; \nf(a / b / c);");
    expect(sinComentarios("const m = (a + 1) / 2 /* import.meta.env */ / 3;")).toBe("const m = (a + 1) / 2   / 3;");
    expect(sinComentarios("const r = /a\\/b/g; // nota\nx();")).toBe("const r = /a\\/b/g; \nx();");
    // El límite que se conoce: tras un `)` la barra se lee como división, así que esta regular abre un comentario
    // y lo que sigue se pierde. En src no existe ninguna así: si se escribe, esta prueba avisa que hay que revisarlo.
    expect(sinComentarios("if (a) /[/*]/.test(b); f(import.meta.env);")).not.toContain("import.meta.env");
    // Y un comentario de verdad se va, sin llevarse el código que sigue en la línea de abajo.
    expect(sinComentarios("a(); // import.meta.env\nb();")).toBe("a(); \nb();");
    expect(sinComentarios("a(); /* import.meta.env */ b();")).toBe("a();   b();");
    expect(sinComentarios("const u = 'http://x'; // comentario 'con comilla")).toBe("const u = 'http://x'; ");
    expect(sinComentarios("f(`${x /* import.meta.env */}`);")).toBe("f(`${x  }`);");
  });
});

/**
 * La lectura directa de una variable del armado: `import.meta.env.VITE_X`, `import.meta.env?.VITE_X` o
 * `import.meta.env["VITE_X"]`. Es lo único que Vite reemplaza por el valor, y cada una nombra su variable ahí mismo.
 */
const LECTURA_DIRECTA =
  /import\s*\.\s*meta\s*\.\s*env\s*(?:(?:\?\.|\.)\s*VITE_[A-Z0-9_]+|(?:\?\.|\.)?\s*\[\s*(["'`])VITE_[A-Z0-9_]+\1\s*\])/g;

/**
 * Todos los nombres `VITE_` que aparecen en un código (ya sin comentarios) fuera de una lectura directa. No importa cómo
 * se lean: con punto, con `!`, con `?.[`, desestructurando con o sin tipo, en la firma de una función, o escritos en un
 * texto (un mensaje de error, una lista de nombres). Una variable que un archivo toma del objeto que le llega y no
 * está entre las que `entornoDelBuild()` devuelve se leería como no puesta en el sitio, y esta es la forma de verla.
 */
function nombresFueraDeLaLecturaDirecta(codigo: string): Set<string> {
  return new Set(codigo.replace(LECTURA_DIRECTA, " ").match(/VITE_[A-Z0-9_]+/g) ?? []);
}

type Lista = readonly string[];

/** Las 21 variables de `entornoDelBuild()` (`venta-piloto.ts`): la lista real, no una copia. */
const DEL_BUILD: Lista = Object.keys(entornoDelBuild());

/** Las 12 de `entornoDeCuenta()` (`cuenta-config.ts`), que lee cada una por su nombre en `import.meta.env`. */
const DE_CUENTA: Lista = [
  "VITE_MONEDAS",
  "VITE_RAMPA",
  "VITE_RAMPA_CUENTAS",
  "VITE_RAMPA_MINIMO",
  "VITE_RAMPA_DEMO",
  "VITE_RAMPA_REGISTRO",
  "VITE_RAMPA_PRACTICA",
  "VITE_PLAN_EQUIPO",
  "VITE_CUENTA_PLANES",
  "VITE_CUENTA_URL",
  "VITE_VOTO_POR_CONTENIDO",
  "VITE_PAGAR_CON_GOOGLE",
];

/**
 * Qué nombres `VITE_` puede traer cada archivo fuera de una lectura directa de `import.meta.env`, con el motivo. Un archivo
 * con nombres que no está acá falla, y también un nombre que su lista no tiene: así una variable que un consumidor de
 * `entornoDelBuild()` toma sin estar en la lista de `venta-piloto.ts` (y que en el sitio llegaría como no puesta, dejando
 * la función apagada sin error) se ve acá, sea cual sea la forma en que se lee. Un nombre que solo aparece dentro de un
 * texto (un mensaje, una lista) también va en la lista de su archivo.
 */
const NOMBRES_PERMITIDOS: Record<string, Lista> = {
  // Reciben el entorno de `entornoDelBuild()` o el de `vite.config.ts` (que trae las mismas variables): las 18, y los controles
  // del armado, que reciben el entorno de `vite.config.ts` entero, con la red y el regalo.
  "alta-textos-con-cobro.ts": [...DEL_BUILD, "VITE_STELLAR_NETWORK", "VITE_REGALO"],
  "stellar/alta-config.ts": DEL_BUILD,
  "stellar/venta-piloto.ts": [...DEL_BUILD, ...DEL_PRECIO_NUEVO.VITE_PRECIO_EMPRESA, ...DEL_PRECIO_NUEVO.VITE_PLANES],
  "stellar/comision-config.ts": DEL_BUILD,
  "stellar/retiro-config.ts": DEL_BUILD,
  "stellar/costos-config.ts": DEL_BUILD,
  "stellar/evento-config.ts": DEL_BUILD,
  // Solo los controles del armado, que reciben el entorno de `vite.config.ts`: las 18 y lo suyo.
  // `VITE_INGRESO_PLAN_B` está en su lista de banderas del armado, escrita como texto.
  "stellar/alta-build.ts": [...DEL_BUILD, "VITE_STELLAR_NETWORK", "VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "VITE_INGRESO_PLAN_B"],
  // `VITE_PAGOS` solo aparece en el texto de un error del armado (pagar con Google necesita los premios pagados).
  // Solo lo usa el armado (`vite.config.ts`), que le pasa su entorno.
  "paginas-con-cobro-build.ts": ["VITE_COMPRA_CON_DOLARES"],
  "stellar/premios-build.ts": [...DEL_BUILD, ...DE_CUENTA, "VITE_PAGOS", "VITE_COMPRA_CON_DOLARES"],
  // Los precios de los eventos: reciben el entorno de `vite.config.ts`, y sus mensajes nombran lo que falta.
  "stellar/empresa-config.ts": ["VITE_EVENTO_EMPRESA_PRECIO", "VITE_EVENTO_EMPRESA_PERSONAS", ...DEL_PRECIO_NUEVO.VITE_PRECIO_EMPRESA, ...DEL_PRECIO_NUEVO.VITE_PLANES, "VITE_SITIO_NUEVO", "VITE_GRATIS_MES", "VITE_PREMIO_COSTO"],
  // La página de precios nueva, que se escribe al armar: con el ingreso propio no ofrece comprar hasta que se pueda con esa cuenta, y
  // con las campañas cerradas no sale.
  "precios/en-el-build.ts": ["VITE_PRECIOS_LOCALES"],
  "sitio/precios-nueva-textos.ts": ["VITE_INGRESO_PROPIO", "VITE_CAMPANAS"],
  // Los archivos mínimos, que arman su propio lector por nombre: una variable cada uno.
  "stellar/pagos-bandera.ts": ["VITE_PAGOS"],
  "stellar/ingreso-bandera.ts": ["VITE_INGRESO_PLAN_B"],
  "stellar/cuenta-al-sorteo.ts": ["VITE_CUENTA_AL_SORTEO"],
  "stellar/cobro-oficial.ts": ["VITE_ALTA"],
  "campana/persona-bandera.ts": ["VITE_ANOTARSE_SIN_BILLETERA", "VITE_GOOGLE_CLIENT_ID", "VITE_GUARDAR_PERFIL"],
  "campana/con-google-bandera.ts": ["VITE_CAMPANAS_CON_GOOGLE", "VITE_ANOTARSE_SIN_BILLETERA"],
  // El párrafo de los Términos sobre la cuenta de quien gana, que se pone o se saca al armar con el entorno de `vite.config.ts`.
  "cuenta-en-terminos.ts": ["VITE_CUENTA_DEL_PREMIO"],
  // Y lo del permiso para todo el evento, igual.
  "permiso-en-terminos.ts": ["VITE_PERMISO"],
  // Escribe `%VITE_CAMPANAS%` en las páginas, y Vite lo cambia por su valor: con eso la hoja de estilos muestra la entrada de las empresas.
  "sitio/en-el-build.ts": ["VITE_CAMPANAS"],
  // El control del armado de la prueba de la llave, que lee el entorno de `vite.config.ts`.
  "prueba-llave/en-el-build.ts": ["VITE_PRUEBA_LLAVE"],
  "sitio/prendido.ts": ["VITE_SITIO_NUEVO", "VITE_MUNDO", "VITE_ANOTARSE_NUEVO"],
  // La llave de quien organiza: la bandera con su entorno inyectable, y el control del armado, que lee el entorno de
  // `vite.config.ts` y nombra las tres en sus mensajes. La carga del módulo lee el literal (`carga.ts`).
  "llave/bandera.ts": ["VITE_LLAVE"],
  "llave/en-el-build.ts": ["VITE_LLAVE", "VITE_LLAVE_RP_ID", "VITE_LLAVE_DESPLEGADOR", "VITE_PERMISO", "VITE_INGRESO_PROPIO"],
  // El ingreso propio: la bandera con su entorno inyectable (pide la llave), y el control del armado, que nombra las tres en sus
  // mensajes.
  "ingreso/bandera.ts": ["VITE_INGRESO_PROPIO", "VITE_LLAVE"],
  "ingreso/en-el-build.ts": ["VITE_INGRESO_PROPIO", "VITE_LLAVE", "VITE_GOOGLE_CLIENT_ID", "VITE_HUELLA_ENTRA", "VITE_SELLA_TINKAZO", "VITE_CORREO_PROPIO", "VITE_UNA_CUENTA", "VITE_PUERTAS", "VITE_SIN_PROVEEDOR"],
  // Lo lee la configuración de Vite, que recibe el entorno en un objeto: el sitio lee la bandera derecho, en `flags.ts`.
  "video/en-el-build.ts": ["VITE_VIDEO_DESCARGA"],
  "pedir-eventos-en-el-build.ts": ["VITE_PEDIR_EVENTOS", "VITE_WHATSAPP_EVENTOS"],
  // El control del armado de los packs de eventos, que lee el entorno de `vite.config.ts` y nombra lo que les falta.
  "packs/en-el-build.ts": ["VITE_PACKS_QR", "VITE_ALTA", "VITE_PATROCINIO_URL_MAINNET", "VITE_COMPRA_QR", "VITE_LLAVE", "VITE_INGRESO_PROPIO"],
  "campana/cara/en-el-build.ts": ["VITE_ANOTARSE_NUEVO"],
  // Lo importan solo las pruebas: pone el servicio de mentira. `VITE_IDENTIDAD` se lee siempre con su literal.
  "confirmado/ayuda-de-pruebas.ts": ["VITE_PATROCINIO_URL_MAINNET"],
};

describe("cada nombre de variable que un archivo trae fuera de una lectura directa está en la lista de ese archivo", () => {
  const leer = (ruta: string): string => sinComentarios(readFileSync(join(SRC, ruta), "utf8"));

  it("ningún archivo trae un nombre fuera de su lista, y ningún archivo nuevo con nombres falta en la tabla", () => {
    const problemas: string[] = [];
    for (const ruta of archivosDelSitio()) {
      const nombres = nombresFueraDeLaLecturaDirecta(leer(ruta));
      if (nombres.size === 0) continue;
      const lista = NOMBRES_PERMITIDOS[ruta];
      if (!lista) {
        problemas.push(`${ruta} trae ${[...nombres].join(", ")} y no está en NOMBRES_PERMITIDOS`);
        continue;
      }
      for (const nombre of nombres) {
        if (!lista.includes(nombre)) problemas.push(`${ruta}: ${nombre} no está en la lista de ese archivo`);
      }
    }
    expect(problemas).toEqual([]);
  });

  it("la tabla no nombra archivos que ya no están", () => {
    const archivos = archivosDelSitio();
    expect(Object.keys(NOMBRES_PERMITIDOS).filter((ruta) => !archivos.includes(ruta))).toEqual([]);
  });

  it("la lista de las 12 de la cuenta es la que lee cuenta-config.ts", () => {
    const leidas = [...leer("stellar/cuenta-config.ts").matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)].map((m) => m[1] ?? "");
    expect([...new Set(leidas)].sort()).toEqual([...DE_CUENTA].sort());
  });

  it("la lista de venta-piloto.ts trae las 21 de la lista de esta prueba", () => {
    expect([...DEL_BUILD].sort()).toEqual([...VARIABLES_DEL_BUILD].sort());
  });

  it("junta el nombre sin importar cómo se lea: con punto, con !, con corchetes, desestructurando, en una firma o en un texto", () => {
    const formas = [
      "e.VITE_NUEVA",
      "e?.VITE_NUEVA",
      "e!.VITE_NUEVA",
      "e ! . VITE_NUEVA",
      'env["VITE_NUEVA"]',
      "env['VITE_NUEVA']",
      'env?.["VITE_NUEVA"]',
      "env[`VITE_NUEVA`]",
      "const { VITE_NUEVA } = e;",
      "const { VITE_NUEVA }: Record<string, string> = e;",
      "const { VITE_NUEVA: otra = 'x' } = (e);",
      "const { VITE_NUEVA } = (e as Record<string, string>);",
      "function f({ VITE_NUEVA }: Entorno) {}",
      "const f = ({ VITE_NUEVA }) => VITE_NUEVA;",
      "(e as Record<string, string>).VITE_NUEVA",
      "lista[0].VITE_NUEVA",
      "return ['VITE_NUEVA'];",
      "throw new Error('Falta la variable. VITE_NUEVA debe ser 1');",
      "const nombres = ['VITE_UNA', 'VITE_NUEVA'];",
      "const t = `falta ${x} VITE_NUEVA`;",
    ];
    for (const codigo of formas) expect([...nombresFueraDeLaLecturaDirecta(codigo)], codigo).toContain("VITE_NUEVA");
    expect([...nombresFueraDeLaLecturaDirecta("const { A, VITE_UNO: b, VITE_DOS } = e; x.VITE_TRES;")].sort()).toEqual([
      "VITE_DOS",
      "VITE_TRES",
      "VITE_UNO",
    ]);
  });

  it("no cuenta la lectura directa de import.meta.env, que nombra su variable ahí mismo", () => {
    const directas = [
      "import.meta.env.VITE_NUEVA",
      "import.meta.env?.VITE_NUEVA",
      'import.meta.env["VITE_NUEVA"]',
      "import.meta.env['VITE_NUEVA']",
      'import.meta.env?.["VITE_NUEVA"]',
      "import . meta . env . VITE_NUEVA",
    ];
    for (const codigo of directas) expect([...nombresFueraDeLaLecturaDirecta(codigo)], codigo).toEqual([]);
    // Pero un nombre de más al lado de una directa sí cuenta, y el nombre más largo no se confunde con uno más corto.
    expect([...nombresFueraDeLaLecturaDirecta("import.meta.env.VITE_UNA + e.VITE_UNA_MAS")]).toEqual(["VITE_UNA_MAS"]);
  });

  it("una variable nueva tomada de un consumidor del entorno del armado queda fuera de su lista", () => {
    const permitidas = NOMBRES_PERMITIDOS["stellar/alta-config.ts"] ?? [];
    for (const codigo of ["e!.VITE_ALGO_NUEVO", 'e?.["VITE_ALGO_NUEVO"]', "const { VITE_ALGO_NUEVO }: Record<string, string> = e;"]) {
      const fuera = [...nombresFueraDeLaLecturaDirecta(sinComentarios(codigo))].filter((nombre) => !permitidas.includes(nombre));
      expect(fuera, codigo).toEqual(["VITE_ALGO_NUEVO"]);
    }
  });
});

describe("las fuentes del sitio no nombran los datos del último commit", () => {
  it("ningún TypeScript publicable contiene esos nombres, ni siquiera en comentarios", () => {
    const lecturas = archivosDelSitio().filter((ruta) => readFileSync(join(SRC, ruta), "utf8").includes("VITE_VERCEL_GIT_COMMIT"));
    expect(lecturas).toEqual([]);
  });
});
