// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El QR de quien mira desde el resultado en grande (`pantalla.ts`, el botón del espectador): con una campaña lleva la
 * marca de que la sala muestra todos los premios en un solo show (`c: 1`), como el de la espera, y el celular que lo
 * escanea encadena los giros de la ruleta igual que la sala (issue 424). Con el sorteo de a uno, sin la marca. Sin guardar
 * todavía, con la marca de que la sala ya mostró quién gana (`f: 1`, issue 573).
 */

const h = vi.hoisted(() => ({
  campana: false,
  preguntas: [] as unknown[][],
  datos: null as Record<string, unknown> | null,
}));

vi.mock("../enlace-corto", () => ({ acortar: async () => null, enlaceParaElQr: async () => ({ ahora: "", despues: Promise.resolve(null) }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => false }));
vi.mock("./logo-sorteo", () => ({ piezaEnGrande: () => null }));
vi.mock("./sorteo-de-campana", () => ({
  sorteoDeCampana: (...a: unknown[]) => {
    h.preguntas.push(a);
    return h.campana;
  },
}));
// Un contrato oficial de Prueba, como el de la sala.
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "testnet", contractId: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A" } };
});
// El panel del QR: se anotan los datos con que se arma el enlace.
vi.mock("./espectador", () => ({
  enlaceEspectador: (d: Record<string, unknown>) => {
    h.datos = d;
    return "https://tinkazo.app/#espectador=x";
  },
  abrirPanelQrEspectador: () => undefined,
}));

const NOMBRES = ["Ana", "Beto", "Carla", "Dani", "Eva", "Fede"];

/** Abre el resultado en grande de un sorteo sellado con tres premios y toca el QR de quien mira. */
async function tocarElQr(o: { guardado?: boolean; revelados?: number } = {}): Promise<Record<string, unknown> | null> {
  vi.resetModules();
  document.body.innerHTML = "";
  h.datos = null;
  h.preguntas = [];
  const { app } = await import("../state");
  app.game = "wheel";
  app.frozen = { names: [...NOMBRES], listHash: "ab".repeat(32), ts: 1, at: "", prize: "Termo", round: 7, raffleId: 42n } as never;
  app.drawn = { beacon: { round: 7, randomness: "00".repeat(32), signature: "" }, winners: [1, 3, 5], ...(o.guardado ? { guardado: true } : {}), ...(o.revelados !== undefined ? { revelados: o.revelados } : {}) } as never;
  // Con todos los lugares a la vista, el QR para ver en vivo ya no está en la pantalla grande: va en Más, con la misma función.
  const { abrirQrDelEspectador } = await import("./pantalla");
  abrirQrDelEspectador();
  await vi.waitFor(() => expect(h.datos).not.toBeNull());
  return h.datos;
}

beforeEach(() => {
  document.body.innerHTML = "";
  h.campana = false;
});

describe("el QR de quien mira desde el resultado en grande", () => {
  it("con una campaña de tres premios lleva c: 1, con la misma condición que el sorteo", async () => {
    h.campana = true;
    const d = await tocarElQr();
    expect(d).toMatchObject({ w: 3, c: 1, i: "42" });
    expect(h.preguntas[0]).toEqual([42n, "ab".repeat(32)]);
  });

  it("con el sorteo de a uno, sin la marca: el celular gira una vez, como la sala en cada show", async () => {
    const d = await tocarElQr();
    expect(d?.w).toBe(3);
    expect(d?.c).toBeUndefined();
  });

  it("sin guardar todavía, lleva la marca de que la sala ya mostró quién gana: el celular no espera el toque de Guardar el sorteo", async () => {
    // Con la billetera propia, lo grabado espera ese toque, después del anuncio (issue 573). El QR sale del resultado: la
    // sala ya coronó, y el celular que lo escanea suelta su final al ver el sello de esta lista, sin esperar sin tope.
    const d = await tocarElQr();
    expect(d?.f).toBe(1);
  });

  it("con el sorteo ya guardado, sin la marca: el celular lo ve grabado", async () => {
    const d = await tocarElQr({ guardado: true });
    expect(d?.f).toBeUndefined();
  });

  it("con los premios de a uno, lleva cuántos lugares ya mostró la sala: el celular no muestra uno más (issue 627)", async () => {
    expect((await tocarElQr({ revelados: 2 }))?.l).toBe(2);
    // Sin la progresión de a uno, nada que decir: todos los lugares ya están a la vista.
    expect((await tocarElQr())?.l).toBeUndefined();
  });
});
