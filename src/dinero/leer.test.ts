import { Account, Asset, Keypair, Memo, MuxedAccount, Networks, Operation, SorobanDataBuilder, StrKey, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { AHORA_S, AYUDANTE, CASA, COBROS, COMISIONES, COSTO, DESTINO, DUENA, llaveDePrueba, OTRA, quienFirma, RESERVAS, SECUENCIA } from "./ayuda-de-pruebas";
import { EMISOR_DEL_DOLAR } from "./casa";
import { SALTO_DE_LA_AYUDA } from "./formas";
import { firmantesSirven, leerPapel, type Papel, saldoSirve } from "./leer";
import { armarAbrir, armarAyuda, armarCerrar, armarMandar, armarMandarPorAyuda, armarQuitarAyuda, firmarPapel, VALE_S } from "./papeles";

const cuenta = DUENA.publicKey();
const ayudante = AYUDANTE.publicKey();
const reservas = CASA.reservas;
const EMISOR = EMISOR_DEL_DOLAR.mainnet;
const USDC = new Asset("USDC", EMISOR);
const VENCE = AHORA_S + VALE_S;
const HOY = BigInt(SECUENCIA);

/** Un sobre armado a mano, sin nada de `formas.ts`: así una prueba puede cambiar una sola cosa. */
interface AMano {
  origen: string;
  numero: bigint;
  ops: xdr.Operation[];
  desde?: number;
  vence: number;
  memo?: Memo;
  comision?: string;
  ledgers?: { minLedger: number; maxLedger: number };
  minimo?: string;
  edad?: bigint;
  brecha?: number;
  firmantes?: string[];
}
function aMano(s: AMano): Transaction {
  const base = StrKey.isValidMed25519PublicKey(s.origen) ? MuxedAccount.fromAddress(s.origen, (s.numero - 1n).toString()) : new Account(s.origen, (s.numero - 1n).toString());
  const b = new TransactionBuilder(base, {
    fee: s.comision ?? "100",
    networkPassphrase: Networks.PUBLIC,
    timebounds: { minTime: s.desde ?? 0, maxTime: s.vence },
    memo: s.memo ?? Memo.none(),
    ...(s.ledgers ? { ledgerbounds: s.ledgers } : {}),
    ...(s.minimo === undefined ? {} : { minAccountSequence: s.minimo }),
    ...(s.edad === undefined ? {} : { minAccountSequenceAge: s.edad }),
    ...(s.brecha === undefined ? {} : { minAccountSequenceLedgerGap: s.brecha }),
    ...(s.firmantes ? { extraSigners: s.firmantes } : {}),
  });
  for (const op of s.ops) b.addOperation(op);
  return b.build();
}

const empieza = (o: { a?: string; source?: string } = {}) => Operation.beginSponsoringFutureReserves({ sponsoredId: o.a ?? cuenta, ...(o.source ? { source: o.source } : {}) });
const crea = (o: { a?: string; con?: string } = {}) => Operation.createAccount({ destination: o.a ?? cuenta, startingBalance: o.con ?? "0" });
const linea = (o: { asset?: Asset; limit?: string; source?: string } = {}) =>
  Operation.changeTrust({ asset: o.asset ?? USDC, ...(o.limit === undefined ? {} : { limit: o.limit }), ...(o.source ? { source: o.source } : {}) });
const termina = (source?: string) => Operation.endSponsoringFutureReserves(source ? { source } : {});
const paga = (destination: string, amount: string, asset = USDC, source?: string) => Operation.payment({ destination, asset, amount, ...(source ? { source } : {}) });
const cierra = (destination = DESTINO) => Operation.accountMerge({ destination });
const suma = (o: { de?: string; weight?: number; mas?: object } = {}) =>
  Operation.setOptions({ masterWeight: 3, lowThreshold: 3, medThreshold: 2, highThreshold: 3, signer: { ed25519PublicKey: o.de ?? ayudante, weight: o.weight ?? 1 }, ...o.mas });
const saca = (o: { de?: string; weight?: number; mas?: object } = {}) => Operation.setOptions({ signer: { ed25519PublicKey: o.de ?? ayudante, weight: o.weight ?? 0 }, ...o.mas });
const adelanta = (hasta: bigint) => Operation.bumpSequence({ bumpTo: hasta.toString() });
const PASADOS = HOY + 1n + SALTO_DE_LA_AYUDA;
const conM = (g: string) => new MuxedAccount(new Account(g, "0"), "7").accountId();
const HASH_X = StrKey.encodeSha256Hash(new Uint8Array(32).fill(8));

/** Los nueve sobres buenos, armados a mano. */
const BUENOS = {
  abrir: { origen: reservas, numero: HOY + 1n, vence: VENCE, ops: [empieza(), crea(), linea({ source: cuenta }), termina(cuenta)] },
  linea: { origen: reservas, numero: HOY + 1n, vence: VENCE, ops: [empieza(), linea({ source: cuenta }), termina(cuenta)] },
  mandar: { origen: cuenta, numero: HOY + 1n, vence: VENCE, ops: [paga(DESTINO, "3"), paga(COBROS, "0.5")] },
  porAyuda: { origen: reservas, numero: HOY + 1n, vence: VENCE, firmantes: [ayudante], ops: [paga(DESTINO, "3", USDC, cuenta), paga(COBROS, "0.5", USDC, cuenta)] },
  cerrar: { origen: cuenta, numero: HOY + 1n, vence: VENCE, ops: [paga(DESTINO, "12"), paga(COBROS, "0.5"), linea({ limit: "0" }), cierra()] },
  vacia: { origen: cuenta, numero: HOY + 1n, vence: VENCE, ops: [linea({ limit: "0" }), cierra()] },
  empezar: { origen: cuenta, numero: HOY + SALTO_DE_LA_AYUDA, vence: 0, minimo: "0", firmantes: [ayudante], ops: [Operation.bumpSequence({ bumpTo: "0" })] },
  sumar: { origen: cuenta, numero: HOY + SALTO_DE_LA_AYUDA + 1n, vence: 0, edad: 172_800n, firmantes: [ayudante], ops: [empieza({ source: reservas }), suma(), saca({ de: reservas, weight: 1 }), termina()] },
  quitar: { origen: cuenta, numero: HOY + 1n, vence: VENCE, ops: [saca(), saca({ de: reservas }), adelanta(PASADOS)] },
} satisfies Record<string, AMano>;
type Cual = keyof typeof BUENOS;
const CUALES = Object.keys(BUENOS) as Cual[];

/** Los de `papeles.ts`, para comprobar que los de a mano son los mismos. */
function deVerdad(): Record<Cual, string> {
  const comun = { cuenta, secuencia: SECUENCIA, ahoraS: AHORA_S };
  const cerrar = (dolares: bigint): string => {
    const estado = { cuenta, secuencia: SECUENCIA, dolares, xlm: 0n, reserva: 0n, otrasMonedas: 0, firmantes: [cuenta], anotadas: 1, pagaPorOtras: 0, inmutable: false };
    const r = armarCerrar(CASA, { estado, destino: DESTINO, ahoraS: AHORA_S });
    return r.ok ? r.papel.sobre : "no se armó";
  };
  const { empezar, sumar } = armarAyuda(CASA, { cuenta, ayudante, secuencia: SECUENCIA, anterior: null, firmantes: [cuenta] });
  return {
    abrir: armarAbrir(CASA, { ...comun, yaExiste: false }).sobre,
    linea: armarAbrir(CASA, { ...comun, yaExiste: true }).sobre,
    mandar: armarMandar(CASA, { ...comun, destino: DESTINO, monto: 30_000_000n }).sobre,
    porAyuda: armarMandarPorAyuda(CASA, { ...comun, ayudante, destino: DESTINO, monto: 30_000_000n }).sobre,
    cerrar: cerrar(125_000_000n),
    vacia: cerrar(0n),
    empezar: empezar.sobre,
    sumar: sumar.sobre,
    quitar: armarQuitarAyuda(CASA, { ...comun, ayudante }).sobre,
  };
}

const parecidos: [string, () => string][] = [];
const cambiar = (que: string, cual: Cual, cambio: (bueno: AMano) => Partial<AMano>): void => {
  parecidos.push([`${cual}: ${que}`, () => aMano({ ...BUENOS[cual], ...cambio(BUENOS[cual]) }).toXDR()]);
};
/** Cambia una operación del sobre bueno por otra. */
const en = (cual: Cual, i: number, op: xdr.Operation): xdr.Operation[] => BUENOS[cual].ops.map((o, k) => (k === i ? op : o));

// Los mismos cambios en cada uno de los nueve.
for (const cual of CUALES) {
  const ayuda = cual === "empezar" || cual === "sumar";
  for (const [quien, de] of [["la de cobros", COBROS], ["la de las comisiones", COMISIONES], ["la del emisor", EMISOR]] as const) cambiar(`lo empieza ${quien}`, cual, () => ({ origen: de }));
  cambiar("un origen con número adentro", cual, (b) => ({ origen: conM(b.origen) }));
  cambiar("un pago de más al final", cual, (b) => ({ ops: [...b.ops, paga(OTRA, "1")] }));
  cambiar("una operación de más al principio", cual, (b) => ({ ops: [Operation.bumpSequence({ bumpTo: "0" }), ...b.ops] }));
  cambiar("sin la última operación", cual, (b) => ({ ops: b.ops.slice(0, -1) }));
  cambiar("la primera operación, con otro origen", cual, (b) => ({
    ops: b.ops.map((o, i) => (i === 0 ? new xdr.Operation({ sourceAccount: Keypair.fromPublicKey(OTRA).xdrMuxedAccount(), body: o.body }) : o)),
  }));
  cambiar("declara más comisión", cual, () => ({ comision: "101" }));
  cambiar("declara una comisión enorme", cual, () => ({ comision: "100000000" }));
  cambiar("vale recién desde una hora", cual, () => ({ desde: 1 }));
  cambiar(ayuda ? "vence" : "no vence", cual, () => ({ vence: ayuda ? VENCE : 0 }));
  cambiar("solo hasta un ledger", cual, () => ({ ledgers: { minLedger: 0, maxLedger: 60_000_000 } }));
  cambiar("pide una firma de más", cual, (b) => ({ firmantes: [...(b.firmantes ?? []), OTRA] }));
  cambiar("pide esperar unos ledgers", cual, () => ({ brecha: 1 }));
  cambiar("una nota de tipo hash", cual, () => ({ memo: Memo.hash(new Uint8Array(32).fill(1)) }));
  cambiar("la nota de un premio", cual, () => ({ memo: Memo.text("tk:premio:5:0") }));
  if (cual === "empezar") continue;
  cambiar("las dos primeras, al revés", cual, (b) => ({ ops: [b.ops[1], b.ops[0], ...b.ops.slice(2)] as xdr.Operation[] }));
  cambiar("la última operación, con otro origen", cual, (b) => ({
    ops: b.ops.map((o, i) => (i === b.ops.length - 1 ? new xdr.Operation({ sourceAccount: Keypair.fromPublicKey(OTRA).xdrMuxedAccount(), body: o.body }) : o)),
  }));
}

// Abrir.
for (const [que, i, op] of [
  ["paga las reservas de otra", 0, empieza({ a: OTRA })],
  ["crea otra cuenta", 1, crea({ a: OTRA })],
  ["la crea con XLM de Tinkazo", 1, crea({ con: "1" })],
  ["la crea con lo mínimo que hay", 1, crea({ con: "0.0000001" })],
  ["la línea de otro emisor", 2, linea({ asset: new Asset("USDC", OTRA), source: cuenta })],
  ["la línea de otra moneda del mismo emisor", 2, linea({ asset: new Asset("EURC", EMISOR), source: cuenta })],
  ["la línea con otro código, de cinco letras", 2, linea({ asset: new Asset("USDCX", EMISOR), source: cuenta })],
  ["la línea con un tope", 2, linea({ limit: "1000", source: cuenta })],
  ["la línea la pone Tinkazo", 2, linea()],
  ["la línea la pone otra", 2, linea({ source: OTRA })],
  ["termina Tinkazo", 3, termina()],
  ["en vez de terminar, deja de pagar otra cosa", 3, Operation.revokeAccountSponsorship({ account: OTRA })],
] as [string, number, xdr.Operation][]) cambiar(que, "abrir", () => ({ ops: en("abrir", i, op) }));
cambiar("con una nota", "abrir", () => ({ memo: Memo.text("hola") }));
cambiar("la cuenta de cobros como si fuera una persona", "abrir", () => ({ ops: [empieza({ a: COBROS }), crea({ a: COBROS }), linea({ source: COBROS }), termina(COBROS)] }));

// Abrir una que ya existe.
for (const [que, i, op] of [
  ["paga las reservas de otra", 0, empieza({ a: OTRA })],
  ["la línea de otro emisor", 1, linea({ asset: new Asset("USDC", OTRA), source: cuenta })],
  ["la línea con un tope", 1, linea({ limit: "1000", source: cuenta })],
  ["la línea la pone Tinkazo", 1, linea()],
  ["la línea la pone otra", 1, linea({ source: OTRA })],
  ["le suma una firma en vez de la línea", 1, Operation.setOptions({ signer: { ed25519PublicKey: OTRA, weight: 1 }, source: cuenta })],
  ["termina Tinkazo", 2, termina()],
] as [string, number, xdr.Operation][]) cambiar(que, "linea", () => ({ ops: en("linea", i, op) }));
cambiar("con una nota", "linea", () => ({ memo: Memo.text("hola") }));
cambiar("la cuenta de cobros como si fuera una persona", "linea", () => ({ ops: [empieza({ a: COBROS }), linea({ source: COBROS }), termina(COBROS)] }));

// Mandar, con cualquiera de las dos firmas, y cerrar: los pagos.
for (const cual of ["mandar", "porAyuda", "cerrar"] as const) {
  const de = cual === "porAyuda" ? cuenta : undefined;
  for (const [que, i, op] of [
    ["paga con XLM", 0, paga(DESTINO, "3", Asset.native(), de)],
    ["paga con otro emisor", 0, paga(DESTINO, "3", new Asset("USDC", OTRA), de)],
    ["paga con otra moneda", 0, paga(DESTINO, "3", new Asset("EURC", EMISOR), de)],
    ["el costo, con otro emisor", 1, paga(COBROS, "0.5", new Asset("USDC", OTRA), de)],
    ["el costo, en XLM", 1, paga(COBROS, "0.5", Asset.native(), de)],
    ["el costo, un poquito menos", 1, paga(COBROS, "0.4999999", USDC, de)],
    ["el costo, un poquito más", 1, paga(COBROS, "0.5000001", USDC, de)],
    ["el costo, a otra cuenta", 1, paga(OTRA, "0.5", USDC, de)],
    ["el costo, a las reservas", 1, paga(reservas, "0.5", USDC, de)],
    ["a la propia cuenta", 0, paga(cuenta, "3", USDC, de)],
    ["a las reservas", 0, paga(reservas, "3", USDC, de)],
    ["a cobros", 0, paga(COBROS, "3", USDC, de)],
    ["al emisor", 0, paga(EMISOR, "3", USDC, de)],
    ["a una dirección con número adentro", 0, paga(conM(DESTINO), "3", USDC, de)],
    ["convierte en vez de pagar", 0, Operation.pathPaymentStrictSend({ sendAsset: USDC, sendAmount: "3", destination: DESTINO, destAsset: USDC, destMin: "3", path: [], ...(de ? { source: de } : {}) })],
  ] as [string, number, xdr.Operation][]) cambiar(que, cual, () => ({ ops: en(cual, i, op) }));
}
for (const cual of ["cerrar", "vacia"] as const) {
  const n = BUENOS[cual].ops.length;
  for (const [que, i, op] of [
    ["deja la línea con un tope", n - 2, linea({ limit: "1" })],
    ["deja la línea abierta", n - 2, linea()],
    ["saca la línea de otro emisor", n - 2, linea({ asset: new Asset("USDC", OTRA), limit: "0" })],
    ["se cierra hacia las reservas", n - 1, cierra(reservas)],
    ["se cierra hacia cobros", n - 1, cierra(COBROS)],
    ["se cierra hacia una dirección con número adentro", n - 1, cierra(conM(DESTINO))],
  ] as [string, number, xdr.Operation][]) cambiar(que, cual, () => ({ ops: en(cual, i, op) }));
}
cambiar("se cierra hacia otro que el que cobra", "cerrar", () => ({ ops: en("cerrar", 3, cierra(OTRA)) }));
cambiar("sin pagar el costo", "cerrar", (b) => ({ ops: b.ops.filter((_o, i) => i !== 1) }));

cambiar("los dos pagos salen de las reservas", "porAyuda", () => ({ ops: [paga(DESTINO, "3"), paga(COBROS, "0.5")] }));
cambiar("el costo sale de las reservas", "porAyuda", () => ({ ops: en("porAyuda", 1, paga(COBROS, "0.5")) }));
cambiar("los dos pagos salen de la cuenta de cobros", "porAyuda", () => ({ ops: [paga(DESTINO, "3", USDC, COBROS), paga(COBROS, "0.5", USDC, COBROS)] }));
cambiar("lo empieza la cuenta de la dueña", "porAyuda", () => ({ origen: cuenta }));
cambiar("lo empieza la cuenta de quien ayuda", "porAyuda", () => ({ origen: ayudante }));

// La ayuda.
for (const cual of ["empezar", "sumar", "porAyuda"] as const) {
  for (const [que, firmantes] of [
    ["sin pedir la firma de quien ayuda", undefined],
    ["pide la de la dueña", [cuenta]],
    ["pide la de Tinkazo", [reservas]],
    ["pide un secreto en vez de una firma", [HASH_X]],
    ["pide la de quien ayuda dos veces", [ayudante, ayudante]],
  ] as [string, string[] | undefined][]) cambiar(que, cual, () => ({ firmantes }));
  if (cual !== "porAyuda") cambiar("con una nota", cual, () => ({ memo: Memo.id("1") }));
}
cambiar("no vale con los números anteriores", "empezar", () => ({ minimo: undefined }));
cambiar("vale con otros números", "empezar", () => ({ minimo: "1" }));
cambiar("pide esperar", "empezar", () => ({ edad: 60n }));
cambiar("adelanta el número de la cuenta", "empezar", () => ({ ops: [Operation.bumpSequence({ bumpTo: "9223372036854775807" })] }));
cambiar("suma la firma ya en el primero", "empezar", () => ({ ops: [suma()] }));
cambiar("mueve dinero", "empezar", () => ({ ops: [paga(DESTINO, "1")] }));
cambiar("sin esperar", "sumar", () => ({ edad: undefined }));
cambiar("espera un segundo menos", "sumar", () => ({ edad: 172_799n }));
cambiar("espera un segundo más", "sumar", () => ({ edad: 172_801n }));
cambiar("vale con cualquier número anterior, o sea sin el primero", "sumar", () => ({ minimo: "0" }));
cambiar("suma a otro que el que firma", "sumar", () => ({ ops: en("sumar", 1, suma({ de: OTRA })) }));
cambiar("con más peso", "sumar", () => ({ ops: en("sumar", 1, suma({ weight: 2 })) }));
cambiar("saca la firma en vez de sumarla", "sumar", () => ({ ops: en("sumar", 1, suma({ weight: 0 })) }));
cambiar("de paso le quita la firma a la dueña", "sumar", () => ({ ops: en("sumar", 1, suma({ mas: { masterWeight: 0 } })) }));
cambiar("deja que quien ayuda mueva el dinero sola", "sumar", () => ({ ops: en("sumar", 1, suma({ mas: { medThreshold: 1 } })) }));
cambiar("mandar pide la firma de la dueña", "sumar", () => ({ ops: en("sumar", 1, suma({ mas: { medThreshold: 3 } })) }));
cambiar("deja que las dos juntas saquen a la dueña", "sumar", () => ({ ops: en("sumar", 1, suma({ mas: { highThreshold: 2 } })) }));
cambiar("deja que las dos juntas muevan el número de la cuenta", "sumar", () => ({ ops: en("sumar", 1, suma({ mas: { lowThreshold: 2 } })) }));
cambiar("sin la firma de las reservas", "sumar", (b) => ({ ops: b.ops.filter((_o, i) => i !== 2) }));
cambiar("la firma de las reservas alcanza sola", "sumar", () => ({ ops: en("sumar", 2, saca({ de: reservas, weight: 2 })) }));
cambiar("la segunda firma es de cobros", "sumar", () => ({ ops: en("sumar", 2, saca({ de: COBROS, weight: 1 })) }));
cambiar("la segunda firma es de otra persona", "sumar", () => ({ ops: en("sumar", 2, saca({ de: OTRA, weight: 1 })) }));
cambiar("la segunda firma es otra vez la de quien ayuda", "sumar", () => ({ ops: en("sumar", 2, saca({ weight: 1 })) }));
cambiar("con la segunda firma baja cuántas hacen falta", "sumar", () => ({ ops: en("sumar", 2, saca({ de: reservas, weight: 1, mas: { medThreshold: 1 } })) }));
cambiar("la firma de la dueña vale lo mismo", "sumar", () => ({ ops: en("sumar", 1, suma({ mas: { masterWeight: 1 } })) }));
cambiar("sin decir cuánto vale cada firma", "sumar", () => ({ ops: en("sumar", 1, saca({ weight: 1 })) }));
cambiar("la reserva la paga la propia cuenta", "sumar", () => ({ ops: en("sumar", 0, empieza()) }));
cambiar("la reserva la paga cobros", "sumar", () => ({ ops: en("sumar", 0, empieza({ source: COBROS })) }));
cambiar("paga las reservas de otra", "sumar", () => ({ ops: en("sumar", 0, empieza({ a: OTRA, source: reservas })) }));

// Quitar la ayuda.
for (const [que, i, op] of [
  ["deja la firma", 0, saca({ weight: 1 })],
  ["saca la firma de la propia dueña", 0, saca({ de: cuenta })],
  ["saca la de Tinkazo", 0, saca({ de: reservas })],
  ["de paso le quita la firma a la dueña", 0, saca({ mas: { masterWeight: 0 } })],
  ["de paso cambia cuántas firmas hacen falta", 0, saca({ mas: { highThreshold: 0 } })],
  ["de paso pone un dominio", 0, saca({ mas: { homeDomain: "example.org" } })],
  ["saca un secreto en vez de una firma", 0, Operation.setOptions({ signer: { sha256Hash: "08".repeat(32), weight: 0 } })],
  ["no saca a nadie", 0, Operation.setOptions({})],
  ["deja la firma de las reservas", 1, saca({ de: reservas, weight: 1 })],
  ["en vez de la de las reservas saca la de otra", 1, saca({ de: OTRA })],
  ["con la de las reservas cambia cuántas hacen falta", 1, saca({ de: reservas, mas: { medThreshold: 1 } })],
  ["se queda un número antes", 2, adelanta(PASADOS - 1n)],
  ["pasa un número de más", 2, adelanta(PASADOS + 1n)],
  ["no adelanta nada", 2, adelanta(0n)],
  ["gasta todos los números", 2, adelanta(9_223_372_036_854_775_807n)],
] as [string, number, xdr.Operation][]) cambiar(que, "quitar", () => ({ ops: en("quitar", i, op) }));
cambiar("con una nota", "quitar", () => ({ memo: Memo.text("hola") }));
cambiar("sin sacar la firma de las reservas", "quitar", (b) => ({ ops: b.ops.filter((_o, i) => i !== 1) }));

// Lo que quien ayuda podría dejar hecho para después de que la quiten: el lector no reconoce ninguno, así que las reservas no los firman.
for (const [que, op] of [
  ["una oferta que traba el saldo", Operation.manageSellOffer({ source: cuenta, selling: USDC, buying: Asset.native(), amount: "3", price: "1000000" })],
  ["un permiso para sacar el dinero después", Operation.invokeContractFunction({ source: cuenta, contract: USDC.contractId(Networks.PUBLIC), function: "approve", args: [] })],
  ["la marca de no cerrarse nunca", Operation.setOptions({ source: cuenta, setFlags: 4 })],
] as [string, xdr.Operation][]) {
  cambiar(que, "porAyuda", () => ({ ops: [op] }));
  cambiar(`${que}, en lugar del costo`, "porAyuda", () => ({ ops: en("porAyuda", 1, op) }));
}

describe("los sobres parecidos que no son", () => {
  it("los armados a mano son los mismos que arma el código, así cada cambio de abajo es el único", () => {
    expect(Object.fromEntries(CUALES.map((c) => [c, aMano(BUENOS[c]).toXDR()]))).toEqual(deVerdad());
    expect(CUALES.map((c) => leerPapel(aMano(BUENOS[c]).toXDR(), CASA).ok)).toEqual(CUALES.map(() => true));
  });

  it("son más de cien, y todos distintos", () => {
    expect(parecidos.length).toBeGreaterThan(100);
    expect(new Set(parecidos.map(([, armar]) => armar())).size).toBe(parecidos.length);
  });

  it.each(parecidos)("%s", (_que, armar) => {
    expect(leerPapel(armar(), CASA)).toMatchObject({ ok: false });
  });

  it("un pago con los montos que el SDK no deja escribir", () => {
    for (const monto of [0n, -1n, -30_000_000n]) {
      const w = xdr.TransactionEnvelope.fromXDR(deVerdad().mandar, "base64").toXdrObject();
      const cuerpo = w.type === 2 ? w.v1.tx.operations[0]?.body : undefined;
      if (cuerpo?.type !== 1) throw new Error("no es un pago");
      cuerpo.paymentOp.amount = monto;
      expect(leerPapel(xdr.TransactionEnvelope.fromXdrObject(w).toXDR("base64"), CASA)).toEqual({ ok: false, razon: "monto" });
    }
  });

  it.each(CUALES)("%s con datos de contrato", (cual) => {
    const w = xdr.TransactionEnvelope.fromXDR(deVerdad()[cual], "base64").toXdrObject();
    if (w.type !== 2) throw new Error("no es un sobre común");
    w.v1.tx.ext = { v: 1, sorobanData: new SorobanDataBuilder().build().toXdrObject() };
    expect(leerPapel(xdr.TransactionEnvelope.fromXdrObject(w).toXDR("base64"), CASA)).toMatchObject({ ok: false });
  });
});

describe("otra clase de sobre, o ninguno", () => {
  const { mandar } = deVerdad();
  const crudo = Buffer.from(mandar, "base64");

  it("uno envuelto y uno de la versión vieja no son un papel", () => {
    const t = new Transaction(firmarPapel(CASA, mandar, quienFirma(DUENA)), Networks.PUBLIC);
    expect(leerPapel(TransactionBuilder.buildFeeBumpTransaction(COMISIONES, "200", t, Networks.PUBLIC).toXDR(), CASA)).toEqual({ ok: false, razon: "sobre" });
    const env = t.toEnvelope();
    if (env.type !== "envelopeTypeTx" || env.value.tx.cond.type !== "precondTime") throw new Error("no es un sobre común");
    const { tx } = env.value;
    const vieja = new xdr.TransactionV0({
      sourceAccountEd25519: DUENA.rawPublicKey(),
      fee: tx.fee,
      seqNum: tx.seqNum,
      timeBounds: env.value.tx.cond.value,
      memo: tx.memo,
      operations: tx.operations,
      ext: xdr.TransactionV0Ext.v0(),
    });
    const sobre = xdr.TransactionEnvelope.envelopeTypeTxV0(new xdr.TransactionV0Envelope({ tx: vieja, signatures: [] }));
    expect(leerPapel(sobre.toXDR("base64"), CASA)).toEqual({ ok: false, razon: "sobre" });
  });

  it.each<[string, unknown]>([
    ["vacío", ""],
    ["que no es base 64", "hola, qué tal"],
    ["cortado", crudo.subarray(0, -4).toString("base64")],
    ["con bytes de más", Buffer.concat([crudo, Buffer.alloc(4)]).toString("base64")],
    ["con un espacio", ` ${mandar}`],
    ["con un renglón de más", `${mandar}\n`],
    ["enorme", "A".repeat(2_000_000)],
    ["nada", undefined],
    ["un objeto", { toString: () => mandar }],
  ])("%s", (_que, sobre) => {
    expect(leerPapel(sobre as string, CASA)).toEqual({ ok: false, razon: "xdr" });
  });

  it("con un byte cambiado en cualquier lugar, nunca se lee como el mismo papel ni lanza", () => {
    for (const cual of CUALES) {
      const bytes = Buffer.from(deVerdad()[cual], "base64");
      const bueno = leerPapel(bytes.toString("base64"), CASA);
      for (let i = 0; i < bytes.length; i++) {
        const otro = Buffer.from(bytes);
        otro[i] = (otro[i] as number) ^ 1;
        const l = leerPapel(otro.toString("base64"), CASA);
        // Lo que se lee bien es otro papel, con otro dato a la vista: otra persona, otro monto, otro número u otro vencimiento.
        if (l.ok && bueno.ok) expect(datosDe(l.papel)).not.toEqual(datosDe(bueno.papel));
      }
    }
  });

  function datosDe({ hash: _hash, ...datos }: Papel): object {
    return datos;
  }
});

describe("lo que dice la red de la cuenta", () => {
  const papel = (cual: Cual): Papel => {
    const l = leerPapel(deVerdad()[cual], CASA);
    if (!l.ok) throw new Error(`no se leyó: ${l.razon}`);
    return l.papel;
  };

  it("al mandar, el saldo alcanza para el monto y el costo, sin contar lo que está trabado", () => {
    for (const cual of ["mandar", "porAyuda"] as const) {
      const sirve = (tiene: bigint, trabado = 0n) => saldoSirve(papel(cual), CASA, { tiene, trabado });
      expect([sirve(34_999_999n), sirve(35_000_000n), sirve(90_000_000n), sirve(90_000_000n, 55_000_000n), sirve(90_000_000n, 55_000_001n)]).toEqual([false, true, true, true, false]);
    }
  });

  it("al cerrar tiene que ser justo: con un centavo de más la red no saca la línea", () => {
    const sirve = (cual: Cual, tiene: bigint, trabado = 0n) => saldoSirve(papel(cual), CASA, { tiene, trabado });
    expect([sirve("cerrar", 124_999_999n), sirve("cerrar", 125_000_000n), sirve("cerrar", 125_000_001n), sirve("cerrar", 125_000_000n, 1n)]).toEqual([false, true, false, false]);
    expect([sirve("vacia", 0n), sirve("vacia", 1n), sirve("vacia", COSTO)]).toEqual([true, false, false]);
  });

  it("los que no mueven dinero no miran el saldo", () => {
    for (const cual of ["abrir", "linea", "empezar", "sumar", "quitar"] as const) expect(saldoSirve(papel(cual), CASA, { tiene: 0n, trabado: 0n })).toBe(true);
  });

  it("nadie entra a ayudar donde ya hay otra firma, tampoco la misma persona dos veces", () => {
    for (const cual of ["empezar", "sumar"] as const) {
      const sirve = (...f: string[]) => firmantesSirven(papel(cual), CASA, f);
      expect([sirve(cuenta), sirve(cuenta, OTRA), sirve(cuenta, ayudante), sirve(ayudante, reservas, cuenta)]).toEqual([true, false, false, false]);
    }
  });

  it("quien manda por ayuda tiene que estar adentro, con las reservas", () => {
    const sirve = (...f: string[]) => firmantesSirven(papel("porAyuda"), CASA, f);
    expect([sirve(ayudante, reservas, cuenta), sirve(ayudante, cuenta), sirve(reservas, cuenta), sirve(OTRA, reservas, cuenta), sirve(cuenta)]).toEqual([true, false, false, false, false]);
  });

  it("los de la dueña sirven con la ayuda adentro o sin ella", () => {
    for (const cual of ["mandar", "quitar"] as const) expect([[cuenta], [cuenta, ayudante, reservas]].map((f) => firmantesSirven(papel(cual), CASA, f))).toEqual([true, true]);
  });
});

describe("las firmas", () => {
  const { sumar } = deVerdad();

  it("dice de quiénes son, sin importar el orden", () => {
    const sobre = [RESERVAS, AYUDANTE, DUENA].reduce((s, k) => firmarPapel(CASA, s, quienFirma(k)), sumar);
    expect(leerPapel(sobre, CASA)).toMatchObject({ ok: true, papel: { firmas: [cuenta, ayudante, reservas], firmasDeMas: 0 } });
  });

  it("cuenta las que sobran: de otro, repetidas, de otra red o con la pista cambiada", () => {
    const deOtro = [DUENA, llaveDePrueba(7), DUENA].reduce((s, k) => firmarPapel(CASA, s, quienFirma(k)), sumar);
    expect(leerPapel(deOtro, CASA)).toMatchObject({ ok: true, papel: { firmas: [cuenta], firmasDeMas: 2 } });
    const enOtraRed = firmarPapel({ ...CASA, red: "testnet" }, sumar, quienFirma(DUENA));
    expect(leerPapel(enOtraRed, CASA)).toMatchObject({ ok: true, papel: { firmas: [], firmasDeMas: 1 } });
    const t = new Transaction(sumar, Networks.PUBLIC);
    t.signatures.push(new xdr.DecoratedSignature({ hint: new Uint8Array(4), signature: DUENA.sign(t.hash()) }));
    expect(leerPapel(t.toXDR(), CASA)).toMatchObject({ ok: true, papel: { firmas: [], firmasDeMas: 1 } });
  });

  it("quien ayuda, ya adentro de la cuenta, firma el envío que es suyo, y no los de la dueña", () => {
    const { mandar, cerrar, porAyuda } = deVerdad();
    expect(leerPapel(firmarPapel(CASA, porAyuda, quienFirma(AYUDANTE)), CASA)).toMatchObject({ ok: true, papel: { tipo: "mandar-ayuda", ayudante, firmas: [ayudante], firmasDeMas: 0 } });
    // La red pide a la dueña para empezar un sobre con su cuenta: la firma de quien ayuda no alcanza ahí, y se cuenta como una de más.
    for (const suyo of [mandar, cerrar]) {
      expect(leerPapel(firmarPapel(CASA, suyo, quienFirma(AYUDANTE)), CASA)).toMatchObject({ ok: true, papel: { firmas: [], firmasDeMas: 1 } });
    }
    expect(leerPapel(firmarPapel(CASA, porAyuda, quienFirma(DUENA)), CASA)).toMatchObject({ ok: true, papel: { firmas: [], firmasDeMas: 1 } });
  });

  it("un sobre con otra configuración no pasa: ni con otro costo ni con otras reservas", () => {
    expect(leerPapel(deVerdad().mandar, { ...CASA, costo: COSTO + 1n })).toEqual({ ok: false, razon: "distinto" });
    expect(leerPapel(deVerdad().abrir, { ...CASA, reservas: OTRA })).toEqual({ ok: false, razon: "distinto" });
    expect(leerPapel(sumar, { ...CASA, reservas: OTRA })).toEqual({ ok: false, razon: "distinto" });
  });
});
