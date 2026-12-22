import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { USDC_MAINNET } from "./pagos";
import { type MandadoBuscado, buscarMandado } from "./pagos-mandados";

/**
 * Buscar un pago hecho por fuera de la sala que pueda ser el de un premio (issue 584), con una red de mentira que contesta como la de
 * verdad: de a páginas, del más nuevo al más viejo, y con la transacción de cada pago.
 */
const YO = Keypair.random().publicKey();
const SUYA = Keypair.random().publicKey();
const OTRA = Keypair.random().publicKey();
const COBROS = Keypair.random().publicKey();
const D = 10_000_000n;
const HOY = 1_766_300_000;
const huella = (n: number): string => n.toString(16).padStart(64, "0");

interface Mov {
  n: number;
  a?: string;
  monto?: string;
  hace?: number;
  /** La huella de adentro, si el pago viajó envuelto. */
  adentro?: string;
  cambios?: Record<string, unknown>;
}
const registro = (m: Mov, i: number): Record<string, unknown> => ({
  type: "payment",
  transaction_successful: true,
  from: YO,
  to: m.a ?? SUYA,
  asset_code: "USDC",
  asset_issuer: USDC_MAINNET.issuer,
  amount: m.monto ?? "40.0000000",
  created_at: new Date((HOY - (m.hace ?? 60)) * 1000).toISOString(),
  transaction_hash: huella(m.n),
  transaction: { successful: true, ...(m.adentro ? { inner_transaction: { hash: m.adentro } } : {}) },
  paging_token: String(1_000_000 - i),
  ...m.cambios,
});

function red(movs: Mov[]) {
  const registros = movs.map(registro);
  const pedidos: URL[] = [];
  const f = (async (url: string) => {
    const u = new URL(url);
    pedidos.push(u);
    const cursor = u.searchParams.get("cursor");
    const desde = cursor === null ? 0 : registros.findIndex((r) => r.paging_token === cursor) + 1;
    return new Response(JSON.stringify({ _embedded: { records: registros.slice(desde, desde + Number(u.searchParams.get("limit"))) } }));
  }) as typeof fetch;
  return { f, pedidos };
}
const buscado = (o: Partial<MandadoBuscado> = {}): MandadoBuscado => ({ red: "mainnet", origen: YO, destino: SUYA, llega: 40n * D, desde: HOY - 3600, sabidos: [], ...o });

describe("un pago de la cuenta que puede ser el de este premio", () => {
  it("a la cuenta que dejó quien ganó, por cualquier monto, y el del mismo monto antes que otro", async () => {
    expect(await buscarMandado(buscado(), { fetch: red([{ n: 1, monto: "39.5000000" }]).f })).toEqual({ tx: huella(1), a: SUYA, monto: 395_000_000n, cuando: HOY - 60 });
    expect(await buscarMandado(buscado(), { fetch: red([{ n: 1, monto: "5.0000000" }, { n: 2 }]).f })).toMatchObject({ tx: huella(2), monto: 40n * D });
  });

  it("a otra cuenta solo por el monto del premio, con el costo del envío aparte o adentro", async () => {
    expect(await buscarMandado(buscado(), { fetch: red([{ n: 1, a: OTRA }]).f })).toMatchObject({ tx: huella(1), a: OTRA });
    const conElCosto = [{ n: 3, a: COBROS, monto: "0.5000000" }, { n: 3, a: OTRA, monto: "39.5000000" }];
    expect(await buscarMandado(buscado(), { fetch: red(conElCosto).f })).toMatchObject({ tx: huella(3) });
    expect(await buscarMandado(buscado(), { fetch: red([{ n: 1, a: OTRA, monto: "15.0000000" }]).f })).toBe("ninguno");
  });

  it("los que la sala ya tiene anotados no cuentan, tampoco si viajaron envueltos, y se devuelve la huella de adentro", async () => {
    const { f } = red([{ n: 1, a: OTRA, adentro: huella(100) }, { n: 2, a: OTRA }]);
    expect(await buscarMandado(buscado({ sabidos: [huella(100), huella(2)] }), { fetch: f })).toBe("ninguno");
    expect(await buscarMandado(buscado({ sabidos: [huella(2)] }), { fetch: f })).toMatchObject({ tx: huella(100) });
  });

  it("no cuentan los de antes de la sala, los que recibió, los de otra moneda ni los que fallaron", async () => {
    const movs: Mov[] = [
      { n: 1, cambios: { from: OTRA, to: YO } },
      { n: 2, cambios: { asset_issuer: OTRA } },
      { n: 3, cambios: { transaction_successful: false } },
      { n: 4, cambios: { type: "create_account" } },
      { n: 5, hace: 4000 },
    ];
    expect(await buscarMandado(buscado(), { fetch: red(movs).f })).toBe("ninguno");
  });
});

describe("cuando no se puede saber, no dice que no hay", () => {
  it("sin conexión, con una respuesta que no se entiende o con un pago raro es no saber", async () => {
    const con = (r: () => Response): typeof fetch => async () => r();
    expect(await buscarMandado(buscado(), { fetch: async () => Promise.reject(new Error("sin red")) })).toBe("red");
    expect(await buscarMandado(buscado(), { fetch: con(() => new Response("{}", { status: 503 })) })).toBe("red");
    expect(await buscarMandado(buscado(), { fetch: con(() => new Response("{}")) })).toBe("red");
    expect(await buscarMandado(buscado(), { fetch: red([{ n: 1, cambios: { amount: "x" } }]).f })).toBe("red");
    expect(await buscarMandado(buscado(), { fetch: red([{ n: 1, cambios: { created_at: null } }]).f })).toBe("red");
    // Una cuenta que no existe no mandó nada.
    expect(await buscarMandado(buscado(), { fetch: con(() => new Response("{}", { status: 404 })) })).toBe("ninguno");
  });

  it("sigue de página en página, y si quedan movimientos sin mirar lo dice", async () => {
    const chicos = Array.from({ length: 5 }, (_, i): Mov => ({ n: i + 10, a: OTRA, monto: "1.0000000" }));
    const { f, pedidos } = red([...chicos, { n: 1 }]);
    expect(await buscarMandado(buscado(), { fetch: f, porPagina: 2 })).toMatchObject({ tx: huella(1) });
    expect(pedidos).toHaveLength(3 + 1);
    expect(await buscarMandado(buscado(), { fetch: red([...chicos, { n: 1 }]).f, porPagina: 2, maxPaginas: 2 })).toBe("muchos");
    // Con todo mirado, ninguno es ninguno.
    expect(await buscarMandado(buscado(), { fetch: red(chicos).f, porPagina: 2 })).toBe("ninguno");
  });
});
