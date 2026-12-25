import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notaDeLaComision } from "../campana/comision";
import { configDelEvento, leerParaActivar } from "../../workers/sala/src/activar";
import { leerTextoDeCampana } from "../../workers/sala/src/campana";
import { verificarFirma } from "../../workers/sala/src/firma";
import { HORA_DE_LA_PRUEBA, LLAVE_AUTO_PUBLICA, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * `POST /v1/activar` con el primer cobro del evento prendido: la campaña de personas con premio en mano se activa sola cuando
 * la sala ve llegar el pago del evento de su tamaño, desde la cuenta de quien organiza y con la nota de siempre. No paga nada
 * más, no se le mira el saldo y lleva hasta 10 premios. Los precios de estas pruebas (7 y 12) son números de ejemplo de la
 * configuración, no un precio: con el costo de 0,50, la sala exige ver llegar 6,50 y 11,50.
 */
const EVENTO = "casa-andina-k7p2";
const CLIENTE = "cliente-de-prueba.apps.example.org";
const PRIMER_COBRO = {
  DIFERIDA: "1",
  GOOGLE_CLIENT_ID: CLIENTE,
  EVENTO_AL_PAGAR: "1",
  EVENTO_CON_DOLARES: "0",
  EVENTO_PRECIO_CHICO: "7",
  EVENTO_PRECIO_GRANDE: "12",
};
const EN_MANO = { identidad: "persona", premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0", "0"] };
const LLEGA_DEL_CHICO = 65_000_000n;
const LLEGA_DEL_GRANDE = 115_000_000n;
const monto = (stroops: bigint): string => `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, "0")}`;

let m: MundoDeActivar;
/** Las direcciones que la sala le pidió a la red, en orden. */
let pedidas: string[];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
  m = await montarMundoDeActivar(PRIMER_COBRO);
  pedidas = [];
  const previo = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    pedidas.push(String(url));
    return previo(url, init);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pedido = (cambios: Record<string, unknown>) => ({ texto: JSON.stringify(m.campana(cambios)), sesion: m.organizadora.token });
const pagoDe = (stroops: bigint, cambios: Record<string, unknown> = {}) => m.pagoCompleto(EVENTO, { monto: monto(stroops), ...cambios });

describe("la configuración", () => {
  it("el cobro del evento queda prendido con sus dos precios", () => {
    expect(configDelEvento(m.mundo.env as never)).toEqual({ enMano: true, conDolares: false, precios: { 150: 70_000_000n, 300: 120_000_000n } });
  });

  it("la pregunta pública de personas suma el evento", async () => {
    const r = await m.mundo.pedir("/v1/personas/estado");
    expect(await r.json()).toEqual({
      prendido: true,
      cliente: CLIENTE,
      evento: { en_mano: true, con_dolares: false, chico: "70000000", grande: "120000000" },
    });
  });
});

describe("el lector", () => {
  const cobro = () => configDelEvento(m.mundo.env as never);
  const texto = (cambios: Record<string, unknown>) => JSON.stringify(m.campana(cambios));

  it("con 150 o 300 lee el premio en mano y suma enMano y el precio del evento", () => {
    const chico = leerParaActivar(texto({ ...EN_MANO, aforo: 150 }), HORA_DE_LA_PRUEBA, cobro());
    expect(chico).toMatchObject({ ok: true, identidad: "persona", enMano: true, precioDelEvento: 70_000_000n, premios: [0n, 0n] });
    const grande = leerParaActivar(texto({ ...EN_MANO, aforo: 300 }), HORA_DE_LA_PRUEBA, cobro());
    expect(grande).toMatchObject({ ok: true, enMano: true, precioDelEvento: 120_000_000n });
  });

  it("sin aforo, o con uno que no tiene precio, es forma con el campo aforo", () => {
    for (const cambios of [EN_MANO, { ...EN_MANO, aforo: 200 }, { ...EN_MANO, aforo: 2 }]) {
      expect(leerParaActivar(texto(cambios), HORA_DE_LA_PRUEBA, cobro()), JSON.stringify(cambios)).toEqual({ ok: false, error: "forma", campo: "aforo" });
    }
  });

  it("lleva hasta 10 premios, todos en cero", () => {
    expect(leerParaActivar(texto({ ...EN_MANO, aforo: 150, premios: Array(10).fill("0") }), HORA_DE_LA_PRUEBA, cobro())).toMatchObject({ ok: true });
    expect(leerParaActivar(texto({ ...EN_MANO, aforo: 150, premios: ["0"] }), HORA_DE_LA_PRUEBA, cobro())).toMatchObject({ ok: true });
  });

  it("las demás reglas valen igual", () => {
    const base = { ...EN_MANO, aforo: 150 };
    expect(leerParaActivar(texto({ ...base, red: "testnet" }), HORA_DE_LA_PRUEBA, cobro())).toEqual({ ok: false, error: "red", campo: "red" });
    expect(leerParaActivar(texto({ ...base, organizadora: null }), HORA_DE_LA_PRUEBA, cobro())).toEqual({ ok: false, error: "forma", campo: "organizadora" });
    expect(leerParaActivar(texto({ ...base, entrada: "codigo" }), HORA_DE_LA_PRUEBA, cobro())).toEqual({ ok: false, error: "forma", campo: "entrada" });
    expect(leerParaActivar(texto({ ...base, empresa: { nombre: "Tinkazo", logo: null, color: "verde" } }), HORA_DE_LA_PRUEBA, cobro())).toEqual({
      ok: false,
      error: "forma",
      campo: "empresa.nombre",
    });
  });

  it("al activar, el premio en mano pasa por la regla estricta: una mitad de emoji suelta es forma y sesenta emojis entran", () => {
    const base = { ...EN_MANO, aforo: 150 };
    const sesenta = "\u{1F381}".repeat(60);
    expect(sesenta).toHaveLength(120);
    expect(leerParaActivar(texto({ ...base, premio_en_mano: { es: sesenta, en: sesenta } }), HORA_DE_LA_PRUEBA, cobro())).toMatchObject({
      ok: true,
      enMano: true,
    });
    const otroMas = `${sesenta}\u{1F381}`;
    expect(leerParaActivar(texto({ ...base, premio_en_mano: { es: otroMas, en: "Headphones" } }), HORA_DE_LA_PRUEBA, cobro())).toEqual({
      ok: false,
      error: "forma",
      campo: "premio_en_mano",
    });
    for (const premio of [{ es: "Auriculares\uD83D", en: "Headphones" }, { es: "Auriculares", en: "\uDE00Headphones" }]) {
      const conMitad = texto({ ...base, premio_en_mano: premio });
      expect(leerParaActivar(conMitad, HORA_DE_LA_PRUEBA, cobro()), JSON.stringify(premio)).toEqual({ ok: false, error: "forma", campo: "premio_en_mano" });
      // La lectura de siempre, la de una campaña ya firmada que la sala abre, sigue aceptando la mitad suelta: solo activar la frena.
      expect(leerTextoDeCampana(conMitad, HORA_DE_LA_PRUEBA), JSON.stringify(premio)).toMatchObject({ ok: true });
    }
  });

  it("una campaña de cuentas y una de dólares se leen como siempre: el segundo cobro está apagado", () => {
    for (const cambios of [{}, { identidad: "persona" }, { identidad: "persona", aforo: 150 }]) {
      expect(leerParaActivar(texto(cambios), HORA_DE_LA_PRUEBA, cobro()), JSON.stringify(cambios)).toEqual(leerParaActivar(texto(cambios), HORA_DE_LA_PRUEBA));
    }
  });
});

describe("activar un premio en mano", () => {
  it("con el pago del evento firma con la llave automática, y el texto firmado lleva el aforo", async () => {
    m.horizon.pagos = [pagoDe(LLEGA_DEL_CHICO)];
    const r = await m.activar(pedido({ ...EN_MANO, aforo: 150 }));
    expect(r.status).toBe(200);
    const c = (await r.json()) as { texto: string; firma: string; evento: string; organizadora: string };
    expect(c.texto).toBe(JSON.stringify(m.campana({ ...EN_MANO, aforo: 150 })));
    expect(JSON.parse(c.texto)).toMatchObject({ identidad: "persona", aforo: 150, premios: ["0", "0"] });
    expect(verificarFirma(c.texto, c.firma, LLAVE_AUTO_PUBLICA)).toBe(true);
    expect(c.organizadora).toBe(m.organizadora.cuenta);
  });

  it("con lo firmado la sala crea una sala de personas que guarda el aforo", async () => {
    m.horizon.pagos = [pagoDe(LLEGA_DEL_CHICO)];
    const archivo = (await (await m.activar(pedido({ ...EN_MANO, aforo: 150 }))).json()) as { texto: string; firma: string };
    const creada = await m.mundo.pedir("/v1/campana", { cuerpo: archivo });
    expect(creada.status).toBe(201);
    const { id } = (await creada.json()) as { id: string };
    expect(m.mundo.ejecutar(`sala:${id}`, "SELECT k, v FROM sala WHERE k IN ('identidad', 'aforo') ORDER BY k")).toEqual([
      { k: "aforo", v: "150" },
      { k: "identidad", v: "persona" },
    ]);
  });

  it("sin pago da 402 no-pagada con lo que tiene que llegar y la nota, y no llama al portero", async () => {
    for (const [aforo, llega] of [[150, LLEGA_DEL_CHICO], [300, LLEGA_DEL_GRANDE]] as const) {
      const r = await m.activar(pedido({ ...EN_MANO, aforo }));
      expect(r.status).toBe(402);
      expect(await r.json()).toEqual({ error: "no-pagada", falta: llega.toString(), nota: notaDeLaComision(EVENTO) });
    }
    expect(m.portero.llamadas).toEqual([]);
  });

  it("el pago del chico con el texto del grande pide la diferencia, y con ella firma", async () => {
    m.horizon.pagos = [pagoDe(LLEGA_DEL_CHICO)];
    const r = await m.activar(pedido({ ...EN_MANO, aforo: 300 }));
    expect(r.status).toBe(402);
    expect(await r.json()).toEqual({ error: "no-pagada", falta: (LLEGA_DEL_GRANDE - LLEGA_DEL_CHICO).toString(), nota: notaDeLaComision(EVENTO) });
    m.horizon.pagos = [pagoDe(LLEGA_DEL_GRANDE - LLEGA_DEL_CHICO, { cuandoS: Math.floor(HORA_DE_LA_PRUEBA / 1000) - 60 }), pagoDe(LLEGA_DEL_CHICO)];
    expect((await m.activar(pedido({ ...EN_MANO, aforo: 300 }))).status).toBe(200);
  });

  it("no pide más que el evento: sin la comisión mínima, y un centavo menos no alcanza", async () => {
    m.horizon.pagos = [pagoDe(LLEGA_DEL_CHICO - 1n)];
    const casi = await m.activar(pedido({ ...EN_MANO, aforo: 150 }));
    expect(casi.status).toBe(402);
    expect(await casi.json()).toMatchObject({ falta: "1" });
    m.horizon.pagos = [pagoDe(LLEGA_DEL_CHICO)];
    expect((await m.activar(pedido({ ...EN_MANO, aforo: 150 }))).status).toBe(200);
  });

  it("no lee el saldo: con la cuenta vacía o sin existir, firma igual", async () => {
    m.horizon.pagos = [pagoDe(LLEGA_DEL_CHICO)];
    for (const saldo of ["0.0000000", null]) {
      m.horizon.saldo = saldo;
      pedidas = [];
      // Un texto distinto cada vez: el mismo devuelve su firma guardada sin mirar la red.
      expect((await m.activar(pedido({ ...EN_MANO, aforo: 150, lugar: { es: `Sala ${saldo}`, en: `Room ${saldo}` } }))).status, String(saldo)).toBe(200);
      const deHorizon = pedidas.filter((u) => u.startsWith("https://horizon.stellar.org/"));
      expect(deHorizon.length).toBeGreaterThan(0);
      expect(deHorizon.every((u) => new URL(u).pathname.endsWith("/payments")), deHorizon.join(" ")).toBe(true);
    }
  });

  it("lleva hasta 10 premios", async () => {
    m.horizon.pagos = [pagoDe(LLEGA_DEL_CHICO)];
    expect((await m.activar(pedido({ ...EN_MANO, aforo: 150, premios: Array(10).fill("0") }))).status).toBe(200);
  });

  it("sin aforo, o con 200, da 400 forma con el campo aforo sin mirar la red", async () => {
    m.horizon.pagos = [pagoDe(LLEGA_DEL_GRANDE)];
    for (const cambios of [EN_MANO, { ...EN_MANO, aforo: 200 }]) {
      const r = await m.activar(pedido(cambios));
      expect(r.status, JSON.stringify(cambios)).toBe(400);
      expect(await r.json()).toEqual({ error: "forma", campo: "aforo" });
    }
    expect(m.horizon.cuentasMiradas).toEqual([]);
  });

  it("con las personas apagadas en la sala da 503 personas-apagadas sin mirar nada", async () => {
    m.mundo.env.DIFERIDA = "0";
    m.horizon.pagos = [pagoDe(LLEGA_DEL_CHICO)];
    const r = await m.activar(pedido({ ...EN_MANO, aforo: 150 }));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "personas-apagadas" });
    expect(m.horizon.cuentasMiradas).toEqual([]);
  });

  it("la campaña de personas con dólares sigue cobrando la comisión de hoy, con el aforo o sin él", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    expect((await m.activar(pedido({ identidad: "persona" }))).status).toBe(200);
    expect((await m.activar(pedido({ identidad: "persona", aforo: 300 }))).status).toBe(200);
  });
});
