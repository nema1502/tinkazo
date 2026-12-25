import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HORA_DE_LA_PRUEBA, hashDePrueba, montarMundoDeActivar, type MundoDeActivar, type Registro } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/** El panel dice con qué transacciones pagó y la sala lee esas. Activar de nuevo el mismo texto devuelve la firma guardada. */
const EVENTO = "casa-andina-k7p2";
const PAGO = "ab".repeat(32);
const AHORA_S = Math.floor(HORA_DE_LA_PRUEBA / 1000);
let m: MundoDeActivar;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
  m = await montarMundoDeActivar({}, { campana: "personas" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const activar = (x: { cambios?: Record<string, unknown>; pagos?: unknown } = {}) =>
  m.activar({ texto: JSON.stringify(m.campana(x.cambios)), sesion: m.organizadora.token, ...(x.pagos === undefined ? {} : { pagos: x.pagos }) });
/** Una historia larga: pagos que la cuenta recibió después del suyo. */
const recibidos = (n: number): Registro[] => {
  const otra = Keypair.random().publicKey();
  return Array.from({ length: n }, () => ({ from: otra, to: m.organizadora.cuenta, monto: "0.0000001", nota: "1", cuandoS: AHORA_S - 60 }));
};

describe("el pago que dice el panel", () => {
  it("con una historia larga, la sala lee la transacción que dice el panel y activa", async () => {
    m.horizon.pagos = [...recibidos(700), m.pagoCompleto(EVENTO, { hash: PAGO })];
    expect((await activar({ pagos: [PAGO] })).status).toBe(200);
    expect(m.horizon.transaccionesPedidas).toEqual([PAGO]);
    expect(m.horizon.paginasPedidas).toBe(0);
  });

  it("sin decirlo, como un sitio de antes, se mira la historia y con la duda no se firma", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { hash: PAGO })];
    expect((await activar()).status).toBe(200);
    expect(m.horizon.transaccionesPedidas).toEqual([]);
    m = await montarMundoDeActivar({}, { campana: "personas" });
    m.horizon.pagos = [...recibidos(700), m.pagoCompleto(EVENTO, { hash: PAGO })];
    expect((await activar()).status).toBe(502);
  });

  it("dos pagos suman, y la misma transacción dicha dos veces, por fuera y por dentro, cuenta una", async () => {
    const mitad = (hash: string, interna?: string) => m.pagoCompleto(EVENTO, { monto: "0.7500000", hash, ...(interna ? { interna } : {}) });
    const adentro = "cd".repeat(32);
    m.horizon.pagos = [mitad(PAGO, adentro)];
    const r = await activar({ pagos: [PAGO, adentro, PAGO] });
    expect(r.status).toBe(402);
    expect(await r.json()).toMatchObject({ error: "no-pagada", falta: "7500000" });
    m.horizon.pagos = [mitad(PAGO, adentro), mitad("ef".repeat(32))];
    expect((await activar({ pagos: [adentro, "ef".repeat(32)] })).status).toBe(200);
  });

  it("las comprobaciones son las de siempre: de quién, a quién, qué activo, qué nota, si salió bien y cuándo", async () => {
    const malos: Partial<Registro>[] = [
      { from: Keypair.random().publicKey() },
      { to: Keypair.random().publicKey() },
      { codigo: "USDX" },
      { emisor: Keypair.random().publicKey() },
      { nota: "12345" },
      { tipoDeNota: "text" },
      { exitoso: false },
      { tipo: "create_account" },
      { cuandoS: AHORA_S - 31 * 86_400 },
    ];
    for (const malo of malos) {
      m = await montarMundoDeActivar({}, { campana: "personas" });
      m.horizon.pagos = [m.pagoCompleto(EVENTO, { hash: PAGO, ...malo })];
      expect((await activar({ pagos: [PAGO] })).status, JSON.stringify(malo)).toBe(402);
      expect(m.horizon.transaccionesPedidas).toEqual([PAGO]);
      expect(m.portero.llamadas).toHaveLength(0);
    }
  });

  it("si esa lectura no contesta o el hash es de otra cosa, queda la historia, y con la duda no se firma", async () => {
    m.horizon.transaccionesCaidas = true;
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { hash: PAGO })];
    expect((await activar({ pagos: [PAGO] })).status).toBe(200);
    m = await montarMundoDeActivar({}, { campana: "personas" });
    m.horizon.transaccionesCaidas = true;
    m.horizon.pagos = [...recibidos(700), m.pagoCompleto(EVENTO, { hash: PAGO })];
    expect((await activar({ pagos: [PAGO] })).status).toBe(502);
  });

  it("lo que no tiene forma de transacción no se pide, y se miran cuatro como mucho", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { hash: PAGO })];
    for (const pagos of ["texto", 7, null, ["../accounts", "AB", 3, {}]]) expect((await activar({ pagos })).status).toBe(200);
    expect(m.horizon.transaccionesPedidas).toEqual([]);
    m = await montarMundoDeActivar({}, { campana: "personas" });
    m.horizon.pagos = [m.pagoCompleto(EVENTO, { hash: PAGO })];
    await activar({ pagos: Array.from({ length: 30 }, (_, i) => hashDePrueba(900 + i)) });
    expect(m.horizon.transaccionesPedidas).toHaveLength(4);
  });
});

describe("activar de nuevo el mismo texto", () => {
  it("devuelve la firma guardada sin mirar la red, aunque el pago ya no se vea", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const primera = (await (await activar()).json()) as { firma: string };
    m.horizon.caido = true;
    const r = await activar();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(primera);
    // El portero se vuelve a mirar: un evento devuelto no se entrega otra vez.
    expect(m.portero.llamadas).toHaveLength(2);
    m.portero.modo = "devuelto";
    expect((await activar()).status).toBe(409);
  });

  it("los premios se miran igual: si ya no están en la cuenta lo dice, y si la red no contesta entrega la firma", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const primera = (await (await activar()).json()) as { firma: string };
    m.horizon.pagos = [...recibidos(700)];
    m.horizon.saldo = "99.0000000";
    const antes = m.portero.llamadas.length;
    const r = await activar();
    expect(r.status).toBe(402);
    expect(await r.json()).toMatchObject({ error: "sin-fondos", falta: expect.stringMatching(/^[1-9]\d*$/) as unknown });
    expect(m.portero.llamadas).toHaveLength(antes);
    m.horizon.caido = true;
    expect(await (await activar()).json()).toMatchObject(primera);
    m.horizon.caido = false;
    m.horizon.saldo = "1000.0000000";
    expect((await activar()).status).toBe(200);
    // Ni una página de la historia: el pago ya se vio la primera vez.
    expect(m.horizon.paginasPedidas).toBe(1);
  });

  it("otro texto del mismo evento, con más premios, mira la red de nuevo", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    expect((await activar()).status).toBe(200);
    m.horizon.caido = true;
    expect((await activar({ cambios: { premios: ["500000000"] } })).status).toBe(502);
  });

  it("una fila guardada con otra firma no se entrega: se comprueba el pago como la primera vez", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    expect((await activar()).status).toBe(200);
    m.mundo.ejecutar("cupos", "UPDATE campanas_de_cuenta SET firma = ?", "0".repeat(128));
    m.horizon.pagos = [];
    expect((await activar()).status).toBe(402);
  });
});
