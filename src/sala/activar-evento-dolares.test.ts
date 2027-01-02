import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notaDeLaComision } from "../campana/comision";
import { HORA_SIN_EL_PRECIO_DE_ANTES as HORA, PREMIO, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * `POST /v1/activar` de una campaña con premios en dólares: paga lo mismo que una con premio en mano, sin importar cuánto reparte, y en su
 * cuenta tienen que estar los premios y lo de mandar cada uno. Los números de estas pruebas (7 y 2) son de ejemplo, no un precio.
 */
const EVENTO = "casa-andina-k7p2";
const COBRO = { EVENTO_EMPRESA_PRECIO: "7", EVENTO_EMPRESA_PERSONAS: "250", COSTO_PREMIO: "2" };
const LLEGA = 65_000_000n;
const monto = (stroops: bigint): string => `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, "0")}`;

let m: MundoDeActivar;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA);
  m = await montarMundoDeActivar(COBRO, { campana: "personas", hora: HORA });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pedido = (cambios: Record<string, unknown> = {}) => ({ texto: JSON.stringify(m.campana(cambios)), sesion: m.organizadora.token });
const pagoDe = (stroops: bigint) => m.pagoCompleto(EVENTO, { monto: monto(stroops) });

describe("una campaña con premios en dólares", () => {
  it("cuesta lo mismo con 1, 3 u 8 premios, chicos o grandes", async () => {
    m.horizon.saldo = "90000.0000000";
    for (const premios of [["10000000"], Array(3).fill("400000000"), Array(8).fill("100000000000")]) {
      m.horizon.pagos = [];
      const sinPago = await m.activar(pedido({ premios }));
      expect(await sinPago.json(), String(premios.length)).toEqual({ error: "no-pagada", falta: LLEGA.toString(), nota: notaDeLaComision(EVENTO) });
      m.horizon.pagos = [pagoDe(LLEGA)];
      expect((await m.activar(pedido({ premios }))).status, String(premios.length)).toBe(200);
    }
  });

  it("en la cuenta tienen que estar los premios más lo de mandar cada uno", async () => {
    m.horizon.pagos = [pagoDe(LLEGA)];
    m.horizon.saldo = "103.9999999";
    const casi = await m.activar(pedido());
    expect(casi.status).toBe(402);
    expect(await casi.json()).toEqual({ error: "sin-fondos", falta: "1" });
    m.horizon.saldo = "104.0000000";
    expect((await m.activar(pedido())).status).toBe(200);
  });

  it("sin tamaño, o con más personas de las que se venden, da 400 forma con el campo aforo", async () => {
    m.horizon.pagos = [pagoDe(LLEGA)];
    for (const aforo of [undefined, 300]) {
      const r = await m.activar(pedido({ aforo }));
      expect(r.status, String(aforo)).toBe(400);
      expect(await r.json()).toEqual({ error: "forma", campo: "aforo" });
    }
  });

  it("los topes siguen: hasta 8 premios, y una campaña de cuentas ya no se activa sola", async () => {
    const nueve = await m.activar(pedido({ premios: Array.from({ length: 9 }, () => PREMIO.toString()) }));
    expect(await nueve.json()).toEqual({ error: "forma", campo: "premios" });
    const cuentas = await m.activar(pedido({ identidad: undefined, aforo: undefined }));
    expect(cuentas.status).toBe(409);
    expect(await cuentas.json()).toEqual({ error: "cuentas-con-dolares" });
  });

  it("la sala que se crea con lo firmado limita a ese número de personas", async () => {
    m.horizon.pagos = [pagoDe(LLEGA)];
    const archivo = (await (await m.activar(pedido({ aforo: 250 }))).json()) as { texto: string; firma: string };
    const creada = await m.mundo.pedir("/v1/campana", { cuerpo: archivo });
    expect(creada.status).toBe(201);
    const { id } = (await creada.json()) as { id: string };
    expect(m.mundo.ejecutar(`sala:${id}`, "SELECT v FROM sala WHERE k = 'aforo'")).toEqual([{ v: "250" }]);
  });
});
