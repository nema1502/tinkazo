import { describe, expect, it } from "vitest";
import { CirclePorHttp, leerComprobante } from "./circle";
import { SinRespuesta } from "./puertos";
import { LLEGADAS, ORIGENES } from "./redes";
import vectores from "./vectores-de-prueba.json";

const pase = vectores.pases[0] as (typeof vectores.pases)[number];
const m = pase.circle.messages[0] as (typeof pase.circle.messages)[number];

function circle(r: () => Response): { c: CirclePorHttp; urls: URL[] } {
  const urls: URL[] = [];
  return { urls, c: new CirclePorHttp(ORIGENES["arc-de-prueba"], LLEGADAS.testnet, async (u) => (urls.push(new URL(u)), r())) };
}

describe("el servicio de Circle", () => {
  it("lee el comprobante de verdad", async () => {
    const { c, urls } = circle(() => Response.json(pase.circle));
    expect(await c.comprobante(pase.tx.hash)).toEqual({ como: "listo", mensaje: m.message, comprobante: m.attestation, llegada: pase.llegada.hash });
    expect(urls[0]?.origin).toBe("https://iris-api-sandbox.circle.com");
    expect(urls[0]?.pathname).toBe("/v2/messages/26");
    expect(urls[0]?.searchParams.get("transactionHash")).toBe(pase.tx.hash);
  });

  it("lo que todavía no está: 404, sin mensajes, pendiente o sin firmar", async () => {
    expect(await circle(() => new Response("{}", { status: 404 })).c.comprobante("0x1")).toEqual({ como: "nada" });
    expect(leerComprobante({ messages: [] })).toEqual({ como: "nada" });
    for (const x of [{ status: "pending_confirmations" }, { attestation: "PENDING" }, { attestation: null }, { message: "0x" }]) expect(leerComprobante({ messages: [{ ...m, ...x }] })).toEqual({ como: "pendiente" });
  });

  it("un 429 pide frenar", async () => {
    expect(await circle(() => new Response("", { status: 429 })).c.comprobante("0x1")).toEqual({ como: "frenado" });
  });

  it("lo demás es no saber: un error, una redirección, una página, dos mensajes o la red caída", async () => {
    for (const r of [() => new Response("{}", { status: 500 }), () => new Response(null, { status: 302, headers: { Location: "https://example.org" } }), () => new Response("<html>"), () => Response.json({}), () => Response.json({ messages: [m, m] })]) await expect(circle(r).c.comprobante("0x1")).rejects.toThrow(SinRespuesta);
    await expect(circle(() => { throw new TypeError("fetch failed"); }).c.comprobante("0x1")).rejects.toThrow(SinRespuesta);
  });

  it("si Circle todavía no vio la llegada, no la inventa", () => {
    expect(leerComprobante({ messages: [{ ...m, destinationMintTxHash: undefined }] })).toMatchObject({ como: "listo", llegada: null });
  });
});
