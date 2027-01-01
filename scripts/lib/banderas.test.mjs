// Prueba las piezas de scripts/check-banderas.mjs (scripts/lib/banderas.mjs): leer la tabla de
// docs/operacion.md, sacar las variables de un código empaquetado y compararlas. Sin red.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  archivosDeLaPortada,
  comparar,
  ESTADO_DE_LA_LLAVE,
  faltaParaLaLlave,
  leerLlaveDelPortero,
  leerTabla,
  ORIGEN_DE_LA_LLAVE,
  pedirLlaveDelPortero,
  referenciasRelativas,
  RESERVADAS,
  sacarVariables,
} from "./banderas.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));

const TABLA = [
  "# Operación",
  "",
  "## Las banderas del sitio y su estado en producción",
  "",
  "Leído del sitio publicado el 25 de noviembre de 2026.",
  "",
  "| Variable | Sin la variable | En producción | Qué cambia |",
  "|---|---|---|---|",
  "| `VITE_PAGOS` | apagada | `1` | Pagar premio |",
  "| `VITE_STELLAR_NETWORK` | Prueba | `mainnet` | La red |",
  "| `VITE_EVENTO_EMPRESA_PRECIO` | apagada | definida | El cobro |",
  "| `VITE_EQUIPOS` | prendida | sin definir | Equipos |",
  "",
  "## Otra sección",
  "",
  "| `VITE_OTRA` | x | `1` | y |",
].join("\n");

describe("leerTabla", () => {
  it("lee las filas, la fecha de lectura y se detiene en la sección siguiente", () => {
    const t = leerTabla(TABLA);
    expect(t.encontrada).toBe(true);
    expect(t.problemas).toEqual([]);
    expect(t.lectura).toBe("25 de noviembre de 2026");
    expect(t.filas.map((f) => [f.variable, f.produccion])).toEqual([
      ["VITE_PAGOS", "1"],
      ["VITE_STELLAR_NETWORK", "mainnet"],
      ["VITE_EVENTO_EMPRESA_PRECIO", "definida"],
      ["VITE_EQUIPOS", "sin definir"],
    ]);
    expect(t.filas[3].sinLaVariable).toBe("prendida");
  });

  it("avisa si falta la sección, la fecha o una fila repetida", () => {
    expect(leerTabla("# nada").encontrada).toBe(false);
    const sinFecha = TABLA.replace("Leído del sitio publicado el 25 de noviembre de 2026.", "");
    expect(leerTabla(sinFecha).problemas.join(" ")).toContain("Leído del sitio publicado");
    const repetida = TABLA.replace("| `VITE_EQUIPOS`", "| `VITE_PAGOS` | apagada | `1` | otra vez |\n| `VITE_EQUIPOS`");
    expect(leerTabla(repetida).problemas.join(" ")).toContain("VITE_PAGOS está dos veces");
  });

  it("la tabla real nombra cada variable reservada: una que falte hace fallar la vigilancia el día que se define", () => {
    const filas = new Set(leerTabla(readFileSync(resolve(aqui, "../../docs/operacion.md"), "utf8")).filas.map((f) => f.variable));
    expect([...RESERVADAS].filter((v) => !filas.has(v))).toEqual([]);
  });

  it("mientras dura el cambio de precio, las dos variables del cobro de antes siguen definidas y la vigilancia no falla por ellas", () => {
    const { filas } = leerTabla(readFileSync(resolve(aqui, "../../docs/operacion.md"), "utf8"));
    const { fallas } = comparar(filas, new Map(Object.entries({ VITE_COMISION_PB: "200", VITE_COMISION_MINIMO: "1.50" })));
    expect(fallas.filter((x) => /VITE_COMISION_(?:PB|MINIMO)/u.test(x))).toEqual([]);
  });

  it("lee la tabla real de docs/operacion.md sin problemas", () => {
    const md = readFileSync(resolve(aqui, "../../docs/operacion.md"), "utf8");
    const t = leerTabla(md);
    expect(t.problemas).toEqual([]);
    expect(t.filas.length).toBeGreaterThan(20);
  });
});

describe("sacarVariables", () => {
  const OBJETO =
    "{BASE_URL:`/`,DEV:!1,MODE:`production`,PROD:!0,SSR:!1,VITE_ALTA:`1`,VITE_EVENTO_EMPRESA_PRECIO:`200`," +
    "VITE_VERCEL_GIT_COMMIT_MESSAGE:`arregla VITE_PAGOS: 9 y {algo}`,VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG:`{\"a\":{\"b\":1}}`," +
    "VITE_PAGOS:`1`,VITE_STELLAR_NETWORK:`mainnet`}";

  it("lee clave por clave: las llaves y los dos puntos dentro de un valor no engañan", () => {
    const v = sacarVariables(`var e=${OBJETO};f(e.VITE_PAGOS)`);
    expect([...v.keys()]).toEqual(["VITE_ALTA", "VITE_EVENTO_EMPRESA_PRECIO", "VITE_PAGOS", "VITE_STELLAR_NETWORK"]);
    expect(v.get("VITE_PAGOS")).toBe("1");
    expect(v.get("VITE_STELLAR_NETWORK")).toBe("mainnet");
  });

  it("no devuelve nunca las variables del sistema", () => {
    const v = sacarVariables(OBJETO);
    expect([...v.keys()].some((k) => k.startsWith("VITE_VERCEL_"))).toBe(false);
  });

  it("entiende comillas simples, dobles y acentos graves, y los escapes", () => {
    const v = sacarVariables(`{BASE_URL:'/',VITE_A:'uno',VITE_B:"dos",VITE_C:\`tr\\\`es\`,VITE_D:'',DEV:!0}`);
    expect(v.get("VITE_A")).toBe("uno");
    expect(v.get("VITE_B")).toBe("dos");
    expect(v.get("VITE_C")).toBe("tr`es");
    expect(v.get("VITE_D")).toBe("");
  });

  it("entiende las claves entre comillas", () => {
    const v = sacarVariables(`{"BASE_URL":"/","VITE_A":"1"}`);
    expect(v.get("VITE_A")).toBe("1");
  });

  it("devuelve null si no hay objeto o si no se puede leer entero", () => {
    expect(sacarVariables("console.log(1)")).toBeNull();
    expect(sacarVariables("{BASE_URL:`/`,VITE_A:f(1)}")).toBeNull();
  });

  it("toma la primera copia que se lee bien", () => {
    const v = sacarVariables("{BASE_URL:`/`,VITE_A:f(1)} y {BASE_URL:`/`,VITE_A:`1`}");
    expect(v.get("VITE_A")).toBe("1");
  });
});

describe("archivosDeLaPortada y referenciasRelativas", () => {
  it("saca el script de entrada y los modulepreload, y nada más", () => {
    const html =
      '<script type="module" crossorigin src="/assets/index-AB.js"></script>' +
      '<link rel="modulepreload" crossorigin href="/assets/otro-CD.js">' +
      '<link rel="stylesheet" href="/assets/x.css"><script src="/suelto.js"></script>';
    expect(archivosDeLaPortada(html)).toEqual(["/assets/index-AB.js", "/assets/otro-CD.js"]);
  });

  it("encuentra los archivos que un código nombra con ./", () => {
    expect(referenciasRelativas('import("./uno-AB.js");from"./dos-CD.js";x="./nada.css"').sort()).toEqual(["dos-CD.js", "uno-AB.js"]);
  });
});

describe("comparar", () => {
  const tabla = leerTabla(TABLA).filas;
  const sitio = (o) => new Map(Object.entries(o));

  it("pasa cuando la tabla coincide", () => {
    const r = comparar(tabla, sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: "200" }));
    expect(r.fallas).toEqual([]);
    expect(r.filas.find((f) => f.variable === "VITE_EQUIPOS").estado).toBe("sin definir, así que está prendida por defecto (prendida)");
  });

  it("falla por una fila con otro valor", () => {
    const r = comparar(tabla, sitio({ VITE_PAGOS: "0", VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: "200" }));
    expect(r.fallas).toHaveLength(1);
    expect(r.fallas[0]).toContain("VITE_PAGOS");
  });

  it("falla por una variable que la tabla dice sin definir y el sitio trae", () => {
    const r = comparar(tabla, sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: "200", VITE_EQUIPOS: "1" }));
    expect(r.fallas.join(" ")).toContain("VITE_EQUIPOS");
    expect(r.fallas.join(" ")).toContain("el sitio la trae definida");
    expect(r.filas.find((f) => f.variable === "VITE_EQUIPOS").estado).toBe("definida en el sitio");
  });

  it("una variable que la tabla dice sin definir y el sitio trae vacía se informa vacía, y sigue siendo una falla", () => {
    const r = comparar(tabla, sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: "200", VITE_EQUIPOS: "" }));
    expect(r.fallas).toHaveLength(1);
    expect(r.fallas[0]).toContain("VITE_EQUIPOS");
    expect(r.fallas[0]).toContain("el sitio la trae vacía");
    expect(r.fallas[0]).not.toContain("definida");
    const fila = r.filas.find((f) => f.variable === "VITE_EQUIPOS");
    expect(fila.ok).toBe(false);
    expect(fila.estado).toBe("vacía en el sitio");
  });

  it("falla por una definida que falta o viene vacía", () => {
    expect(comparar(tabla, sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet" })).fallas.join(" ")).toContain("VITE_EVENTO_EMPRESA_PRECIO");
    expect(comparar(tabla, sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: "" })).fallas.join(" ")).toContain("vacía");
  });

  it("falla por una variable del sitio que la tabla no nombra, e ignora las del sistema", () => {
    const r = comparar(
      tabla,
      sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: "200", VITE_NUEVA: "1", VITE_VERCEL_ENV: "production" }),
    );
    expect(r.fallas).toHaveLength(1);
    expect(r.fallas[0]).toContain("VITE_NUEVA");
    expect(r.fallas[0]).not.toContain("VITE_VERCEL");
  });

  it("nunca escribe el valor de una reservada ni de una que la tabla no nombra", () => {
    const secreto = "pub_ABCDEF1234567890SECRETO";
    const r = comparar(tabla, sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: secreto, VITE_NUEVA: secreto, VITE_EQUIPOS: secreto }));
    const todo = JSON.stringify(r);
    expect(todo).not.toContain("SECRETO");
  });

  it("una reservada con un valor escrito en su fila no hace salir el valor del sitio", () => {
    const secreto = "pub_ABCDEF1234567890SECRETO";
    const conLiteral = leerTabla(TABLA.replace("| `VITE_EVENTO_EMPRESA_PRECIO` | apagada | definida |", "| `VITE_EVENTO_EMPRESA_PRECIO` | apagada | `7` |")).filas;
    for (const valor of [secreto, "7"]) {
      const r = comparar(conLiteral, sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: valor }));
      expect(r.fallas.join(" ")).toContain("VITE_EVENTO_EMPRESA_PRECIO");
      expect(JSON.stringify(r)).not.toContain("SECRETO");
      expect(r.filas.find((f) => f.variable === "VITE_EVENTO_EMPRESA_PRECIO").estado).not.toContain(valor);
      expect(r.fallas.join(" ")).not.toContain(valor === "7" ? "trae 7" : secreto);
    }
  });

  it("la lista fija de reservadas trae las variables de montos, cuentas, direcciones y llaves", () => {
    expect([...RESERVADAS].sort()).toEqual([
      "VITE_COMISION_CUENTA",
      "VITE_COMISION_MINIMO",
      "VITE_COMISION_PB",
      "VITE_COSTO_PREMIO",
      "VITE_CUENTA_PLANES",
      "VITE_CUENTA_URL",
      "VITE_ENLACES",
      "VITE_EVENTO_EMPRESA_BS",
      "VITE_EVENTO_EMPRESA_PRECIO",
      "VITE_PAGOS_ACTIVO",
      "VITE_PAGOS_CUENTAS",
      "VITE_PATROCINIO_URL",
      "VITE_PATROCINIO_URL_MAINNET",
      "VITE_PATROCINIO_URL_TESTNET",
      "VITE_PLAN_EMPRESA",
      "VITE_POLLAR_PUBLISHABLE_KEY",
      "VITE_POLLAR_PUBLISHABLE_KEY_MAINNET",
      "VITE_POLLAR_PUBLISHABLE_KEY_TESTNET",
      "VITE_PRECIOS",
      "VITE_PREMIO_COSTO",
      "VITE_PREMIO_MINIMO",
      "VITE_RAMPA_CUENTAS",
      "VITE_RAMPA_MINIMO",
      "VITE_RETIRO_COSTO",
      "VITE_RETIRO_COSTO_ANTES",
      "VITE_RETIRO_CUENTA",
      "VITE_V3_CONTRATO",
      "VITE_V3_RPC",
      "VITE_WHATSAPP_EVENTOS",
    ]);
  });

  it("un monto de prueba como el mínimo de la carga nunca sale escrito, ni con un 0 ni con un 1", () => {
    const fila = "| `VITE_EVENTO_EMPRESA_PRECIO` | apagada | definida |";
    const filas = leerTabla(TABLA.replace(fila, "| `VITE_RAMPA_MINIMO` | sin mínimo | definida |")).filas;
    for (const valor of ["0", "1", "true", "5"]) {
      const r = comparar(filas, sitio({ VITE_PAGOS: "1", VITE_STELLAR_NETWORK: "mainnet", VITE_RAMPA_MINIMO: valor }));
      expect(r.fallas).toEqual([]);
      expect(JSON.stringify(r)).not.toContain(`trae ${valor}`);
      expect(r.filas.find((f) => f.variable === "VITE_RAMPA_MINIMO").estado).toBe("definida");
    }
  });

  it("en un desajuste de una bandera común solo se escribe el valor del sitio si es de los conocidos", () => {
    const base = { VITE_STELLAR_NETWORK: "mainnet", VITE_EVENTO_EMPRESA_PRECIO: "200" };
    const raro = comparar(tabla, sitio({ ...base, VITE_PAGOS: "pub_RAROSECRETO" }));
    expect(JSON.stringify(raro)).not.toContain("RAROSECRETO");
    expect(raro.fallas.join(" ")).toContain("otro valor");
    const conocido = comparar(tabla, sitio({ ...base, VITE_PAGOS: "0" }));
    expect(conocido.fallas.join(" ")).toContain("trae 0");
  });
});

describe("faltaParaLaLlave", () => {
  const PRENDIDA = [{ variable: "VITE_LLAVE", produccion: "1" }];
  const FILA = (desplegador) => `export const FILA_PRINCIPAL = Object.freeze({\n  desplegador: ${desplegador},\n});`;
  const G = `"G${"A".repeat(55)}"`;

  it("con el desplegador escrito no falta nada: el archivo del portero no se mira, la llave del portero se mira en vivo", () => {
    expect(faltaParaLaLlave(PRENDIDA, FILA(G))).toEqual([]);
    // Un tercer argumento (el archivo del portero, con la llave apagada a propósito) no cambia nada.
    expect(faltaParaLaLlave(PRENDIDA, FILA(G), '[env.mainnet.vars]\nLLAVE = "0"\nLLAVE_MAINNET = "0"\n')).toEqual([]);
  });

  it("con el desplegador en hueco, o sin el archivo de la fila, dice qué falta", () => {
    expect(faltaParaLaLlave(PRENDIDA, FILA("null"))).toEqual(["el desplegador de la red principal en src/llave/fila-principal.ts"]);
    expect(faltaParaLaLlave(PRENDIDA, "")).toEqual(["el desplegador de la red principal en src/llave/fila-principal.ts"]);
  });

  it("si el archivo de la fila no se pudo leer, lo dice así y no como un desplegador que falta", () => {
    const r = faltaParaLaLlave(PRENDIDA, null);
    expect(r).toHaveLength(1);
    expect(r[0]).toContain("no se pudo leer src/llave/fila-principal.ts");
    expect(r[0]).not.toMatch(/^el desplegador/);
    expect(faltaParaLaLlave(PRENDIDA, undefined)).toEqual(r);
  });

  it("con los archivos del repositorio, a la fila VITE_LLAVE no le falta nada: el desplegador está escrito", () => {
    const raiz = resolve(aqui, "..", "..");
    const leerDe = (ruta) => readFileSync(resolve(raiz, ruta), "utf8");
    const { filas } = leerTabla(leerDe("docs/operacion.md"));
    expect(faltaParaLaLlave(filas, leerDe("src/llave/fila-principal.ts"))).toEqual([]);
  });

  it("con la fila en otro valor, o sin la fila, no mira nada", () => {
    expect(faltaParaLaLlave([{ variable: "VITE_LLAVE", produccion: "sin definir" }], FILA("null"))).toEqual([]);
    expect(faltaParaLaLlave([], FILA("null"))).toEqual([]);
  });

  it("ya no exporta la lista de variables del archivo del portero", async () => {
    const modulo = await import("./banderas.mjs");
    expect(modulo).not.toHaveProperty("VARIABLES_DE_LA_LLAVE_EN_EL_PORTERO");
  });
});

describe("la llave en el portero, en vivo", () => {
  it("pregunta por la ruta del estado de la llave, desde el origen del sitio", () => {
    expect(ESTADO_DE_LA_LLAVE).toBe("https://pm.tinkazo.app/v1/llave/estado");
    expect(ORIGEN_DE_LA_LLAVE).toBe("https://tinkazo.app");
  });

  it("401 es la llave prendida: la ruta existe y pide sesión", () => {
    expect(leerLlaveDelPortero(401)).toEqual({ ok: true, motivo: "" });
  });

  it("404 es la llave apagada en el portero", () => {
    const r = leerLlaveDelPortero(404);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/apagada en el portero/);
    expect(r.motivo).toContain("404");
  });

  it("otra respuesta falla y dice qué contestó", () => {
    for (const codigo of [200, 403, 500, 503]) {
      const r = leerLlaveDelPortero(codigo);
      expect(r.ok, String(codigo)).toBe(false);
      expect(r.motivo, String(codigo)).toContain(`contestó ${codigo}`);
      expect(r.motivo, String(codigo)).not.toMatch(/apagada/);
    }
  });

  it("sin red falla y dice que no contestó, con lo que se supo", () => {
    const r = leerLlaveDelPortero(null, "sin respuesta, en 3 intentos");
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/no contestó/);
    expect(r.motivo).toContain("en 3 intentos");
    expect(leerLlaveDelPortero(undefined).ok).toBe(false);
  });

  it("pide solo con GET, con el origen del sitio, y reintenta solo lo que no contestó o contestó 429 o 5xx", async () => {
    const pedidos = [];
    const respuestas = [new Error("caída"), { status: 502 }, { status: 401 }];
    const fetchFn = async (url, init) => {
      pedidos.push({ url, init });
      const r = respuestas.shift();
      if (r instanceof Error) throw r;
      return r;
    };
    const r = await pedirLlaveDelPortero({ fetchFn, dormir: async () => {}, reintentos: 2 });
    expect(r).toEqual({ estado: 401, detalle: "" });
    expect(pedidos).toHaveLength(3);
    for (const p of pedidos) {
      expect(p.url).toBe(ESTADO_DE_LA_LLAVE);
      expect(p.init.method).toBe("GET");
      expect(p.init.headers.origin).toBe("https://tinkazo.app");
      expect(p.init.body).toBeUndefined();
    }
  });

  it("un 404 no se reintenta, y sin red después de los reintentos vuelve sin código y dice cuántos intentos", async () => {
    let n = 0;
    const r404 = await pedirLlaveDelPortero({ fetchFn: async () => (n++, { status: 404 }), dormir: async () => {}, reintentos: 2 });
    expect(r404.estado).toBe(404);
    expect(n).toBe(1);
    const sinRed = await pedirLlaveDelPortero({ fetchFn: async () => { throw new Error("caída"); }, dormir: async () => {}, reintentos: 2 });
    expect(sinRed.estado).toBeNull();
    expect(sinRed.detalle).toMatch(/en 3 intentos/);
    expect(leerLlaveDelPortero(sinRed.estado, sinRed.detalle).ok).toBe(false);
    const caido = await pedirLlaveDelPortero({ fetchFn: async () => ({ status: 500 }), dormir: async () => {}, reintentos: 1 });
    expect(caido.estado).toBe(500);
    expect(leerLlaveDelPortero(caido.estado).motivo).toContain("contestó 500");
  });

  it("un 429 se reintenta, como un 5xx: el portero frena un rato y después contesta", async () => {
    const respuestas = [{ status: 429 }, { status: 401 }];
    let n = 0;
    const r = await pedirLlaveDelPortero({ fetchFn: async () => (n++, respuestas.shift()), dormir: async () => {}, reintentos: 2 });
    expect(r).toEqual({ estado: 401, detalle: "" });
    expect(n).toBe(2);
  });
});

describe("check-banderas.mjs: la pregunta al portero no gasta el tiempo de la lectura del sitio", () => {
  const guion = readFileSync(resolve(aqui, "..", "check-banderas.mjs"), "utf8");

  it("la pregunta sale antes de leer el sitio, sin esperarla, y se espera después", () => {
    const sale = guion.search(/const\s+preguntaAlPortero\s*=\s*\w*\s*\?\s*pedirLlaveDelPortero\(\)/);
    const lectura = guion.indexOf("await leerDelSitio(");
    const espera = guion.search(/await\s+preguntaAlPortero\b/);
    expect(sale).toBeGreaterThan(-1);
    expect(lectura).toBeGreaterThan(sale);
    expect(espera).toBeGreaterThan(lectura);
    expect(guion).not.toMatch(/await\s+pedirLlaveDelPortero\(/);
  });

  it("lo más que tarda la pregunta entra en el tope de la lectura, que corre a la vez", async () => {
    const { REINTENTOS, TIEMPO_POR_INTENTO_MS, ESPERA_ENTRE_INTENTOS_MS, TOPE_TOTAL_MS } = await import("./banderas.mjs");
    expect((REINTENTOS + 1) * TIEMPO_POR_INTENTO_MS + REINTENTOS * ESPERA_ENTRE_INTENTOS_MS).toBeLessThan(TOPE_TOTAL_MS);
  });
});
