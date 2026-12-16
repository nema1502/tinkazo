/**
 * Si la entrada de un sello se usó, contado por el sorteo que dejó en el contrato: el número que reservó la simulación (en el
 * sobre), las claves de la ventana de sorteos desde ese número, un sorteo guardado leído con su intención, y el juicio de una
 * lectura (sellado, no sellado con la ventana completa, o sin alcanzar). Sin red.
 */
import { Account, Address, Keypair, Networks, Operation, SorobanDataBuilder, StrKey, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { armarSello } from "../../../../src/llave/entrada";
import type { LecturaDeEntradas } from "./red-llave";
import { FILA, entradaDeSorteo } from "./sellar-prueba";
import { VENTANA_DE_SORTEOS, claveDeLaInstancia, clavesDeLaVentana, juzgarHaciaAtras, juzgarVentana, leerSorteoGuardado, siguienteDelContrato, sorteoDelSobre, ventanaHaciaAtras } from "./sorteo-sellado";

const C = StrKey.encodeContract(hash(new TextEncoder().encode("cuenta-de-ana")));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const datos = (cantidad: number) => ({ cuenta: C, huella: hash(new TextEncoder().encode("la lista")), cantidad, ganadores: 2, ronda: 123_456_789, meta: "Sorteo" });
/** Los argumentos de `seal` de un pedido y su intención, como la calcula `leerPedidoDeSello`. */
const pedido = (cantidad: number) => {
  const args = [...armarSello(FILA, datos(cantidad), 42n).func.invokeContract.args];
  return { args, intencion: hex(hash(xdr.ScVal.scvVec(args).toXdr())) };
};
const claveDeSorteo = (id: bigint, contrato = FILA.contrato) =>
  xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(contrato).toScAddress(), key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Raffle"), xdr.ScVal.scvU64(id)]), durability: xdr.ContractDataDurability.persistent }));

/** Un sobre de la patrocinadora con una interna cuya parte de escritura trae `escritura`. */
function sobreCon(escritura: xdr.LedgerKey[], envuelto = true): string {
  const origen = Keypair.random();
  const interna = new TransactionBuilder(new Account(origen.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.bumpSequence({ bumpTo: "2" }))
    .setSorobanData(new SorobanDataBuilder().setReadWrite(escritura).setResourceFee(100).build())
    .setTimeout(30)
    .build();
  interna.sign(origen);
  if (!envuelto) return interna.toEnvelope().toXdr("base64");
  return TransactionBuilder.buildFeeBumpTransaction(Keypair.random(), "200", interna, Networks.TESTNET).toEnvelope().toXdr("base64");
}

describe("el número que reservó la simulación", () => {
  it("es el de la única clave Raffle(n) de la parte de escritura, con o sin el aumento de comisión", () => {
    const instancia = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(FILA.contrato).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent }));
    expect(sorteoDelSobre(sobreCon([instancia, claveDeSorteo(77n)]))).toEqual({ contrato: FILA.contrato, id: 77n });
    expect(sorteoDelSobre(sobreCon([claveDeSorteo(9n)], false))).toEqual({ contrato: FILA.contrato, id: 9n });
  });

  it("sin ninguna, con dos, o con un sobre que no se lee: null", () => {
    expect(sorteoDelSobre(sobreCon([]))).toBeNull();
    expect(sorteoDelSobre(sobreCon([claveDeSorteo(77n), claveDeSorteo(78n)]))).toBeNull();
    expect(sorteoDelSobre("AAAA")).toBeNull();
    expect(sorteoDelSobre("no es xdr")).toBeNull();
  });
});

describe("la ventana de sorteos", () => {
  it("las claves de los sorteos desde el reservado, en orden, del contrato del sobre", () => {
    const claves = clavesDeLaVentana(FILA.contrato, 77n, 3);
    expect(claves).toEqual([claveDeSorteo(77n), claveDeSorteo(78n), claveDeSorteo(79n)].map((k) => k.toXdr("base64")));
    expect(clavesDeLaVentana(FILA.contrato, 1n)).toHaveLength(VENTANA_DE_SORTEOS);
  });

  it("un sorteo guardado se lee con su número, la intención de sus argumentos y el ledger en que se selló", () => {
    const p = pedido(10);
    const e = entradaDeSorteo(claveDeSorteo(78n), 78n, { args: p.args, selladoEn: 500 }).toXdr("base64");
    expect(leerSorteoGuardado(e)).toEqual({ id: 78n, intencion: p.intencion, selladoEn: 500 });
    // Otra cantidad es otra intención.
    expect(leerSorteoGuardado(entradaDeSorteo(claveDeSorteo(78n), 78n, { args: pedido(11).args, selladoEn: 500 }).toXdr("base64"))?.intencion).not.toBe(p.intencion);
    expect(leerSorteoGuardado("AAAA")).toBeNull();
    expect(leerSorteoGuardado(xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: Address.fromString(FILA.contrato).toScAddress(), key: xdr.ScVal.scvU32(1), durability: xdr.ContractDataDurability.persistent, val: xdr.ScVal.scvU32(1) })).toXdr("base64"))).toBeNull();
  });

  it("el juicio de una lectura: sellado con su número, no sellado si llega al final de lo que pudo sellar la entrada, o sin alcanzar", () => {
    const nuestro = pedido(10);
    const otro = pedido(99);
    const VENCE = 1_000;
    const claves = clavesDeLaVentana(FILA.contrato, 77n, 3);
    const lectura = (sorteos: Array<[bigint, xdr.ScVal[], number]>): LecturaDeEntradas => ({
      ledger: VENCE + 5,
      entradas: new Map(
        sorteos.map(([id, args, selladoEn]) => {
          const k = claveDeSorteo(id).toXdr("base64");
          return [k, { clave: k, datos: entradaDeSorteo(claveDeSorteo(id), id, { args, selladoEn }).toXdr("base64"), ultimaModificacion: selladoEn, vivaHasta: null }];
        }),
      ),
    });
    // El reservado lo tomó otro, el siguiente es el nuestro, sellado antes del vencimiento.
    expect(juzgarVentana(lectura([[77n, otro.args, VENCE - 9], [78n, nuestro.args, VENCE - 2]]), claves, nuestro.intencion, VENCE)).toEqual({ sellado: "78", completa: true });
    // Ninguno: el reservado no existe, nada pudo sellarse.
    expect(juzgarVentana(lectura([]), claves, nuestro.intencion, VENCE)).toEqual({ sellado: null, completa: true });
    // Otro, y después ninguno más.
    expect(juzgarVentana(lectura([[77n, otro.args, VENCE - 9]]), claves, nuestro.intencion, VENCE)).toEqual({ sellado: null, completa: true });
    // El nuestro sellado después del vencimiento no es de esta firma, y cierra la ventana.
    expect(juzgarVentana(lectura([[77n, nuestro.args, VENCE + 1], [78n, otro.args, VENCE + 2]]), claves, nuestro.intencion, VENCE)).toEqual({ sellado: null, completa: true });
    // Tres sorteos de otros, todos antes del vencimiento: la ventana no alcanza para negarlo.
    expect(juzgarVentana(lectura([[77n, otro.args, VENCE - 9], [78n, otro.args, VENCE - 8], [79n, otro.args, VENCE - 7]]), claves, nuestro.intencion, VENCE)).toEqual({ sellado: null, completa: false });
  });
});

describe("la búsqueda hacia atrás (el ajeno sin sobre)", () => {
  const instancia = (storage: xdr.ScMapEntry[]) =>
    xdr.LedgerEntryData.contractData(
      new xdr.ContractDataEntry({
        ext: xdr.ExtensionPoint.v0(),
        contract: Address.fromString(FILA.contrato).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
        val: xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableWasm(new Uint8Array(32) as never), storage })),
      }),
    ).toXdr("base64");
  const conClave = (k: string, datos: string): LecturaDeEntradas => ({ ledger: 1, entradas: new Map([[k, { clave: k, datos, ultimaModificacion: 1, vivaHasta: null }]]) });

  it("el NextId de la instancia del contrato; sin guardar todavía, 1; sin la instancia o con otra forma, null", () => {
    const k = claveDeLaInstancia(FILA.contrato);
    const siguiente = new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("NextId")]), val: xdr.ScVal.scvU64(86n) });
    expect(siguienteDelContrato(conClave(k, instancia([siguiente])), k)).toBe(86n);
    expect(siguienteDelContrato(conClave(k, instancia([])), k)).toBe(1n);
    expect(siguienteDelContrato({ ledger: 1, entradas: new Map() }, k)).toBeNull();
    const mala = new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("NextId")]), val: xdr.ScVal.scvU32(86) });
    expect(siguienteDelContrato(conClave(k, instancia([mala])), k)).toBeNull();
    expect(siguienteDelContrato(conClave(k, "AAAA"), k)).toBeNull();
  });

  it("la ventana hacia atrás va del número más alto al más bajo, sin pasar del 1, y dice si llega al 1", () => {
    const tres = ventanaHaciaAtras(FILA.contrato, 79n, 3);
    expect(tres).toEqual({ claves: [claveDeSorteo(79n), claveDeSorteo(78n), claveDeSorteo(77n)].map((k) => k.toXdr("base64")), llegaAlUno: false });
    expect(ventanaHaciaAtras(FILA.contrato, 2n, 3)).toEqual({ claves: [claveDeSorteo(2n), claveDeSorteo(1n)].map((k) => k.toXdr("base64")), llegaAlUno: true });
    expect(ventanaHaciaAtras(FILA.contrato, 0n)).toEqual({ claves: [], llegaAlUno: true });
  });

  it("el juicio hacia atrás: el sorteo con esa intención sellado hasta el vencimiento; un sorteo viejo no corta nada; entera solo con todos sus sorteos leídos", () => {
    const nuestro = pedido(10);
    const otro = pedido(99);
    const VENCE = 100_000;
    const lectura = (sorteos: Array<[bigint, xdr.ScVal[], number]>): LecturaDeEntradas => ({
      ledger: VENCE + 5,
      entradas: new Map(
        sorteos.map(([id, args, selladoEn]) => {
          const k = claveDeSorteo(id).toXdr("base64");
          return [k, { clave: k, datos: entradaDeSorteo(claveDeSorteo(id), id, { args, selladoEn }).toXdr("base64"), ultimaModificacion: selladoEn, vivaHasta: null }];
        }),
      ),
    });
    /** Los seis sorteos del 85 al 80, de otros y sellados mucho antes del vencimiento (antes de vence menos 120), con cambios. */
    const seis = (cambios: Record<string, [xdr.ScVal[], number]> = {}) =>
      lectura([85n, 84n, 83n, 82n, 81n, 80n].map((id): [bigint, xdr.ScVal[], number] => [id, ...(cambios[id.toString()] ?? [otro.args, VENCE - 5_000])]));
    const v = ventanaHaciaAtras(FILA.contrato, 85n, 6).claves;
    // Los de otros, nuevos, y después el nuestro.
    expect(juzgarHaciaAtras(seis({ 85: [otro.args, VENCE + 3], 84: [otro.args, VENCE - 1], 83: [nuestro.args, VENCE - 2] }), v, nuestro.intencion, VENCE)).toEqual({ sellado: "83", entera: true });
    // Sorteos de otros sellados mucho antes de vence menos 120 no cortan: la firma pudo usarse antes, y el nuestro, más atrás, aparece.
    expect(juzgarHaciaAtras(seis({ 85: [otro.args, VENCE - 1], 81: [nuestro.args, VENCE - 6_000] }), v, nuestro.intencion, VENCE)).toEqual({ sellado: "81", entera: true });
    // Todos de otros, y leídos: la ventana está entera sin el nuestro.
    expect(juzgarHaciaAtras(seis(), v, nuestro.intencion, VENCE)).toEqual({ sellado: null, entera: true });
    // El nuestro sellado después del vencimiento no es de esta firma.
    expect(juzgarHaciaAtras(seis({ 85: [nuestro.args, VENCE + 1] }), v, nuestro.intencion, VENCE)).toEqual({ sellado: null, entera: true });
    // Un número que no está en la lectura, o que no tiene la forma del contrato, deja la ventana a medias.
    const sinEl83 = seis();
    sinEl83.entradas.delete(claveDeSorteo(83n).toXdr("base64"));
    expect(juzgarHaciaAtras(sinEl83, v, nuestro.intencion, VENCE)).toEqual({ sellado: null, entera: false });
    const roto = seis();
    const k82 = claveDeSorteo(82n).toXdr("base64");
    roto.entradas.set(k82, { clave: k82, datos: "AAAA", ultimaModificacion: 1, vivaHasta: null });
    expect(juzgarHaciaAtras(roto, v, nuestro.intencion, VENCE)).toEqual({ sellado: null, entera: false });
    // A medias, el nuestro igual aparece.
    sinEl83.entradas.set(claveDeSorteo(80n).toXdr("base64"), lectura([[80n, nuestro.args, VENCE - 7_000]]).entradas.get(claveDeSorteo(80n).toXdr("base64"))!);
    expect(juzgarHaciaAtras(sinEl83, v, nuestro.intencion, VENCE)).toMatchObject({ sellado: "80" });
  });
});
