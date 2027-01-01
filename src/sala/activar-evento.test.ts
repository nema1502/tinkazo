import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notaDeLaComision } from "../campana/comision";
import { configDelEvento, leerParaActivar } from "../../workers/sala/src/activar";
import { leerTextoDeCampana } from "../../workers/sala/src/campana";
import { verificarFirma } from "../../workers/sala/src/firma";
import { HORA_SIN_EL_PRECIO_DE_ANTES, LLAVE_AUTO_PUBLICA, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * `POST /v1/activar` con premio en mano: la campaña se activa sola cuando la sala ve llegar lo que cuesta un sorteo, desde la cuenta de quien
 * organiza y con la nota de siempre. No paga nada más, no se le mira el saldo y lleva hasta 10 premios. El precio de estas pruebas (7) es un
 * número de ejemplo de la configuración, no un precio: con el costo de 0,50, la sala exige ver llegar 6,50.
 */
const EVENTO = "casa-andina-k7p2";
const CLIENTE = "cliente-de-prueba.apps.example.org";
const COBRO = { DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE, EVENTO_EMPRESA_PRECIO: "7", EVENTO_EMPRESA_PERSONAS: "250" };
const HORA = HORA_SIN_EL_PRECIO_DE_ANTES;
const EN_MANO = { identidad: "persona", premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0", "0"] };
const LLEGA = 65_000_000n;
const monto = (stroops: bigint): string => `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, "0")}`;

let m: MundoDeActivar;
/** Las direcciones que la sala le pidió a la red, en orden. */
let pedidas: string[];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA);
  m = await montarMundoDeActivar(COBRO, { hora: HORA });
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
  it("el cobro queda prendido con su precio y su tope de personas", () => {
    expect(configDelEvento(m.mundo.env as never)).toEqual({ precio: 70_000_000n, personas: 250 });
  });

  it("la pregunta pública de personas suma el evento", async () => {
    const r = await m.mundo.pedir("/v1/personas/estado");
    expect(await r.json()).toEqual({
      prendido: true,
      cliente: CLIENTE,
      evento: { precio: "70000000", personas: 250 },
    });
  });
});

describe("el lector", () => {
  const cobro = () => configDelEvento(m.mundo.env as never);
  const texto = (cambios: Record<string, unknown>) => JSON.stringify(m.campana(cambios));

  it("lee el premio en mano con su tamaño, hasta lo que se vende", () => {
    for (const aforo of [2, 150, 250]) {
      const leida = leerParaActivar(texto({ ...EN_MANO, aforo }), HORA, cobro());
      expect(leida, String(aforo)).toMatchObject({ ok: true, identidad: "persona", enMano: true, aforo, premios: [0n, 0n] });
      expect(leida, String(aforo)).not.toHaveProperty("soloDeAntes");
    }
  });

  it("sin tamaño, o con uno más grande, queda como una de antes del precio fijo", () => {
    for (const cambios of [EN_MANO, { ...EN_MANO, aforo: 300 }, { identidad: "persona" }]) {
      expect(leerParaActivar(texto(cambios), HORA, cobro()), JSON.stringify(cambios)).toMatchObject({ ok: true, soloDeAntes: true });
    }
  });

  it("lleva hasta 10 premios, todos en cero", () => {
    expect(leerParaActivar(texto({ ...EN_MANO, aforo: 150, premios: Array(10).fill("0") }), HORA, cobro())).toMatchObject({ ok: true });
    expect(leerParaActivar(texto({ ...EN_MANO, aforo: 150, premios: ["0"] }), HORA, cobro())).toMatchObject({ ok: true });
  });

  it("las demás reglas valen igual", () => {
    const base = { ...EN_MANO, aforo: 150 };
    expect(leerParaActivar(texto({ ...base, red: "testnet" }), HORA, cobro())).toEqual({ ok: false, error: "red", campo: "red" });
    expect(leerParaActivar(texto({ ...base, organizadora: null }), HORA, cobro())).toEqual({ ok: false, error: "forma", campo: "organizadora" });
    expect(leerParaActivar(texto({ ...base, entrada: "codigo" }), HORA, cobro())).toEqual({ ok: false, error: "forma", campo: "entrada" });
    expect(leerParaActivar(texto({ ...base, empresa: { nombre: "Tinkazo", logo: null, color: "verde" } }), HORA, cobro())).toEqual({
      ok: false,
      error: "forma",
      campo: "empresa.nombre",
    });
  });

  it("al activar, el premio en mano pasa por la regla estricta: una mitad de emoji suelta es forma y sesenta emojis entran", () => {
    const base = { ...EN_MANO, aforo: 150 };
    const sesenta = "\u{1F381}".repeat(60);
    expect(sesenta).toHaveLength(120);
    expect(leerParaActivar(texto({ ...base, premio_en_mano: { es: sesenta, en: sesenta } }), HORA, cobro())).toMatchObject({
      ok: true,
      enMano: true,
    });
    const otroMas = `${sesenta}\u{1F381}`;
    expect(leerParaActivar(texto({ ...base, premio_en_mano: { es: otroMas, en: "Headphones" } }), HORA, cobro())).toEqual({
      ok: false,
      error: "forma",
      campo: "premio_en_mano",
    });
    for (const premio of [{ es: "Auriculares\uD83D", en: "Headphones" }, { es: "Auriculares", en: "\uDE00Headphones" }]) {
      const conMitad = texto({ ...base, premio_en_mano: premio });
      expect(leerParaActivar(conMitad, HORA, cobro()), JSON.stringify(premio)).toEqual({ ok: false, error: "forma", campo: "premio_en_mano" });
      // La lectura de siempre, la de una campaña ya firmada que la sala abre, sigue aceptando la mitad suelta: solo activar la frena.
      expect(leerTextoDeCampana(conMitad, HORA), JSON.stringify(premio)).toMatchObject({ ok: true });
    }
  });
});

describe("activar un premio en mano", () => {
  it("con el pago del evento firma con la llave automática, y el texto firmado lleva el aforo", async () => {
    m.horizon.pagos = [pagoDe(LLEGA)];
    const r = await m.activar(pedido({ ...EN_MANO, aforo: 150 }));
    expect(r.status).toBe(200);
    const c = (await r.json()) as { texto: string; firma: string; evento: string; organizadora: string };
    expect(c.texto).toBe(JSON.stringify(m.campana({ ...EN_MANO, aforo: 150 })));
    expect(JSON.parse(c.texto)).toMatchObject({ identidad: "persona", aforo: 150, premios: ["0", "0"] });
    expect(verificarFirma(c.texto, c.firma, LLAVE_AUTO_PUBLICA)).toBe(true);
    expect(c.organizadora).toBe(m.organizadora.cuenta);
  });

  it("con lo firmado la sala crea una sala de personas que guarda el aforo", async () => {
    m.horizon.pagos = [pagoDe(LLEGA)];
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
    const r = await m.activar(pedido({ ...EN_MANO, aforo: 250 }));
    expect(r.status).toBe(402);
    expect(await r.json()).toEqual({ error: "no-pagada", falta: LLEGA.toString(), nota: notaDeLaComision(EVENTO) });
    expect(m.portero.llamadas).toEqual([]);
  });

  it("no pide más que el precio, y un centavo menos no alcanza", async () => {
    m.horizon.pagos = [pagoDe(LLEGA - 1n)];
    const casi = await m.activar(pedido({ ...EN_MANO, aforo: 150 }));
    expect(casi.status).toBe(402);
    expect(await casi.json()).toMatchObject({ falta: "1" });
    m.horizon.pagos = [pagoDe(LLEGA)];
    expect((await m.activar(pedido({ ...EN_MANO, aforo: 150 }))).status).toBe(200);
  });

  it("dos pagos que suman lo que falta alcanzan", async () => {
    m.horizon.pagos = [pagoDe(LLEGA - 20_000_000n, { cuandoS: Math.floor(HORA / 1000) - 60 }), pagoDe(20_000_000n)];
    expect((await m.activar(pedido({ ...EN_MANO, aforo: 150 }))).status).toBe(200);
  });

  it("no lee el saldo: con la cuenta vacía o sin existir, firma igual", async () => {
    m.horizon.pagos = [pagoDe(LLEGA)];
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
    m.horizon.pagos = [pagoDe(LLEGA)];
    expect((await m.activar(pedido({ ...EN_MANO, aforo: 150, premios: Array(10).fill("0") }))).status).toBe(200);
  });

  it("sin tamaño, o con más personas de las que se venden, da 400 forma con el campo aforo aunque esté pagado", async () => {
    m.horizon.pagos = [pagoDe(LLEGA)];
    for (const cambios of [EN_MANO, { ...EN_MANO, aforo: 300 }]) {
      const r = await m.activar(pedido(cambios));
      expect(r.status, JSON.stringify(cambios)).toBe(400);
      expect(await r.json()).toEqual({ error: "forma", campo: "aforo" });
    }
    expect(m.portero.llamadas).toEqual([]);
  });

  it("con las personas apagadas en la sala da 503 personas-apagadas sin mirar nada", async () => {
    m.mundo.env.DIFERIDA = "0";
    m.horizon.pagos = [pagoDe(LLEGA)];
    const r = await m.activar(pedido({ ...EN_MANO, aforo: 150 }));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "personas-apagadas" });
    expect(m.horizon.cuentasMiradas).toEqual([]);
  });
});
