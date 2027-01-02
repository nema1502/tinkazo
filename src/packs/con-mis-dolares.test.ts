import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DepsDeComprar } from "../ui/comprar";
import type { PackALaVenta } from "./contrato";
import type { QuienCompra } from "./quien";

/** Pagar el pack con los dólares de quien compra: cuándo se ofrece, qué se pide y a dónde se vuelve. La ventana que paga tiene sus pruebas en `comprar.test.ts`. */
const h = vi.hoisted(() => ({
  activa: true,
  cuenta: "GCOBROS" as string | null,
  compra: true as boolean | undefined,
  venta: true,
  fin: { que: "listo" } as { que: string; falta?: string },
  pedido: null as null | { compra: Record<string, unknown>; d: unknown },
  ordenes: [] as unknown[][],
  preguntoPor: [] as string[],
  deFondo: 0,
  cargas: [] as { falta: string; alVolver: () => void }[],
  saldos: [] as { falta: string; alCerrar: (otra: boolean) => void }[],
}));
vi.mock("../ingreso/la-de-los-dolares", () => ({ anotarLaConfirmada: () => undefined, cuentasDeLosDolares: () => [] }));
vi.mock("../ingreso/mis-dolares", () => ({ misDolaresAparte: () => ({ aparte: true }) }));
vi.mock("../ingreso/plata", () => ({ cargarMisDolares: (o: (typeof h.cargas)[number]) => void h.cargas.push(o) }));
vi.mock("../stellar/alta-api", () => ({ orden: async (...a: unknown[]) => (h.ordenes.push(a), { ok: true }), pago: async () => ({ ok: true }) }));
vi.mock("../stellar/compra-config", () => ({ compraConDolaresActiva: () => h.activa }));
vi.mock("../stellar/compra-envio", () => ({ armarLaCompra: async () => ({ ok: true }) }));
vi.mock("../stellar/pago-portero", () => ({ mirarPagos: async (_u: string, cuenta: string) => (h.preguntoPor.push(cuenta), { tipo: "pagos", pagos: { compra: h.compra } }) }));
vi.mock("../stellar/patrocinio-config", () => ({ configDelPortero: () => ({ url: "https://portero.example.org" }) }));
vi.mock("../stellar/retiro-config", async (orig) => ({ ...(await orig<typeof import("../stellar/retiro-config")>()), cuentaDelRetiro: () => h.cuenta }));
vi.mock("../ui/llave-comprado", () => ({ conoceLoComprado: async () => ({ cupon: true, venta: h.venta }), loCompradoConLaLlave: async () => ({ orden: async (...a: unknown[]) => (h.ordenes.push(a), { ok: true }) }), pagoConLaLlave: async () => ({ ok: true }) }));
vi.mock("../ui/comprar", () => ({ abrirCompra: async (compra: Record<string, unknown>, d: unknown) => ((h.pedido = { compra, d }), h.fin), mirarDeFondo: async () => void h.deFondo++ }));
vi.mock("../ui/saldo", () => ({ abrirSaldo: (_o: unknown, _d: unknown, op: (typeof h.saldos)[number]) => void h.saldos.push(op) }));
const { comprarConDolares, seAtiendeConDolares } = await import("./con-mis-dolares");

const PACK: PackALaVenta = { id: "eventos5", eventos: 5, sorteos: 20, dias: 0, usdc: "2" };
const quien = (propia: boolean): QuienCompra => ({ persona: propia ? "tk:ana" : "GANA", correo: "ana@example.org", propia, sigue: () => true, token: async () => "t", olvidar: async () => undefined, huellas: async () => ({ rpId: "localhost", mias: [] }) });
const nada = (): void => undefined;

beforeEach(() => {
  vi.stubGlobal("document", { activeElement: null });
  vi.stubGlobal("HTMLElement", class {});
  Object.assign(h, { activa: true, cuenta: "GCOBROS", compra: true, venta: true, fin: { que: "listo" }, pedido: null, ordenes: [], preguntoPor: [], deFondo: 0, cargas: [], saldos: [] });
});

describe("cuándo se ofrece", () => {
  it("con la bandera, la cuenta de cobros y el servicio atendiendo. Si falta algo, no", async () => {
    expect(await seAtiendeConDolares(quien(true), nada)).toBe(true);
    expect(h.deFondo).toBe(1);
    for (const falta of [{ activa: false }, { cuenta: null }, { compra: false }, { compra: undefined }, { venta: false }]) {
      Object.assign(h, { activa: true, cuenta: "GCOBROS", compra: true, venta: true }, falta);
      expect(await seAtiendeConDolares(quien(true), nada), JSON.stringify(falta)).toBe(false);
    }
  });

  it("con la cuenta de siempre no hace falta lo de la llave, y se pregunta por su cuenta", async () => {
    h.venta = false;
    expect(await seAtiendeConDolares(quien(false), nada)).toBe(true);
    expect(h.preguntoPor).toEqual(["GANA"]);
  });
});

describe("pagar", () => {
  it("compra ese pack, con su precio y sin vencer, y lo pide sin cantidad: es una sola cosa", async () => {
    for (const propia of [true, false]) {
      expect(await comprarConDolares(PACK, quien(propia), nada, nada)).toBe(true);
      expect(h.pedido?.compra).toEqual({ producto: "eventos5", cantidad: 5, total: "2", dias: 0, tenia: null });
      await (h.pedido?.d as DepsDeComprar).orden("eventos5" as never, 5);
    }
    expect(h.ordenes[0]).toEqual(["eventos5"]);
    expect(h.ordenes[1]?.slice(0, 2)).toEqual(["t", "eventos5"]);
  });

  it("si el precio cambió vuelve a los packs, y si no le alcanza carga y vuelve", async () => {
    const reabrir = vi.fn();
    h.fin = { que: "de-nuevo" };
    expect(await comprarConDolares(PACK, quien(true), nada, reabrir)).toBe(false);
    expect(reabrir).toHaveBeenCalledTimes(1);
    h.fin = { que: "cargar", falta: "1.5" };
    await comprarConDolares(PACK, quien(true), nada, reabrir);
    h.cargas[0]?.alVolver();
    expect(reabrir).toHaveBeenCalledTimes(2);
    await comprarConDolares(PACK, quien(false), nada, reabrir);
    await vi.waitFor(() => expect(h.saldos).toHaveLength(1));
    h.saldos[0]?.alCerrar(true);
    expect(reabrir).toHaveBeenCalledTimes(2);
    h.saldos[0]?.alCerrar(false);
    expect(reabrir).toHaveBeenCalledTimes(3);
  });

  it("si la cierra sin pagar, no tiene nada", async () => {
    h.fin = { que: "cerrada" };
    expect(await comprarConDolares(PACK, quien(true), nada, nada)).toBe(false);
  });
});
