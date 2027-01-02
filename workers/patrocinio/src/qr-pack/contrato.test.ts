import { describe, expect, it } from "vitest";
import { MIN, cuerpoDe, montarPacks } from "./montaje-prueba";
import { leerConfig } from "../config";
import { preciosPublicos } from "../rutas-altas";
import { leerCompraDePack, leerLoQueQuedo, leerOfertaDePacks } from "../../../../src/packs/contrato";

/** Lo que el sitio le entiende al servicio sobre los packs, con las respuestas de verdad del servicio. */

const PACK = { id: "eventos10", eventos: 10, sorteos: 40, dias: 365, usdc: "4.49" };

describe("los packs a la venta", () => {
  it("lee la lista, con los bolivianos y los packs de la persona", () => {
    const o = leerOfertaDePacks({ red: "mainnet", packs: [{ ...PACK, bs: "50" }], qr: { abierto: true }, tuyos: [{ eventos: 3, sorteos: 9, vence: 5 }] });
    expect(o).toMatchObject({ packs: [{ ...PACK, bs: "50" }], qr: { abierto: true }, tuyos: [{ eventos: 3, sorteos: 9, vence: 5 }] });
  });

  it("el pack que no vence lleva 0 días, y lo que queda de él no trae fecha", () => {
    const o = leerOfertaDePacks({ packs: [{ ...PACK, dias: 0 }], qr: { abierto: true }, tuyos: [{ eventos: 3, sorteos: 9, vence: null }] });
    expect([o.packs[0]?.dias, o.tuyos]).toEqual([0, [{ eventos: 3, sorteos: 9, vence: null }]]);
  });

  it("un servicio que no conoce los packs da la lista vacía y el QR cerrado", () => {
    const de = preciosPublicos(leerConfig({ RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app" }));
    for (const x of [de, {}, null, "x", { packs: [{ ...PACK, eventos: 0 }], qr: { abierto: true } }]) expect(leerOfertaDePacks(x)).toMatchObject({ packs: [], qr: { abierto: false, motivo: "apagado" }, tuyos: null });
  });

  it("un motivo que no conoce es cerrado igual", () => {
    expect(leerOfertaDePacks({ packs: [PACK], qr: { abierto: false, motivo: "otro" } }).qr).toEqual({ abierto: false, motivo: "apagado" });
    expect(leerOfertaDePacks({ packs: [PACK], qr: { abierto: false, motivo: "tope-semanal" } }).qr).toEqual({ abierto: false, motivo: "tope-semanal" });
  });
});

describe("la compra con QR, contra el servicio", () => {
  it("entiende cada paso de una compra de principio a fin, con la huella después", async () => {
    const m = montarPacks({ PACKS_QR_FIRMA: "despues" });
    m.persona("ana");
    const leer = async () => leerCompraDePack((await m.ver("ana")).cuerpo);
    expect((await leer())?.estado).toBe("ninguna");
    const p = leerCompraDePack((await m.preparar("ana")).cuerpo);
    expect(p).toMatchObject({ estado: "firmar", que: "constancia", otraVez: false });
    m.proveedor.falla = { crear: "corte" };
    expect(leerCompraDePack((await m.firmar("ana", m.huella("ana", p as never))).cuerpo)).toMatchObject({ estado: "preparando", tarda: false, fila: false });
    m.proveedor.falla = {};
    m.mover(MIN);
    const esperando = await leer();
    expect(esperando).toMatchObject({ estado: "esperando", bs: "50", falta: true });
    expect(esperando && "qr" in esperando ? esperando.qr : null).toMatch(/^data:image\/png;base64,/);
    m.proveedor.pagar();
    m.mover(MIN);
    expect((await leer())?.estado).toBe("visto");
    m.pagar();
    m.mover(MIN);
    const t = await leer();
    expect(t).toMatchObject({ estado: "toque", que: "pago" });
    expect(leerLoQueQuedo((await m.cuenta("ana")).cuerpo)).toMatchObject({ hay: true, salida: null });
    await m.firmar("ana", m.huella("ana", t as never));
    await m.pasan(MIN);
    expect(await leer()).toMatchObject({ estado: "listo", eventos: 10, sorteos: 40, hasta: null });
    await m.comprar("ana", "eventos4");
    m.pagar(undefined, 1_000_000);
    await m.pasan(3 * MIN);
    expect(await leer()).toMatchObject({ estado: "menos", usd: "1" });
  });

  it("con muchos pagos juntos, la que espera su turno lo dice", async () => {
    const m = montarPacks();
    for (const x of ["ana", "beto"]) m.persona(x);
    m.proveedor.ordenesPorMinuto = 1;
    await m.comprar("ana");
    expect(leerCompraDePack((await m.comprar("beto")) as never)).toMatchObject({ estado: "preparando", fila: true });
    expect(cuerpoDe(await m.ver("ana")).estado).toBe("esperando");
  });

  it("lo que no se entiende es null, y una imagen que no es una imagen no se muestra", () => {
    const base = { orden: "ABCD2345", producto: "eventos10", bs: "50" };
    expect(leerCompraDePack({ ...base, estado: "esperando", vence: 1, qr: "https://example.org/x.png" })).toMatchObject({ qr: null });
    for (const x of [null, {}, { ...base, estado: "otro" }, { ...base, estado: "listo" }, { estado: "visto" }]) expect(leerCompraDePack(x)).toBeNull();
  });
});
