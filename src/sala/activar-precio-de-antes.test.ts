import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notaDeLaComision } from "../campana/comision";
import { HASTA_MS } from "../campana/precio-de-antes";
import { PREMIO, montarMundoDeActivar, type MundoDeActivar, type Registro } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * El cambio al precio fijo con la sala entera. Quien pagó viendo el precio de antes abre su campaña aunque la sala ya cobre el de ahora, también
 * si su pago llega un rato después del cambio. Un pago de ese monto hecho más tarde no alcanza.
 */
const EVENTO = "casa-andina-k7p2";
const DIA_MS = 86_400_000;
const COBRO = { EVENTO_EMPRESA_PRECIO: "6.99", EVENTO_EMPRESA_PERSONAS: "250", COSTO_PREMIO: "1.99", COSTO_RETIRO_ANTES: "0.50" };
const EN_MANO = { premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0", "0"] };
/** Lo que llega con el precio de ahora: 6,99 menos el costo del retiro. */
const LLEGA_AHORA = 64_900_000n;

let m: MundoDeActivar;

async function montar(hora: number): Promise<void> {
  vi.setSystemTime(hora);
  m = await montarMundoDeActivar(COBRO, { campana: "personas", hora });
  m.horizon.saldo = "5000.0000000";
}
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pago = (monto: string, cuandoMs: number): Registro => m.pagoCompleto(EVENTO, { monto, cuandoS: Math.floor(cuandoMs / 1000) });
async function activar(cambios: Record<string, unknown> = {}): Promise<{ estado: number; cuerpo: Record<string, unknown> }> {
  const r = await m.activar({ texto: JSON.stringify(m.campana(cambios)), sesion: m.organizadora.token });
  return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
}
const noPagada = (falta: bigint) => ({ estado: 402, cuerpo: { error: "no-pagada", falta: falta.toString(), nota: notaDeLaComision(EVENTO) } });

/** Cada campaña de antes, con lo que llegaba al pagarla. Las de dólares se armaban sin tamaño. */
const DE_ANTES: [string, Record<string, unknown>, string][] = [
  ["un premio chico, que pagaba el mínimo", { aforo: undefined, premios: ["200000000"] }, "1.0000000"],
  ["dos premios de 50", { aforo: undefined, premios: [String(PREMIO), String(PREMIO)] }, "1.5000000"],
  ["ocho premios de 500", { aforo: undefined, premios: Array(8).fill("5000000000") }, "79.5000000"],
  ["premio en mano para 150", { ...EN_MANO, aforo: 150 }, "2.5000000"],
  ["premio en mano para 300", { ...EN_MANO, aforo: 300 }, "4.5000000"],
];

describe("lo que se pagó con el precio de antes", () => {
  it.each(DE_ANTES)("%s: abre, pagada un día antes del cambio o el último rato en que vale", async (_como, cambios, llego) => {
    for (const cuando of [HASTA_MS - DIA_MS, HASTA_MS]) {
      await montar(HASTA_MS + 3_600_000);
      m.horizon.pagos = [pago(llego, cuando)];
      expect((await activar(cambios)).estado, String(cuando)).toBe(200);
    }
  });

  it("vale también si después se le puso el tamaño de ahora: es el mismo evento", async () => {
    await montar(HASTA_MS + 3_600_000);
    m.horizon.pagos = [pago("1.5000000", HASTA_MS - DIA_MS)];
    expect((await activar({ aforo: 250 })).estado).toBe(200);
  });

  it.each([250, undefined])("el premio en mano pagado para 150 vale aunque el borrador haya pasado por el armador de ahora (aforo %s)", async (aforo) => {
    await montar(HASTA_MS + 3_600_000);
    m.horizon.pagos = [pago("2.5000000", HASTA_MS - DIA_MS)];
    expect((await activar({ ...EN_MANO, aforo })).estado).toBe(200);
    await montar(HASTA_MS + DIA_MS);
    m.horizon.pagos = [pago("2.5000000", HASTA_MS + 1_000)];
    expect((await activar({ ...EN_MANO, aforo })).estado, "pagado más tarde").not.toBe(200);
  });

  it("(ataque) el mismo monto pagado más tarde no alcanza, y dice cuánto falta para el precio de ahora", async () => {
    await montar(HASTA_MS + DIA_MS);
    m.horizon.pagos = [pago("1.5000000", HASTA_MS + 1_000)];
    expect(await activar({ aforo: 250 })).toEqual(noPagada(LLEGA_AHORA - 15_000_000n));
    expect(m.portero.llamadas).toEqual([]);
  });

  it("(ataque) un pago de entonces que no alcanzaba no se completa con uno de más tarde al precio de antes", async () => {
    await montar(HASTA_MS + DIA_MS);
    m.horizon.pagos = [pago("1.0000000", HASTA_MS + 1_000), pago("0.5000000", HASTA_MS - 1_000)];
    expect(await activar({ aforo: 250 })).toEqual(noPagada(LLEGA_AHORA - 15_000_000n));
  });

  it("lo que se pagó entonces y lo que se suma después alcanzan juntos para el precio de ahora", async () => {
    await montar(HASTA_MS + DIA_MS);
    m.horizon.pagos = [pago("5.4900000", HASTA_MS + 1_000), pago("1.0000000", HASTA_MS - 1_000)];
    expect((await activar({ aforo: 250 })).estado).toBe(200);
  });

  it("una sin tamaño y sin pagar no se activa con el precio de antes ni con el de ahora: pide el tamaño", async () => {
    await montar(HASTA_MS + DIA_MS);
    expect(await activar({ aforo: undefined })).toEqual({ estado: 400, cuerpo: { error: "forma", campo: "aforo" } });
    m.horizon.pagos = [pago("6.4900000", HASTA_MS + 1_000)];
    expect(await activar({ aforo: undefined })).toEqual({ estado: 400, cuerpo: { error: "forma", campo: "aforo" } });
  });
});
