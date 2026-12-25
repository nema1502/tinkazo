import { Address, Keypair, Networks, nativeToScVal, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { argumentosDe, type Apertura, type Llamada, type Sello } from "../../../src/stellar/v3/argumentos";
import ensayo from "../../../src/stellar/v3/fixtures/ensayo.json";
import { eventId } from "../../../src/protocol/v3/direccion";
import { roundTimeOf } from "../../../src/protocol/v3/ronda";
import { armar, type Variante } from "./armar";
import { esDelContrato, leerLlamada } from "./lista-blanca";
import { evaluarV3, leerLlamadaV3 } from "./lista-blanca-v3";
import { horaDeLaRonda } from "./sello-tarde";

const CONTRATO = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";
const ANA = Keypair.random();
const NORA = Keypair.random();
const HORA = 1_800_000_000;
const CLAVE = "07".repeat(32);
const ID = eventId(ANA.publicKey(), CLAVE, false);
const tanda = { addCount: 40, addHash: "11".repeat(32), retire: [], absent: [], prizes: 3, alternates: 2, pool: "remaining" as const, when: { now: 45 }, program: "22".repeat(32), meta: "" };

const apertura = (mas: Partial<Apertura> = {}): Llamada => ({
  metodo: "open",
  args: { organizer: ANA.publicKey(), key: CLAVE, devices: [NORA.publicKey()], flags: 4, maxBatches: 0, notBefore: 0n, endsAt: BigInt(HORA + 12 * 3_600), tailDays: 7, listLock: null, terms: "00".repeat(32), meta: "", validUntil: BigInt(HORA + 240), first: tanda, ...mas },
});
const sello = (mas: Partial<Sello> = {}): Llamada => ({ metodo: "seal", id: ID, args: { ...tanda, by: NORA.publicKey(), batch: 2, validUntil: BigInt(HORA + 240), prevSignature: new Uint8Array(96).fill(4), ...mas } });
const leer = (l: Llamada) => leerLlamadaV3(l.metodo, argumentosDe(l) as never, HORA);
/** La ronda que nace esos segundos después de la hora de la prueba, o un poco más. */
const rondaEn = (s: number): bigint => {
  let r = 1n + (BigInt(HORA + s) - roundTimeOf(1n)) / 3n;
  while (Number(roundTimeOf(r)) < HORA + s) r++;
  return r;
};

describe("lo que se entiende de una llamada al contrato v3", () => {
  it("la apertura de la aplicación: su número, quién abre, sus aparatos, hasta cuándo y los lugares de su tanda", () => {
    expect(leer(apertura())).toEqual({ ok: true, llamada: { metodo: "open", evento: ID, por: ANA.publicKey(), tanda: 1, premios: 5, aparatos: [NORA.publicKey()], termina: HORA + 43_200 } });
    expect(leer(apertura({ listLock: { hash: "33".repeat(32), count: 40 } }))).toMatchObject({ ok: true });
  });

  it("un sello, un grabado y un cierre", () => {
    expect(leer(sello())).toEqual({ ok: true, llamada: { metodo: "seal", evento: ID, por: NORA.publicKey(), tanda: 2, premios: 5, ronda: null } });
    const at = rondaEn(900);
    expect(leer(sello({ when: { at }, pool: "everyone", prevSignature: null }))).toMatchObject({ llamada: { ronda: Number(roundTimeOf(at)) } });
    expect(leer({ metodo: "draw", id: ID, args: { batch: 3, signature: new Uint8Array(96) } })).toEqual({ ok: true, llamada: { metodo: "draw", evento: ID, tanda: 3 } });
    expect(leer({ metodo: "close", id: ID, args: { by: ANA.publicKey(), openedAt: BigInt(HORA), batches: 3, absent: [0, 2] } })).toEqual({ ok: true, llamada: { metodo: "close", evento: ID, por: ANA.publicKey() } });
  });

  it("las transacciones de verdad de la red de prueba, menos el cierre de antes, que no decía de qué apertura era", () => {
    const leidas = ensayo.transacciones.map((t) => {
      const l = leerLlamada(t.envelopeXdr);
      if (!l.ok) throw new Error(l.detalle);
      expect(esDelContrato(l, ensayo.contrato)).toBe(true);
      const v = leerLlamadaV3(String(l.llamada.functionName), l.llamada.args, 1_797_900_000);
      return v.ok ? [t.metodo, v.llamada.evento] : [t.metodo, v.detalle];
    });
    expect(leidas).toEqual(ensayo.transacciones.map((t) => [t.metodo, t.metodo === "close" ? "argumentos" : ensayo.evento]));
  });

  it("la hora de una ronda es la del protocolo", () => {
    for (const r of [1, 2, 33_939_006]) expect(horaDeLaRonda(r)).toBe(Number(roundTimeOf(BigInt(r))));
  });
});

describe("los topes de una apertura", () => {
  it.each<[string, Partial<Apertura>, string]>([
    ["que dure más de 12 horas", { endsAt: BigInt(HORA + 12 * 3_600 + 601) }, "plazo"],
    ["una hora de término que no entra en un número", { endsAt: (1n << 64n) - 1n }, "plazo"],
    ["una primera ronda después de esas 12 horas", { first: { ...tanda, when: { at: rondaEn(13 * 3_600) } } }, "plazo"],
    ["8 días de vida", { tailDays: 8 }, "dias"],
    ["la clave durable, que paga otra renta", { flags: 2 }, "clave-durable"],
    ["abrir sin ninguna tanda", { first: null }, "primera-tanda"],
    ["una tanda sin premios", { first: { ...tanda, prizes: 0 } }, "primera-tanda"],
    ["301 lugares", { first: { ...tanda, prizes: 1, alternates: 300 } }, "primera-tanda"],
    ["6 aparatos", { devices: Array.from({ length: 6 }, () => Keypair.random().publicKey()) }, "aparatos"],
  ])("no acepta %s", (_, mas, detalle) => {
    expect(leer(apertura(mas))).toEqual({ ok: false, motivo: "no-permitida", detalle });
  });

  it("acepta la que tardó hasta 10 minutos en llegar", () => {
    expect(leer(apertura({ endsAt: BigInt(HORA + 12 * 3_600 + 600) }))).toMatchObject({ ok: true });
  });
});

describe("la forma, exacta", () => {
  const buenos = argumentosDe(sello()) as unknown as xdr.ScVal[];
  const entradas = (buenos[3] as { map: xdr.ScMapEntry[] }).map;
  const con = (i: number, v: xdr.ScVal) => buenos.map((x, j) => (i === j ? v : x));
  const u32 = nativeToScVal(1, { type: "u32" });

  it.each<[string, xdr.ScVal[]]>([
    ["un argumento de más", [...buenos, u32]],
    ["uno de menos", buenos.slice(0, 3)],
    ["la tanda 0", con(2, nativeToScVal(0, { type: "u32" }))],
    ["un número de evento corto", con(1, nativeToScVal(new Uint8Array(31), { type: "bytes" }))],
    ["un campo de menos", con(3, xdr.ScVal.scvMap(entradas.slice(1)))],
    ["un campo que no existe", con(3, xdr.ScVal.scvMap([...entradas.slice(0, -1), new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("zeta"), val: u32 })]))],
    ["los campos en otro orden", con(3, xdr.ScVal.scvMap([...entradas].reverse()))],
    ["un campo de otro tipo", con(3, xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: (entradas[0] as xdr.ScMapEntry).key, val: u32 }), ...entradas.slice(1)]))],
    ["otra cosa en lugar del sello", con(3, new Address(ANA.publicKey()).toScVal())],
  ])("no acepta %s", (_, args) => {
    expect(leerLlamadaV3("seal", args, HORA)).toEqual({ ok: false, motivo: "no-permitida", detalle: "argumentos" });
  });

  it("los buenos sí, y otra función del contrato no", () => {
    expect(leerLlamadaV3("seal", buenos, HORA)).toMatchObject({ ok: true });
    expect(leerLlamadaV3("extend", [], HORA)).toEqual({ ok: false, motivo: "no-permitida", detalle: "metodo" });
  });
});

describe("la transacción entera", () => {
  const evaluar = (l: Llamada, v: Partial<Variante> = {}) => {
    const ahoraS = Math.floor(Date.now() / 1000);
    const enHora = l.metodo === "open" ? { ...l, args: { ...l.args, endsAt: BigInt(ahoraS + 3_600) } } : l;
    const t = armar({ contrato: CONTRATO, firmante: ANA, metodo: l.metodo, args: argumentosDe(enHora) as never, ...v });
    return evaluarV3(t.xdr, { passphrase: Networks.TESTNET, contractId: CONTRATO, ahoraS, topeTx: 10_000_000, ventanaMaxS: 300, inclusionMax: 10_000 });
  };

  it("vale firmada por quien figura en el evento", async () => {
    expect(await evaluar(apertura())).toMatchObject({ ok: true, tx: { cuenta: ANA.publicKey(), resourceFee: 50_000, llamada: { evento: ID } } });
  });

  it.each<[string, Llamada, Partial<Variante>, object]>([
    ["mandada por otra cuenta que la que sella", sello(), {}, { detalle: "organizador" }],
    ["abrir a nombre de otra", apertura(), { firmante: NORA }, { detalle: "organizador" }],
    ["la firma de otra cuenta", apertura(), { firmaDe: NORA }, { motivo: "firma" }],
    ["otro contrato", apertura(), { contrato: ensayo.contrato }, { detalle: "contrato" }],
    ["sin el permiso de la cuenta", apertura(), { sinAutorizacion: true }, { detalle: "sin-autorizacion" }],
    ["con memo", apertura(), { memo: "hola" }, { detalle: "memo" }],
    ["dos llamadas juntas", apertura(), { dosOperaciones: true }, { detalle: "operaciones" }],
    ["recursos por encima del tope", apertura(), { resourceFee: 20_000_000 }, { motivo: "fee-alta" }],
    ["una inclusión más cara que la nuestra", apertura(), { fee: 10_001 }, { motivo: "fee-alta", detalle: "inclusion" }],
    ["una hora de ventana", apertura(), { ventanaS: 3_600 }, { motivo: "ventana" }],
    ["entradas para restaurar", apertura(), { archivadas: [0] }, { motivo: "restaurar" }],
  ])("no se paga: %s", async (_, l, v, es) => {
    expect(await evaluar(l, v)).toMatchObject({ ok: false, estado: 400, ...es });
  });
});
