import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { configDeActivar, configDelEvento } from "../../workers/sala/src/activar";

/**
 * El cobro del evento nace apagado en el archivo de la sala: los dos interruptores en "0" y los precios vacíos, después de
 * `PORTERO_URL`. Con el archivo tal cual, la activación sigue prendida y el cobro del evento no existe. La hoja de operación dice
 * las cuatro variables de la sala con el valor que trae su archivo, y las cuatro del sitio con `sin definir`.
 */
const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const NOMBRES = ["EVENTO_AL_PAGAR", "EVENTO_CON_DOLARES", "EVENTO_PRECIO_CHICO", "EVENTO_PRECIO_GRANDE"] as const;

/** Las variables del archivo de la sala, en orden, tal como se despliegan. */
function variablesDelArchivo(): [string, string][] {
  const vars: [string, string][] = [];
  for (const linea of leer("workers/sala/wrangler.toml").split(/\r?\n/u)) {
    const valor = /^([A-Z_]+)\s*=\s*"([^"]*)"/u.exec(linea);
    if (valor?.[1] !== undefined) vars.push([valor[1], valor[2] ?? ""]);
  }
  return vars;
}

describe("el archivo de la sala", () => {
  it("trae los dos interruptores en 0 y los precios vacíos, justo después de PORTERO_URL", () => {
    const vars = variablesDelArchivo();
    const nombres = vars.map(([n]) => n);
    const desde = nombres.indexOf("PORTERO_URL");
    expect(desde).toBeGreaterThan(-1);
    expect(vars.slice(desde + 1, desde + 5)).toEqual([
      ["EVENTO_AL_PAGAR", "0"],
      ["EVENTO_CON_DOLARES", "0"],
      ["EVENTO_PRECIO_CHICO", ""],
      ["EVENTO_PRECIO_GRANDE", ""],
    ]);
    for (const nombre of NOMBRES) expect(nombres.filter((n) => n === nombre), nombre).toHaveLength(1);
  });

  it("con el archivo tal cual, la activación sigue prendida y el cobro del evento no existe", () => {
    const env = { ...Object.fromEntries(variablesDelArchivo()) };
    expect(configDeActivar(env)).not.toBeNull();
    expect(configDelEvento(env)).toBeNull();
  });
});

describe("la hoja de operación", () => {
  const hoja = leer("docs/operacion.md");

  it("dice las cuatro variables de la sala con el valor que trae su archivo", () => {
    const delArchivo = Object.fromEntries(variablesDelArchivo());
    for (const nombre of NOMBRES) {
      const fila = hoja.split(/\r?\n/u).find((l) => l.startsWith(`| \`${nombre}\` |`));
      expect(fila, nombre).toBeDefined();
      expect(fila, nombre).toContain(`| \`"${delArchivo[nombre]}"\` |`);
    }
  });

  it("trae las cuatro del sitio en la tabla de banderas, sin definir", async () => {
    // El mismo lector de la tabla que usa la vigilancia de las banderas.
    const ruta = "../../scripts/lib/banderas.mjs";
    const { leerTabla } = (await import(/* @vite-ignore */ ruta)) as {
      leerTabla: (texto: string) => { encontrada: boolean; filas: { variable: string; produccion: string }[] };
    };
    const { encontrada, filas } = leerTabla(hoja);
    expect(encontrada).toBe(true);
    for (const nombre of NOMBRES) {
      const fila = filas.find((f) => f.variable === `VITE_${nombre}`);
      expect(fila, nombre).toBeDefined();
      expect(fila?.produccion, nombre).toBe("sin definir");
    }
  });

  it("los ejemplos de la cuenta usan números que no son un precio, y lo dicen", () => {
    const apartado = hoja.slice(hoja.indexOf("### El cobro del evento"), hoja.indexOf("## El cobro a las campañas de empresa"));
    expect(apartado).toContain("Con los precios en 7 y 12, que son números de ejemplo y no un precio");
    expect(apartado).toContain("| Premio en mano, hasta 150 | 7,00 | | | 7,00 | 6,50 |");
  });
});
