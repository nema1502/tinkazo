import { Account, Address, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { autorizacionDe, funcionDe, type Llamada } from "./armar";
import { comunDe, contratoDe } from "./ayuda-de-pruebas";
import { DOLARES_DE_PRUEBA, DOLARES_DE_VERDAD } from "./redes";
import { esLaMisma, leerAutorizacion, leerAutorizacionDe, leerLlamada, revisarAntesDeFirmar, revisarSobre } from "./revisar";

const RED = DOLARES_DE_PRUEBA;
const ANA = contratoDe("ana"), NORA = comunDe("nora"), CASA = "0xcec3910804e9120f80c524fa122daa8e7f5c0adf";
const LAS_CUATRO: Llamada[] = [
  { que: "probar", cuenta: ANA },
  { que: "mandar", cuenta: ANA, a: NORA, monto: 200_000_000n },
  { que: "permitir", cuenta: ANA, monto: 200_000_000n, hasta: 5_000_180 },
  { que: "cruzar", cuenta: ANA, a: CASA, monto: 200_000_000n, costo: 526_370n },
];
const dir = (a: string): xdr.ScVal => Address.fromString(a).toScVal();
const i128 = (n: bigint): xdr.ScVal => nativeToScVal(n, { type: "i128" });
const invocacion = (contrato: string, funcion: string, args: xdr.ScVal[]): xdr.InvokeContractArgs => new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contrato).toScAddress(), functionName: funcion, args });
const func = (...a: Parameters<typeof invocacion>): xdr.HostFunction => xdr.HostFunction.hostFunctionTypeInvokeContract(invocacion(...a));
const entrada = (o: { cuenta?: string; raiz?: xdr.InvokeContractArgs; debajo?: xdr.SorobanAuthorizedInvocation[]; firma?: xdr.ScVal; hasta?: number; numero?: bigint }): xdr.SorobanAuthorizationEntry =>
  new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: Address.fromString(o.cuenta ?? ANA).toScAddress(), nonce: o.numero ?? 7n, signatureExpirationLedger: o.hasta ?? 0, signature: o.firma ?? xdr.ScVal.scvVoid() })),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(o.raiz ?? invocacion(RED.dolar, "transfer", [dir(ANA), dir(NORA), i128(200_000_000n)])), subInvocations: o.debajo ?? [] }),
  });

describe("leer una llamada", () => {
  it.each(LAS_CUATRO)("$que se lee entera", (l) => {
    expect(leerLlamada(RED, funcionDe(RED, l))).toEqual(l);
    // Y desde sus bytes, como llega de otro lado.
    expect(leerLlamada(RED, xdr.HostFunction.fromXdr(funcionDe(RED, l).toXdr("base64"), "base64"))).toEqual(l);
  });

  it.each<[string, xdr.HostFunction]>([
    ["otra función del dólar", func(RED.dolar, "burn", [dir(ANA), i128(10n)])],
    ["el permiso de otro para mover", func(RED.dolar, "transfer_from", [dir(NORA), dir(ANA), dir(NORA), i128(10n)])],
    ["sumar una llave a la cuenta", func(ANA, "add_context_rule", [])],
    ["sacarle la llave", func(ANA, "remove_context_rule", [xdr.ScVal.scvU32(0)])],
    ["un permiso a otro que no es el puente", func(RED.dolar, "approve", [dir(ANA), dir(NORA), i128(10n), xdr.ScVal.scvU32(9)])],
    ["otro contrato que se llama igual", func(contratoDe("trucho"), "transfer", [dir(ANA), dir(NORA), i128(10n)])],
    ["el dólar de la otra red", func(DOLARES_DE_VERDAD.dolar, "transfer", [dir(ANA), dir(NORA), i128(10n)])],
    ["un argumento de más", func(RED.dolar, "transfer", [dir(ANA), dir(NORA), i128(10n), xdr.ScVal.scvVoid()])],
    ["uno de menos", func(RED.dolar, "transfer", [dir(ANA), dir(NORA)])],
    ["un monto de otra clase", func(RED.dolar, "transfer", [dir(ANA), dir(NORA), xdr.ScVal.scvU64(10n)])],
    ["un monto negativo", func(RED.dolar, "transfer", [dir(ANA), dir(NORA), i128(-10n)])],
    ["desde una cuenta común", func(RED.dolar, "transfer", [dir(NORA), dir(ANA), i128(10n)])],
    ["al que emite el dólar", func(RED.dolar, "transfer", [dir(ANA), dir(RED.emisor), i128(10n)])],
  ])("no es ninguna de las cuatro: %s", (_, f) => expect(leerLlamada(RED, f)).toBeNull());

  const delPuente = (cambios: Record<number, xdr.ScVal>): xdr.HostFunction => {
    const buena = funcionDe(RED, LAS_CUATRO[3] as Llamada);
    if (buena.type !== "hostFunctionTypeInvokeContract") throw new Error("no");
    return func(RED.puente, "deposit_for_burn_with_hook", buena.invokeContract.args.map((a, i) => cambios[i] ?? a));
  };
  it.each<[string, Record<number, xdr.ScVal>]>([
    ["a otra red que no es Base", { 2: xdr.ScVal.scvU32(0) }],
    ["con algo escondido delante de la dirección", { 3: xdr.ScVal.scvBytes(new Uint8Array(32).fill(1)) }],
    ["otro dinero", { 4: dir(contratoDe("otro-dinero")) }],
    ["que solo lo pueda terminar alguien", { 5: xdr.ScVal.scvBytes(new Uint8Array(32).fill(9)) }],
    ["apurado, que cobra de más", { 7: xdr.ScVal.scvU32(1000) }],
    ["con otro pedido adentro", { 8: xdr.ScVal.scvBytes(new Uint8Array(64)) }],
    ["con un costo que se come el monto", { 6: i128(200_000_000n) }],
  ])("el puente no pasa %s", (_, cambios) => {
    expect(leerLlamada(RED, delPuente({}))).toEqual(LAS_CUATRO[3]);
    expect(leerLlamada(RED, delPuente(cambios))).toBeNull();
  });

  it("dos llamadas son la misma aunque la dirección de Base venga con mayúsculas", () => {
    const cruzar = LAS_CUATRO[3] as Extract<Llamada, { que: "cruzar" }>;
    expect(esLaMisma(RED, cruzar, { ...cruzar, a: "0xCEc3910804E9120F80C524fA122dAA8E7F5C0ADF" })).toBe(true);
    expect(esLaMisma(RED, cruzar, { ...cruzar, costo: cruzar.costo + 10n })).toBe(false);
    expect(esLaMisma(RED, cruzar, { ...cruzar, a: "nada" })).toBe(false);
  });
});

describe("leer una autorización", () => {
  it.each(LAS_CUATRO)("la de $que", (l) => expect(leerAutorizacion(RED, autorizacionDe(RED, l, 42n))).toEqual({ llamada: l, numero: 42n, hasta: 0, firmada: false }));

  it("desde su texto, ya firmada", () => {
    const e = entrada({ firma: xdr.ScVal.scvMap([]), hasta: 5_000_060 });
    expect(leerAutorizacionDe(RED, e.toXdr("base64"))?.autorizacion).toEqual({ llamada: LAS_CUATRO[1], numero: 7n, hasta: 5_000_060, firmada: true });
    for (const malo of ["", "AAAA", "no es nada", e.toXdr("base64").slice(0, -8)]) expect(leerAutorizacionDe(RED, malo)).toBeNull();
  });

  const colgada = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(invocacion(ANA, "add_context_rule", [])), subInvocations: [] });
  it.each<[string, xdr.SorobanAuthorizationEntry]>([
    ["la firma una cuenta y mueve otra", entrada({ cuenta: contratoDe("beto") })],
    ["trae otra llamada colgada debajo", entrada({ debajo: [colgada] })],
    ["es para otra cosa", entrada({ raiz: invocacion(ANA, "add_context_rule", []) })],
    ["la da la cuenta que empieza el sobre", new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: entrada({}).rootInvocation })],
  ])("no pasa si %s", (_, e) => expect(leerAutorizacion(RED, e)).toBeNull());
});

describe("lo último que se mira antes de pedir la huella", () => {
  const seVe = LAS_CUATRO[1] as Extract<Llamada, { que: "mandar" }>;
  it("pasa solo lo que la persona está viendo", () => {
    expect(revisarAntesDeFirmar(RED, autorizacionDe(RED, seVe, 7n), seVe, 7n)).toBeNull();
    expect(revisarAntesDeFirmar(RED, autorizacionDe(RED, { ...seVe, a: comunDe("ladron") }, 7n), seVe, 7n)).toBe("otra-cosa");
    expect(revisarAntesDeFirmar(RED, autorizacionDe(RED, { ...seVe, monto: seVe.monto + 1n }, 7n), seVe, 7n)).toBe("otra-cosa");
    expect(revisarAntesDeFirmar(RED, autorizacionDe(RED, seVe, 8n), seVe, 7n)).toBe("otra-cosa");
    expect(revisarAntesDeFirmar(RED, entrada({ raiz: invocacion(ANA, "upgrade", []) }), seVe, 7n)).toBe("no-se-lee");
    expect(revisarAntesDeFirmar(RED, entrada({ firma: xdr.ScVal.scvMap([]), hasta: 9 }), seVe, 7n)).toBe("ya-firmada");
  });
});

describe("el sobre que firma quien paga el envío", () => {
  const paga = Keypair.fromRawEd25519Seed(hash(new TextEncoder().encode("quien-paga")));
  const AHORA = 1_800_000_000, TOPE = 5_000_000n;
  const firmada = entrada({ firma: xdr.ScVal.scvMap([]), hasta: 5_000_060 });
  const mandar = LAS_CUATRO[1] as Llamada;
  const llamar = (auth: xdr.SorobanAuthorizationEntry[], l = mandar, source?: string): xdr.Operation => Operation.invokeHostFunction({ func: funcionDe(RED, l), auth, ...(source ? { source } : {}) });
  const sobre = (o: { de?: string; op?: xdr.Operation; vence?: number; fee?: string } = {}): string =>
    new TransactionBuilder(new Account(o.de ?? paga.publicKey(), "10"), { fee: o.fee ?? "10000", networkPassphrase: RED.passphrase, timebounds: { minTime: 0, maxTime: o.vence ?? AHORA + 120 } })
      .addOperation(o.op ?? llamar([firmada]))
      .setSorobanData(new SorobanDataBuilder().setResourceFee(400_000n).build())
      .build()
      .toXDR();
  /** El armador no deja hacer estos sobres, y quien quiera engañar no usa el armador: se cambian los bytes. */
  const tocado = (cambio: (t: { memo: xdr.Memo; operations: xdr.Operation[] }) => void): string => {
    const e = xdr.TransactionEnvelope.fromXdr(sobre(), "base64");
    if (e.type !== "envelopeTypeTx") throw new Error("otro sobre");
    cambio(e.v1.tx as unknown as { memo: xdr.Memo; operations: xdr.Operation[] });
    return e.toXdr("base64");
  };
  const revisar = (s: string, autorizacion = firmada) => revisarSobre(RED, s, { paga: paga.publicKey(), autorizacion, tope: TOPE, ahoraS: AHORA });

  it("pasa el que lleva esa autorización y nada más", () => expect(revisar(sobre())).toBeNull());

  it.each<[string, string, string]>([
    ["no se entiende", "AAAA", "no-se-lee"],
    ["lo empieza otra cuenta", sobre({ de: NORA }), "quien-paga"],
    ["trae otra operación atrás", tocado((t) => void t.operations.push(Operation.bumpSequence({ bumpTo: "99" }))), "operacion"],
    ["es otra cosa de la billetera", tocado((t) => void t.operations.splice(0, 1, Operation.bumpSequence({ bumpTo: "99" }))), "operacion"],
    ["lo empieza ella y adentro lo hace otra", sobre({ op: llamar([firmada], mandar, NORA) }), "operacion"],
    ["llama a otra cosa", sobre({ op: llamar([firmada], { ...mandar, monto: 1n } as Llamada) }), "llamada"],
    ["no lleva la autorización", sobre({ op: llamar([]) }), "autorizacion"],
    ["lleva una de más, de quien paga", sobre({ op: llamar([firmada, new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: firmada.rootInvocation })]) }), "autorizacion"],
    ["lleva una nota", tocado((t) => void (t.memo = xdr.Memo.memoText("hola"))), "condiciones"],
    ["ya venció", sobre({ vence: AHORA }), "condiciones"],
    ["vale un día", sobre({ vence: AHORA + 86_400 }), "condiciones"],
    ["cuesta más que el tope", sobre({ fee: "9000000" }), "costo"],
  ])("no pasa si %s", (_, s, motivo) => expect(revisar(s)).toBe(motivo));

  it("no pasa con una autorización sin firmar, ni con una que no es de las cuatro", () => {
    expect(revisar(sobre(), autorizacionDe(RED, mandar, 7n))).toBe("autorizacion");
    expect(revisar(sobre(), entrada({ raiz: invocacion(ANA, "upgrade", []), firma: xdr.ScVal.scvMap([]) }))).toBe("autorizacion");
  });
});
