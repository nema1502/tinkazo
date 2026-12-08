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
const ENTORNO_ENTERO = /import\.meta\.env(?![\w.?\[])/;

/** El código sin sus comentarios. Un `//` después de dos puntos es una dirección (`https://`), no un comentario. */
function sinComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

/** Los TypeScript del sitio, sin pruebas ni declaraciones, con rutas iguales en todos los sistemas. */
function archivosDelSitio(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .map((ruta) => ruta.split(sep).join("/"))
    .filter((ruta) => ruta.endsWith(".ts") && !ruta.endsWith(".test.ts") && !ruta.endsWith(".d.ts"));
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
  it("ningún TypeScript publicable usa la expresión sin nombrar una propiedad", () => {
    const archivos = archivosDelSitio();
    expect(archivos.length).toBeGreaterThan(50);
    const lecturas = archivos.filter((ruta) => {
      const codigo = readFileSync(join(SRC, ruta), "utf8");
      return ENTORNO_ENTERO.test(sinComentarios(codigo));
    });
    expect(lecturas).toEqual([]);
  });

  it("la expresión reconoce los usos completos y admite las lecturas por nombre", () => {
    expect(ENTORNO_ENTERO.test("const e = import.meta.env;")).toBe(true);
    expect(ENTORNO_ENTERO.test("(import.meta.env ?? {})")).toBe(true);
    expect(ENTORNO_ENTERO.test("f(import.meta.env as X)")).toBe(true);
    expect(ENTORNO_ENTERO.test("import.meta.env.VITE_A")).toBe(false);
    expect(ENTORNO_ENTERO.test("import.meta.env?.MODE")).toBe(false);
    expect(ENTORNO_ENTERO.test("import.meta.env.DEV")).toBe(false);
    const comentarios = "// import.meta.env;\n/* import.meta.env ?? {} */\nconst a = 1;";
    expect(ENTORNO_ENTERO.test(sinComentarios(comentarios))).toBe(false);
  });
});

describe("las fuentes del sitio no nombran los datos del último commit", () => {
  it("ningún TypeScript publicable contiene esos nombres, ni siquiera en comentarios", () => {
    const lecturas = archivosDelSitio().filter((ruta) => readFileSync(join(SRC, ruta), "utf8").includes("VITE_VERCEL_GIT_COMMIT"));
    expect(lecturas).toEqual([]);
  });
});
