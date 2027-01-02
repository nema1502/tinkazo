import { describe, expect, it, vi } from "vitest";
import * as comision from "../src/campana/comision.ts";
import * as red from "../src/campana/comision-red.ts";
import * as dolares from "../src/campana/personas-dolares.ts";
import { cuentaDePrueba } from "../src/campana/cuentas-de-prueba.ts";
import * as antes from "../src/campana/precio-de-antes.ts";
import * as evento from "../src/stellar/evento-config.ts";
import * as portero from "../src/stellar/pago-portero.ts";
import * as pagos from "../src/stellar/pagos.ts";
import * as retiro from "../src/stellar/retiro-config.ts";
import { informeDeComision, textoDelInforme } from "./campana-comision.mjs";

/** El guion con los archivos que arma la página: traen su tamaño y la hora como `abre_ms`. Paga lo mismo con premio en mano o en dólares. */
const modulos = { comision, dolares, red, evento, antes, retiro, pagos, portero };
const OPCIONES = { precio: "7", personas: "250", costo: "0.50", premio: "2", cuenta: cuentaDePrueba(2), cobros: cuentaDePrueba(1), portero: "", sitio: null };
const DEL_ARMADOR = { evento: "evento-uno", abre_ms: Date.parse("2027-02-21T14:00:00Z"), organizadora: cuentaDePrueba(5), identidad: "persona", aforo: 250 };
const informe = (datos) => informeDeComision({ ...DEL_ARMADOR, ...datos }, OPCIONES, { fetch: vi.fn(), modulos, sinRed: true });

describe("un archivo del armador", () => {
  it("con premio en mano se carga lo que cuesta el sorteo y nada más", async () => {
    const i = await informe({ premios: ["0", "0"], premio_en_mano: { es: "Auriculares", en: "Headphones" } });
    expect([i.comision, i.envios, i.aCargar]).toEqual([70_000_000n, 0n, 70_000_000n]);
    expect(textoDelInforme(i)).toContain("Cobro: 7,00, hasta 250 personas");
  });

  it("con premios en dólares se suman los premios y lo de mandarlos", async () => {
    const i = await informe({ premios: ["200000000", "200000000", "200000000"] });
    expect([i.comision, i.envios, i.aCargar]).toEqual([70_000_000n, 60_000_000n, 730_000_000n]);
  });

  it("con premios en cero que no son en mano no es una campaña", async () => {
    await expect(informe({ premios: ["0"] })).rejects.toThrow("forma de una campaña");
  });
});
