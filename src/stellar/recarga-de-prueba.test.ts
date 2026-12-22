import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MONTO_DE_RECARGA_XLM, type OpcionesDeRecarga, VIDA_DEL_PAGO_S, recargarCuentaExistente } from "./recarga-de-prueba";

/**
 * La recarga de una cuenta que ya existe (#625): el grifo solo crea cuentas, así que crea una puente y la puente le paga a
 * la cuenta. Sin red: un `fetch` de mentira que contesta como el grifo y Horizon.
 */

const FB = "https://friendbot.stellar.org";
const HZ = "https://horizon-testnet.stellar.org";
const PASS = "Test SDF Network ; September 2015";
const DESTINO = Keypair.random().publicKey();

interface Pedido {
  url: string;
  init?: { method?: string; body?: string };
}

function mundo(o: { grifo?: number; cuentaTras?: number; envio?: number; envioSinRespuesta?: boolean; horaDeLaRed?: string; cierreDelLedger?: string } = {}) {
  const pedidos: Pedido[] = [];
  let preguntas = 0;
  const fetchFn = vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    pedidos.push({ url, ...(init ? { init } : {}) });
    if (url.startsWith(`${FB}/?addr=`)) return { ok: (o.grifo ?? 200) < 300, status: o.grifo ?? 200 };
    if (url.startsWith(`${HZ}/accounts/`)) {
      preguntas++;
      if (preguntas <= (o.cuentaTras ?? 0)) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ sequence: "4242", ...(o.horaDeLaRed ? { last_modified_time: o.horaDeLaRed } : {}) }) };
    }
    if (url === `${HZ}/ledgers?order=desc&limit=1` && o.cierreDelLedger) return { ok: true, status: 200, json: async () => ({ _embedded: { records: [{ closed_at: o.cierreDelLedger }] } }) };
    if (url === `${HZ}/transactions` && init?.method === "POST" && o.envioSinRespuesta) throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    if (url === `${HZ}/transactions` && init?.method === "POST") return { ok: (o.envio ?? 200) < 300, status: o.envio ?? 200, json: async () => ({}) };
    return { ok: false, status: 404, json: async () => ({}) };
  });
  return { pedidos, fetchFn: fetchFn as unknown as typeof fetch };
}

const opciones = (fetchFn: typeof fetch, extra: Partial<OpcionesDeRecarga> = {}): OpcionesDeRecarga => ({ friendbotUrl: FB, horizonUrl: HZ, passphrase: PASS, fetchFn, dormir: async () => undefined, ...extra });

/** El pago que se mandó a Horizon, leído de vuelta. */
function pagoMandado(m: { pedidos: Pedido[] }) {
  const envio = m.pedidos.find((p) => p.url === `${HZ}/transactions`);
  return TransactionBuilder.fromXDR(new URLSearchParams(envio?.init?.body ?? "").get("tx") ?? "", PASS);
}

describe("recargarCuentaExistente", () => {
  afterEach(() => void vi.useRealTimers());

  it("el pago vence con la hora de la red, no con el reloj del aparato: con el reloj dos horas atrasado igual entra", async () => {
    // La red dice que la puente se creó a esta hora; el aparato cree que son dos horas antes.
    const horaDeLaRed = "2026-12-20T15:00:00Z";
    const enLaRed = Date.parse(horaDeLaRed) / 1000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime((enLaRed - 2 * 3600) * 1000);
    const m = mundo({ horaDeLaRed });
    await recargarCuentaExistente(DESTINO, opciones(m.fetchFn));
    const tx = pagoMandado(m);
    expect("timeBounds" in tx ? tx.timeBounds?.maxTime : null).toBe(String(enLaRed + VIDA_DEL_PAGO_S));
  });

  it("si Horizon no dice cuándo se creó la puente, vale la hora del último ledger: con el reloj atrasado el pago no nace vencido", async () => {
    const cierreDelLedger = "2026-12-20T15:00:00Z";
    const enLaRed = Date.parse(cierreDelLedger) / 1000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime((enLaRed - 2 * 3600) * 1000);
    const m = mundo({ cierreDelLedger });
    await recargarCuentaExistente(DESTINO, opciones(m.fetchFn));
    const tx = pagoMandado(m);
    expect("timeBounds" in tx ? tx.timeBounds?.maxTime : null).toBe(String(enLaRed + VIDA_DEL_PAGO_S));
  });

  it("si Horizon no dice la hora, el pago vence igual, con la mejor hora que se tenga: no puede llegar fuera de la ventana", async () => {
    const enLaRed = Date.UTC(2026, 11, 20, 15) / 1000;
    const vence = async (extra: Partial<OpcionesDeRecarga>): Promise<string | null | undefined> => {
      const m = mundo();
      await recargarCuentaExistente(DESTINO, opciones(m.fetchFn, extra));
      const tx = pagoMandado(m);
      return "timeBounds" in tx ? tx.timeBounds?.maxTime : null;
    };
    // La hora que ya midió la revisión de la red, aunque el reloj del aparato esté corrido.
    expect(await vence({ ahoraS: () => enLaRed + 0.4 })).toBe(String(enLaRed + VIDA_DEL_PAGO_S));
    // Y sin ninguna medida, la del aparato.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(enLaRed * 1000);
    expect(await vence({})).toBe(String(enLaRed + VIDA_DEL_PAGO_S));
  });

  it("cada pedido lleva su tope, aunque el navegador no traiga AbortSignal.timeout (Safari anterior al 16)", async () => {
    const original = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true, writable: true });
    try {
      const m = mundo();
      await recargarCuentaExistente(DESTINO, opciones(m.fetchFn));
      expect(m.pedidos.length).toBeGreaterThanOrEqual(3);
      for (const p of m.pedidos) expect((p.init as unknown as { signal?: unknown } | undefined)?.signal, p.url).toBeInstanceOf(AbortSignal);
    } finally {
      if (original) Object.defineProperty(AbortSignal, "timeout", original);
    }
  });
  it("el grifo crea la puente (no la cuenta), y la puente le paga a la cuenta lo que se carga, firmado por ella", async () => {
    const par = Keypair.random();
    const m = mundo();
    await recargarCuentaExistente(DESTINO, opciones(m.fetchFn, { par }));
    expect(m.pedidos[0]?.url).toBe(`${FB}/?addr=${par.publicKey()}`);
    expect(m.pedidos.some((p) => p.url.includes(DESTINO) && new URL(p.url).origin === FB)).toBe(false);
    const envio = m.pedidos.find((p) => p.url === `${HZ}/transactions`);
    expect(envio?.init?.method).toBe("POST");
    const xdr = new URLSearchParams(envio?.init?.body ?? "").get("tx") ?? "";
    const tx = TransactionBuilder.fromXDR(xdr, PASS);
    expect("source" in tx ? tx.source : "").toBe(par.publicKey());
    expect("sequence" in tx ? tx.sequence : "").toBe("4243");
    expect(tx.operations).toHaveLength(1);
    expect(tx.operations[0]).toMatchObject({ type: "payment", destination: DESTINO, amount: `${MONTO_DE_RECARGA_XLM}.0000000` });
    expect(tx.signatures).toHaveLength(1);
    // La firma de ed25519 es determinista: la llave de la puente, firmando el mismo hash, da los mismos 64 bytes, y esos
    // bytes tienen que estar en el sobre que se mandó. Sin depender de cómo el SDK expone cada firma.
    const firma = par.sign(tx.hash());
    expect(firma).toHaveLength(64);
    expect(Buffer.from(xdr, "base64").includes(firma)).toBe(true);
    // Y otra llave no: la firma es de la puente.
    expect(Buffer.from(xdr, "base64").includes(Keypair.random().sign(tx.hash()))).toBe(false);
  });

  it("espera a que Horizon muestre la puente", async () => {
    const m = mundo({ cuentaTras: 2 });
    await recargarCuentaExistente(DESTINO, opciones(m.fetchFn));
    expect(m.pedidos.filter((p) => p.url.startsWith(`${HZ}/accounts/`))).toHaveLength(3);
    expect(m.pedidos.some((p) => p.url === `${HZ}/transactions`)).toBe(true);
  });

  it("si el grifo no crea la puente, lanza y no manda nada", async () => {
    for (const grifo of [400, 429, 500]) {
      const m = mundo({ grifo });
      await expect(recargarCuentaExistente(DESTINO, opciones(m.fetchFn)), String(grifo)).rejects.toThrow(/grifo/);
      expect(m.pedidos.some((p) => p.url === `${HZ}/transactions`)).toBe(false);
    }
  });

  it("si la puente nunca aparece, lanza sin mandar el pago", async () => {
    const m = mundo({ cuentaTras: 99 });
    await expect(recargarCuentaExistente(DESTINO, opciones(m.fetchFn, { intentos: 3 }))).rejects.toThrow(/puente/);
    expect(m.pedidos.some((p) => p.url === `${HZ}/transactions`)).toBe(false);
  });

  it("si el pago no entra, lanza", async () => {
    const m = mundo({ envio: 400 });
    await expect(recargarCuentaExistente(DESTINO, opciones(m.fetchFn))).rejects.toThrow(/pago/);
  });

  it("un 504 del pago, o un pago sin respuesta a tiempo, no es un no: el pago sigue en camino y se espera el saldo", async () => {
    await expect(recargarCuentaExistente(DESTINO, opciones(mundo({ envio: 504 }).fetchFn))).resolves.toBeUndefined();
    const m = mundo({ envioSinRespuesta: true });
    await expect(recargarCuentaExistente(DESTINO, opciones(m.fetchFn))).resolves.toBeUndefined();
    expect(m.pedidos.some((p) => p.url === `${HZ}/transactions`)).toBe(true);
  });
});
