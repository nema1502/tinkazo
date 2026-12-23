import { describe, expect, it } from "vitest";
import { Account, Address, Asset, Keypair, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import deployments from "../stellar/deployments.json";
import { operacionV3, type Sello } from "../stellar/v3/argumentos";
import ensayo from "../stellar/v3/fixtures/ensayo.json";
import { CONTRATO, CUENTA, FRASE, OTRO_CONTRATO, aHex } from "./ayuda-de-pruebas";
import resultados from "./fixtures/resultados.json";
import { hashDelResultado, leerResultado, leerSobre, resultadoDeLaRed } from "./sobres";

/** Los sobres y los resultados, con transacciones de verdad de la red de prueba y con armadas acá. */

const FRASE_DE_PRUEBA = deployments.testnet.networkPassphrase;

describe("los sobres del ensayo en la red de prueba", () => {
  it("dan el hash de su transacción, y con otra frase de red dan otro", () => {
    for (const t of ensayo.transacciones) {
      expect(leerSobre(t.envelopeXdr, FRASE_DE_PRUEBA, ensayo.contrato)?.hashes).toEqual([t.hash]);
      expect(leerSobre(t.envelopeXdr, "otra red", ensayo.contrato)?.hashes).not.toContain(t.hash);
    }
  });

  it("dicen qué se pidió: abrir con su primera tanda, y sellar", () => {
    const leidos = ensayo.transacciones.map((t) => leerSobre(t.envelopeXdr, FRASE_DE_PRUEBA, ensayo.contrato)?.llamada);
    expect(leidos[0]).toMatchObject({ metodo: "open", args: { organizer: "GDR6XOP6EGZSVRVE6O7OHZSPYPCWRMDECMGPVFXCXW3CGJ5FERYP5DFP", first: { retire: [], absent: [] } } });
    expect(leidos.filter((x) => x?.metodo === "seal")).toMatchObject([{ args: { id: ensayo.evento, batch: 2 } }, { args: { id: ensayo.evento, batch: 3 } }]);
    // Ese contrato es el de antes: su cierre no lleva la hora de la apertura, y no se lee como uno del final.
    expect(leidos[leidos.length - 1]).toEqual({ metodo: "otra" });
  });

  it("si la llamada va a otro contrato, no hay llamada directa", () => {
    const [abrir] = ensayo.transacciones;
    expect(leerSobre(abrir?.envelopeXdr ?? "", FRASE_DE_PRUEBA, CONTRATO)).toMatchObject({ hashes: [abrir?.hash], llamada: null });
  });
});

describe("los bytes del resultado", () => {
  it("dan el hash que guardó la red en transacciones de verdad, y traen los avisos del contrato", () => {
    expect(resultados.transacciones.map((t) => t.metodo)).toEqual(["open", "close"]);
    for (const t of resultados.transacciones) {
      const r = resultadoDeLaRed(t.resultXdr, t.resultMetaXdr);
      expect(r?.hash).toBe(hashDelResultado(t.resultXdr));
      const leido = leerResultado(r?.resultado ?? "", ensayo.contrato, { hash: t.hash, bloque: t.ledger });
      expect(leido?.hash).toBe(r?.hash);
      expect(leido?.avisos.map((x) => [x.name, x.id, x.tx, x.bloque])).toEqual(
        (t.metodo === "open" ? ["opened", "sealed"] : ["closed"]).map((name) => [name, ensayo.evento, t.hash, t.ledger]),
      );
      // Los de otro contrato no se leen como propios.
      expect(leerResultado(r?.resultado ?? "", CONTRATO, { hash: t.hash })?.avisos).toEqual([]);
    }
  });

  it("los de una transacción no pasan por los de otra, y lo que no se entiende no es nada", () => {
    const [abrir, cerrar] = resultados.transacciones;
    expect(resultadoDeLaRed(abrir?.resultXdr ?? "", cerrar?.resultMetaXdr ?? "")).toBeNull();
    expect(resultadoDeLaRed("AAAA", "AAAA")).toBeNull();
    expect(hashDelResultado("no es base64")).toBeNull();
    expect(leerResultado("AAAA", CONTRATO, { hash: "" })).toBeNull();
    for (const malo of ["", "AAAA", "no es base64"]) expect(leerSobre(malo, FRASE, CONTRATO)).toBeNull();
  });
});

describe("un sello armado acá", () => {
  const quien = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(5));
  const sello: Sello = {
    batch: 2,
    by: CUENTA,
    validUntil: 1_789_568_505n,
    addCount: 0,
    addHash: "00".repeat(32),
    retire: [3],
    absent: [1, 0],
    prizes: 1,
    alternates: 0,
    pool: "remaining",
    when: { at: 32_255_827n },
    program: "77".repeat(32),
    meta: "Noche de sorteos",
    prevSignature: null,
  };
  const id = "55".repeat(32);
  const base = operacionV3(CONTRATO, { metodo: "seal", id, args: sello });
  const armar = (op: xdr.Operation, veces = 1): ReturnType<TransactionBuilder["build"]> => {
    const b = new TransactionBuilder(new Account(quien.publicKey(), "1"), { fee: "100", networkPassphrase: FRASE }).setTimeout(0);
    for (let i = 0; i < veces; i++) b.addOperation(op);
    const tx = b.build();
    tx.sign(quien);
    return tx;
  };
  /** El mismo sello con otras filas en sus argumentos. */
  const conFilas = (cambiar: (filas: xdr.ScMapEntry[]) => xdr.ScMapEntry[]): xdr.Operation => {
    const op = xdr.Operation.fromXDR(base.toXDR());
    if (op.body.type !== "invokeHostFunction" || op.body.invokeHostFunctionOp.hostFunction.type !== "hostFunctionTypeInvokeContract") throw new Error("otra operación");
    const { contractAddress, functionName, args } = op.body.invokeHostFunctionOp.hostFunction.invokeContract;
    const mapa = args[3];
    if (mapa?.type !== "scvMap") throw new Error("otros argumentos");
    const nuevos = [...args.slice(0, 3), xdr.ScVal.scvMap(cambiar([...(mapa.map ?? [])]))];
    const llamada = new xdr.InvokeContractArgs({ contractAddress, functionName, args: nuevos });
    return new xdr.Operation({
      sourceAccount: null,
      body: xdr.OperationBody.invokeHostFunction(new xdr.InvokeHostFunctionOp({ hostFunction: xdr.HostFunction.hostFunctionTypeInvokeContract(llamada), auth: [] })),
    });
  };
  const nombre = (f: xdr.ScMapEntry): string => (f.key.type === "scvSymbol" ? f.key.sym.toString() : "");
  const fila = (n: string, val: xdr.ScVal): xdr.ScMapEntry => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(n), val });
  const leer = (op: xdr.Operation): ReturnType<typeof leerSobre> => leerSobre(armar(op).toXDR(), FRASE, CONTRATO);

  it("se lee entero, con sus mismos argumentos", () => {
    expect(leer(base)).toMatchObject({ llamada: { metodo: "seal", args: { ...sello, id } }, deMas: [] });
  });

  it("envuelto por otra cuenta que paga la comisión, vale el hash de afuera y el de adentro", () => {
    const adentro = armar(base);
    const afuera = TransactionBuilder.buildFeeBumpTransaction(quien, "1000", adentro, FRASE);
    afuera.sign(quien);
    const leido = leerSobre(afuera.toXDR(), FRASE, CONTRATO);
    expect(leido?.hashes).toEqual([aHex(afuera.hash()), aHex(adentro.hash())]);
    expect(leido?.llamada).toMatchObject({ metodo: "seal", args: { id } });
  });

  it("un campo de más se dice y no molesta, y la firma anterior puede faltar", () => {
    const op = conFilas((f) => [...f.filter((x) => nombre(x) !== "prev_signature"), fila("zeta", xdr.ScVal.scvU32(1))]);
    expect(leer(op)).toMatchObject({ llamada: { metodo: "seal", args: { prevSignature: null } }, deMas: ["zeta"] });
  });

  it("si falta otro campo, o tiene otro tipo, no se entiende", () => {
    expect(leer(conFilas((f) => f.filter((x) => nombre(x) !== "retire")))?.llamada).toEqual({ metodo: "otra" });
    expect(leer(conFilas((f) => f.map((x) => (nombre(x) === "prizes" ? fila("prizes", xdr.ScVal.scvString("1")) : x))))?.llamada).toEqual({ metodo: "otra" });
  });

  it("un texto que no es texto se lee con reemplazo", () => {
    const op = conFilas((f) => f.map((x) => (nombre(x) === "meta" ? fila("meta", xdr.ScVal.scvString(new Uint8Array([0x41, 0xff, 0x42]))) : x)));
    expect(leer(op)?.llamada).toMatchObject({ metodo: "seal", args: { meta: "A\ufffdB" } });
  });

  it("dos operaciones, u otra función del contrato, no son un sello", () => {
    expect(leerSobre(armar(base, 2).toXDR(), FRASE, CONTRATO)?.llamada).toBeNull();
    const grabar = operacionV3(CONTRATO, { metodo: "draw", id, args: { batch: 1, signature: new Uint8Array(96) } });
    expect(leer(grabar)?.llamada).toEqual({ metodo: "otra" });
    expect(Address.contract(new Uint8Array(32).fill(7)).toString()).toBe(CONTRATO);
    // Se distingue la que llamó a otro contrato, que por dentro pudo llamar a este, de la que no llamó a ninguno.
    expect(leer(operacionV3(OTRO_CONTRATO, { metodo: "draw", id, args: { batch: 1, signature: new Uint8Array(96) } }))).toMatchObject({ llamada: null, aUnContrato: true });
    expect(leer(Operation.payment({ destination: quien.publicKey(), asset: Asset.native(), amount: "1" }))).toMatchObject({ llamada: null, aUnContrato: false });
  });
});
