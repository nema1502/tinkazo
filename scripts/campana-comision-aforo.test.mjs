import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import * as comision from "../src/campana/comision.ts";
import * as red from "../src/campana/comision-red.ts";
import * as dolares from "../src/campana/personas-dolares.ts";
import { cuentaDePrueba } from "../src/campana/cuentas-de-prueba.ts";
import * as config from "../src/stellar/comision-config.ts";
import * as portero from "../src/stellar/pago-portero.ts";
import * as pagos from "../src/stellar/pagos.ts";
import * as retiro from "../src/stellar/retiro-config.ts";
import { MENSAJE_DEL_AFORO, SALIDA, informeDeComision } from "./campana-comision.mjs";

/**
 * El guion de quien activa campañas no sabe calcular el costo del evento: con un archivo que trae `aforo` se niega y sale con 1,
 * sin mirar la red. Nunca informa un monto con la cuenta de siempre para una campaña que puede pagar más.
 */
const modulos = { comision, dolares, red, config, retiro, pagos, portero };
const OPCIONES = { pb: "200", minimo: "1.50", costo: "0.50", cuenta: cuentaDePrueba(2), cobros: cuentaDePrueba(1), portero: null, sitio: null };
const CAMPANA = {
  evento: "evento-uno",
  premios: ["1200000000"],
  abreMs: Date.parse("2026-11-21T14:00:00Z"),
  organizadora: cuentaDePrueba(5),
  identidad: "persona",
};
const guion = fileURLToPath(new URL("./campana-comision.mjs", import.meta.url));

describe("un archivo con aforo", () => {
  it("el informe se niega sin mirar la red, con el campo como esté", async () => {
    for (const aforo of [150, 300, 200, null, "150"]) {
      const f = vi.fn();
      await expect(informeDeComision({ ...CAMPANA, aforo }, OPCIONES, { fetch: f, modulos, sinRed: false })).rejects.toThrow(MENSAJE_DEL_AFORO);
      expect(f).not.toHaveBeenCalled();
    }
  });

  it("sin el campo el informe es el de siempre", async () => {
    const i = await informeDeComision(CAMPANA, OPCIONES, { fetch: vi.fn(), modulos, sinRed: true });
    expect(i.comision).toBe(24_000_000n);
  });

  it("el guion sale con 1 y dice que esa campaña paga el evento, suelta o firmada", () => {
    const carpeta = mkdtempSync(join(tmpdir(), "campana-aforo-"));
    try {
      for (const [nombre, contenido] of [
        ["suelta.json", { ...CAMPANA, aforo: 150 }],
        ["firmada.json", { texto: JSON.stringify({ ...CAMPANA, aforo: 300 }), firma: "F" }],
      ]) {
        const archivo = join(carpeta, nombre);
        writeFileSync(archivo, JSON.stringify(contenido));
        let salida = 0;
        let error = "";
        try {
          execFileSync(process.execPath, [guion, archivo, "--sin-red", "--pb", "200", "--minimo", "1.50", "--costo", "0.50"], { stdio: "pipe", encoding: "utf8" });
        } catch (e) {
          salida = e.status;
          error = String(e.stderr);
        }
        expect(salida, nombre).toBe(SALIDA.uso);
        expect(error, nombre).toContain(MENSAJE_DEL_AFORO);
      }
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  });
});
