// Una llegada del puente a Stellar entra a la misma cuenta de cobros que los pagos de las órdenes. Horizon la muestra en la lista de
// pagos como una llamada a un contrato, sin nota y sin el campo de quién pagó. Acá, con la forma de una de verdad: no es el pago de
// nadie, no queda como un pago suelto, no dispara ningún aviso y no frena a los que vienen atrás.
import { describe, expect, it } from "vitest";
import { COBROS, montarPagos } from "./cobros-prueba";
import { EMISOR_USDC, LectorDeCobros, leerPagos, pagoDe } from "./cobros";
import llegada from "./llegada-del-puente.json";
import { haciaHorizon } from "./servidores";

type Registro = Record<string, unknown> & { id: string };
const EN_LA_DE_PRUEBA = "GC7VK73RAE7YPGC4EPWKRY3UDXTL5VJ7VK5T2Y7VWECSGLFDDA5HCD3W";

/** La misma llegada, a la cuenta de cobros, con el dólar de la red principal y el monto que se diga. */
function llegadaA(id: string, monto = "2.0000000", nota?: string): Registro {
  const r = JSON.parse(JSON.stringify(llegada.registro).replaceAll(EN_LA_DE_PRUEBA, COBROS)) as Registro & { asset_balance_changes: Array<Record<string, string>>; transaction: Record<string, unknown> };
  for (const c of r.asset_balance_changes) {
    c.amount = monto;
    if (c.asset_code === "USDC") c.asset_issuer = EMISOR_USDC;
  }
  if (nota) Object.assign(r.transaction, { memo_type: "text", memo: nota });
  return { ...r, id, paging_token: id };
}

/** Un portero con una orden de 2 dólares, y un lector que además de los pagos ve las llegadas del puente, todo en orden. */
async function montar(opciones: Parameters<typeof montarPagos>[1] = {}) {
  const m = montarPagos({}, opciones);
  const ana = m.persona("usr_ana");
  const orden = ((await m.orden(ana.token, "alta")).cuerpo as { orden: { id: string } }).orden.id;
  const llegadas: Registro[] = [];
  const fetch = async (url: string): Promise<Response> => {
    const r = await m.h.fetch(url);
    const cuerpo = (await r.json()) as { _embedded: { records: Registro[] } };
    const u = new URL(url);
    const desde = BigInt(u.searchParams.get("cursor") ?? "0");
    const todos = [...cuerpo._embedded.records, ...llegadas.filter((l) => BigInt(l.id) > desde)].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    return Response.json({ _embedded: { records: todos.slice(0, Number(u.searchParams.get("limit"))) } });
  };
  const anotado: string[] = [];
  const lector = new LectorDeCobros({ cobros: m.cobros, cuenta: COBROS, fetch: fetch as never, reloj: m.hora, registrar: (e) => void anotado.push(e), cadaMs: 0 });
  return { m, ana, orden, llegadas, lector, anotado, fetch };
}
const ID = (n: number) => String(260_000_000_000_000_000n + BigInt(n));

describe("una llegada del puente a la cuenta de cobros", () => {
  it("la forma guardada es la de una llegada: una llamada a un contrato, sin nota y sin quién paga", () => {
    expect(llegada.registro).toMatchObject({ type: "invoke_host_function", transaction_successful: true, transaction: { memo_type: "none" } });
    for (const campo of ["from", "to", "amount", "asset_code"]) expect(llegada.registro).not.toHaveProperty(campo);
    expect(llegada.registro.asset_balance_changes.at(-1)).toMatchObject({ type: "transfer", to: EN_LA_DE_PRUEBA, amount: "2.0000000" });
  });

  it("no es un pago, tampoco si alguien la manda con la nota de una orden", () => {
    expect(pagoDe(llegadaA(ID(1)), COBROS)).toBeNull();
    expect(pagoDe(llegadaA(ID(1), "2.0000000", "tk:o:ABCD2345"), COBROS)).toBeNull();
  });

  it("por el monto justo de una orden que espera: la orden sigue esperando y no queda nada suelto ni avisado", async () => {
    const { m, orden, llegadas, lector, anotado } = await montar();
    llegadas.push(llegadaA(ID(1)), llegadaA(ID(2), "2.0000000", `tk:o:${orden}`));
    expect(await lector.leer()).toEqual({ ok: true });
    expect(m.filasDePagos()).toEqual([]);
    expect(m.sueltos()).toEqual([]);
    expect(m.derechosDe("usr_ana")).toEqual([]);
    expect(anotado).toEqual([]);
    // La lectura pasó por encima: no la vuelve a pedir.
    expect(m.cobros.cursor()).toBe(ID(2));
  });

  it("con llegadas antes, en el medio y después, el pago de verdad se acredita una sola vez", async () => {
    const { m, orden, llegadas, lector, anotado } = await montar();
    llegadas.push(llegadaA(ID(1)), llegadaA(ID(3), "96.5400000"), llegadaA(ID(5)));
    m.h.sumar({ monto: "2.0000000", nota: `tk:o:${orden}`, op: ID(2) });
    m.h.sumar({ monto: "7.0000000", op: ID(4) });
    await lector.leer();
    await lector.leer();
    expect(m.filasDePagos()).toEqual([{ operacion: ID(2), orden, monto: 20_000_000 }]);
    expect(m.sueltos()).toMatchObject([{ operacion: ID(4), monto: 70_000_000 }]);
    expect(m.derechosDe("usr_ana")).toHaveLength(1);
    expect(anotado.filter((e) => e.startsWith("error"))).toEqual([]);
    expect(m.cobros.cursor()).toBe(ID(5));
  });

  it("una página entera de llegadas no traba la lectura: sigue con la que viene", async () => {
    const { m, orden, llegadas, fetch } = await montar();
    for (let i = 1; i <= 200; i++) llegadas.push(llegadaA(ID(i)));
    m.h.sumar({ monto: "2.0000000", nota: `tk:o:${orden}`, op: ID(201) });
    const r = await leerPagos(haciaHorizon(fetch as never), COBROS, null);
    expect(r).toMatchObject({ ok: true, completo: true, cursor: ID(201) });
    if (r.ok) expect(r.pagos.map((p) => p.operacion)).toEqual([ID(201)]);
  });
});
