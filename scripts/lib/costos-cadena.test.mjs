import { Account, Address, Keypair, Operation, StrKey, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { CAMINOS } from "./caminos.mjs";
import {
  GENESIS_QUICKNET,
  PERIODO_QUICKNET,
  armarArchivo,
  armarSorteos,
  codigoDeLaInstancia,
  cuentasCreadas,
  destinoDelArchivoDeCostos,
  generarCostos,
  leerCodigoDeLaCuenta,
  leerEstadosDeSorteos,
  mediana,
  medianasPorCamino,
  organizadorasDeContrato,
  resumirParaCostos,
  tiempoDeLaRonda,
  traerTransaccionesDeCuenta,
} from "./costos-cadena.mjs";

/**
 * Transacciones inventadas, con sobres de verdad armados por el SDK: no se toca la red. Las cuentas son de mentira.
 */
const RED = "Public Global Stellar Network ; September 2015";
const G = (n) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n)).publicKey();
const C = (n) => StrKey.encodeContract(Buffer.alloc(32, n));

const SORTEO = C(1);
const OTRO_CONTRATO = C(2);
const COMISIONES = G(10);
const SELLADORA = G(11);
const SORTEADORA = G(13);
const ORG_1 = G(20);
const ORG_2 = G(21);
const ORG_3 = G(22);
const CUENTA_LLAVE = C(30);
const CODIGO = "ab".repeat(32);

const config = {
  red: "mainnet",
  cuentaDeComisiones: COMISIONES,
  sorteadoras: [SORTEADORA],
  selladoras: [SELLADORA],
  codigoDeLaCuenta: CODIGO,
  pruebaIgnorada: false,
  regla: { creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 100 },
};
const contratos = [{ contractId: SORTEO, vigente: true }];

const t = (iso) => Math.floor(Date.parse(iso) / 1000);
/** La ronda vigente en el instante dado. */
const rondaEn = (iso) => Math.floor((t(iso) - GENESIS_QUICKNET) / PERIODO_QUICKNET) + 1;

let orden = 0;
/** Cada transacción tal como la baja Horizon, por hash: el doble de Horizon las sirve de acá. */
const REGISTROS = new Map();
const sobre = ({ fuente, contrato = SORTEO, funcion, args, aumentoPagadoPor = null }) => {
  const interna = new TransactionBuilder(new Account(fuente, "1"), { fee: "100", networkPassphrase: RED })
    .addOperation(Operation.invokeContractFunction({ contract: contrato, function: funcion, args }))
    .setTimeout(0)
    .build();
  return aumentoPagadoPor ? TransactionBuilder.buildFeeBumpTransaction(aumentoPagadoPor, "100", interna, RED).toXDR() : interna.toXDR();
};
const argsDelSello = (organizador, ronda) => [
  new Address(organizador).toScVal(),
  nativeToScVal(Buffer.alloc(32, orden + 1), { type: "bytes" }),
  nativeToScVal(10, { type: "u32" }),
  nativeToScVal(1, { type: "u32" }),
  nativeToScVal(BigInt(ronda), { type: "u64" }),
  nativeToScVal("", { type: "string" }),
];
const argsDelSorteo = (id) => [nativeToScVal(BigInt(id), { type: "u64" }), nativeToScVal(Buffer.alloc(96, 1), { type: "bytes" })];

const tx = ({ fuente, paga = fuente, aumento = false, cuando, comision = 800_000, ledger, exitosa = true, ...llamada }) => {
  orden += 1;
  const rec = {
    hash: `${String(orden).padStart(2, "0")}`.padEnd(64, "f"),
    paging_token: String(BigInt(ledger ?? 1000 + orden) << 32n),
    ledger: ledger ?? 1000 + orden,
    created_at: cuando,
    successful: exitosa,
    fee_charged: String(comision),
    source_account: fuente,
    fee_account: paga,
    envelope_xdr: sobre({ fuente, aumentoPagadoPor: aumento ? paga : null, ...llamada }),
  };
  REGISTROS.set(rec.hash, rec);
  return resumirParaCostos(rec, RED);
};
const sello = ({ organizador, fuente = organizador, paga = COMISIONES, aumento = true, cuando, comision = 814_082, ronda, ...resto }) =>
  tx({ fuente, paga, aumento, cuando, comision, funcion: "seal", args: argsDelSello(organizador, ronda ?? rondaEn(cuando)), ...resto });
const sorteo = ({ id, fuente, paga = COMISIONES, aumento = true, cuando, comision = 669_474, ...resto }) =>
  tx({ fuente, paga, aumento, cuando, comision, funcion: "draw", args: argsDelSorteo(id), ...resto });

/**
 * Cinco sellos, en el orden en que llegaron a la red (el número de cada uno es su posición):
 * 1 de hoy con el sorteo de la organizadora (antes del servicio), 2 de hoy con el sorteo del servicio, 3 por la llave
 * (la organizadora es una cuenta de contrato, sella una selladora y la patrocinadora envuelve la comisión), 4 de una
 * cuenta común que paga sola (no se puede clasificar, y sin sortear) y 5 de hoy con el sorteo del servicio.
 */
function escenario() {
  return [
    sello({ organizador: ORG_1, cuando: "2026-11-20T10:00:00Z", comision: 900_000 }),
    sorteo({ id: 1, fuente: ORG_1, cuando: "2026-11-20T10:05:00Z", comision: 700_000 }),
    sello({ organizador: ORG_2, cuando: "2026-12-01T10:00:00Z", comision: 800_000 }),
    sorteo({ id: 2, fuente: SORTEADORA, cuando: "2026-12-01T10:05:00Z", comision: 650_000 }),
    sello({ organizador: CUENTA_LLAVE, fuente: SELLADORA, cuando: "2026-12-02T10:00:00Z", comision: 820_000 }),
    sorteo({ id: 3, fuente: SORTEADORA, cuando: "2026-12-02T10:05:00Z", comision: 660_000 }),
    sello({ organizador: ORG_3, paga: ORG_3, aumento: false, cuando: "2026-12-03T10:00:00Z", comision: 100_000 }),
    sello({ organizador: ORG_1, cuando: "2026-12-04T10:00:00Z", comision: 830_000 }),
    sorteo({ id: 5, fuente: SORTEADORA, cuando: "2026-12-04T10:05:00Z", comision: 680_000 }),
  ];
}
const codigos = { [CUENTA_LLAVE]: CODIGO };
const estados = { [SORTEO]: { 4: "Sealed" } };
const armar = (txs, extra = {}) => armarSorteos({ txs, contratos, nextIds: { [SORTEO]: 6 }, config, codigos, estados, ...extra });

describe("las rondas", () => {
  it("la ronda 1 nace en el génesis y cada una sale 3 segundos después", () => {
    expect(tiempoDeLaRonda(1)).toBe(1_692_803_367);
    expect(tiempoDeLaRonda(2)).toBe(1_692_803_370);
    expect(tiempoDeLaRonda(1_000_000)).toBe(1_692_803_367 + 999_999 * 3);
  });
});

describe("resumirParaCostos", () => {
  it("dice si la comisión va envuelta en un aumento y guarda el orden en la red", () => {
    const con = sello({ organizador: ORG_1, cuando: "2026-11-20T10:00:00Z" });
    const sin = sello({ organizador: ORG_1, paga: ORG_1, aumento: false, cuando: "2026-11-20T10:00:00Z" });
    expect(con).toMatchObject({ conAumento: true, cuentaFuente: ORG_1, cuentaQuePaga: COMISIONES, comisionStroops: 814_082, exitosa: true });
    expect(sin).toMatchObject({ conAumento: false, cuentaFuente: ORG_1, cuentaQuePaga: ORG_1 });
    expect(typeof con.toid).toBe("bigint");
    expect(con.llamada).toMatchObject({ funcion: "seal", contrato: SORTEO, organizador: ORG_1 });
  });

  it("un sobre que no se lee queda sin llamada y sin aumento, sin lanzar", () => {
    const r = resumirParaCostos({ hash: "x", paging_token: "1", ledger: 1, created_at: "2026-11-20T10:00:00Z", successful: true, fee_charged: "1", source_account: ORG_1, fee_account: ORG_1, envelope_xdr: "AAAA" }, RED);
    expect(r.conAumento).toBe(false);
    expect(r.llamada).toBeNull();
  });
});

describe("armarSorteos", () => {
  const r = armar(escenario());
  const por = (id) => r.sorteos.find((f) => f.id === id);

  it("numera los sellos por orden de llegada, enlaza cada sorteo y no deja problemas", () => {
    expect(r.ok).toBe(true);
    expect(r.problemas).toEqual([]);
    expect(r.sorteos.map((f) => f.id)).toEqual([1, 2, 3, 4, 5]);
    expect(por(1)).toMatchObject({ selladoEn: t("2026-11-20T10:00:00Z"), sorteadoEn: t("2026-11-20T10:05:00Z"), selloComision: 900_000, sorteoComision: 700_000 });
    expect(por(4).sorteoTx).toBeNull();
    expect(r.lineas).toEqual([
      expect.stringMatching(/^ok [A-Z0-9]{8}: 5 sellos hasta el corte, y los leídos son los mismos que tiene el contrato/),
      "-- 1 de 5 sorteos sin clasificar (motivo en cada uno)",
      "ok los sellos y los sorteos se enlazan sin repetidos ni sorteos antes de su ronda",
    ]);
  });

  it("clasifica cada camino, también el sello de la llave que paga la patrocinadora con aumento, y deja sin clasificar lo que no se puede asegurar", () => {
    expect(r.sorteos.map((f) => f.camino)).toEqual([CAMINOS.firmaDeHoy, CAMINOS.firmaDeHoy, CAMINOS.passkey, CAMINOS.sinClasificar, CAMINOS.firmaDeHoy]);
    expect(por(3).motivo).toBe("cuenta-de-contrato-desde-selladora");
    expect(por(4).motivo).toBe("sin-aumento-de-comision");
  });

  it("dice quién mandó cada sorteo y en qué estado quedó el que no tiene transacción", () => {
    expect(r.sorteos.map((f) => f.quienSortea)).toEqual(["organizadora", "servicio", "servicio", null, "servicio"]);
    expect(r.sorteos.map((f) => f.estadoDelSorteo)).toEqual(["sorteado", "sorteado", "sorteado", "sin-sortear", "sorteado"]);
  });

  it("un sorteo sin transacción leída se rotula distinto según lo que diga el contrato", () => {
    const sin = (e) => armar(escenario(), { estados: e }).sorteos.find((f) => f.id === 4).estadoDelSorteo;
    expect(sin({ [SORTEO]: { 4: "Sealed" } })).toBe("sin-sortear");
    expect(sin({ [SORTEO]: { 4: "Drawn" } })).toBe("sorteo-sin-leer");
    expect(sin({ [SORTEO]: { 4: null } })).toBe("sin-dato");
    expect(sin({})).toBe("sin-dato");
    const m = armar(escenario(), { estados: { [SORTEO]: { 4: "Drawn" } } });
    expect(m.lineas.some((l) => /1 sorteos que el contrato da por sorteados y cuya transacción no está/.test(l))).toBe(true);
  });

  it("los créditos salen de la regla: la llave suma 0, el sorteo del servicio no suma y el de la organizadora sí", () => {
    expect(por(1)).toMatchObject({ creditosSello: 20, creditosSorteo: 20 });
    expect(por(2)).toMatchObject({ creditosSello: 20, creditosSorteo: 0 });
    expect(por(3)).toMatchObject({ creditosSello: 0, creditosSorteo: 0 });
    expect(por(4)).toMatchObject({ creditosSello: null, creditosSorteo: null });
  });

  it("la misma transacción leída por dos cuentas cuenta una vez, y el orden de entrada no importa", () => {
    const txs = escenario();
    const clave = (m) => m.sorteos.map((f) => [f.id, f.selloTx, f.sorteoTx]);
    expect(clave(armar([...txs, ...txs].reverse()))).toEqual(clave(armar(txs)));
  });

  it("ignora lo que no sirve: transacciones fallidas, de otro contrato, de otra función y las que cierran después del corte", () => {
    const base = escenario();
    const ruido = [
      sello({ organizador: ORG_1, cuando: "2026-12-05T10:00:00Z", exitosa: false }),
      sello({ organizador: ORG_1, cuando: "2026-12-05T10:00:00Z", contrato: OTRO_CONTRATO }),
      tx({ fuente: ORG_1, paga: COMISIONES, aumento: true, cuando: "2026-12-05T10:00:00Z", contrato: OTRO_CONTRATO, funcion: "draw", args: argsDelSorteo(1) }),
      tx({ fuente: ORG_1, paga: COMISIONES, aumento: true, cuando: "2026-12-05T10:00:00Z", funcion: "extend_ttl", args: [] }),
    ];
    const conRuido = armar([...base, ...ruido]);
    expect(conRuido.sorteos).toHaveLength(5);
    expect(conRuido.ok).toBe(true);
  });

  it("lo que entró después del corte cuenta para el número y no para las cifras: con un corte viejo sale lo mismo que ese día", () => {
    const base = escenario();
    const deEseDia = armar(base, { corteLedger: 5000 });
    // El contrato de hoy ya tiene un sello más, y el 4, que ese día seguía sellado, hoy está sorteado.
    const tarde = [sello({ organizador: ORG_1, cuando: "2026-12-09T10:00:00Z", ledger: 9_999_998 }), sorteo({ id: 4, fuente: SORTEADORA, cuando: "2026-12-09T10:05:00Z", ledger: 9_999_999 })];
    const deHoy = armar([...base, ...tarde], { corteLedger: 5000, nextIds: { [SORTEO]: 7 }, estados: { [SORTEO]: { 4: "Drawn" } } });
    expect(deHoy.ok).toBe(true);
    expect(deHoy).toEqual(deEseDia);
    expect(deHoy.sorteos.find((f) => f.id === 4)).toMatchObject({ sorteoTx: null, estadoDelSorteo: "sin-sortear" });
    // Y si entre todos no llegan a los del contrato, falla igual.
    expect(armar([...base, ...tarde], { corteLedger: 5000, nextIds: { [SORTEO]: 8 } }).ok).toBe(false);
  });

  it("si faltan sellos para llegar a next_id - 1, no numera, no enlaza y la comprobación falla", () => {
    const sinUno = escenario().filter((x) => !(x.llamada.funcion === "seal" && x.llamada.organizador === ORG_2));
    const m = armar(sinUno);
    expect(m.ok).toBe(false);
    expect(m.sorteos.every((f) => f.id === null && f.sorteoTx === null)).toBe(true);
    expect(m.sorteos.every((f) => f.estadoDelSorteo === "sin-dato")).toBe(true);
    expect(m.lineas.join("\n")).toMatch(/MAL .*4 sellos .*tiene 5/);
  });

  it("con sellos de más tampoco: no se adivina cuál sobra", () => {
    const extra = [...escenario(), sello({ organizador: ORG_1, cuando: "2026-12-06T10:00:00Z" })];
    expect(armar(extra).ok).toBe(false);
  });

  it("sin leer next_id no hay números", () => {
    const m = armar(escenario(), { nextIds: { [SORTEO]: null } });
    expect(m.ok).toBe(false);
    expect(m.sorteos.every((f) => f.id === null)).toBe(true);
  });

  describe("un sorteo antes de la ronda que decidía no es de ese sello", () => {
    // El sello sale a las 10:00 contra la ronda de las 10:10.
    const seal = () => sello({ organizador: ORG_1, cuando: "2026-12-05T10:00:00Z", ronda: rondaEn("2026-12-05T10:10:00Z") });
    const uno = (txs) => armarSorteos({ txs, contratos, nextIds: { [SORTEO]: 2 }, config, codigos, estados: {} });

    it("a las 10:05 se rechaza", () => {
      const m = uno([seal(), sorteo({ id: 1, fuente: SORTEADORA, cuando: "2026-12-05T10:05:00Z" })]);
      expect(m.ok).toBe(false);
      expect(m.problemas).toHaveLength(1);
      expect(m.problemas[0]).toMatch(/antes de la ronda/);
      expect(m.sorteos[0].sorteoTx).toBeNull();
    });

    it("a las 10:11 se acepta", () => {
      const m = uno([seal(), sorteo({ id: 1, fuente: SORTEADORA, cuando: "2026-12-05T10:11:00Z" })]);
      expect(m.ok).toBe(true);
      expect(m.sorteos[0]).toMatchObject({ sorteadoEn: t("2026-12-05T10:11:00Z"), estadoDelSorteo: "sorteado", quienSortea: "servicio" });
    });
  });

  it("un sorteo sin sello y uno repetido se informan", () => {
    const huerfano = sorteo({ id: 9, fuente: SORTEADORA, cuando: "2026-12-06T10:00:00Z" });
    expect(armar([...escenario(), huerfano]).problemas).toEqual([expect.stringMatching(/el sorteo 9 .* no tiene sello/)]);
    const repetido = sorteo({ id: 1, fuente: ORG_1, cuando: "2026-11-21T10:00:00Z" });
    expect(armar([...escenario(), repetido]).problemas).toEqual([expect.stringMatching(/el sorteo 1 figura dos veces/)]);
  });

  it("un contrato anterior se numera hasta su último sello oficial", () => {
    const anterior = C(3);
    const delAnterior = tx({ fuente: ORG_1, paga: COMISIONES, aumento: true, cuando: "2026-11-12T10:00:00Z", contrato: anterior, funcion: "seal", args: argsDelSello(ORG_1, rondaEn("2026-11-12T10:00:00Z")) });
    const m = armarSorteos({
      txs: [delAnterior, ...escenario()],
      contratos: [{ contractId: SORTEO, vigente: true }, { contractId: anterior, vigente: false, ultimoId: 1 }],
      nextIds: { [SORTEO]: 6 },
      config,
      codigos,
      estados,
    });
    expect(m.ok).toBe(true);
    expect(m.sorteos.filter((f) => f.contrato === anterior).map((f) => f.id)).toEqual([1]);
  });

  it("un sello de la llave que paga otra cuenta, o que la selladora paga sola, no cuenta como de la llave ni suma cero créditos", () => {
    const con = (extra) => armarSorteos({ txs: [sello({ organizador: CUENTA_LLAVE, fuente: SELLADORA, cuando: "2026-12-02T10:00:00Z", ...extra })], contratos, nextIds: { [SORTEO]: 2 }, config, codigos }).sorteos[0];
    expect(con({ paga: ORG_1 })).toMatchObject({ camino: CAMINOS.sinClasificar, motivo: "paga-otra-cuenta", creditosSello: null });
    expect(con({ paga: SELLADORA, aumento: false })).toMatchObject({ camino: CAMINOS.sinClasificar, motivo: "sin-aumento-de-comision", creditosSello: null });
    expect(con({})).toMatchObject({ camino: CAMINOS.passkey, creditosSello: 0 });
  });

  it("la cuenta de contrato sin su código leído no se toma por la llave", () => {
    const m = armar(escenario(), { codigos: {} });
    expect(m.sorteos.find((f) => f.id === 3)).toMatchObject({ camino: CAMINOS.sinClasificar, motivo: "codigo-sin-leer", creditosSello: null });
  });
});

describe("las cuentas de la llave que se crearon", () => {
  const DESPLEGADOR = G(40);
  /** Una transacción que crea una cuenta de contrato con este código, como la que manda el servicio. */
  const creada = ({ codigo = CODIGO, paga = COMISIONES, exitosa = true, ledger = 700, comision = 1_596_087 } = {}) => {
    orden += 1;
    const interna = new TransactionBuilder(new Account(DESPLEGADOR, "1"), { fee: "100", networkPassphrase: RED })
      .addOperation(Operation.createCustomContract({ address: new Address(DESPLEGADOR), wasmHash: Buffer.from(codigo, "hex"), salt: Buffer.alloc(32, orden), constructorArgs: [] }))
      .setTimeout(0)
      .build();
    return resumirParaCostos(
      {
        hash: `${orden}`.padEnd(64, "e"),
        paging_token: String(BigInt(ledger) << 32n),
        ledger,
        created_at: "2026-12-20T13:45:06Z",
        successful: exitosa,
        fee_charged: String(comision),
        source_account: DESPLEGADOR,
        fee_account: paga,
        envelope_xdr: TransactionBuilder.buildFeeBumpTransaction(paga, "100", interna, RED).toXDR(),
      },
      RED,
    );
  };

  it("cada una con su transacción, su comisión y su hora, sin repetir y sin ninguna dirección", () => {
    const una = creada();
    const lista = cuentasCreadas([...escenario(), una, una], config);
    expect(lista).toEqual([{ tx: una.hash, comisionStroops: 1_596_087, creadaEn: "2026-12-20T13:45:06Z" }]);
    expect(JSON.stringify(lista)).not.toMatch(/\b[GC][A-Z2-7]{55}\b/);
  });

  it("no cuenta la de otro código, la que pagó otra cuenta, la que falló ni la de después del corte", () => {
    expect(cuentasCreadas([creada({ codigo: "cd".repeat(32) }), creada({ paga: ORG_1 }), creada({ exitosa: false }), creada({ ledger: 9_000 })], config, 5_000)).toEqual([]);
    expect(cuentasCreadas([creada()], { ...config, codigoDeLaCuenta: null })).toEqual([]);
  });

  it("no suman un sello ni un sorteo, y salen en el archivo", () => {
    const txs = [...escenario(), creada()];
    const r = armar(txs);
    expect(r.ok).toBe(true);
    expect(r.sorteos).toHaveLength(5);
    const archivo = armarArchivo({ red: "mainnet", corte: { ledger: 5000, cerroEn: 1 }, ...r, config, cuentasLeidas: 3, transaccionesLeidas: 10, creadas: cuentasCreadas(txs, config) });
    expect(archivo.cuentasCreadas).toHaveLength(1);
  });
});

describe("organizadorasDeContrato", () => {
  it("lista las organizadoras de contrato de los sellos del sorteo, sin repetir y sin las comunes", () => {
    const txs = [...escenario(), sello({ organizador: CUENTA_LLAVE, fuente: SELLADORA, cuando: "2026-12-06T10:00:00Z" })];
    expect(organizadorasDeContrato(txs, contratos)).toEqual([CUENTA_LLAVE]);
    expect(organizadorasDeContrato(txs, [{ contractId: OTRO_CONTRATO }])).toEqual([]);
  });
});

describe("las medianas", () => {
  it("mediana de una lista: la del medio, o el promedio redondeado de los dos del medio, o nada", () => {
    expect(mediana([])).toBeNull();
    expect(mediana([5])).toBe(5);
    expect(mediana([9, 1, 5])).toBe(5);
    expect(mediana([1, 2, 3, 10])).toBe(3);
    expect(mediana([1, 2])).toBe(2);
  });

  const { sorteos } = armar(escenario());
  const m = medianasPorCamino(sorteos, config.regla);

  it("por camino y por quién mandó el sorteo: la cifra de hoy no se mezcla con la de antes", () => {
    const hoy = m[CAMINOS.firmaDeHoy].regimenes.servicio;
    expect(hoy).toEqual({
      sorteos: 2,
      conSorteo: 2,
      desde: "2026-12-01T10:05:00Z",
      hasta: "2026-12-04T10:05:00Z",
      medianaComisionSelloStroops: 815_000,
      medianaComisionSorteoStroops: 665_000,
      medianaComisionTotalStroops: 1_480_000,
      creditosSobre: 2,
      medianaCreditosSello: 20,
      medianaCreditosSorteo: 0,
      medianaCreditos: 20,
      medianaDolaresDeCreditos: 0.2,
      sorteosSinCreditosEnElSorteo: 2,
    });
    const antes = m[CAMINOS.firmaDeHoy].regimenes.organizadora;
    expect(antes).toMatchObject({ sorteos: 1, desde: "2026-11-20T10:05:00Z", hasta: "2026-11-20T10:05:00Z", medianaComisionSelloStroops: 900_000, medianaCreditosSello: 20, medianaCreditosSorteo: 20, medianaCreditos: 40, medianaDolaresDeCreditos: 0.4, sorteosSinCreditosEnElSorteo: 0 });
  });

  it("el total del camino es la suma de los dos regímenes, con los créditos sobre la misma población", () => {
    expect(m[CAMINOS.firmaDeHoy]).toMatchObject({
      sorteos: 3,
      conSorteo: 3,
      medianaComisionSelloStroops: 830_000,
      medianaComisionSorteoStroops: 680_000,
      medianaComisionTotalStroops: 1_510_000,
      creditosSobre: 3,
      medianaCreditosSello: 20,
      medianaCreditosSorteo: 0,
      medianaCreditos: 20,
      sorteosSinCreditosEnElSorteo: 2,
      sinSortear: 0,
      sorteoSinLeer: 0,
    });
  });

  it("la llave suma cero créditos y un sello sin clasificar no tiene créditos, ni cero", () => {
    expect(m[CAMINOS.passkey].regimenes.servicio).toMatchObject({ sorteos: 1, medianaComisionTotalStroops: 1_480_000, medianaCreditos: 0, medianaDolaresDeCreditos: 0 });
    expect(m[CAMINOS.passkey].regimenes.organizadora.sorteos).toBe(0);
    expect(m[CAMINOS.sinClasificar]).toMatchObject({ sorteos: 1, conSorteo: 0, sinSortear: 1, medianaComisionSelloStroops: 100_000, medianaComisionSorteoStroops: null, medianaCreditos: null, medianaDolaresDeCreditos: null, creditosSobre: 0 });
  });

  it("donde no hay sorteos, medianas nulas y no ceros", () => {
    const vacio = medianasPorCamino([], config.regla);
    for (const camino of Object.values(CAMINOS)) {
      expect(vacio[camino]).toMatchObject({ sorteos: 0, desde: null, hasta: null, medianaComisionSelloStroops: null, medianaCreditos: null, sinSortear: 0 });
      expect(vacio[camino].regimenes.servicio).toMatchObject({ sorteos: 0, medianaCreditos: null });
    }
  });
});

describe("el archivo que se versiona", () => {
  const r = armar(escenario());
  const corte = { ledger: 5000, cerroEn: t("2026-12-08T12:00:00Z") };
  const archivo = armarArchivo({ red: "mainnet", corte, ...r, config, cuentasLeidas: 3, transaccionesLeidas: 9 });

  it("trae la lista por sorteo con el camino, los hashes, las comisiones, los créditos, quién sorteó y la hora", () => {
    expect(archivo.sorteos).toHaveLength(5);
    expect(archivo.sorteos[1]).toEqual({
      contrato: SORTEO,
      id: 2,
      camino: CAMINOS.firmaDeHoy,
      motivo: "cuenta-comun-pagada-con-aumento",
      selloTx: expect.stringMatching(/^[0-9a-f]{64}$/),
      sorteoTx: expect.stringMatching(/^[0-9a-f]{64}$/),
      comisionSelloStroops: 800_000,
      comisionSorteoStroops: 650_000,
      comisionTotalStroops: 1_450_000,
      creditos: { sello: 20, sorteo: 0, total: 20 },
      estadoDelSorteo: "sorteado",
      quienSortea: "servicio",
      selladoEn: "2026-12-01T10:00:00Z",
      sorteadoEn: "2026-12-01T10:05:00Z",
    });
    expect(archivo.sorteos[3]).toMatchObject({ sorteoTx: null, comisionSorteoStroops: null, comisionTotalStroops: null, sorteadoEn: null, estadoDelSorteo: "sin-sortear", quienSortea: null, creditos: { sello: null, sorteo: null, total: null } });
    expect(archivo.corte).toEqual({ ledger: 5000, cerroEn: "2026-12-08T12:00:00Z" });
    expect(archivo.comprobaciones.ok).toBe(true);
  });

  it("dice que los créditos son un máximo por la regla de hoy y no una medida", () => {
    expect(archivo.regla).toMatchObject({ creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 100, creditosSonUnMaximo: true });
    expect(archivo.regla.aclaracion).toMatch(/cobraría el proveedor/);
    expect(archivo.regla.aclaracion).toMatch(/Pueden ser menos/);
  });

  it("no lleva ninguna cuenta: ni de quien organiza, ni de quien paga, ni de la llave", () => {
    const texto = JSON.stringify(archivo);
    for (const cuenta of [ORG_1, ORG_2, ORG_3, COMISIONES, SELLADORA, SORTEADORA, CUENTA_LLAVE]) expect(texto).not.toContain(cuenta);
    // Solo la dirección del contrato del sorteo, que es pública y de todos.
    const direcciones = texto.match(/\b[GC][A-Z2-7]{55}\b/g) ?? [];
    expect(new Set(direcciones)).toEqual(new Set([SORTEO]));
  });

  it("es el mismo archivo con las mismas transacciones, sin importar el orden", () => {
    const txs = escenario();
    const a = armarArchivo({ red: "mainnet", corte, ...armar(txs), config, cuentasLeidas: 3, transaccionesLeidas: 9 });
    const b = armarArchivo({ red: "mainnet", corte, ...armar([...txs].reverse()), config, cuentasLeidas: 3, transaccionesLeidas: 9 });
    expect(b).toEqual(a);
  });

  it("avisa cuando los caminos de la llave son de prueba", () => {
    const a = armarArchivo({ red: "mainnet", corte: { ledger: 1, cerroEn: 1 }, ...r, config: { ...config, pruebaIgnorada: true }, cuentasLeidas: 1, transaccionesLeidas: 1 });
    expect(a.fuente.caminosDePrueba).toBe(true);
    expect(archivo.fuente.caminosDePrueba).toBe(false);
  });

  it("con una comprobación en mal, el archivo bueno no se pisa: lo que salió va al lado", () => {
    expect(destinoDelArchivoDeCostos("docs/metricas/costos-mainnet.json", true)).toBe("docs/metricas/costos-mainnet.json");
    expect(destinoDelArchivoDeCostos("docs/metricas/costos-mainnet.json", false)).toBe("docs/metricas/costos-mainnet.fallido.json");
    expect(destinoDelArchivoDeCostos("C:\\x\\otro.json", false)).toBe("C:\\x\\otro.fallido.json");
    const mal = armar(escenario().slice(1));
    expect(mal.ok).toBe(false);
    expect(armarArchivo({ red: "mainnet", corte, ...mal, config, cuentasLeidas: 1, transaccionesLeidas: 1 }).comprobaciones.ok).toBe(false);
  });
});

const respuesta = (cuerpo, estado = 200) => ({ ok: estado < 400, status: estado, headers: { get: () => null }, json: async () => cuerpo });

/** Una entrada del libro mayor de un contrato, tal como la devuelve `getLedgerEntries`. */
const entrada = (contrato, clave, valor) => ({
  key: xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: new Address(contrato).toScAddress(), key: clave, durability: xdr.ContractDataDurability.persistent })).toXDR("base64"),
  xdr: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: new Address(contrato).toScAddress(), key: clave, durability: xdr.ContractDataDurability.persistent, val: valor })).toXDR("base64"),
});
const claveRaffle = (id) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Raffle"), nativeToScVal(BigInt(id), { type: "u64" })]);
const raffle = (estado) =>
  xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("count"), val: nativeToScVal(10, { type: "u32" }) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("status"), val: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(estado)]) }),
  ]);
const instancia = (contrato, ejecutable, storage = null) =>
  entrada(contrato, xdr.ScVal.scvLedgerKeyContractInstance(), xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: ejecutable, storage })));

describe("traer de la red", () => {
  it("las transacciones de una cuenta, de a páginas, siguiendo el cursor", async () => {
    const pedidos = [];
    const paginas = [
      { _embedded: { records: [{ paging_token: "1" }, { paging_token: "2" }] } },
      { _embedded: { records: [{ paging_token: "3" }] } },
    ];
    const f = async (url) => {
      pedidos.push(url);
      return respuesta(paginas.shift());
    };
    const regs = await traerTransaccionesDeCuenta("https://h.test", COMISIONES, { fetch: f, limite: 2 });
    expect(regs.map((r) => r.paging_token)).toEqual(["1", "2", "3"]);
    expect(pedidos).toEqual([`https://h.test/accounts/${COMISIONES}/transactions?order=asc&limit=2`, `https://h.test/accounts/${COMISIONES}/transactions?order=asc&limit=2&cursor=2`]);
  });

  it("una cuenta que no existe no tiene historial", async () => {
    expect(await traerTransaccionesDeCuenta("https://h.test", SELLADORA, { fetch: async () => respuesta({}, 404) })).toEqual([]);
  });

  it("el código de una cuenta de contrato sale de su instancia", () => {
    expect(codigoDeLaInstancia(instancia(CUENTA_LLAVE, xdr.ContractExecutable.contractExecutableWasm(Buffer.from(CODIGO, "hex"))).xdr)).toBe(CODIGO);
    expect(codigoDeLaInstancia(instancia(CUENTA_LLAVE, xdr.ContractExecutable.contractExecutableStellarAsset()).xdr)).toBeNull();
    expect(codigoDeLaInstancia("no es un xdr")).toBeNull();
  });

  it("leerCodigoDeLaCuenta pregunta al RPC y devuelve null si la instancia no está", async () => {
    const con = async () => respuesta({ result: { entries: [instancia(CUENTA_LLAVE, xdr.ContractExecutable.contractExecutableWasm(Buffer.from(CODIGO, "hex")))] } });
    const sin = async () => respuesta({ result: { entries: [] } });
    expect(await leerCodigoDeLaCuenta("https://rpc.test", CUENTA_LLAVE, { fetch: con })).toBe(CODIGO);
    expect(await leerCodigoDeLaCuenta("https://rpc.test", CUENTA_LLAVE, { fetch: sin })).toBeNull();
  });

  it("leerCodigoDeLaCuenta no toma un error del RPC por una cuenta sin código", async () => {
    for (const cuerpo of [{ error: { code: -32603, message: "ocupado" } }, { result: {} }, null]) {
      await expect(leerCodigoDeLaCuenta("https://rpc.test", CUENTA_LLAVE, { fetch: async () => respuesta(cuerpo) })).rejects.toThrow(/no dijo el código/);
    }
  });

  it("leerEstadosDeSorteos dice Sealed o Drawn de cada número, y null del que el contrato no tiene", async () => {
    const pedidos = [];
    const f = async (_url, init) => {
      const pedido = JSON.parse(init.body);
      pedidos.push(pedido.params.keys.length);
      return respuesta({ result: { entries: [entrada(SORTEO, claveRaffle(4), raffle("Sealed")), entrada(SORTEO, claveRaffle(7), raffle("Drawn"))] } });
    };
    expect(await leerEstadosDeSorteos("https://rpc.test", SORTEO, [4, 7, 9], { fetch: f })).toEqual({ 4: "Sealed", 7: "Drawn", 9: null });
    expect(pedidos).toEqual([3]);
  });

  it("leerEstadosDeSorteos no toma por buena una entrada que no entiende", async () => {
    const mala = entrada(SORTEO, claveRaffle(4), xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("otra-cosa")]));
    const f = async () => respuesta({ result: { entries: [mala, { key: "no es un xdr", xdr: "tampoco" }] } });
    expect(await leerEstadosDeSorteos("https://rpc.test", SORTEO, [4], { fetch: f })).toEqual({ 4: null });
  });
});

describe("generarCostos, de punta a punta con una red de mentira", () => {
  const RED_FALSA = { horizon: "https://h.test", rpc: "https://rpc.test", passphrase: RED, nombre: "mainnet" };

  /**
   * Horizon sirve cada transacción en el historial de su origen y en el de quien paga (como la red de verdad), la raíz y un ledger;
   * el RPC sirve la instancia del sorteo (con su next_id), la de la cuenta de la llave y el estado de cada sello: sorteado si
   * hubo un `draw` de ese número, aunque nadie lo lea, y sellado si no.
   */
  function redFalsa(txs) {
    const pedidos = [];
    // Como Horizon: lo que falló no viene si no se le pide.
    const historial = (cuenta, conFallidas) => txs.filter((x) => (x.cuentaFuente === cuenta || x.cuentaQuePaga === cuenta) && (x.exitosa || conFallidas)).map((x) => REGISTROS.get(x.hash));
    const sellos = txs.filter((x) => x.exitosa && x.llamada?.funcion === "seal" && x.llamada.contrato === SORTEO).length;
    const f = async (url, init) => {
      const u = String(url);
      pedidos.push(u);
      if (u === RED_FALSA.horizon) return respuesta({ history_latest_ledger: 5000000 });
      if (u.startsWith(`${RED_FALSA.horizon}/ledgers/`)) return respuesta({ closed_at: "2026-12-08T12:00:00Z" });
      const cuenta = /\/accounts\/(G[A-Z2-7]+)\/transactions/.exec(u)?.[1];
      if (cuenta) return respuesta({ _embedded: { records: historial(cuenta, new URL(u).searchParams.get("include_failed") === "true") } });
      if (u === RED_FALSA.rpc) {
        const pedido = JSON.parse(init.body);
        expect(pedido.method).toBe("getLedgerEntries");
        const entradas = pedido.params.keys.map((k) => {
          const clave = xdr.LedgerKey.fromXDR(k, "base64").contractData;
          const contrato = Address.fromScAddress(clave.contract).toString();
          const sigueSiendoLaInstancia = clave.key.type === "scvLedgerKeyContractInstance";
          if (sigueSiendoLaInstancia) {
            return contrato === SORTEO
              ? instancia(SORTEO, xdr.ContractExecutable.contractExecutableWasm(Buffer.alloc(32, 7)), [new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("NextId")]), val: nativeToScVal(BigInt(sellos + 1), { type: "u64" }) })])
              : instancia(contrato, xdr.ContractExecutable.contractExecutableWasm(Buffer.from(CODIGO, "hex")));
          }
          const id = Number(clave.key.vec[1].u64);
          return entrada(SORTEO, clave.key, raffle(txs.some((x) => x.exitosa && x.llamada?.funcion === "draw" && x.llamada.id === id) ? "Drawn" : "Sealed"));
        });
        return respuesta({ result: { entries: entradas } });
      }
      throw new Error(`pedido inesperado: ${u}`);
    };
    return { f, pedidos };
  }

  /** El cuerpo del pedido con que se pregunta el código de una cuenta. */
  const claveQuePide = async (cuenta) => {
    let cuerpo = "";
    await leerCodigoDeLaCuenta(RED_FALSA.rpc, cuenta, {
      fetch: async (_url, init) => {
        cuerpo = init.body;
        return respuesta({ result: { entries: [] } });
      },
    });
    return cuerpo;
  };

  /**
   * Cinco sellos que se leen por alguna de las cuentas de la configuración: el 4 lo paga la sorteadora sola (sin aumento: solo
   * figura en su historial) y el 5 no tiene sorteo.
   */
  function legible() {
    return [
      sello({ organizador: ORG_1, cuando: "2026-11-20T10:00:00Z", comision: 900_000 }),
      sorteo({ id: 1, fuente: ORG_1, cuando: "2026-11-20T10:05:00Z", comision: 700_000 }),
      sello({ organizador: ORG_2, cuando: "2026-12-01T10:00:00Z", comision: 800_000 }),
      sorteo({ id: 2, fuente: SORTEADORA, cuando: "2026-12-01T10:05:00Z", comision: 650_000 }),
      sello({ organizador: CUENTA_LLAVE, fuente: SELLADORA, cuando: "2026-12-02T10:00:00Z", comision: 820_000 }),
      sorteo({ id: 3, fuente: SORTEADORA, cuando: "2026-12-02T10:05:00Z", comision: 660_000 }),
      sello({ organizador: ORG_1, cuando: "2026-12-04T10:00:00Z", comision: 830_000 }),
      sorteo({ id: 4, fuente: SORTEADORA, paga: SORTEADORA, aumento: false, cuando: "2026-12-04T10:05:00Z", comision: 680_000 }),
      sello({ organizador: ORG_2, cuando: "2026-12-05T10:00:00Z", comision: 810_000 }),
    ];
  }

  it("lee la cuenta de comisiones, la sorteadora y las selladoras, numera, clasifica, rotula y arma el archivo", async () => {
    const { f, pedidos } = redFalsa(legible());
    const { archivo, ok } = await generarCostos({ contratos, config, red: RED_FALSA, fetch: f });
    expect(ok).toBe(true);
    expect(archivo.fuente).toMatchObject({ cuentasLeidas: 3, transaccionesLeidas: 9, caminosDePrueba: false });
    expect(archivo.sorteos.map((s) => [s.id, s.camino, s.estadoDelSorteo, s.quienSortea])).toEqual([
      [1, CAMINOS.firmaDeHoy, "sorteado", "organizadora"],
      [2, CAMINOS.firmaDeHoy, "sorteado", "servicio"],
      [3, CAMINOS.passkey, "sorteado", "servicio"],
      [4, CAMINOS.firmaDeHoy, "sorteado", "servicio"],
      [5, CAMINOS.firmaDeHoy, "sin-sortear", null],
    ]);
    // El sorteo que la sorteadora paga sola no se pierde.
    expect(archivo.sorteos[3].comisionSorteoStroops).toBe(680_000);
    expect(archivo.corte).toEqual({ ledger: 5000000, cerroEn: "2026-12-08T12:00:00Z" });
    // Se leyeron las tres cuentas, y solo se lee: ningún pedido que no sea un GET a Horizon o la consulta de entradas del RPC.
    for (const cuenta of [COMISIONES, SORTEADORA, SELLADORA]) expect(pedidos.some((p) => p.includes(`/accounts/${cuenta}/transactions`))).toBe(true);
    expect(pedidos.every((p) => p.startsWith(RED_FALSA.horizon) || p === RED_FALSA.rpc)).toBe(true);
  });

  it("con el mismo corte da el mismo archivo aunque después haya habido más sellos, sorteos y fallas", async () => {
    const antes = legible();
    const hastaLedger = antes.at(-1).ledger;
    const generar = (txs) => generarCostos({ contratos, config, red: RED_FALSA, hastaLedger, fetch: redFalsa(txs).f });
    const deEseDia = await generar(antes);
    const deHoy = await generar([
      ...antes,
      sorteo({ id: 5, fuente: SORTEADORA, cuando: "2026-12-09T10:05:00Z", comision: 1 }),
      sello({ organizador: CUENTA_LLAVE, fuente: SELLADORA, cuando: "2026-12-10T10:00:00Z", comision: 1 }),
      sorteo({ id: 6, fuente: SORTEADORA, cuando: "2026-12-10T10:05:00Z", comision: 1 }),
      sello({ organizador: ORG_1, cuando: "2026-12-11T10:00:00Z", comision: 1, exitosa: false }),
    ]);
    expect(deEseDia.ok).toBe(true);
    expect(deHoy).toEqual(deEseDia);
    expect(deHoy.archivo.sorteos).toHaveLength(5);
  });

  it("los sellos y los sorteos que fallaron se cuentan con lo que cobró la red, aparte de las medianas y sin ninguna cuenta", async () => {
    const buenas = legible();
    const { archivo: sinFallas } = await generarCostos({ contratos, config, red: RED_FALSA, fetch: redFalsa(buenas).f });
    expect(sinFallas.intentosFallidos).toMatchObject({ cuantos: 0, comisionStroops: 0, lista: [] });
    const fallo = { exitosa: false };
    const malas = [
      sello({ organizador: CUENTA_LLAVE, fuente: SELLADORA, cuando: "2026-12-06T10:00:00Z", comision: 500_000, ...fallo }),
      sorteo({ id: 5, fuente: SORTEADORA, cuando: "2026-12-06T10:05:00Z", comision: 300_000, ...fallo }),
      sello({ organizador: ORG_1, contrato: OTRO_CONTRATO, cuando: "2026-12-06T10:06:00Z", comision: 9, ...fallo }),
      tx({ fuente: ORG_1, paga: COMISIONES, aumento: true, cuando: "2026-12-06T10:07:00Z", funcion: "extend_ttl", args: [], comision: 9, ...fallo }),
    ];
    const { archivo, ok } = await generarCostos({ contratos, config, red: RED_FALSA, fetch: redFalsa([...buenas, ...malas]).f });
    expect(ok).toBe(true);
    expect(archivo.intentosFallidos).toMatchObject({
      cuantos: 2,
      comisionStroops: 800_000,
      lista: [
        { funcion: "seal", tx: malas[0].hash, comisionStroops: 500_000, cuando: "2026-12-06T10:00:00Z" },
        { funcion: "draw", tx: malas[1].hash, comisionStroops: 300_000, cuando: "2026-12-06T10:05:00Z" },
      ],
    });
    expect(archivo.porCamino).toEqual(sinFallas.porCamino);
    expect(new Set(JSON.stringify(archivo).match(/\b[GC][A-Z2-7]{55}\b/g))).toEqual(new Set([SORTEO]));
  });

  it("si la sorteadora no se lee, el sorteo que ella paga sola queda como sorteado sin leer: no se confunde con uno sin sortear", async () => {
    const { f } = redFalsa(legible());
    // Con otra sorteadora declarada, la que de verdad pagó el sorteo 4 no figura entre las cuentas leídas.
    const { archivo } = await generarCostos({ contratos, config: { ...config, sorteadoras: [G(99)] }, red: RED_FALSA, fetch: f });
    expect(archivo.sorteos[3]).toMatchObject({ id: 4, sorteoTx: null, comisionSorteoStroops: null, estadoDelSorteo: "sorteo-sin-leer" });
    expect(archivo.sorteos[4]).toMatchObject({ id: 5, estadoDelSorteo: "sin-sortear" });
    expect(archivo.porCamino[CAMINOS.firmaDeHoy].sorteoSinLeer).toBe(1);
    expect(archivo.comprobaciones.detalle.some((l) => /1 sorteos que el contrato da por sorteados y cuya transacción no está/.test(l))).toBe(true);
  });

  it("con las selladoras de prueba ignoradas, el sello de la llave igual se lee (lo envuelve la patrocinadora) pero queda sin clasificar", async () => {
    const { f } = redFalsa(legible());
    const sinLlave = { ...config, selladoras: [], codigoDeLaCuenta: null, pruebaIgnorada: true };
    const { archivo, ok } = await generarCostos({ contratos, config: sinLlave, red: RED_FALSA, fetch: f });
    expect(ok).toBe(true);
    expect(archivo.fuente).toMatchObject({ cuentasLeidas: 2, caminosDePrueba: true });
    expect(archivo.sorteos[2]).toMatchObject({ id: 3, camino: CAMINOS.sinClasificar, motivo: "sin-configuracion-de-la-llave" });
    expect(archivo.porCamino.passkey.sorteos).toBe(0);
    expect(archivo.porCamino[CAMINOS.sinClasificar].sorteos).toBe(1);
  });

  it("si el RPC no contesta el código de una cuenta de la llave, la comprobación falla: su sorteo no sale callado de la cuenta", async () => {
    const { f } = redFalsa(legible());
    const claveDeLaCuenta = JSON.parse(await claveQuePide(CUENTA_LLAVE)).params.keys[0];
    const ocupado = async (url, init) => (String(url) === RED_FALSA.rpc && init.body.includes(claveDeLaCuenta) ? respuesta({ error: { code: -32603, message: "ocupado" } }) : f(url, init));
    const { archivo, ok } = await generarCostos({ contratos, config, red: RED_FALSA, fetch: ocupado });
    expect(archivo.sorteos[2]).toMatchObject({ id: 3, camino: CAMINOS.sinClasificar, motivo: "codigo-sin-leer" });
    expect(ok).toBe(false);
    expect(archivo.comprobaciones.ok).toBe(false);
    expect(archivo.comprobaciones.detalle).toContainEqual(expect.stringMatching(/^MAL 1 sellos de la llave sin clasificar porque la red no contestó/));
    // Ninguna línea dice que quedó bien lo que no se pudo mirar, ni nombra la cuenta.
    expect(JSON.stringify(archivo)).not.toContain(CUENTA_LLAVE);
  });

  it("si la red contesta que esa cuenta no está, no hay nada que volver a pedir: queda sin clasificar y la comprobación sigue bien", async () => {
    const { f } = redFalsa(legible());
    const claveDeLaCuenta = JSON.parse(await claveQuePide(CUENTA_LLAVE)).params.keys[0];
    const sinEsa = async (url, init) => (String(url) === RED_FALSA.rpc && init.body.includes(claveDeLaCuenta) ? respuesta({ result: { entries: [] } }) : f(url, init));
    const { archivo, ok } = await generarCostos({ contratos, config, red: RED_FALSA, fetch: sinEsa });
    expect(archivo.sorteos[2]).toMatchObject({ id: 3, camino: CAMINOS.sinClasificar, motivo: "codigo-sin-leer" });
    expect(ok).toBe(true);
  });

  it("un sello que paga una cuenta que no se lee rompe la cuenta de next_id: falla en vez de repartir mal", async () => {
    // El sello 4 de este escenario lo paga la propia organizadora, que no figura en ninguna cuenta de la configuración.
    const todas = escenario();
    const { f } = redFalsa(todas);
    const { archivo, ok } = await generarCostos({ contratos, config, red: RED_FALSA, fetch: f });
    expect(ok).toBe(false);
    expect(archivo.comprobaciones.ok).toBe(false);
    expect(archivo.sorteos.every((s) => s.id === null && s.sorteoTx === null)).toBe(true);
  });
});
