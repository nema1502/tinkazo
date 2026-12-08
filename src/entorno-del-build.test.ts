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
  "VITE_COMISION_PB",
  "VITE_COMISION_MINIMO",
  "VITE_COMISION_CUENTA",
  "VITE_RETIRO_COSTO",
  "VITE_RETIRO_CUENTA",
  "VITE_EVENTO_AL_PAGAR",
  "VITE_EVENTO_CON_DOLARES",
  "VITE_EVENTO_PRECIO_CHICO",
  "VITE_EVENTO_PRECIO_GRANDE",
] as const;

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

/**
 * El código sin sus comentarios, recorrido de a un carácter para no tocar lo que parece comentario dentro de una cadena
 * (`"a//b"`, una dirección) ni dentro de una expresión regular (`\/\/`). Las cadenas y las plantillas, con lo que llevan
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
  it("devuelve exactamente las 19 variables que usan sus consumidores", () => {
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
    ];
    for (const codigo of trampas) expect(pideElEntornoEntero(sinComentarios(codigo)), codigo).toBe(true);
    // Y un comentario de verdad se va, sin llevarse el código que sigue en la línea de abajo.
    expect(sinComentarios("a(); // import.meta.env\nb();")).toBe("a(); \nb();");
    expect(sinComentarios("a(); /* import.meta.env */ b();")).toBe("a();   b();");
    expect(sinComentarios("const u = 'http://x'; // comentario 'con comilla")).toBe("const u = 'http://x'; ");
    expect(sinComentarios("f(`${x /* import.meta.env */}`);")).toBe("f(`${x  }`);");
  });
});

/** Lo que va antes de un arreglo o de un texto y no es un objeto: `return ["VITE_X"]` no lee nada de `return`. */
const PALABRAS_DEL_LENGUAJE = new Set(["return", "typeof", "in", "of", "case", "yield", "await", "throw", "else", "new", "delete", "void"]);

/**
 * Lo que un código lee, por nombre, de un objeto que no es `import.meta.env`: `objeto.VITE_X`, `objeto?.VITE_X`,
 * `objeto["VITE_X"]` y la desestructuración `const { VITE_X } = objeto`. Devuelve el objeto (tal como se escribe) y los
 * nombres que le lee. No sabe de dónde vino el objeto: por eso la lista de abajo es por archivo y por objeto.
 */
function lecturasPorObjeto(codigo: string): Map<string, Set<string>> {
  const lecturas = new Map<string, Set<string>>();
  const anotar = (objeto: string, nombre: string): void => {
    const limpio = objeto.replace(/\s+/g, "");
    if (limpio === "import.meta.env") return;
    const nombres = lecturas.get(limpio) ?? new Set<string>();
    nombres.add(nombre);
    lecturas.set(limpio, nombres);
  };
  // Con corchetes se pide que cierre (`["VITE_X"]`): un arreglo de textos, como `return ["VITE_X ..."]`, no es una lectura.
  const lectura = /([\w$]+(?:\s*\??\.\s*[\w$]+)*|\))\s*(?:\?\.\s*|\.\s*|\[\s*(["'`])(?=VITE_[A-Z0-9_]+\2\s*\]))(VITE_[A-Z0-9_]+)/g;
  for (const m of codigo.matchAll(lectura)) {
    if (!PALABRAS_DEL_LENGUAJE.has(m[1] ?? "")) anotar(m[1] ?? "", m[3] ?? "");
  }
  const desestructura = /\{([^{}]*)\}\s*=\s*([\w$]+(?:\s*\??\.\s*[\w$]+)*)/g;
  for (const m of codigo.matchAll(desestructura)) {
    for (const nombre of (m[1] ?? "").match(/VITE_[A-Z0-9_]+/g) ?? []) anotar(m[2] ?? "", nombre);
  }
  return lecturas;
}

type Lista = readonly string[];

/** Las 19 variables de `entornoDelBuild()` (`venta-piloto.ts`): la lista real, no una copia. */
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
 * Qué puede leer cada archivo de cada objeto, con el motivo. Un archivo con lecturas que no está acá falla, y también un
 * nombre que su objeto no tiene permitido: así una variable que un consumidor de `entornoDelBuild()` lee sin estar en la
 * lista de `venta-piloto.ts` (y que en el sitio llegaría como no puesta, dejando la función apagada sin error) se ve acá.
 */
const LECTURAS_PERMITIDAS: Record<string, Record<string, Lista>> = {
  // Reciben el entorno de `entornoDelBuild()` o el de `vite.config.ts` (que trae las mismas variables): solo las 19.
  "alta-textos-con-cobro.ts": {
    e: DEL_BUILD,
    // Los controles del armado reciben el entorno de `vite.config.ts` entero, con la red y el regalo.
    env: [...DEL_BUILD, "VITE_STELLAR_NETWORK", "VITE_REGALO"],
  },
  "stellar/alta-config.ts": { e: DEL_BUILD },
  "stellar/venta-piloto.ts": { e: DEL_BUILD, env: DEL_BUILD },
  "stellar/comision-config.ts": { env: DEL_BUILD },
  "stellar/retiro-config.ts": { env: DEL_BUILD },
  "stellar/evento-config.ts": { env: DEL_BUILD },
  // Solo los controles del armado, que reciben el entorno de `vite.config.ts`: las 19 y lo suyo.
  "stellar/alta-build.ts": { env: [...DEL_BUILD, "VITE_STELLAR_NETWORK", "VITE_POLLAR_PUBLISHABLE_KEY_MAINNET"] },
  "stellar/premios-build.ts": { env: [...DEL_BUILD, ...DE_CUENTA] },
  // Los archivos mínimos, que arman su propio lector por nombre: una variable cada uno.
  "stellar/pagos-bandera.ts": { env: ["VITE_PAGOS"] },
  "stellar/ingreso-bandera.ts": { env: ["VITE_INGRESO_PLAN_B"] },
  "stellar/cuenta-al-sorteo.ts": { env: ["VITE_CUENTA_AL_SORTEO"] },
  "stellar/cobro-oficial.ts": { env: ["VITE_ALTA"] },
  "campana/persona-bandera.ts": { entorno: ["VITE_ANOTARSE_SIN_BILLETERA", "VITE_GOOGLE_CLIENT_ID", "VITE_GUARDAR_PERFIL"] },
  "campana/con-google-bandera.ts": { entorno: ["VITE_CAMPANAS_CON_GOOGLE", "VITE_ANOTARSE_SIN_BILLETERA"] },
  // El control del armado de la prueba de la llave, que lee el entorno de `vite.config.ts`.
  "prueba-llave/en-el-build.ts": { env: ["VITE_PRUEBA_LLAVE"] },
};

describe("cada variable que un archivo lee de un objeto del entorno está en la lista de ese objeto", () => {
  const leer = (ruta: string): string => sinComentarios(readFileSync(join(SRC, ruta), "utf8"));

  it("ningún consumidor lee una variable fuera de su lista, y ningún archivo nuevo lee sin estar en la tabla", () => {
    const problemas: string[] = [];
    for (const ruta of archivosDelSitio()) {
      for (const [objeto, nombres] of lecturasPorObjeto(leer(ruta))) {
        const lista = LECTURAS_PERMITIDAS[ruta]?.[objeto];
        if (!lista) {
          problemas.push(`${ruta} lee ${[...nombres].join(", ")} de ${objeto}, que no está en LECTURAS_PERMITIDAS`);
          continue;
        }
        for (const nombre of nombres) {
          if (!lista.includes(nombre)) problemas.push(`${ruta}: ${objeto}.${nombre} no está en la lista de ese objeto`);
        }
      }
    }
    expect(problemas).toEqual([]);
  });

  it("la tabla no nombra archivos que ya no están", () => {
    const archivos = archivosDelSitio();
    expect(Object.keys(LECTURAS_PERMITIDAS).filter((ruta) => !archivos.includes(ruta))).toEqual([]);
  });

  it("la lista de las 12 de la cuenta es la que lee cuenta-config.ts", () => {
    const leidas = [...leer("stellar/cuenta-config.ts").matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)].map((m) => m[1] ?? "");
    expect([...new Set(leidas)].sort()).toEqual([...DE_CUENTA].sort());
  });

  it("la lista de venta-piloto.ts trae las 19 de la lista de esta prueba", () => {
    expect([...DEL_BUILD].sort()).toEqual([...VARIABLES_DEL_BUILD].sort());
  });

  it("encuentra las lecturas con punto, con cadena opcional, con corchetes y con desestructuración", () => {
    const codigo = [
      "const a = e.VITE_UNA && e?.VITE_DOS;",
      'const b = env["VITE_TRES"] ?? env[\'VITE_CUATRO\'];',
      "const { VITE_CINCO, VITE_SEIS: seis } = otro.entorno;",
      "const c = (f() ?? g()).VITE_SIETE;",
      "const d = import.meta.env.VITE_OCHO + import.meta.env?.VITE_NUEVE;",
      "const t: Record<string, unknown> = { VITE_DIEZ: 1 };",
    ].join("\n");
    const lecturas = new Map([...lecturasPorObjeto(codigo)].map(([objeto, nombres]) => [objeto, [...nombres]]));
    expect(lecturas).toEqual(
      new Map([
        ["e", ["VITE_UNA", "VITE_DOS"]],
        ["env", ["VITE_TRES", "VITE_CUATRO"]],
        ["otro.entorno", ["VITE_CINCO", "VITE_SEIS"]],
        [")", ["VITE_SIETE"]],
      ]),
    );
  });

  it("una variable nueva leída de un consumidor del entorno del armado queda fuera de su lista", () => {
    const lecturas = lecturasPorObjeto("const x = e.VITE_ALGO_NUEVO === '1';");
    const permitidas = LECTURAS_PERMITIDAS["stellar/alta-config.ts"]?.e ?? [];
    const fuera = [...(lecturas.get("e") ?? [])].filter((nombre) => !permitidas.includes(nombre));
    expect(fuera).toEqual(["VITE_ALGO_NUEVO"]);
  });
});

describe("las fuentes del sitio no nombran los datos del último commit", () => {
  it("ningún TypeScript publicable contiene esos nombres, ni siquiera en comentarios", () => {
    const lecturas = archivosDelSitio().filter((ruta) => readFileSync(join(SRC, ruta), "utf8").includes("VITE_VERCEL_GIT_COMMIT"));
    expect(lecturas).toEqual([]);
  });
});
