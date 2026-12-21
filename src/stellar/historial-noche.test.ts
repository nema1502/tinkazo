import { describe, expect, it } from "vitest";
import { nativeToScVal } from "@stellar/stellar-sdk";
import { LEDGERS_POR_SEGUNDO_MAX, nocheDeLaCuentaEnElHistorial, sellosDeLaNocheEnElHistorial, type OpcionesDeLaNoche } from "./historial-noche";
import { contratosOficiales } from "./oficiales";
import { CUENTAS_QUE_SELLAN } from "./cuentas-que-sellan";
import { CUENTA_QUE_PAGA, argsDeSello, armarSello, armarTx, registroDeHorizon, type TxArmada } from "./horizon-falso";

/**
 * Los sellos de una noche leídos del historial de la red, por las cuentas que pagan y
 * sellan: es lo que queda cuando el contrato ya no guarda la noche. Sin red: un Horizon
 * de mentira que contesta `/accounts/{cuenta}/transactions` por páginas.
 */

const VIGENTE = contratosOficiales("testnet").find((c) => c.vigente)?.contractId as string;
const AJENO = "CDIBBDORQC4KD2XKHEHUVJRMRBX2JUVN3WBGTPFRO632G6BBDJMMJUU3";
const ANA = "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU";
const BETO = "GANI2NEENDLM6ZATXKFJ4DM5J63BCOUAY2XAFQQUSNVRIKESRYL7VEYH";
const T0 = 1_797_000_000;
const LEDGER0 = 5_000_000;
const huella = (n: number): string => n.toString(16).padStart(64, "0");
/** El punto de la firma de una ronda sin comprimir, como lo recibe `draw`. El contenido no importa: el sorteo se ata por número. */
const sinComprimir = (round: number): Uint8Array => {
  const b = new Uint8Array(96);
  b[0] = 0x01;
  b.fill(round % 256, 1, 48);
  return b;
};

interface Mov {
  tx: TxArmada;
  /** Segundos desde T0. */
  en: number;
  ok?: boolean;
  hash?: string;
  /** Un registro sin sobre, que no sirve pero trae su lugar en la lista. */
  roto?: boolean;
}

/** El sello número `n` de una organizadora: su ronda es 30.000.000 + n, salvo que se pida otra. Su sobre escribe `Raffle(n)`. */
const selloDe = (organizer: string, n: number, contrato = VIGENTE, o: { round?: number; sinNumero?: boolean } = {}): TxArmada =>
  armarSello(
    contrato,
    { organizer, listHash: huella(n), count: 40, numWinners: 1, round: o.round ?? 30_000_000 + n, meta: "Premio" },
    { feeBump: true, ...(o.sinNumero ? {} : { id: n }) },
  );
/** El sorteo del número `n`, con la firma de una ronda. */
const sorteoDe = (n: number, round = 30_000_000 + n, contrato = VIGENTE): TxArmada =>
  armarTx({
    contrato,
    funcion: "draw",
    args: [nativeToScVal(BigInt(n), { type: "u64" }), nativeToScVal(sinComprimir(round))],
  });

/**
 * Un Horizon que lista los movimientos de cada cuenta, en orden, desde el cursor pedido. Lo que guarda empieza en
 * `masViejo` (por defecto, todo), y su raíz lo dice. Como el de verdad, en orden ascendente no avisa nada si el cursor es
 * anterior: contesta desde lo más viejo que tiene. En descendente, o con `antesCon410`, contesta 410.
 */
function horizonDeCuentas(porCuenta: Record<string, Mov[]>, o: { caido?: boolean; masViejo?: number; antesCon410?: boolean; sinRaiz?: boolean } = {}) {
  const pedidos: string[] = [];
  const masViejo = BigInt(o.masViejo ?? 1);
  const f = (async (entrada: string | URL | Request) => {
    const url = new URL(String(entrada));
    pedidos.push(url.toString());
    if (o.caido) return new Response("", { status: 503 });
    if (url.pathname === "/") {
      return o.sinRaiz ? new Response("{}", { status: 404 }) : new Response(JSON.stringify({ history_elder_ledger: Number(masViejo) }), { status: 200 });
    }
    const antes = BigInt(url.searchParams.get("cursor") ?? "0") >> 32n < masViejo;
    if (antes && (o.antesCon410 || url.searchParams.get("order") === "desc")) {
      return new Response(JSON.stringify({ type: "before_history", status: 410 }), { status: 410 });
    }
    const m = /^\/accounts\/([A-Z0-9]+)\/transactions$/.exec(url.pathname);
    if (!m) return new Response("{}", { status: 404 });
    const movs = porCuenta[m[1] as string] ?? [];
    const cursor = BigInt(url.searchParams.get("cursor") ?? "0");
    const limite = Number(url.searchParams.get("limit") ?? "10");
    const registros = movs
      .map((x, i) => {
        const ledger = LEDGER0 + Math.round(x.en / 5);
        const token = (BigInt(ledger) << 32n) + BigInt(i + 1) * 4096n;
        const r = registroDeHorizon(x.tx, { ledger, cierre: T0 + x.en, successful: x.ok ?? true, ...(x.hash ? { hash: x.hash } : {}) });
        if (x.roto) delete r.envelope_xdr;
        return { ...r, paging_token: String(token), token };
      })
      // Lo anterior a lo que guarda ya no está.
      .filter((r) => r.token > cursor && r.token >> 32n >= masViejo)
      .slice(0, limite)
      .map(({ token: _t, ...r }) => r);
    return new Response(JSON.stringify({ _embedded: { records: registros } }), { status: 200 });
  }) as typeof fetch;
  return { fetch: f, pedidos };
}

const op = (h: ReturnType<typeof horizonDeCuentas>, extra: Partial<OpcionesDeLaNoche> = {}): OpcionesDeLaNoche => ({
  red: "testnet",
  organizer: ANA,
  cuentas: [CUENTA_QUE_PAGA],
  desde: T0 - 3600,
  hasta: T0 + 3600,
  cerca: { ledger: LEDGER0, closedAt: T0 },
  fetch: h.fetch,
  horizon: "https://horizon.example.org",
  esperaMs: 0,
  ...extra,
});

describe("los sellos de una noche, del historial", () => {
  it("lista los sellos de la cuenta que pagó quien paga, solo los de la noche y solo de esa organizadora", async () => {
    // El sobre lleva la hora en que se armó: se arma una vez y se compara con ese.
    const dos = selloDe(ANA, 2);
    const h = horizonDeCuentas({
      [CUENTA_QUE_PAGA]: [
        { tx: selloDe(ANA, 1), en: -7200 },
        { tx: dos, en: -60 },
        { tx: selloDe(BETO, 3), en: 0 },
        { tx: selloDe(ANA, 4, AJENO), en: 30 },
        { tx: selloDe(ANA, 5), en: 60, ok: false },
        { tx: selloDe(ANA, 6), en: 600 },
        { tx: selloDe(ANA, 7), en: 7200 },
      ],
    });
    const r = await sellosDeLaNocheEnElHistorial(op(h));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.completo).toBe(true);
    expect(r.sellos.map((s) => s.listHash)).toEqual([huella(2), huella(6)]);
    const primero = r.sellos[0];
    expect(primero?.organizer).toBe(ANA);
    expect(primero?.sealedAt).toBe(T0 - 60);
    expect(primero?.stx).toBe(dos.hashInterior);
    // Con el número que escribe su sobre, atado por el hash: así coincide con lo que lo nombra solo por número.
    expect(primero?.id).toBe("2");
    // Arranca antes de la noche: el ledger de referencia menos lo que pueden ocupar las horas de antes.
    const pedido = new URL(h.pedidos[0] as string);
    expect(pedido.pathname).toBe(`/accounts/${CUENTA_QUE_PAGA}/transactions`);
    expect(pedido.searchParams.get("order")).toBe("asc");
    const desdeLedger = LEDGER0 - Math.ceil(3600 * LEDGERS_POR_SEGUNDO_MAX);
    expect(BigInt(pedido.searchParams.get("cursor") as string)).toBeLessThanOrEqual(BigInt(desdeLedger) << 32n);
  });

  it("un sorteo que salió bien con el número del sello dice que se sorteó, y sin él no se sabe", async () => {
    const h = horizonDeCuentas({
      [CUENTA_QUE_PAGA]: [
        { tx: selloDe(ANA, 2), en: 0 },
        { tx: selloDe(ANA, 6), en: 600 },
        { tx: sorteoDe(2), en: 640 },
        { tx: sorteoDe(6), en: 700, ok: false },
      ],
    });
    const r = await sellosDeLaNocheEnElHistorial(op(h));
    expect(r.ok && r.sellos.map((s) => [s.listHash, s.drawn])).toEqual([
      [huella(2), true],
      [huella(6), null],
    ]);
  });

  it("dos sellos con la misma ronda y un solo sorteo: el otro no pasa por sorteado", async () => {
    // Pasa en la ventana de 3 segundos de una ronda: la firma es la misma para los dos, el sorteo es de uno solo.
    const R = 30_000_500;
    const h = horizonDeCuentas({
      [CUENTA_QUE_PAGA]: [
        { tx: selloDe(ANA, 2, VIGENTE, { round: R }), en: 0 },
        { tx: selloDe(BETO, 3, VIGENTE, { round: R }), en: 2 },
        { tx: sorteoDe(3, R), en: 120 },
      ],
    });
    const r = await sellosDeLaNocheEnElHistorial(op(h));
    expect(r.ok && r.sellos.map((s) => [s.listHash, s.drawn])).toEqual([[huella(2), null]]);
    const deBeto = await sellosDeLaNocheEnElHistorial(op(h, { organizer: BETO }));
    expect(deBeto.ok && deBeto.sellos.map((s) => [s.listHash, s.drawn])).toEqual([[huella(3), true]]);
  });

  it("sin el número en el sobre del sello, o con el sorteo en otro contrato, no afirma que se sorteó", async () => {
    const h = horizonDeCuentas({
      [CUENTA_QUE_PAGA]: [
        { tx: selloDe(ANA, 2, VIGENTE, { sinNumero: true }), en: 0 },
        { tx: selloDe(ANA, 4), en: 10 },
        { tx: sorteoDe(2), en: 40 },
        { tx: sorteoDe(4, 30_000_004, AJENO), en: 50 },
      ],
    });
    const r = await sellosDeLaNocheEnElHistorial(op(h));
    expect(r.ok && r.sellos.map((s) => s.drawn)).toEqual([null, null]);
    // Sin el número en el sobre, el sello va sin número: no se inventa.
    expect(r.ok && r.sellos.map((s) => s.id)).toEqual([undefined, "4"]);
  });

  it("junta lo de varias cuentas sin repetir, y sigue las páginas", async () => {
    const SELLADORA = BETO;
    const mismo = selloDe(ANA, 2);
    const h = horizonDeCuentas({
      [CUENTA_QUE_PAGA]: [{ tx: mismo, en: 0 }, { tx: selloDe(ANA, 3), en: 10 }, { tx: selloDe(ANA, 4), en: 20 }, { tx: selloDe(ANA, 5), en: 30 }],
      [SELLADORA]: [{ tx: mismo, en: 0 }, { tx: selloDe(ANA, 8), en: 50 }],
    });
    const r = await sellosDeLaNocheEnElHistorial(op(h, { cuentas: [CUENTA_QUE_PAGA, SELLADORA], porPagina: 2 }));
    expect(r.ok && r.sellos.map((s) => s.listHash)).toEqual([huella(2), huella(3), huella(4), huella(5), huella(8)]);
    expect(h.pedidos.filter((p) => new URL(p).pathname === `/accounts/${CUENTA_QUE_PAGA}/transactions`).length).toBe(3);
  });

  it("si se acaban las páginas antes del final de la noche, lo dice", async () => {
    const h = horizonDeCuentas({
      [CUENTA_QUE_PAGA]: [1, 2, 3, 4, 5, 6].map((n) => ({ tx: selloDe(ANA, n), en: n * 10 })),
    });
    const r = await sellosDeLaNocheEnElHistorial(op(h, { porPagina: 2, maxPaginas: 2 }));
    expect(r.ok && r.completo).toBe(false);
    expect(r.ok && r.sellos).toHaveLength(4);
  });

  it("un registro cuyo sobre no es el de su hash no se toma", async () => {
    const h = horizonDeCuentas({ [CUENTA_QUE_PAGA]: [{ tx: selloDe(ANA, 2), en: 0, hash: "d".repeat(64) }] });
    const r = await sellosDeLaNocheEnElHistorial(op(h));
    expect(r.ok && r.sellos).toEqual([]);
  });

  it("una página llena de registros rotos no se pide otra vez: el cursor avanza igual", async () => {
    const h = horizonDeCuentas({
      [CUENTA_QUE_PAGA]: [
        { tx: selloDe(ANA, 1), en: 0, roto: true },
        { tx: selloDe(ANA, 2), en: 5, roto: true },
        { tx: selloDe(ANA, 3), en: 10 },
      ],
    });
    const r = await sellosDeLaNocheEnElHistorial(op(h, { porPagina: 2 }));
    expect(r.ok && r.sellos.map((s) => s.listHash)).toEqual([huella(3)]);
    expect(r.ok && r.completo).toBe(true);
    expect(h.pedidos.filter((p) => new URL(p).pathname !== "/")).toHaveLength(2);
  });

  it("una página que no mueve el cursor no se repite hasta el tope", async () => {
    const pedidos: string[] = [];
    const basura = (async (entrada: string | URL | Request) => {
      pedidos.push(String(entrada));
      return new Response(JSON.stringify({ _embedded: { records: [{ x: 1 }, { x: 2 }] } }), { status: 200 });
    }) as typeof fetch;
    const r = await sellosDeLaNocheEnElHistorial(op({ fetch: basura, pedidos }, { porPagina: 2, maxPaginas: 10 }));
    expect(r.ok && r.completo).toBe(false);
    expect(pedidos).toHaveLength(1);
  });

  it("toda la lectura tiene un plazo: lo que no alcanzó deja la noche incompleta", async () => {
    let reloj = 0;
    const lento = horizonDeCuentas({ [CUENTA_QUE_PAGA]: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ tx: selloDe(ANA, n), en: n * 10 })) });
    const f = (async (entrada: string | URL | Request) => {
      // Cada pedido tarda 4 segundos del reloj de la prueba.
      reloj += 4_000;
      return lento.fetch(entrada);
    }) as typeof fetch;
    const r = await sellosDeLaNocheEnElHistorial(
      op({ fetch: f, pedidos: lento.pedidos }, { porPagina: 2, plazoTotalMs: 10_000, ahora: () => reloj, cuentas: [CUENTA_QUE_PAGA, BETO] }),
    );
    expect(r.ok && r.completo).toBe(false);
    // A los 10 segundos ya no se pide nada más. Las dos cuentas se leen a la vez: la lenta no deja sin leer a BETO.
    expect(lento.pedidos.length).toBeLessThanOrEqual(3);
    expect(lento.pedidos.some((p) => p.includes(BETO))).toBe(true);
  });

  it("una cuenta con muchas páginas no deja sin leer a la sorteadora: el sorteo se ve igual", async () => {
    let reloj = 0;
    const SORTEADORA = BETO;
    const muchas = horizonDeCuentas({
      [CUENTA_QUE_PAGA]: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ tx: selloDe(ANA, n), en: n * 10 })),
      [SORTEADORA]: [{ tx: sorteoDe(1), en: 200 }],
    });
    const f = (async (entrada: string | URL | Request) => {
      if (String(entrada).includes(CUENTA_QUE_PAGA)) reloj += 4_000;
      return muchas.fetch(entrada);
    }) as typeof fetch;
    const r = await sellosDeLaNocheEnElHistorial(
      op({ fetch: f, pedidos: muchas.pedidos }, { porPagina: 2, plazoTotalMs: 10_000, ahora: () => reloj, cuentas: [CUENTA_QUE_PAGA, SORTEADORA] }),
    );
    expect(r.ok && r.sellos.find((s) => s.listHash === huella(1))?.drawn).toBe(true);
  });

  it("si Horizon ya no guarda el principio de la noche, lee lo que tiene sin un 410 y no la da por completa", async () => {
    // En orden ascendente Horizon no contesta 410: lista desde lo más viejo que guarda. Lo dice su raíz.
    const h = horizonDeCuentas({ [CUENTA_QUE_PAGA]: [{ tx: selloDe(ANA, 2), en: 0 }, { tx: selloDe(ANA, 3), en: 600 }] }, { masViejo: LEDGER0 - 10 });
    const r = await sellosDeLaNocheEnElHistorial(op(h));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sellos.map((s) => s.listHash)).toEqual([huella(2), huella(3)]);
    expect(r.completo).toBe(false);
    expect(h.pedidos.filter((p) => new URL(p).pathname === "/")).toHaveLength(1);
  });

  it("un sello que llama a otro contrato que el oficial, como el de premios de una campaña, no entra en la noche", async () => {
    // Del historial se leen solo los `seal` a un contrato oficial (protocolo §7.4): los de una campaña pasan por el suyo.
    const h = horizonDeCuentas({ [CUENTA_QUE_PAGA]: [{ tx: selloDe(ANA, 2), en: 0 }, { tx: selloDe(ANA, 4, AJENO), en: 30 }] });
    const r = await sellosDeLaNocheEnElHistorial(op(h));
    expect(r.ok && r.sellos.map((s) => s.listHash)).toEqual([huella(2)]);
  });

  it("si Horizon guarda toda la noche lo da por completo, y si su raíz no dice desde cuándo guarda, no", async () => {
    const movs = { [CUENTA_QUE_PAGA]: [{ tx: selloDe(ANA, 2), en: 0 }] };
    const todo = await sellosDeLaNocheEnElHistorial(op(horizonDeCuentas(movs)));
    expect(todo.ok && todo.completo).toBe(true);
    const sinRaiz = await sellosDeLaNocheEnElHistorial(op(horizonDeCuentas(movs, { sinRaiz: true })));
    expect(sinRaiz.ok && sinRaiz.sellos).toHaveLength(1);
    expect(sinRaiz.ok && sinRaiz.completo).toBe(false);
  });

  it("si un Horizon contesta 410 por el principio de la noche, sigue desde lo más viejo que tiene y no la da por completa", async () => {
    const h = horizonDeCuentas(
      { [CUENTA_QUE_PAGA]: [{ tx: selloDe(ANA, 2), en: 0 }, { tx: selloDe(ANA, 3), en: 600 }] },
      { masViejo: LEDGER0 - 10, antesCon410: true },
    );
    const r = await sellosDeLaNocheEnElHistorial(op(h));
    expect(r.ok && r.sellos.map((s) => s.listHash)).toEqual([huella(2), huella(3)]);
    expect(r.ok && r.completo).toBe(false);
  });

  it("si se sabe que las cuentas leídas no son todas las que sellan, no da la noche por completa", async () => {
    const h = horizonDeCuentas({ [CUENTA_QUE_PAGA]: [{ tx: selloDe(ANA, 2), en: 0 }] });
    const r = await sellosDeLaNocheEnElHistorial(op(h, { listaCompleta: false }));
    expect(r.ok && r.sellos).toHaveLength(1);
    expect(r.ok && r.completo).toBe(false);
  });

  it("la noche de una cuenta común leída del historial nunca se da por completa: un sello puede salir de otra cuenta", async () => {
    // Todas las cuentas que se leen terminan bien. Igual, un `seal` mandado desde otra cuenta con la autorización de
    // la organizadora no aparece en ninguna de ellas.
    const paga = CUENTAS_QUE_SELLAN.testnet.paga[0] as string;
    const h = horizonDeCuentas({ [paga]: [{ tx: selloDe(ANA, 2), en: 0 }], [ANA]: [{ tx: selloDe(ANA, 3), en: 60 }] });
    const r = await nocheDeLaCuentaEnElHistorial({ red: "testnet", organizer: ANA, desde: T0 - 3600, hasta: T0 + 3600, cerca: { ledger: LEDGER0, closedAt: T0 }, fetch: h.fetch, horizon: "https://horizon.example.org" });
    expect(r.ok && r.sellos.map((s) => s.listHash)).toEqual([huella(2), huella(3)]);
    expect(r.ok && r.completo).toBe(false);
  });

  it("con Horizon caído no afirma nada", async () => {
    const h = horizonDeCuentas({}, { caido: true });
    expect(await sellosDeLaNocheEnElHistorial(op(h))).toEqual({ ok: false });
  });

  it("sin cuentas que leer no hay nada que decir", async () => {
    const h = horizonDeCuentas({});
    expect(await sellosDeLaNocheEnElHistorial(op(h, { cuentas: [] }))).toEqual({ ok: false });
  });
});
