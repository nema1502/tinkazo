import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comisionDe, notaDeLaComision, umbralPagado } from "../campana/comision";
import { COMISION_DE_DOS, HORA_DE_LA_PRUEBA, PREMIO, UMBRAL_DE_DOS, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * `POST /v1/activar` con el segundo cobro del evento: la campaña de personas con premios en dólares paga el evento de su tamaño
 * además de la comisión de siempre, en un solo pago y con la misma nota. Los fondos que exige son los de hoy (premios más
 * envíos). Con el segundo cobro apagado cobra lo de hoy aunque el texto traiga el aforo, y la sala igual limita a ese número.
 * Los precios de estas pruebas (7 y 12) son números de ejemplo de la configuración, no un precio.
 */
const EVENTO = "casa-andina-k7p2";
const CLIENTE = "cliente-de-prueba.apps.example.org";
const PRECIOS = { EVENTO_PRECIO_CHICO: "7", EVENTO_PRECIO_GRANDE: "12" };
const SEGUNDO = { DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE, EVENTO_AL_PAGAR: "0", EVENTO_CON_DOLARES: "1", ...PRECIOS };
const SOLO_EL_PRIMERO = { DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE, EVENTO_AL_PAGAR: "1", EVENTO_CON_DOLARES: "0", ...PRECIOS };
const COSTO = 5_000_000n;
const SIETE = 70_000_000n;
const DOCE = 120_000_000n;
const monto = (stroops: bigint): string => `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, "0")}`;

let m: MundoDeActivar;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pedido = (cambios: Record<string, unknown>) => ({ texto: JSON.stringify(m.campana(cambios)), sesion: m.organizadora.token });
const pagoDe = (stroops: bigint) => m.pagoCompleto(EVENTO, { monto: monto(stroops) });

describe("con el segundo cobro prendido", () => {
  beforeEach(async () => {
    m = await montarMundoDeActivar(SEGUNDO);
  });

  it("la comisión y el evento viajan en un solo pago: con dos premios de 50 y 150 personas llegan 8,50", async () => {
    const llega = umbralPagado(COMISION_DE_DOS + SIETE, COSTO);
    expect(llega).toBe(85_000_000n);
    const sinPago = await m.activar(pedido({ identidad: "persona", aforo: 150 }));
    expect(sinPago.status).toBe(402);
    expect(await sinPago.json()).toEqual({ error: "no-pagada", falta: llega.toString(), nota: notaDeLaComision(EVENTO) });
    m.horizon.pagos = [pagoDe(llega)];
    const r = await m.activar(pedido({ identidad: "persona", aforo: 150 }));
    expect(r.status).toBe(200);
    expect(JSON.parse(((await r.json()) as { texto: string }).texto)).toMatchObject({ identidad: "persona", aforo: 150 });
  });

  it("con 300 personas suma el precio grande", async () => {
    m.horizon.pagos = [pagoDe(umbralPagado(COMISION_DE_DOS + DOCE, COSTO) - 1n)];
    const casi = await m.activar(pedido({ identidad: "persona", aforo: 300 }));
    expect(casi.status).toBe(402);
    expect(await casi.json()).toMatchObject({ error: "no-pagada", falta: "1" });
  });

  it("el pago de la comisión sola no alcanza: falta el evento", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await m.activar(pedido({ identidad: "persona", aforo: 150 }));
    expect(r.status).toBe(402);
    expect(await r.json()).toMatchObject({ error: "no-pagada", falta: SIETE.toString() });
  });

  it("los fondos son los de hoy: premios más envíos", async () => {
    m.horizon.pagos = [pagoDe(umbralPagado(COMISION_DE_DOS + SIETE, COSTO))];
    m.horizon.saldo = "100.9999999";
    const casi = await m.activar(pedido({ identidad: "persona", aforo: 150 }));
    expect(casi.status).toBe(402);
    expect(await casi.json()).toEqual({ error: "sin-fondos", falta: "1" });
    m.horizon.saldo = "101.0000000";
    expect((await m.activar(pedido({ identidad: "persona", aforo: 150 }))).status).toBe(200);
  });

  it("con tres premios de 40 y el ejemplo de 7 el servicio es 9,40", async () => {
    const tres = [400_000_000n, 400_000_000n, 400_000_000n];
    const servicio = comisionDe(tres, 200n, 15_000_000n) + SIETE;
    expect(servicio).toBe(94_000_000n);
    m.horizon.pagos = [pagoDe(umbralPagado(servicio, COSTO))];
    expect((await m.activar(pedido({ identidad: "persona", aforo: 150, premios: tres.map(String) }))).status).toBe(200);
  });

  it("sin aforo, o con uno sin precio, da 400 forma con el campo aforo sin mirar la red", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    for (const cambios of [{ identidad: "persona" }, { identidad: "persona", aforo: 200 }]) {
      const r = await m.activar(pedido(cambios));
      expect(r.status, JSON.stringify(cambios)).toBe(400);
      expect(await r.json()).toEqual({ error: "forma", campo: "aforo" });
    }
    expect(m.horizon.cuentasMiradas).toEqual([]);
  });

  it("el premio en mano sigue sin activarse solo: su cobro está apagado", async () => {
    const r = await m.activar(pedido({ identidad: "persona", premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0"], aforo: 150 }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "forma", campo: "premio_en_mano" });
  });

  it("una campaña de cuentas ya no se activa sola: 409 cuentas-con-dolares", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const r = await m.activar(pedido({}));
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "cuentas-con-dolares" });
  });

  it("los topes de una campaña de personas con dólares siguen: hasta 8 premios", async () => {
    const nueve = Array.from({ length: 9 }, () => PREMIO.toString());
    const r = await m.activar(pedido({ identidad: "persona", aforo: 150, premios: nueve }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "forma", campo: "premios" });
  });
});

describe("con el segundo cobro apagado y el aforo en el texto", () => {
  beforeEach(async () => {
    m = await montarMundoDeActivar(SOLO_EL_PRIMERO);
  });

  it("cobra la comisión de hoy", async () => {
    const sinPago = await m.activar(pedido({ identidad: "persona", aforo: 150 }));
    expect(await sinPago.json()).toEqual({ error: "no-pagada", falta: UMBRAL_DE_DOS.toString(), nota: notaDeLaComision(EVENTO) });
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    expect((await m.activar(pedido({ identidad: "persona", aforo: 150 }))).status).toBe(200);
  });

  it("y la sala que se crea con lo firmado igual limita a ese número", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const archivo = (await (await m.activar(pedido({ identidad: "persona", aforo: 150 }))).json()) as { texto: string; firma: string };
    const creada = await m.mundo.pedir("/v1/campana", { cuerpo: archivo });
    expect(creada.status).toBe(201);
    const { id } = (await creada.json()) as { id: string };
    expect(m.mundo.ejecutar(`sala:${id}`, "SELECT v FROM sala WHERE k = 'aforo'")).toEqual([{ v: "150" }]);
  });
});
