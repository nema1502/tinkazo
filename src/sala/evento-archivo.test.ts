import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { configDeActivar, configDelEvento } from "../../workers/sala/src/activar";

/**
 * Lo que cobra la sala con su archivo tal cual, y que la hoja de operación diga esos mismos números. Las variables del cobro de antes no están
 * más en ningún lado.
 */
const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const NOMBRES = ["EVENTO_EMPRESA_PRECIO", "EVENTO_EMPRESA_PERSONAS", "COSTO_PREMIO", "COSTO_RETIRO", "COSTO_RETIRO_ANTES"] as const;
const DE_ANTES = ["COMISION_PB", "COMISION_MINIMO", "EVENTO_AL_PAGAR", "EVENTO_CON_DOLARES", "EVENTO_PRECIO_CHICO", "EVENTO_PRECIO_GRANDE"];

/** Las variables del archivo de la sala, en orden, tal como se despliegan. */
const delArchivo = leer("workers/sala/wrangler.toml").split(/\r?\n/u).flatMap((linea): [string, string][] => {
  const valor = /^([A-Z_]+)\s*=\s*"([^"]*)"/u.exec(linea);
  return valor?.[1] === undefined ? [] : [[valor[1], valor[2] ?? ""]];
});

describe("el archivo de la sala", () => {
  it("trae cada variable una sola vez y ninguna de las de antes", () => {
    const nombres = delArchivo.map(([n]) => n);
    for (const nombre of NOMBRES) expect(nombres.filter((n) => n === nombre), nombre).toHaveLength(1);
    for (const nombre of DE_ANTES) expect(nombres, nombre).not.toContain(nombre);
  });

  it("con el archivo tal cual, la activación está prendida y cobra lo mismo con premio en mano o en dólares", () => {
    const env = Object.fromEntries(delArchivo);
    expect(configDelEvento(env)).toEqual({ precio: 69_900_000n, personas: 250 });
    // Mientras dura el cambio alcanza con el menor de los dos costos de mandar un premio.
    expect(configDeActivar(env)).toMatchObject({ costo: 5_000_000n, envio: 5_000_000n });
    expect(configDeActivar({ ...env, COSTO_RETIRO_ANTES: "" })).toMatchObject({ envio: 19_900_000n });
  });
});

describe("la hoja de operación", () => {
  const hoja = leer("docs/operacion.md");

  it("dice las variables de la sala con el valor que trae su archivo", () => {
    const valores = Object.fromEntries(delArchivo);
    for (const nombre of ["EVENTO_EMPRESA_PRECIO", "EVENTO_EMPRESA_PERSONAS"]) {
      const fila = hoja.split(/\r?\n/u).find((l) => l.startsWith(`| \`${nombre}\` |`));
      expect(fila, nombre).toContain(`| \`"${valores[nombre]}"\` |`);
    }
  });

  it("no nombra como vigente ninguna variable de las de antes", () => {
    // Las del sitio que siguen definidas para poder volver atrás tienen su fila, que dice que ya nadie las lee: la pide la vigilancia.
    const vigente = (l: string): boolean => !l.includes("| nada: el sitio ya no la lee |");
    for (const nombre of DE_ANTES) expect(hoja.split(/\r?\n/u).filter((l) => (l.startsWith(`| \`${nombre}\``) || l.startsWith(`| \`VITE_${nombre}\``)) && vigente(l)), nombre).toEqual([]);
  });

  it("trae en la tabla de banderas las del sitio que se ponen al publicar", async () => {
    // El mismo lector de la tabla que usa la vigilancia de las banderas.
    const ruta = "../../scripts/lib/banderas.mjs";
    const { leerTabla } = (await import(/* @vite-ignore */ ruta)) as { leerTabla: (texto: string) => { filas: { variable: string; produccion: string }[] } };
    const filas = new Map(leerTabla(hoja).filas.map((f) => [f.variable, f.produccion]));
    for (const nombre of ["VITE_EVENTO_EMPRESA_PRECIO", "VITE_PREMIO_COSTO", "VITE_RETIRO_COSTO_ANTES"]) expect(filas.get(nombre), nombre).toBe("definida");
    expect(filas.get("VITE_EVENTO_EMPRESA_PERSONAS")).toBe("250");
    // El precio en bolivianos no se dice mientras no se pueda pagar así.
    expect(filas.get("VITE_EVENTO_EMPRESA_BS")).toBe("sin definir");
  });
});
