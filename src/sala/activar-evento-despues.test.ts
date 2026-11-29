import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HORA_DE_LA_PRUEBA, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Si el pago del evento entra y la activación falla, la campaña se puede activar después con el mismo pago: la sala suma lo que
 * ya llegó con la nota del evento en los últimos 30 días, y la firma de un mismo texto es siempre la misma. No hay devolución
 * automática y nunca se cobra de nuevo. Una fila por cada falla que puede pasar después de pagar. Los precios de estas pruebas
 * (7 y 12) son números de ejemplo de la configuración, no un precio.
 */
const EVENTO = "casa-andina-k7p2";
const CLIENTE = "cliente-de-prueba.apps.example.org";
const PRIMER_COBRO = {
  DIFERIDA: "1",
  GOOGLE_CLIENT_ID: CLIENTE,
  EVENTO_AL_PAGAR: "1",
  EVENTO_PRECIO_CHICO: "7",
  EVENTO_PRECIO_GRANDE: "12",
};
const EN_MANO = { identidad: "persona", premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0", "0"], aforo: 150 };
const DIA_MS = 86_400_000;

let m: MundoDeActivar;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
  m = await montarMundoDeActivar(PRIMER_COBRO);
  m.horizon.pagos = [m.pagoCompleto(EVENTO, { monto: "6.5000000" })];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pedido = (cambios: Record<string, unknown> = {}, sesion: string = m.organizadora.token) => ({
  texto: JSON.stringify(m.campana({ ...EN_MANO, ...cambios })),
  sesion,
});

/** Activa y devuelve el estado y el cuerpo. */
async function activar(cambios: Record<string, unknown> = {}, sesion?: string): Promise<{ estado: number; cuerpo: Record<string, unknown> }> {
  const r = await m.activar(pedido(cambios, sesion));
  return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
}

/** Después de la falla, el mismo pago activa: ninguna fila nueva en los pagos. */
async function activaConElMismoPago(): Promise<string> {
  expect(m.horizon.pagos).toHaveLength(1);
  const r = await activar();
  expect(r.estado).toBe(200);
  return String(r.cuerpo.firma);
}

describe("cada falla después de pagar, y el mismo pago activa en el intento siguiente", () => {
  it("el portero no contesta: 502 acceso", async () => {
    m.portero.modo = "corte";
    expect(await activar()).toEqual({ estado: 502, cuerpo: { error: "acceso" } });
    m.portero.modo = "ok";
    await activaConElMismoPago();
  });

  it("el portero rechaza: 502 acceso", async () => {
    m.portero.modo = "rechaza";
    expect((await activar()).cuerpo).toEqual({ error: "acceso" });
    m.portero.modo = "ok";
    await activaConElMismoPago();
  });

  it("la red no deja ver el pago: 502 red", async () => {
    m.horizon.caido = true;
    expect(await activar()).toEqual({ estado: 502, cuerpo: { error: "red" } });
    m.horizon.caido = false;
    await activaConElMismoPago();
  });

  it("no se pudo guardar en Tus campañas: 503 ocupado", async () => {
    const cupos = m.mundo.cupos() as unknown as Record<string, unknown>;
    cupos.guardarCampana = async () => {
      throw new Error("corte de prueba");
    };
    expect(await activar()).toEqual({ estado: 503, cuerpo: { error: "ocupado" } });
    delete cupos.guardarCampana;
    await activaConElMismoPago();
  });

  it("el tope del día del portero: 429, y más tarde activa", async () => {
    m.portero.modo = "cupo";
    const r = await m.activar(pedido());
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "cupo-portero" });
    expect(Number(r.headers.get("Retry-After"))).toBeGreaterThan(0);
    m.portero.modo = "ok";
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 20 * 60_000);
    await activaConElMismoPago();
  });

  it("la sesión venció: 401 sesion, y al entrar de nuevo activa", async () => {
    expect(await activar({}, "tok_vencida_xxxxxxxxxxxxxxxxxxxxxxxx")).toEqual({ estado: 401, cuerpo: { error: "sesion" } });
    await activaConElMismoPago();
  });

  it("las personas se apagaron en la sala: 503 personas-apagadas, y al prenderlas activa", async () => {
    m.mundo.env.DIFERIDA = "0";
    expect(await activar()).toEqual({ estado: 503, cuerpo: { error: "personas-apagadas" } });
    m.mundo.env.DIFERIDA = "1";
    await activaConElMismoPago();
  });

  it("la sala firmó y crear la sala falla: el mismo archivo crea la sala después, y activar de nuevo da la misma firma", async () => {
    const primera = (await (await m.activar(pedido())).json()) as { texto: string; firma: string };
    m.mundo.fallas.crearCampana = "corte";
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: primera })).status).toBe(503);
    m.mundo.fallas.crearCampana = "no";
    expect(await activaConElMismoPago()).toBe(primera.firma);
    const creada = await m.mundo.pedir("/v1/campana", { cuerpo: primera });
    expect(creada.status).toBe(201);
  });
});

describe("el mismo pago vale para ese evento", () => {
  it("repetir da la misma firma, y no se le pide nada más", async () => {
    const a = await activaConElMismoPago();
    const b = await activaConElMismoPago();
    expect(b).toBe(a);
  });

  it("a los 6 días sigue valiendo", async () => {
    const lejos = { cierra_ms: HORA_DE_LA_PRUEBA + 6 * DIA_MS + 12 * 3_600_000, sorteo_ms: HORA_DE_LA_PRUEBA + 6 * DIA_MS + 13 * 3_600_000 };
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 6 * DIA_MS);
    expect((await activar(lejos)).estado).toBe(200);
  });

  it("agrandar el tamaño después de pagar pide solo la diferencia, y con ella activa", async () => {
    const grande = await activar({ aforo: 300 });
    expect(grande).toMatchObject({ estado: 402, cuerpo: { error: "no-pagada", falta: "50000000" } });
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { monto: "5.0000000", cuandoS: Math.floor(HORA_DE_LA_PRUEBA / 1000) - 60 }), ...m.horizon.pagos];
    expect((await activar({ aforo: 300 })).estado).toBe(200);
  });
});
