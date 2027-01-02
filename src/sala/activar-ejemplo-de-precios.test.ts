import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CENTAVO, DOLAR, umbralPagado } from "../campana/comision";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { comisionTexto, premiosDelEjemplo } from "../comision-texto";
import { HORA_SIN_EL_PRECIO_DE_ANTES as HORA, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * El ejemplo de Precios (para dar 3 premios de 20 se pone tanto en total) contra lo que de verdad exige la sala al activar: con la cuenta vacía,
 * lo que falta para los premios y sus envíos más lo que ya se paga aparte tiene que dar el número que dice el texto.
 */
const PRECIO = { precio: "6.99", personas: "250", premio: "1.99", retiro: "0.50" };
const EVENTO = "casa-andina-k7p2";
const CONFIGURADA = {
  VITE_EVENTO_EMPRESA_PRECIO: PRECIO.precio,
  VITE_EVENTO_EMPRESA_PERSONAS: PRECIO.personas,
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: PRECIO.retiro,
  VITE_PREMIO_COSTO: PRECIO.premio,
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};

let m: MundoDeActivar;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA);
  m = await montarMundoDeActivar(
    { EVENTO_EMPRESA_PRECIO: PRECIO.precio, EVENTO_EMPRESA_PERSONAS: PRECIO.personas, COSTO_PREMIO: PRECIO.premio, COSTO_RETIRO: PRECIO.retiro },
    { campana: "personas", hora: HORA },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("el ejemplo de Precios contra la sala", () => {
  it("con la cuenta vacía, lo que falta más el servicio es el número del texto", async () => {
    const premios = premiosDelEjemplo();
    const servicio = 69_900_000n;
    const umbral = umbralPagado(servicio, 5_000_000n);
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { monto: `${umbral / DOLAR}.${(umbral % DOLAR).toString().padStart(7, "0")}` })];
    m.horizon.saldo = "0.0000000";
    const r = await m.activar({
      texto: JSON.stringify(m.campana({ premios: premios.map(String) })),
      sesion: m.organizadora.token,
    });
    expect(r.status).toBe(402);
    const cuerpo = (await r.json()) as { error: string; falta: string };
    expect(cuerpo.error).toBe("sin-fondos");
    const total = BigInt(cuerpo.falta) + servicio;
    const dicho = comisionTexto("es", CONFIGURADA)?.e ?? "";
    expect(dicho).toBe("72,96");
    expect(total).toBe(BigInt(dicho.replace(",", "")) * CENTAVO);
  });
});
