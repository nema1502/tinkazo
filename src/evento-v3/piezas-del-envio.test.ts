import { afterEach, describe, expect, it, vi } from "vitest";
import { arrivalsHash } from "../protocol/v3";
import type { WalletAdapter } from "../stellar/wallet-lite";
import { almacenDeMentira, bytes32, eventoDePrueba } from "./ayuda-de-pruebas";
import { Cuaderno } from "./cuaderno";
import { leerCuadro, ponerOtraVuelta, type EventoV3 } from "./estado";
import { firmanteDe } from "./firmantes";
import { guardarYa, releerEvento, type Almacen } from "./guardado";
import { relojDelAparato } from "./resolver";
import { huellaDeLosQueLlegan, salDeLaTanda } from "./sal-del-evento";

describe("el reloj de las esperas", () => {
  afterEach(() => vi.restoreAllMocks());

  it("no se mueve si la hora del aparato se corrige", () => {
    const antes = relojDelAparato.ahora();
    const hora = Date.now();
    for (const salto of [-3_600_000, 3_600_000]) {
      vi.spyOn(Date, "now").mockReturnValue(hora + salto);
      const ahora = relojDelAparato.ahora();
      expect(ahora).toBeGreaterThanOrEqual(antes);
      expect(ahora - antes).toBeLessThan(60_000);
    }
  });
});

describe("la sal de quienes llegan", () => {
  const SECRETO = bytes32(7);

  it("sale del secreto del evento: la misma siempre, y otra en cada tanda y en cada evento", () => {
    // Fija, porque el recibo de un evento ya sellado la vuelve a pedir con esta misma cuenta.
    expect(salDeLaTanda(SECRETO, 2)).toBe("310bf3687b1bb210020b94839505482ce6f1b9cb3143d0ba7236e542aa0e6b4c");
    const sales = [salDeLaTanda(SECRETO, 2), salDeLaTanda(SECRETO, 3), salDeLaTanda(SECRETO, 258), salDeLaTanda(bytes32(8), 2)];
    expect(new Set(sales).size).toBe(4);
    expect(sales.every((s) => /^[0-9a-f]{64}$/.test(s) && s !== SECRETO)).toBe(true);
    expect(() => salDeLaTanda("corto", 2)).toThrow(RangeError);
  });

  it("la huella del plan es la del protocolo con esa sal", () => {
    expect(huellaDeLosQueLlegan({ secreto: SECRETO })(["Irma", "Juan"], 3)).toEqual(arrivalsHash(["Irma", "Juan"], salDeLaTanda(SECRETO, 3)));
  });
});

describe("quién firma", () => {
  const billetera = (extra: object): WalletAdapter => ({
    kind: "guest",
    label: "",
    address: "GCUENTA",
    connect: () => Promise.reject(new Error("no")),
    disconnect: () => Promise.resolve(),
    networkPassphrase: () => Promise.resolve(null),
    signTransaction: (sobre, o) => Promise.resolve({ signedTxXdr: `${sobre} ${o?.networkPassphrase} ${o?.address}` }),
    ...extra,
  });

  it("la cuenta de prueba firma sola y la extensión pide aprobar", async () => {
    const prueba = firmanteDe(billetera({}));
    expect(prueba).toMatchObject({ cuenta: "GCUENTA", aMano: false });
    expect(await prueba?.firmar("sobre", "pase")).toBe("sobre pase GCUENTA");
    expect(firmanteDe(billetera({ kind: "external" }))).toMatchObject({ aMano: true });
  });

  it("sin cuenta, o con una que manda por su lado, no hay firmante", () => {
    expect(firmanteDe(null)).toBeNull();
    expect(firmanteDe(billetera({ address: null }))).toBeNull();
    expect(firmanteDe(billetera({ kind: "external", submitsItself: true }))).toBeNull();
  });
});

describe("el cuaderno del evento", () => {
  const en =
    (almacen: Almacen | null) =>
    (e: EventoV3): Promise<ReturnType<typeof guardarYa>> =>
      Promise.resolve(guardarYa(e, almacen));

  it("un cambio se hace sobre lo último que guardó otra pestaña, y no lo pisa", async () => {
    const almacen = almacenDeMentira();
    const a = new Cuaderno(eventoDePrueba(["Taza"]), en(almacen));
    await a.cambiar((e) => leerCuadro(e, "Ana\nBeto").evento);
    const b = new Cuaderno(a.evento, en(almacen));
    await b.cambiar((e) => leerCuadro(e, "Ana\nBeto\nCarla").evento);
    expect(await a.cambiar((e) => ponerOtraVuelta(e, true))).toMatchObject({ ok: true });
    expect(a.evento).toMatchObject({ llegadas: ["Ana", "Beto", "Carla"], otraVuelta: true });
    expect(releerEvento(a.evento, almacen)).toEqual(a.evento);
  });

  it("dos cambios a la vez en la misma página quedan los dos", async () => {
    const almacen = almacenDeMentira();
    const a = new Cuaderno(eventoDePrueba(["Taza"]), en(almacen));
    await Promise.all([a.cambiar((e) => ({ ...e, llegadas: [...e.llegadas, "Ana"] })), a.cambiar((e) => ({ ...e, llegadas: [...e.llegadas, "Beto"] })), a.cambiar((e) => ponerOtraVuelta(e, true))]);
    expect(a.evento).toMatchObject({ llegadas: ["Ana", "Beto"], otraVuelta: true });
    expect(releerEvento(a.evento, almacen)).toEqual(a.evento);
  });

  it("si no se puede guardar, un cambio no se hace, y lo que ya pasó en la red queda igual en memoria", async () => {
    const a = new Cuaderno(eventoDePrueba(["Taza"]), en(null));
    const antes = a.evento;
    expect(await a.cambiar((e) => ponerOtraVuelta(e, true))).toEqual({ ok: false, motivo: "sin-lugar" });
    expect(a.evento).toBe(antes);
    expect(await a.anotar((e) => ponerOtraVuelta(e, true))).toBe(false);
    expect(a.evento.otraVuelta).toBe(true);
    expect(await a.cambiar(() => null)).toEqual({ ok: false, motivo: "no-va" });
    expect(await a.cambiar((e) => e)).toMatchObject({ ok: true });
  });
});
