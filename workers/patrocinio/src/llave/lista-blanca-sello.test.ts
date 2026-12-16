/**
 * La lista blanca del sello con la llave, sin red: el pedido como llega del sitio (`leerPedidoDeSello`) y la interna ensamblada
 * antes de firmar (`revisarInterna`), con la huella dentro de la lista cerrada. La tabla de lo que no se paga, pasando por la
 * ruta entera, está en `sellar-tabla.test.ts`.
 */
import { Account, Address, Keypair, Operation, StrKey, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import deployments from "../../../../src/stellar/deployments.json";
import { claveDeCodigo, claveDeDato } from "./crear-prueba";
import { CODIGO_DEL_VERIFICADOR } from "./lista-blanca-crear";
import { INCLUSION_INTERNA, type InternaEsperada, huellaDeSelloValida, leerPedidoDeSello, recursosDelSello, revisarInterna, separarArchivadas } from "./lista-blanca-sello";
import { CODIGO_CONTRATO, FILA, huellaDeUnSello, llamadaCualquiera, passkeyDePrueba, pedidoDeSello } from "./sellar-prueba";

const ANA = passkeyDePrueba("lista-ana");
const C = StrKey.encodeContract(hash(new TextEncoder().encode("cuenta-de-ana")));
const OTRA_C = StrKey.encodeContract(hash(new TextEncoder().encode("otra-cuenta")));
const HUELLA = hash(new TextEncoder().encode("lista"));
const DATOS = { huella: HUELLA, cantidad: 10, ganadores: 2, ronda: 26_000_000, meta: "Sorteo" };
const leer = (p: { cuenta: string; func: string; auth: string }) => leerPedidoDeSello(p, { contrato: FILA.contrato });
const args = (o: { organizador?: string; huella?: Uint8Array; ronda?: xdr.ScVal } = {}) => [
  xdr.ScVal.scvAddress(Address.fromString(o.organizador ?? C).toScAddress()),
  xdr.ScVal.scvBytes(o.huella ?? HUELLA),
  xdr.ScVal.scvU32(10),
  xdr.ScVal.scvU32(2),
  o.ronda ?? xdr.ScVal.scvU64(26_000_000n),
  xdr.ScVal.scvString("Sorteo"),
];
const comoPedido = (x: { func: xdr.HostFunction; entrada: xdr.SorobanAuthorizationEntry }, cuenta = C) => ({ cuenta, func: x.func.toXdr("base64"), auth: x.entrada.toXdr("base64") });

describe("el pedido de sellar", () => {
  it("un pedido armado y firmado como en el sitio se lee con su nonce, su vencimiento, su ronda, su raíz y su intención", () => {
    const p = pedidoDeSello(ANA, C, DATOS, -42n, 2_000_060);
    const l = leer(p);
    expect(l.ok).toBe(true);
    if (!l.ok) return;
    expect(l.sello).toMatchObject({ cuenta: C, tipo: "v2", nonce: "-42", vence: 2_000_060, cantidad: 10, ganadores: 2, ronda: 26_000_000, huellaLista: Buffer.from(HUELLA).toString("hex") });
    expect(l.sello.raiz).toMatch(/^[0-9a-f]{64}$/);
    // La misma llamada con otro nonce: la misma raíz y la misma intención (lo que el índice único no deja repetir vivo).
    const otro = leer(pedidoDeSello(ANA, C, DATOS, 7n, 2_000_060));
    expect(otro.ok && otro.sello.intencion).toBe(l.sello.intencion);
    expect(otro.ok && otro.sello.raiz).toBe(l.sello.raiz);
    // Otra meta es otra intención.
    const otraMeta = leer(pedidoDeSello(ANA, C, { ...DATOS, meta: "Otro" }, 7n, 2_000_060));
    expect(otraMeta.ok && otraMeta.sello.intencion).not.toBe(l.sello.intencion);
  });

  const negativos: Array<[string, () => { cuenta: string; func: string; auth: string }, string]> = [
    ["una llamada que no es XDR", () => ({ ...pedidoDeSello(ANA, C, DATOS, 1n, 10), func: "AAAA" }), "forma"],
    ["una entrada que no es XDR", () => ({ ...pedidoDeSello(ANA, C, DATOS, 1n, 10), auth: "AAAA" }), "forma"],
    [
      "dos entradas pegadas",
      () => {
        const p = pedidoDeSello(ANA, C, DATOS, 1n, 10);
        return { ...p, auth: Buffer.concat([Buffer.from(p.auth, "base64"), Buffer.from(p.auth, "base64")]).toString("base64") };
      },
      "forma",
    ],
    ["subir un código", () => ({ ...pedidoDeSello(ANA, C, DATOS, 1n, 10), func: xdr.HostFunction.hostFunctionTypeUploadContractWasm(new Uint8Array([0, 97, 115, 109])).toXdr("base64") }), "funcion"],
    ["draw del contrato oficial", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "draw", args: [xdr.ScVal.scvU64(1n), xdr.ScVal.scvBytes(new Uint8Array(96))], cuenta: C, nonce: 1n })), "funcion"],
    ["extend del contrato oficial", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "extend", args: [xdr.ScVal.scvU64(1n)], cuenta: C, nonce: 1n })), "funcion"],
    ["get_raffle del contrato oficial", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "get_raffle", args: [xdr.ScVal.scvU64(1n)], cuenta: C, nonce: 1n })), "funcion"],
    ["seal del contrato anterior", () => comoPedido(llamadaCualquiera({ contrato: deployments.testnet.anteriores[0]!.contractId, funcion: "seal", args: args(), cuenta: C, nonce: 1n })), "contrato"],
    ["transfer de otro contrato", () => comoPedido(llamadaCualquiera({ contrato: OTRA_C, funcion: "transfer", args: args(), cuenta: C, nonce: 1n })), "contrato"],
    ["execute de la propia cuenta", () => comoPedido(llamadaCualquiera({ contrato: C, funcion: "execute", args: [], cuenta: C, nonce: 1n })), "contrato"],
    ["seal con cinco argumentos", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args().slice(0, 5), cuenta: C, nonce: 1n })), "argumentos"],
    ["seal con una huella de 31 bytes", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args({ huella: HUELLA.slice(1) }), cuenta: C, nonce: 1n })), "argumentos"],
    ["seal con la ronda de otro tipo", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args({ ronda: xdr.ScVal.scvU32(5) }), cuenta: C, nonce: 1n })), "argumentos"],
    ["seal con la ronda en 0", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args({ ronda: xdr.ScVal.scvU64(0n) }), cuenta: C, nonce: 1n })), "argumentos"],
    ["seal con una organizadora G", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args({ organizador: Keypair.random().publicKey() }), cuenta: C, nonce: 1n })), "organizador"],
    ["seal con otra cuenta de contrato como organizadora", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args({ organizador: OTRA_C }), cuenta: C, nonce: 1n })), "organizador"],
    [
      "una entrada de cuenta de origen",
      () => {
        const x = llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args(), cuenta: C, nonce: 1n });
        return comoPedido({ func: x.func, entrada: new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: x.entrada.rootInvocation }) });
      },
      "credencial",
    ],
    [
      "una entrada con delegadas",
      () => {
        const x = llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args(), cuenta: C, nonce: 1n });
        const c = x.entrada.credentials.type === "sorobanCredentialsAddressV2" ? x.entrada.credentials.addressV2 : null;
        const delegadas = new xdr.SorobanAddressCredentialsWithDelegates({ addressCredentials: c as xdr.SorobanAddressCredentials, delegates: [] });
        return comoPedido({ func: x.func, entrada: new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddressWithDelegates(delegadas), rootInvocation: x.entrada.rootInvocation }) });
      },
      "credencial",
    ],
    [
      "una entrada de otra cuenta",
      () => {
        const x = llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args(), cuenta: OTRA_C, nonce: 1n });
        return comoPedido(x);
      },
      "credencial",
    ],
    [
      "una raíz con otros argumentos",
      () => {
        const x = llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args(), cuenta: C, nonce: 1n });
        const y = llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args({ huella: hash(new TextEncoder().encode("otra")) }), cuenta: C, nonce: 1n });
        return comoPedido({ func: x.func, entrada: y.entrada });
      },
      "raiz",
    ],
    ["una raíz con subllamadas", () => comoPedido(llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: args(), cuenta: C, nonce: 1n, sub: true })), "subllamadas"],
  ];
  for (const [nombre, armar, esperado] of negativos) {
    it(`${nombre}: ${esperado}`, () => {
      const l = leer(armar());
      expect(l.ok).toBe(false);
      if (l.ok) return;
      expect(l.motivo === "forma" ? "forma" : l.razon).toBe(esperado);
    });
  }

  it("la cuenta del cuerpo tiene que ser la de la entrada y la organizadora", () => {
    const l = leer({ ...pedidoDeSello(ANA, C, DATOS, 1n, 10), cuenta: OTRA_C });
    expect(l).toEqual({ ok: false, motivo: "no-permitida", razon: "organizador" });
  });
});

// ---------- la interna ----------

const SELLADORA = Keypair.random().publicKey();
const permitida = { contrato: FILA.contrato, codigoContrato: CODIGO_CONTRATO, cuenta: C, codigoCuenta: FILA.codigoCuenta, verificador: FILA.verificador, codigoVerificador: CODIGO_DEL_VERIFICADOR };

function datos(h: { lectura: xdr.LedgerKey[]; escritura: xdr.LedgerKey[] }, recursos: number): xdr.SorobanTransactionData {
  return new xdr.SorobanTransactionData({
    ext: xdr.SorobanTransactionDataExt.v0(),
    resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: h.lectura, readWrite: h.escritura }), instructions: 1, diskReadBytes: 0, writeBytes: 0 }),
    resourceFee: BigInt(recursos),
  });
}

function interna(o: { func: xdr.HostFunction; auth: xdr.SorobanAuthorizationEntry[]; huella?: { lectura: xdr.LedgerKey[]; escritura: xdr.LedgerKey[] }; recursos?: number; origen?: string; secuencia?: string; maxTime?: number; ops?: number; fee?: number }): Transaction {
  const b = new TransactionBuilder(new Account(o.origen ?? SELLADORA, (BigInt(o.secuencia ?? "501") - 1n).toString()), { fee: String(o.fee ?? INCLUSION_INTERNA), networkPassphrase: FILA.passphrase });
  for (let i = 0; i < (o.ops ?? 1); i++) b.addOperation(Operation.invokeHostFunction({ func: o.func, auth: o.auth }));
  return b
    .setSorobanData(datos(o.huella ?? huellaDeUnSello(C, "1"), o.recursos ?? recursosDelSello(300_000)))
    .setTimebounds(0, o.maxTime ?? 1_765_281_660)
    .build();
}

describe("la interna ensamblada", () => {
  const p = pedidoDeSello(ANA, C, DATOS, 1n, 2_000_060);
  const func = xdr.HostFunction.fromXdr(p.func, "base64");
  const entrada = xdr.SorobanAuthorizationEntry.fromXdr(p.auth, "base64");
  const esperado: InternaEsperada = { ...permitida, selladora: SELLADORA, secuencia: "501", maxTime: 1_765_281_660, func, entrada, recursos: recursosDelSello(300_000), topeRecursos: recursosDelSello(2_000_000) };
  const revisar = (tx: Transaction, e: Partial<InternaEsperada> = {}) => revisarInterna(tx, { ...esperado, ...e });

  it("la del portero pasa", () => {
    expect(revisar(interna({ func, auth: [entrada] }))).toEqual({ ok: true });
  });

  const casos: Array<[string, () => Transaction, string]> = [
    ["desde otra cuenta", () => interna({ func, auth: [entrada], origen: Keypair.random().publicKey() }), "funcion"],
    ["con otra secuencia", () => interna({ func, auth: [entrada], secuencia: "502" }), "funcion"],
    ["con otro vencimiento", () => interna({ func, auth: [entrada], maxTime: 1_765_281_661 }), "funcion"],
    ["con dos operaciones", () => interna({ func, auth: [entrada], ops: 2 }), "funcion"],
    ["con otra llamada", () => interna({ func: llamadaCualquiera({ contrato: FILA.contrato, funcion: "draw", args: [], cuenta: C, nonce: 1n }).func, auth: [entrada] }), "funcion"],
    ["con otra entrada después de ensamblar", () => interna({ func, auth: [xdr.SorobanAuthorizationEntry.fromXdr(pedidoDeSello(ANA, C, DATOS, 2n, 2_000_060).auth, "base64")] }), "credencial"],
    ["con dos entradas", () => interna({ func, auth: [entrada, entrada] }), "credencial"],
    ["sin entradas", () => interna({ func, auth: [] }), "credencial"],
    ["con otros recursos que los del portero", () => interna({ func, auth: [entrada], recursos: recursosDelSello(300_000) + 1 }), "recursos"],
    ["con una huella que lee una cuenta G", () => interna({ func, auth: [entrada], huella: { lectura: [xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(SELLADORA) as never) }))], escritura: [] } }), "huella"],
    ["con una huella que escribe datos de otro contrato", () => interna({ func, auth: [entrada], huella: { lectura: [], escritura: [claveDeDato(OTRA_C, xdr.ScVal.scvSymbol("x"))] } }), "huella"],
    ["con una huella que escribe datos del verificador", () => interna({ func, auth: [entrada], huella: { lectura: [], escritura: [claveDeDato(FILA.verificador, xdr.ScVal.scvSymbol("x"))] } }), "huella"],
    ["con una huella que escribe la instancia del verificador", () => interna({ func, auth: [entrada], huella: { lectura: [], escritura: [claveDeDato(FILA.verificador)] } }), "huella"],
    ["con una huella que lee otro código", () => interna({ func, auth: [entrada], huella: { lectura: [claveDeCodigo("ab".repeat(32))], escritura: [] } }), "huella"],
    ["con una huella que escribe un código", () => interna({ func, auth: [entrada], huella: { lectura: [], escritura: [claveDeCodigo(CODIGO_CONTRATO)] } }), "huella"],
    ["con una clave repetida en la huella", () => interna({ func, auth: [entrada], huella: { lectura: [claveDeDato(C)], escritura: [claveDeDato(C)] } }), "huella"],
  ];
  for (const [nombre, armar, razon] of casos) {
    it(`${nombre}: ${razon}`, () => {
      expect(revisar(armar())).toEqual({ ok: false, razon });
    });
  }

  it("una comisión que no es la oferta de la interna más los recursos, o recursos por encima del tope: recursos", () => {
    const t = interna({ func, auth: [entrada] });
    expect(revisar(t, { topeRecursos: recursosDelSello(300_000) - 1 })).toEqual({ ok: false, razon: "recursos" });
    const conOtraOferta = interna({ func, auth: [entrada], fee: 101 });
    expect(revisar(conOtraOferta)).toEqual({ ok: false, razon: "recursos" });
  });
});

describe("la huella, lo archivado y los recursos", () => {
  it("la de un sello de verdad pasa: códigos del sorteo, de la cuenta y del verificador; instancias; datos del sorteo y de la cuenta", () => {
    const h = huellaDeUnSello(C, "1");
    expect(huellaDeSelloValida(new xdr.LedgerFootprint({ readOnly: h.lectura, readWrite: h.escritura }), permitida)).toBe(true);
  });

  it("lo archivado de la cuenta es propio y lo demás compartido; lo que no se lee también es compartido", () => {
    const propia = claveDeDato(C, xdr.ScVal.scvSymbol("Reglas")).toXdr("base64");
    const instancia = claveDeDato(C).toXdr("base64");
    const delSorteo = claveDeDato(FILA.contrato).toXdr("base64");
    expect(separarArchivadas([propia, instancia, delSorteo, "AAAA"], C)).toEqual({ propias: [propia, instancia], compartidas: [delSorteo, "AAAA"] });
  });

  it("los recursos del portero: el 115 % del mínimo, para arriba y en enteros, más 20.000", () => {
    expect(recursosDelSello(0)).toBe(20_000);
    expect(recursosDelSello(100)).toBe(20_115);
    expect(recursosDelSello(101)).toBe(20_117);
    expect(recursosDelSello(2_000_000)).toBe(2_320_000);
    for (const n of [1, 7, 99_999, 1_234_567]) expect(recursosDelSello(n)).toBe(Math.ceil((n * 115) / 100) + 20_000);
  });
});
