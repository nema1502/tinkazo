import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_DEVICES } from "../../protocol/v3/constantes";
import { aparatosPedidos } from "./aparatos";
import { contratoPedido, contratoRecordado, contratoV3Activo, contratoV3EnElArmado } from "./bandera";
import ensayo from "./fixtures/ensayo.json";

/** Un `sessionStorage` de mentira, para que cada prueba empiece con la pestaña limpia. */
let datos: Map<string, string>;
beforeEach(() => {
  datos = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => void datos.set(clave, valor),
    removeItem: (clave: string) => void datos.delete(clave),
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("la bandera del contrato v3", () => {
  it("apagada por defecto, y la variable solo la prende con 1", () => {
    vi.stubEnv("VITE_CONTRATO_V3", "");
    expect(contratoV3Activo("testnet", undefined, "")).toBe(false);
    for (const valor of [undefined, "", "0", "true", "v3", 0, false]) expect(contratoV3EnElArmado(valor), String(valor)).toBe(false);
    vi.stubEnv("VITE_CONTRATO_V3", "1");
    expect(contratoV3EnElArmado()).toBe(true);
    expect(contratoV3Activo("testnet", undefined, "")).toBe(true);
  });

  it("la dirección la pide, la pestaña la recuerda y otro valor la olvida", () => {
    expect(contratoPedido("?lang=en&contrato=V3")).toBe(true);
    expect(contratoPedido("?contrato=v2")).toBe(false);
    expect(contratoPedido("?contratos=v3")).toBeNull();
    expect(contratoV3Activo("testnet", "", "?contrato=v3")).toBe(true);
    // Volver de entrar con la cuenta: la dirección ya no la trae.
    expect(contratoV3Activo("testnet", "", "")).toBe(true);
    expect(contratoV3Activo("testnet", "", "?contrato=v2")).toBe(false);
    expect(contratoRecordado()).toBe(false);
    expect(contratoV3Activo("testnet", "", "")).toBe(false);
  });

  it("en la red principal no se prende con ninguna combinación de dirección, pestaña y armado", () => {
    for (const armado of ["", "1", 1]) {
      for (const search of ["", "?contrato=v3", "?red=prueba&contrato=v3", "?red=oficial&contrato=v3", `?contrato=v3&aparatos=${ensayo.contrato}`]) {
        for (const guardado of [null, "v3"]) {
          datos.clear();
          if (guardado) datos.set("tinkazo.contrato", guardado);
          expect(contratoV3Activo("mainnet", armado, search), `${armado} ${search} ${guardado}`).toBe(false);
          expect(aparatosPedidos(null, "mainnet", search)).toEqual([]);
        }
      }
    }
  });

  it("sin almacenamiento vale mientras la dirección la trae", () => {
    const bloqueado = (): never => {
      throw new Error("bloqueado");
    };
    vi.stubGlobal("sessionStorage", { getItem: bloqueado, setItem: bloqueado, removeItem: bloqueado });
    expect(contratoV3Activo("testnet", "", "?contrato=v3")).toBe(true);
    expect(contratoV3Activo("testnet", "", "")).toBe(false);
  });
});

describe("las cuentas de ?aparatos=", () => {
  const cuentas = [
    "GDR6XOP6EGZSVRVE6O7OHZSPYPCWRMDECMGPVFXCXW3CGJ5FERYP5DFP",
    "GDUXEMNAXLLULEMF3KVW6N7IHNMQMVDVQZUU5SZW554IXNWGWR53DQP6",
    "GCFE5W62BURKJPWK3SCPJSBU3S4EMAZKADNDQABBGZT2NGMUSJUP4CH6",
    "GAGXK5IP5SQFF7SYW2BQLH77E7WB6DJQ3GBRCBINC43CIZS2N5GJ6YVW",
    "GBXQ7MDG2U3QTJJW6QV4ZZE6R437BAYVIDEKBOMFJKFILLB46JEFVJZT",
    "GARRQ5AMS5ZYGVGD526U2RY3RM4MKNYQFVCQSLQRL6Z4ODGKH3VSQX3U",
    ensayo.contrato,
  ];
  const [una = "", otra = ""] = cuentas;

  it("deja las que valen, sin repetir y sin la organizadora", () => {
    expect(aparatosPedidos(una, "testnet", `?aparatos=${una},${otra},%20${otra},GMALA,,${ensayo.contrato}`)).toEqual([otra, ensayo.contrato]);
    // Con una letra cambiada, la suma de control no da.
    expect(aparatosPedidos(null, "testnet", `?aparatos=${una.slice(0, -1)}A`)).toEqual([]);
    expect(aparatosPedidos(null, "testnet", "")).toEqual([]);
  });

  it("no pasa del tope del protocolo", () => {
    expect(aparatosPedidos(null, "testnet", `?aparatos=${cuentas.join(",")}`)).toEqual(cuentas.slice(0, MAX_DEVICES));
  });
});

describe("sin la bandera no se baja nada de la v3", () => {
  const raiz = resolve(import.meta.dirname, "../../..");
  const corta = (ruta: string): string => relative(raiz, ruta).replaceAll("\\", "/");

  /** Los archivos que un módulo trae sí o sí al cargarse: ni los tipos ni lo que baja con `import()`. */
  const importa = (ruta: string): string[] =>
    [...readFileSync(ruta, "utf8").matchAll(/^(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?"(\.[^"]+)"/gm)].flatMap((m) => {
      const base = resolve(dirname(ruta), m[1] ?? "");
      return [base, `${base}.ts`, join(base, "index.ts")].filter((x) => x.endsWith(".ts") && existsSync(x)).slice(0, 1);
    });

  it("ninguna página carga de entrada otro archivo de la carpeta que la bandera", () => {
    const entradas = readdirSync(raiz)
      .filter((x) => x.endsWith(".html"))
      .flatMap((x) => [...readFileSync(join(raiz, x), "utf8").matchAll(/\bsrc="\/(src\/[^"]+\.ts)"/g)].map((m) => join(raiz, m[1] ?? "")));
    const vistos = new Set<string>();
    expect(entradas).toContain(join(raiz, "src/entrada-portada.ts"));
    // Incluye el grafo diferido que se abre en una dirección directa.
    const faltan = [...new Set([...entradas, join(raiz, "src/main.ts")])];
    for (let ruta = faltan.pop(); ruta !== undefined; ruta = faltan.pop()) {
      if (vistos.has(ruta)) continue;
      vistos.add(ruta);
      faltan.push(...importa(ruta));
    }
    const rutas = [...vistos].map(corta);
    // El recorrido llega de verdad a lo que cada página carga.
    expect(rutas).toEqual(expect.arrayContaining(["src/main.ts", "src/stellar/config.ts", "src/ui/freeze.ts"]));
    expect(rutas.filter((x) => x.startsWith("src/stellar/v3/") && x !== "src/stellar/v3/bandera.ts")).toEqual([]);
  });
});
