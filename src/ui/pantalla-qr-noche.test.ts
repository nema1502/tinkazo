// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El QR para quien mira, desde el resultado en grande (`pantalla.ts`): el de la noche solo si ya está. Con el sorteo ya a la
 * vista no se arma uno nuevo: tardaría, y el QR de este sorteo abre en el acto y trae lo que salió.
 */
const h = vi.hoisted(() => ({ noche: null as string | null, seSigue: true, alDia: true, pedir: vi.fn(async () => null), invitar: vi.fn(async () => undefined), panel: vi.fn() }));
vi.mock("../juntos/sala", () => ({ sePuedeSeguir: () => h.seSigue, enlaceDeLaNoche: () => h.noche, cuentaLoDeAhora: () => h.alDia, pedirElEnlace: h.pedir }));
vi.mock("../juntos/invitar", () => ({ invitarAMirar: h.invitar }));
vi.mock("../enlace-corto", () => ({ acortar: async () => null, acortarEspectador: async () => null, enlaceParaElQr: async () => ({ ahora: "", despues: Promise.resolve(null) }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => false }));
vi.mock("./logo-sorteo", () => ({ piezaEnGrande: () => null }));
vi.mock("./sorteo-de-campana", () => ({ sorteoDeCampana: () => false }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "testnet", contractId: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A" } };
});
vi.mock("./espectador", () => ({ enlaceEspectador: () => "https://tinkazo.example.org/#espectador=x", abrirPanelQrEspectador: h.panel }));

import { app } from "../state";
import { abrirQrDelEspectador } from "./pantalla";

beforeEach(() => {
  for (const f of [h.pedir, h.invitar, h.panel]) f.mockClear();
  h.noche = null;
  h.seSigue = true;
  h.alDia = true;
  app.game = "wheel";
  app.frozen = { names: ["Ana", "Beto", "Nora"], listHash: "ab".repeat(32), ts: 1, at: "", prize: "Termo", round: 7, raffleId: 42n };
  app.drawn = { beacon: { round: 7, randomness: "00".repeat(32), signature: "" }, winners: [1] };
});

describe("el QR para quien mira, desde el resultado", () => {
  it("sin el enlace de la noche abre el de este sorteo, sin pedir uno nuevo", async () => {
    abrirQrDelEspectador();
    await vi.waitFor(() => expect(h.panel).toHaveBeenCalledTimes(1));
    expect(h.pedir).not.toHaveBeenCalled();
    expect(h.invitar).not.toHaveBeenCalled();
  });

  it("con el enlace de la noche, ese", async () => {
    h.noche = "https://tinkazo.example.org/c/Noche001#clave";
    abrirQrDelEspectador();
    await vi.waitFor(() => expect(h.invitar).toHaveBeenCalledTimes(1));
    expect(h.panel).not.toHaveBeenCalled();
  });

  it("con el enlace de la noche atrasado, el de este sorteo, que trae lo que salió aunque el servicio no conteste", async () => {
    h.noche = "https://tinkazo.example.org/c/Noche001#clave";
    h.alDia = false;
    abrirQrDelEspectador();
    await vi.waitFor(() => expect(h.panel).toHaveBeenCalledTimes(1));
    expect(h.invitar).not.toHaveBeenCalled();
  });

  it("con uno abierto pero en un sorteo que no se sigue ahí, el de este sorteo", async () => {
    h.noche = "https://tinkazo.example.org/c/Noche001#clave";
    h.seSigue = false;
    abrirQrDelEspectador();
    await vi.waitFor(() => expect(h.panel).toHaveBeenCalledTimes(1));
    expect(h.invitar).not.toHaveBeenCalled();
  });
});
