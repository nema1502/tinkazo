import { describe, expect, it, vi } from "vitest";
import vectors from "../../docs/vectors.json";
import { canonicalList, listHash } from "./canonical";
import { verifyRound } from "./drand";
import { PROOF_VERSION, type Proof } from "./proof";
import { bytesToHex, hexToBytes, roundTime } from "./quicknet";
import { MAX_WINNERS, select } from "./select";
import {
  type Dependencias,
  MIN_LEAD_SECS,
  type Registro,
  anclaDe,
  premioDe,
  revisarComprobante,
} from "./verificacion";
import { type ContratoOficial, contratoOficial, contratosOficiales } from "../stellar/oficiales";
import { leerHistorial, type LecturaDelHistorial } from "../stellar/historial";
import { leerPromocion } from "../stellar/premios";
import firmaDeLaRonda from "../stellar/fixtures/drand-ronda-33688503.json";
import realSelloDePremios from "../stellar/fixtures/horizon-sello-de-premios-3f1055d5.json";
import redPremios from "../stellar/fixtures/rpc-getLedgerEntries-premios-CCJGBEFC-promo8.json";

/**
 * Que nadie pueda falsificar un "verificado" (22 de octubre de 2026).
 *
 * Cada caso le miente a la verificación de una forma distinta, y ninguno puede
 * dar verde. La cadena y el faro son de mentira (las dependencias); la firma, la
 * huella y la selección son las de verdad, con los vectores de docs/vectors.json.
 */

const { round: R, signature: FIRMA, randomness: SEMILLA } = vectors.quicknet;
const TESTNET = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const WASM_TESTNET = "c2403e081fc2d91ee86ea5faf58861e2d91d38f4846585b4f08ad215d85a546e";
/** El contrato ajeno de la prueba de verificación (scripts/check-verificacion.mjs). */
const AJENO = "CDIBBDORQC4KD2XKHEHUVJRMRBX2JUVN3WBGTPFRO632G6BBDJMMJUU3";
const OTRA_FIRMA = "8d2c0e2b0d9a1b0f6f2b7d6f0f4b7c8f9a8b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1";
const GANADORES = vectors.cases.find((c) => c.k === 3)?.winners as number[];

const comprobante = (extra: Partial<Proof> = {}): Proof => ({
  v: PROOF_VERSION,
  names: [...vectors.list],
  round: R,
  signature: FIRMA,
  sealedAt: roundTime(R) - 60,
  net: "testnet",
  contract: TESTNET,
  id: "4",
  ...extra,
});

/** El registro de un sorteo de verdad con esa lista, esa ronda y tres ganadores. */
const registro = (cambios: { sello?: Partial<NonNullable<Registro["sello"]>> | null; resultado?: Partial<NonNullable<Registro["resultado"]>> | null; wasm?: string | null; siguiente?: number | null } = {}): Registro => ({
  wasm: cambios.wasm === undefined ? WASM_TESTNET : cambios.wasm,
  siguiente: cambios.siguiente === undefined ? 10 : cambios.siguiente,
  sello:
    cambios.sello === null
      ? null
      : {
          id: "4",
          organizer: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY",
          listHash: vectors.list_hash,
          count: vectors.count,
          numWinners: 3,
          round: R,
          sealedAt: roundTime(R) - 60,
          meta: "Una polera",
          drawn: true,
          ...cambios.sello,
        },
  resultado:
    cambios.resultado === null
      ? null
      : {
          raffleId: "4",
          round: R,
          signature: FIRMA,
          randomness: SEMILLA,
          winners: [...GANADORES],
          drawnAt: roundTime(R) + 5,
          ...cambios.resultado,
        },
});

/** Las dependencias de mentira: la cadena devuelve `reg` (o falla) y el faro, la firma de los vectores. */
function deps(reg: Registro | Error = registro(), faro: string | Error = FIRMA): Dependencias & { leidas: string[] } {
  const leidas: string[] = [];
  return {
    leidas,
    verificarFirma: async (r, s) => verifyRound(r, s),
    traerFirma: async () => {
      if (faro instanceof Error) throw faro;
      return faro;
    },
    leerRegistro: async (c, id) => {
      leidas.push(`${c.red}:${c.contractId}:${id}`);
      if (reg instanceof Error) throw reg;
      return reg;
    },
  };
}

describe("los contratos oficiales", () => {
  it("son los de deployments.json, con su .wasm, y nada más", () => {
    const todos = contratosOficiales();
    expect(todos.length).toBeGreaterThan(0);
    for (const c of todos) {
      expect(c.contractId).toMatch(/^C[A-Z2-7]{55}$/);
      expect(c.wasmSha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(contratoOficial("testnet", TESTNET)?.wasmSha256).toBe(WASM_TESTNET);
    expect(contratoOficial("testnet", TESTNET)?.vigente).toBe(true);
  });

  it("no aceptan otra red, otra dirección ni la misma escrita distinto", () => {
    expect(contratoOficial("mainnet", TESTNET)).toBeNull();
    expect(contratoOficial("futurenet", TESTNET)).toBeNull();
    expect(contratoOficial("Testnet", TESTNET)).toBeNull();
    expect(contratoOficial("testnet", AJENO)).toBeNull();
    expect(contratoOficial("testnet", TESTNET.toLowerCase())).toBeNull();
    expect(contratoOficial("testnet", ` ${TESTNET}`)).toBeNull();
    expect(contratoOficial(undefined, TESTNET)).toBeNull();
  });

  it("el ancla de un comprobante: ninguna, rota, ajena u oficial", () => {
    expect(anclaDe({}).tipo).toBe("libre");
    expect(anclaDe({ net: "testnet", contract: TESTNET }).tipo).toBe("deforme");
    for (const id of ["07", "0", "-1", "4.0", "abc", "18446744073709551616", " 4"]) {
      expect(anclaDe({ net: "testnet", contract: TESTNET, id }).tipo, id).toBe("deforme");
    }
    expect(anclaDe({ net: "testnet", contract: TESTNET, id: "18446744073709551615" }).tipo).toBe("oficial");
    expect(anclaDe({ net: "testnet", contract: AJENO, id: "278" }).tipo).toBe("ajeno");
    expect(anclaDe({ net: "mainnet", contract: TESTNET, id: "278" }).tipo).toBe("ajeno");
  });
});

describe("revisar un comprobante (protocolo §7)", () => {
  it("uno de verdad da verde, y su ganador es el de los vectores", async () => {
    const r = await revisarComprobante(comprobante(), deps());
    expect(r.veredicto).toBe("verde");
    expect(r.motivos).toEqual([]);
    expect(r.ganadores).toEqual(GANADORES);
    expect(r.k).toBe(3);
    expect(premioDe(r, "Un auto 0 km", ["Sorteo de comunidad"])).toBe("Una polera");
  });

  it("sin la firma en el enlace, usa la del registro, que tiene que verificar", async () => {
    const { signature: _s, ...sinFirma } = comprobante();
    const d = deps(registro(), new Error("el faro no hace falta"));
    const r = await revisarComprobante(sinFirma as Proof, d);
    expect(r.veredicto).toBe("verde");
  });

  it("contrato ajeno: rojo, y ni siquiera se lee la cadena", async () => {
    const d = deps();
    const r = await revisarComprobante(comprobante({ contract: AJENO, id: "278" }), d);
    expect(r.veredicto).toBe("mal");
    expect(r.motivos[0]).toBe("contrato-ajeno");
    expect(d.leidas).toEqual([]);
  });

  it("red distinta: el contrato de testnet anunciado como de mainnet, o en una red que no existe", async () => {
    for (const net of ["mainnet", "futurenet", "TESTNET", ""]) {
      const d = deps();
      const r = await revisarComprobante(comprobante({ net }), d);
      expect(r.veredicto, net).toBe("mal");
      expect(d.leidas, net).toEqual([]);
    }
  });

  it(".wasm distinto: una dirección oficial que corriera otro código no vale", async () => {
    const r = await revisarComprobante(comprobante(), deps(registro({ wasm: "766877a896b518ea81012e693d938a2f331d52c2d236c04bcbac3810b0735ed0" })));
    expect(r.veredicto).toBe("mal");
    expect(r.motivos[0]).toBe("codigo-ajeno");
  });

  it("ronda distinta: el enlace dice otra ronda que la sellada", async () => {
    // La firma es la de R, que es la del sello: lo único que miente es el número del enlace.
    const r = await revisarComprobante(comprobante({ round: R + 1 }), deps());
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("ronda");
    // Y al revés: el sello es de otra ronda que la del enlace y su firma.
    const r2 = await revisarComprobante(comprobante(), deps(registro({ sello: { round: R + 7 }, resultado: { round: R + 7 } })));
    expect(r2.veredicto).toBe("mal");
    expect(r2.motivos).toEqual(expect.arrayContaining(["ronda", "firma"]));
  });

  it("ronda demasiado temprana: el número ya existía, o casi, cuando se selló", async () => {
    for (const antes of [MIN_LEAD_SECS - 1, 0, -60]) {
      const r = await revisarComprobante(comprobante(), deps(registro({ sello: { sealedAt: roundTime(R) - antes } })));
      expect(r.veredicto, String(antes)).toBe("mal");
      expect(r.motivos, String(antes)).toContain("ronda-temprana");
    }
    const justo = await revisarComprobante(comprobante(), deps(registro({ sello: { sealedAt: roundTime(R) - MIN_LEAD_SECS } })));
    expect(justo.veredicto).toBe("verde");
  });

  it("randomness distinto: el registro dice otra semilla que la de la firma", async () => {
    const r = await revisarComprobante(comprobante(), deps(registro({ resultado: { randomness: "00".repeat(32) } })));
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("semilla");
  });

  it("firma distinta en el registro", async () => {
    const r = await revisarComprobante(comprobante(), deps(registro({ resultado: { signature: OTRA_FIRMA } })));
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("firma-registro");
  });

  it("count distinto: sellado con menos gente que la lista, para que los últimos no puedan ganar", async () => {
    // Lo que haría el contrato con count 10: los ganadores salen de los diez primeros.
    const r = await revisarComprobante(comprobante(), deps(registro({ sello: { count: 10 } })));
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("cantidad");
  });

  it("ganadores distintos en el registro", async () => {
    const r = await revisarComprobante(comprobante(), deps(registro({ resultado: { winners: [0, 1, 2] } })));
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("ganadores");
  });

  it("una lista con un nombre cambiado no es la sellada", async () => {
    const names = [...vectors.list];
    names[3] = "Otra Persona";
    const r = await revisarComprobante(comprobante({ names }), deps());
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("lista-cambiada");
  });

  it("una lista que canonicalizada cambia no se acepta, aunque su huella sea la sellada", async () => {
    // "Ana, Juan Pérez" se sella como "Ana": Juan se vería en la lista sin haber estado.
    for (const extra of [[`${vectors.list[0]}, Juan Pérez`], [`${vectors.list[0]} `], ["X"]]) {
      const names = [...vectors.list, ...extra];
      const r = await revisarComprobante(comprobante({ names }), deps());
      expect(r.veredicto, extra[0]).toBe("mal");
      expect(r.motivos, extra[0]).toContain("lista-deforme");
    }
  });

  it("un ancla rota es roja, no amarilla", async () => {
    const { id: _i, ...sinId } = comprobante();
    for (const p of [sinId as Proof, comprobante({ id: "abc" }), comprobante({ id: "04" })]) {
      const r = await revisarComprobante(p, deps());
      expect(r.veredicto).toBe("mal");
      expect(r.motivos[0]).toBe("ancla-deforme");
    }
  });

  it("un número que el contrato nunca dio es rojo; uno archivado, amarillo", async () => {
    const nunca = await revisarComprobante(comprobante({ id: "4000" }), deps(registro({ sello: null, resultado: null })));
    expect(nunca.veredicto).toBe("mal");
    expect(nunca.motivos).toContain("numero-inexistente");
    const archivado = await revisarComprobante(comprobante(), deps(registro({ sello: null, resultado: null })));
    expect(archivado.veredicto).toBe("falta");
    expect(archivado.falta).toBe("sin-sello");
  });

  it("un contrato anterior solo vale hasta el último número que dio siendo el del sitio", async () => {
    const ANTERIOR = "CDVAI2RK6DCBP4VVMW5LP7VQ4QH7O2E5WHQQSRNVF367BDIORYDJ3LDJ";
    const oficial = contratoOficial("testnet", ANTERIOR);
    expect(oficial?.vigente).toBe(false);
    expect(oficial?.ultimoId).toBe(1);
    // Sigue abierto: cualquiera puede sellar hoy el #2, fuera de la vista de los otros sellos.
    const d = deps(registro({ wasm: oficial?.wasmSha256 ?? "" }));
    const despues = await revisarComprobante(comprobante({ contract: ANTERIOR, id: "2" }), d);
    expect(despues.veredicto).toBe("mal");
    expect(despues.motivos[0]).toBe("contrato-retirado");
    expect(d.leidas).toEqual([]);
    const antes = await revisarComprobante(comprobante({ contract: ANTERIOR, id: "1" }), d);
    expect(d.leidas).toEqual([`testnet:${ANTERIOR}:1`]);
    expect(antes.motivos).not.toContain("contrato-retirado");
  });

  it("todo contrato anterior de la lista tiene su último número", () => {
    for (const c of contratosOficiales()) {
      if (!c.vigente) expect(Number.isSafeInteger(c.ultimoId), c.contractId).toBe(true);
      else expect(c.ultimoId, c.contractId).toBeUndefined();
    }
  });

  it("un resultado sin su sello (el sello se archivó antes) es amarillo, no rojo", async () => {
    const r = await revisarComprobante(comprobante(), deps(registro({ sello: null })));
    expect(r.veredicto).toBe("falta");
    expect(r.motivos).toEqual([]);
  });

  it("un número apenas más allá del contador puede ser un sello que el RPC todavía no ve: amarillo", async () => {
    const cerca = await revisarComprobante(comprobante({ id: "15" }), deps(registro({ sello: null, resultado: null, siguiente: 10 })));
    expect(cerca.veredicto).toBe("falta");
    const lejos = await revisarComprobante(comprobante({ id: "110" }), deps(registro({ sello: null, resultado: null, siguiente: 10 })));
    expect(lejos.veredicto).toBe("mal");
    expect(lejos.motivos).toContain("numero-inexistente");
  });

  it("sin la instancia del contrato (testnet borrada) es amarillo, sin testigo", async () => {
    const r = await revisarComprobante(comprobante(), deps(registro({ wasm: null, siguiente: null, sello: null, resultado: null })));
    expect(r.veredicto).toBe("falta");
    expect(r.falta).toBe("sin-contrato");
  });

  it("sin conexión con la cadena no afirma nada", async () => {
    const r = await revisarComprobante(comprobante(), deps(new Error("sin red")));
    expect(r.veredicto).toBe("sin-red");
    expect(r.falta).toBe("sin-cadena");
  });

  it("sellado y todavía sin sortear: pendiente, con el ganador que va a salir", async () => {
    const r = await revisarComprobante(comprobante(), deps(registro({ sello: { drawn: false }, resultado: null })));
    expect(r.veredicto).toBe("pendiente");
    expect(r.ganadores).toEqual(GANADORES);
  });

  it("un registro que no cierra consigo mismo es rojo", async () => {
    const sinSortear = await revisarComprobante(comprobante(), deps(registro({ sello: { drawn: false } })));
    expect(sinSortear.motivos).toContain("registro-incoherente");
    const otroNumero = await revisarComprobante(comprobante(), deps(registro({ resultado: { raffleId: "5" } })));
    expect(otroNumero.motivos).toContain("registro-incoherente");
    const otroSello = await revisarComprobante(comprobante(), deps(registro({ sello: { id: "5" } })));
    expect(otroSello.motivos).toContain("registro-incoherente");
    const sinResultado = await revisarComprobante(comprobante(), deps(registro({ resultado: null })));
    expect(sinResultado.veredicto).toBe("falta");
  });

  it("una firma que no es la de la ronda es roja", async () => {
    const r = await revisarComprobante(comprobante({ signature: OTRA_FIRMA }), deps());
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("firma");
    const deforme = await revisarComprobante(comprobante({ signature: "zz" }), deps());
    expect(deforme.motivos).toContain("firma");
  });

  it("sin anclar es amarillo y rehace k ganadores; sin firma ni faro, no afirma nada", async () => {
    const libre: Proof = { v: PROOF_VERSION, names: [...vectors.list], round: R, signature: FIRMA };
    const r = await revisarComprobante(libre, deps(), { k: 3 });
    expect(r.veredicto).toBe("libre");
    expect(r.ganadores).toEqual(GANADORES);
    const { signature: _s, ...sinFirma } = libre;
    const sinFaro = await revisarComprobante(sinFirma as Proof, deps(registro(), new Error("sin faro")));
    expect(sinFaro.veredicto).toBe("sin-red");
    expect(sinFaro.falta).toBe("sin-ronda");
  });

  it("nunca lanza, ni con un comprobante de cualquier forma", async () => {
    const raros = [
      { v: 2, names: [1, 2, 3], round: R },
      { v: 2, names: "Ana\nBeto", round: R },
      { v: 2, names: ["Ana"], round: R, signature: FIRMA },
      { v: 2, names: [...vectors.list], round: 1e300, signature: FIRMA },
      { v: 2, names: [...vectors.list], round: -5, net: "testnet", contract: TESTNET, id: "4" },
    ] as unknown as Proof[];
    for (const p of raros) {
      const r = await revisarComprobante(p, deps());
      expect(r.veredicto).toBe("mal");
    }
  });

  it("el premio sale del sello; el texto por defecto no es premio", async () => {
    const r = await revisarComprobante(comprobante(), deps(registro({ sello: { meta: "Sorteo de comunidad" } })));
    expect(premioDe(r, "Un auto 0 km", ["Sorteo de comunidad", "Community draw"])).toBe("");
    const libre = await revisarComprobante({ v: 2, names: [...vectors.list], round: R, signature: FIRMA }, deps());
    expect(premioDe(libre, "Una polera", [])).toBe("Una polera");
  });

  it("la lectura de la cadena va al contrato y al número del enlace, nunca a otro", async () => {
    const leer = vi.fn(async (_c: ContratoOficial, _id: string) => registro());
    await revisarComprobante(comprobante(), { ...deps(), leerRegistro: leer });
    expect(leer).toHaveBeenCalledTimes(1);
    expect(leer.mock.calls[0]?.[0]).toMatchObject({ red: "testnet", contractId: TESTNET, wasmSha256: WASM_TESTNET });
    expect(leer.mock.calls[0]?.[1]).toBe("4");
  });
});

describe("un sorteo con el máximo de ganadores", () => {
  /** Cien personas y cien ganadores (el modo orden: cada quien con su turno), con la ronda y la firma reales de los vectores. */
  const personas = (n: number): string[] => canonicalList(Array.from({ length: n }, (_, i) => `Participante ${i + 1}`).join("\n"));
  const sorteo = (n: number, k: number) => {
    const names = personas(n);
    const huella = bytesToHex(listHash(names));
    const ganadores = select(hexToBytes(SEMILLA), hexToBytes(huella), n, k);
    return { names, huella, ganadores };
  };

  it("el tope de la verificación es el del protocolo, no el de un contrato viejo", () => {
    expect(MAX_WINNERS).toBe(300);
  });

  it("cien ganadores de cien dan verde, y los rehace en el mismo orden que el registro", async () => {
    const { names, huella, ganadores } = sorteo(100, 100);
    const reg = registro({ sello: { listHash: huella, count: 100, numWinners: 100 }, resultado: { winners: ganadores } });
    const r = await revisarComprobante(comprobante({ names }), deps(reg));
    expect(r.motivos).toEqual([]);
    expect(r.veredicto).toBe("verde");
    expect(r.k).toBe(100);
    expect(r.ganadores).toEqual(ganadores);
    expect([...ganadores].sort((a, b) => a - b)).toEqual(names.map((_, i) => i));
  });

  it("cien ganadores de mil dan verde", async () => {
    const { names, huella, ganadores } = sorteo(1000, 100);
    const reg = registro({ sello: { listHash: huella, count: 1000, numWinners: 100 }, resultado: { winners: ganadores } });
    const r = await revisarComprobante(comprobante({ names }), deps(reg));
    expect(r.motivos).toEqual([]);
    expect(r.veredicto).toBe("verde");
    expect(new Set(r.ganadores).size).toBe(100);
  });

  it("trescientos ganadores de trescientos dan verde, y los rehace en el mismo orden que el registro", async () => {
    const { names, huella, ganadores } = sorteo(300, 300);
    const reg = registro({ sello: { listHash: huella, count: 300, numWinners: 300 }, resultado: { winners: ganadores } });
    const r = await revisarComprobante(comprobante({ names }), deps(reg));
    expect(r.motivos).toEqual([]);
    expect(r.veredicto).toBe("verde");
    expect(r.k).toBe(300);
    expect(r.ganadores).toEqual(ganadores);
    expect([...ganadores].sort((a, b) => a - b)).toEqual(names.map((_, i) => i));
  });

  it("trescientos uno no existe: un registro que lo dice es incoherente, aunque haya gente de sobra", async () => {
    const { names, huella } = sorteo(1000, MAX_WINNERS);
    const reg = registro({ sello: { listHash: huella, count: 1000, numWinners: MAX_WINNERS + 1 } });
    const r = await revisarComprobante(comprobante({ names }), deps(reg));
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("registro-incoherente");
    expect(r.motivos).toContain("ganadores");
  });

  it("cien ganadores con una lista de cien cambiada en uno solo no es la sellada", async () => {
    const { names, huella, ganadores } = sorteo(100, 100);
    const cambiada = [...names];
    cambiada[57] = "Otra Persona";
    const reg = registro({ sello: { listHash: huella, count: 100, numWinners: 100 }, resultado: { winners: ganadores } });
    const r = await revisarComprobante(comprobante({ names: cambiada }), deps(reg));
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("lista-cambiada");
  });
});

describe("una campaña: el sello de premios, aceptado por historial", () => {
  const CC = "CCJGBEFCZZ423RQLFSEAZNQMESBYRJCD2RLHS46RC2ILHRLI3O3ZPBSY";
  const TX = "3f1055d5ec8b8f27bb97ca1db0cb388d3f7f8c9f594370a2f5c58150ae44134e";
  const cierre = roundTime(R) - 100;

  /** Lo que devuelve el historial cuando la transacción del sello es la de un contrato de premios. */
  const campaña = (sorteoId = "4"): LecturaDelHistorial => ({
    ok: true,
    sello: {
      hash: TX,
      hashInterior: TX,
      // El contrato del sorteo oficial, que es donde la promoción selló.
      contractId: TESTNET,
      organizer: CC,
      listHash: vectors.list_hash,
      count: vectors.count,
      numWinners: 3,
      round: R,
      meta: "Una polera",
      closedAt: cierre,
      ledger: 5_000,
      premio: {
        contrato: CC,
        promocionId: "8",
        sorteoId,
        deposito: "30000000",
        token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
        inKind: false,
        rulesHash: "b0a55c1af779ec10c0b37f127a5a63cc139d2de4bd7f0b7d35241c0a757b49af",
        listHash: vectors.list_hash,
        premios: [...GANADORES].map((index, position) => ({
          position,
          index,
          amount: "10000000",
          state: "Paid" as const,
          winner: "GCCIWHCU5XZ4VAK2GAFJBBTJJXIWPWBPK56JOGEPS6N6LP7AYLILD7F3",
        })),
      },
    },
  });

  /** Las dependencias con el estado ya vencido y el historial de una campaña. */
  const depsDeCampaña = (lectura: LecturaDelHistorial = campaña()) => {
    const d = deps(registro({ sello: null, resultado: null }));
    d.leerHistorial = async () => lectura;
    return d;
  };

  it("un sello de premios da verde por historial y el comprobante lleva la promoción", async () => {
    const r = await revisarComprobante(comprobante({ stx: TX }), depsDeCampaña());
    expect(r.veredicto).toBe("verde");
    expect(r.fuente).toBe("historial");
    expect(r.motivos).toEqual([]);
    // La promoción queda en la revisión: el depósito, las bases y el pago de cada premio.
    expect(r.premio).toMatchObject({ promocionId: "8", sorteoId: "4", deposito: "30000000", inKind: false });
    expect(r.premio?.premios).toHaveLength(3);
    expect(r.premio?.premios.every((p) => p.state === "Paid")).toBe(true);
  });

  it("el número del sorteo que guardó la promoción sí se comprueba: otro número no es este sorteo", async () => {
    const r = await revisarComprobante(comprobante({ stx: TX }), depsDeCampaña(campaña("586")));
    expect(r.veredicto).toBe("mal");
    expect(r.motivos).toContain("historial-distinto");
  });

  it("un sello directo del contrato del sorteo no trae promoción y se comprueba como siempre", async () => {
    const base = campaña();
    if (!base.ok) throw new Error("la lectura de la prueba tiene que ser un sello");
    const { premio: _promocion, ...sello } = base.sello;
    const r = await revisarComprobante(comprobante({ stx: TX }), depsDeCampaña({ ok: true, sello }));
    expect(r.veredicto).toBe("verde");
    expect(r.premio).toBeNull();
  });
});

describe("una campaña de punta a punta: solo el historial, con la tabla de premios inyectada", () => {
  const RAFFLE = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
  const CC = "CCJGBEFCZZ423RQLFSEAZNQMESBYRJCD2RLHS46RC2ILHRLI3O3ZPBSY";
  const HASH = "3f1055d5ec8b8f27bb97ca1db0cb388d3f7f8c9f594370a2f5c58150ae44134e";
  const TABLA = { testnet: [{ contractId: CC, wasmSha256: "e8e818b2b590b7c7a09ca7e65f389307b742b22ba512f79b6242335326c1e925" }] };
  const NOMBRE_DE_LA_CLAVE = "ke" + "y";

  /** Un `fetch` que contesta la transacción (Horizon) y el estado de la promoción (RPC), con los fixtures de verdad. */
  const dosFuentes = () => {
    const f = (async (u: unknown, i?: RequestInit) => {
      const url = String(u);
      if (url.includes("/transactions/")) {
        return new Response(JSON.stringify(realSelloDePremios), { status: 200 });
      }
      const pedidas = (JSON.parse(String(i?.body ?? "{}")) as { params?: { keys?: string[] } }).params?.keys ?? [];
      const entries = redPremios.result.entries.filter((entrada) => pedidas.includes((entrada as unknown as Record<string, string>)[NOMBRE_DE_LA_CLAVE] ?? ""));
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { latestLedger: redPremios.result.latestLedger, entries } }), { status: 200 });
    }) as unknown as typeof fetch;
    return f;
  };

  it("el comprobante de la campaña da verde por historial, con los diez premios pagados al ganador recomputado", async () => {
    const { TransactionBuilder, scValToNative } = await import("@stellar/stellar-sdk");
    const tx = TransactionBuilder.fromXDR(realSelloDePremios.envelope_xdr, "Test SDF Network ; September 2015");
    const interior = "innerTransaction" in tx ? tx.innerTransaction : tx;
    const args = (interior.operations[0] as unknown as { func: { invokeContract: { args: unknown[] } } }).func.invokeContract.args;
    const entradas = scValToNative(args[1] as never) as string[];
    const fetchDeDos = dosFuentes();
    const r = await revisarComprobante(
      // La lista sellada de una campaña son las cuentas, y el número del sorteo lo atestigua la promoción.
      { v: PROOF_VERSION, names: entradas, round: 33_688_503, signature: firmaDeLaRonda.signature, net: "testnet", contract: RAFFLE, id: "586", stx: HASH },
      {
        verificarFirma: async (ronda, firma) => verifyRound(ronda, firma),
        traerFirma: async () => firmaDeLaRonda.signature,
        // El estado del sorteo ya no está: lo único que queda es el historial.
        leerRegistro: async () => {
          throw new Error("sin estado");
        },
        leerHistorial: (red, hash) => leerHistorial(red, hash, { fetch: fetchDeDos, leerPromocion: (contrato, id) => leerPromocion(contrato, id, { fetch: fetchDeDos }), premios: TABLA, esperaMs: 0 }),
      },
    );
    expect(r.motivos).toEqual([]);
    expect(r.veredicto).toBe("verde");
    expect(r.fuente).toBe("historial");
    expect(r.huella).toBe("91136c024fcaa190b35c2ff626097eb3017d35ce6c62687455a4fa600c8652af");
    expect(r.premio).toMatchObject({ contrato: CC, promocionId: "8", sorteoId: "586", deposito: "1000000000" });
    // El índice de cada premio en el contrato es el que da la selección con la firma de verdad de la ronda.
    expect(r.ganadores).toEqual(r.premio?.premios.map((p) => p.index));
    expect(r.premio?.premios.map((p) => r.nombres[r.ganadores[p.position] ?? -1])).toEqual(r.premio?.premios.map((p) => p.winner));
  });
});
