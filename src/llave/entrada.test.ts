import { Address, StrKey, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { roundTime } from "../protocol/quicknet-hora";
import { targetRound } from "../protocol/quicknet";
import {
  MARGEN_CON_LLAVE_S,
  MARGEN_LENTO_S,
  MAX_META,
  MINIMO_PARA_MANDAR_S,
  argumentosDelSello,
  armarSello,
  lecturaVigente,
  margenDelSello,
  metaBienFormada,
  nonceAlAzar,
  quedaParaMandar,
  recortarMeta,
  rondaDelSello,
  tiempoDelDesbloqueoMs,
  vencimientoDeLaFirma,
  type DatosDelSello,
} from "./entrada";
import { resumenDeEntrada } from "./firma";
import { REDES_DE_LLAVE } from "./redes";

/** La entrada del sello armada sin red, y los tiempos del sello con la llave. */

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
const CUENTA = StrKey.encodeContract(hash(Buffer.from(texto("entrada-cuenta"))));
const HUELLA = Uint8Array.from(hash(Buffer.from(texto("entrada-lista"))));
const datos = (o: Partial<DatosDelSello> = {}): DatosDelSello => ({ cuenta: CUENTA, huella: HUELLA, cantidad: 120, ganadores: 3, ronda: 5_000_000, meta: "Premio", ...o });

describe("los argumentos de seal", () => {
  it("son los mismos, en el mismo orden y tipo, que arma la prueba de la llave con el SDK del sitio (nativeToScVal)", () => {
    const propios = argumentosDelSello(datos({ meta: "" }));
    // Lo mismo que `operacionDeSello` de `src/prueba-llave/transacciones.ts`, escrito de nuevo: nada fuera de esa carpeta la importa.
    const deLaPrueba = [
      new Address(CUENTA).toScVal(),
      xdr.ScVal.scvBytes(HUELLA),
      nativeToScVal(120, { type: "u32" }),
      nativeToScVal(3, { type: "u32" }),
      nativeToScVal(5_000_000n, { type: "u64" }),
      nativeToScVal("", { type: "string" }),
    ];
    expect(propios.map((a) => a.toXDR("base64"))).toEqual(deLaPrueba.map((a) => a.toXDR("base64")));
  });

  it("rechaza lo que no se puede sellar", () => {
    expect(() => argumentosDelSello(datos({ cuenta: StrKey.encodeEd25519PublicKey(new Uint8Array(32)) }))).toThrow(/sello-cuenta/);
    expect(() => argumentosDelSello(datos({ huella: new Uint8Array(31) }))).toThrow(/sello-huella/);
    expect(() => argumentosDelSello(datos({ cantidad: 0 }))).toThrow(/sello-cantidad/);
    expect(() => argumentosDelSello(datos({ ganadores: 121 }))).toThrow(/sello-ganadores/);
    expect(() => argumentosDelSello(datos({ ganadores: 0 }))).toThrow(/sello-ganadores/);
    expect(() => argumentosDelSello(datos({ ronda: 0 }))).toThrow(/sello-ronda/);
    expect(() => argumentosDelSello(datos({ meta: "x".repeat(161) }))).toThrow(/sello-meta/);
  });

  it("la meta se mide en bytes de UTF-8, como el contrato: 80 eñes entran, 81 no aunque sean 81 letras", () => {
    expect(() => argumentosDelSello(datos({ meta: "ñ".repeat(80) }))).not.toThrow();
    expect(() => argumentosDelSello(datos({ meta: "ñ".repeat(81) }))).toThrow(/sello-meta/);
    expect(() => argumentosDelSello(datos({ meta: "😀".repeat(41) }))).toThrow(/sello-meta/);
    expect(() => argumentosDelSello(datos({ meta: "😀".repeat(40) }))).not.toThrow();
    // Un sustituto suelto saldría en la cadena como otro carácter: no se firma.
    expect(() => argumentosDelSello(datos({ meta: "Premio \uD83D" }))).toThrow(/sello-meta/);
    expect(() => argumentosDelSello(datos({ meta: "\uDE00 Premio" }))).toThrow(/sello-meta/);
  });
});

describe("el recorte de la meta", () => {
  const largo = (s: string): number => texto(s).length;

  it("corta por bytes antes del carácter que no entra entero, nunca a la mitad", () => {
    expect(recortarMeta(`${"a".repeat(159)}ñ`)).toBe("a".repeat(159));
    expect(recortarMeta(`${"a".repeat(158)}ñ`)).toBe(`${"a".repeat(158)}ñ`);
    expect(recortarMeta(`${"a".repeat(157)}€x`)).toBe(`${"a".repeat(157)}€`);
    expect(recortarMeta(`${"a".repeat(157)}😀`)).toBe("a".repeat(157));
    expect(recortarMeta("Premio corto")).toBe("Premio corto");
    for (const s of [`${"á".repeat(100)}`, `${"😀".repeat(50)}`, `${"b".repeat(159)}😀`, `x${"€".repeat(60)}`]) {
      const r = recortarMeta(s);
      expect(largo(r), s.slice(0, 8)).toBeLessThanOrEqual(MAX_META);
      expect(metaBienFormada(r)).toBe(true);
      expect(s.startsWith(r)).toBe(true);
    }
  });

  it("un emoji compuesto o una letra con su tilde aparte no se parten", () => {
    const familia = "👨‍👩‍👧";
    expect(largo(familia)).toBe(18);
    expect(recortarMeta(`${"a".repeat(150)}${familia}`)).toBe("a".repeat(150));
    // La eñe escrita como ene más la tilde aparte (tres bytes): entra entera o no entra.
    const conTilde = "n\u0303";
    expect(recortarMeta(`${"a".repeat(157)}${conTilde}`)).toBe(`${"a".repeat(157)}${conTilde}`);
    expect(recortarMeta(`${"a".repeat(158)}${conTilde}`)).toBe("a".repeat(158));
  });

  it("un sustituto suelto pasa a U+FFFD, lo que guardaría la cadena", () => {
    expect(recortarMeta("Premio \uD83D")).toBe("Premio \uFFFD");
    expect(metaBienFormada(recortarMeta("\uDE00\uD83D"))).toBe(true);
  });

  it("el sello armado lleva la meta recortada y su largo en bytes entra en el contrato", () => {
    const larga = `Premio: ${"ñ".repeat(100)}`;
    const { func } = armarSello(REDES_DE_LLAVE.testnet, datos({ meta: larga }), 1n);
    if (func.type !== "hostFunctionTypeInvokeContract") throw new Error("func");
    const meta = func.invokeContract.args[5];
    const recortada = recortarMeta(larga);
    expect(meta?.toXDR("base64")).toBe(xdr.ScVal.scvString(recortada).toXDR("base64"));
    expect(largo(recortada)).toBeLessThanOrEqual(MAX_META);
    expect(largo(recortada)).toBeGreaterThan(MAX_META - 2);
  });
});

describe("la entrada armada", () => {
  for (const red of ["testnet", "mainnet"] as const) {
    it(`${red}: credenciales V2 de la C, el nonce, firma vacía y la raíz seal del contrato oficial sin subllamadas`, () => {
      const fila = REDES_DE_LLAVE[red];
      const { func, entrada, nonce } = armarSello(fila, datos(), -77n);
      expect(nonce).toBe(-77n);
      const c = entrada.credentials;
      expect(c.type).toBe("sorobanCredentialsAddressV2");
      if (c.type !== "sorobanCredentialsAddressV2") throw new Error("tipo");
      expect(Address.fromScAddress(c.addressV2.address).toString()).toBe(CUENTA);
      expect(BigInt(c.addressV2.nonce)).toBe(-77n);
      expect(c.addressV2.signature.type).toBe("scvVoid");
      const raiz = entrada.rootInvocation;
      expect(raiz.subInvocations).toHaveLength(0);
      if (raiz.function.type !== "sorobanAuthorizedFunctionTypeContractFn") throw new Error("raíz");
      expect(Address.fromScAddress(raiz.function.contractFn.contractAddress).toString()).toBe(fila.contrato);
      expect(String(raiz.function.contractFn.functionName)).toBe("seal");
      // La función que va en la transacción es byte a byte la llamada de la raíz: lo que exige el portero.
      if (func.type !== "hostFunctionTypeInvokeContract") throw new Error("func");
      expect(func.invokeContract.toXDR("base64")).toBe(raiz.function.contractFn.toXDR("base64"));
    });
  }

  it("el nonce se arma con 8 bytes al azar y cubre todo el rango del entero con signo", () => {
    const fijo = (bytes: number[]) => ({ getRandomValues: <T extends ArrayBufferView | null>(a: T): T => (a instanceof Uint8Array ? (a.set(bytes), a) : a) });
    expect(nonceAlAzar(fijo([0, 0, 0, 0, 0, 0, 0, 1]))).toBe(1n);
    expect(nonceAlAzar(fijo([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]))).toBe(-1n);
    expect(nonceAlAzar(fijo([0x80, 0, 0, 0, 0, 0, 0, 0]))).toBe(-(2n ** 63n));
    expect(nonceAlAzar(fijo([0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]))).toBe(2n ** 63n - 1n);
    const vistos = new Set(Array.from({ length: 50 }, () => nonceAlAzar()));
    expect(vistos.size).toBe(50);
    expect(() => armarSello(REDES_DE_LLAVE.testnet, datos(), 2n ** 63n)).toThrow(/sello-nonce/);
  });

  it("otro nonce, otra ronda u otra red: otro resumen para firmar", () => {
    const p = REDES_DE_LLAVE.testnet.passphrase;
    const base = resumenDeEntrada(armarSello(REDES_DE_LLAVE.testnet, datos(), 1n).entrada, 100, p).resumen;
    expect(resumenDeEntrada(armarSello(REDES_DE_LLAVE.testnet, datos(), 2n).entrada, 100, p).resumen).not.toEqual(base);
    expect(resumenDeEntrada(armarSello(REDES_DE_LLAVE.testnet, datos({ ronda: 5_000_001 }), 1n).entrada, 100, p).resumen).not.toEqual(base);
    expect(resumenDeEntrada(armarSello(REDES_DE_LLAVE.mainnet, datos(), 1n).entrada, 100, REDES_DE_LLAVE.mainnet.passphrase).resumen).not.toEqual(base);
  });
});

describe("los tiempos del sello con la llave", () => {
  it("margen de 90 s, 45 más si el último desbloqueo fue lento, y la espera del desbloqueo es el margen menos 60", () => {
    expect(margenDelSello(false)).toBe(MARGEN_CON_LLAVE_S);
    expect(margenDelSello(true)).toBe(MARGEN_CON_LLAVE_S + MARGEN_LENTO_S);
    expect(tiempoDelDesbloqueoMs(90)).toBe(30_000);
    expect(tiempoDelDesbloqueoMs(135)).toBe(75_000);
  });

  it("la ronda nace al menos el margen después de ahora, como targetRound", () => {
    const ahora = 1_800_000_000_123;
    const r = rondaDelSello(ahora, 90);
    expect(r).toBe(targetRound(Math.floor(ahora / 1000), 90));
    expect(roundTime(r)).toBeGreaterThanOrEqual(Math.floor(ahora / 1000) + 90);
  });

  it("después del desbloqueo, con menos de 55 s a la ronda no se manda", () => {
    const r = 9_000_000;
    const nace = roundTime(r) * 1000;
    expect(quedaParaMandar(r, nace - MINIMO_PARA_MANDAR_S * 1000)).toBe(true);
    expect(quedaParaMandar(r, nace - MINIMO_PARA_MANDAR_S * 1000 + 1)).toBe(false);
  });

  it("el vencimiento: el último ledger más los pasados a uno cada 6 s, más 60; la lectura vale 60 s", () => {
    const l = { ledger: 1000, leidoEn: 50_000 };
    expect(vencimientoDeLaFirma(l, 50_000)).toBe(1060);
    expect(vencimientoDeLaFirma(l, 55_999)).toBe(1060);
    expect(vencimientoDeLaFirma(l, 56_000)).toBe(1061);
    expect(vencimientoDeLaFirma(l, 110_000)).toBe(1070);
    expect(lecturaVigente(l, 110_000)).toBe(true);
    expect(lecturaVigente(l, 110_001)).toBe(false);
    expect(lecturaVigente(l, 49_000)).toBe(false);
  });
});

it("la entrada armada se lee igual desde el XDR", () => {
  const { entrada } = armarSello(REDES_DE_LLAVE.testnet, datos(), 5n);
  expect(xdr.SorobanAuthorizationEntry.fromXDR(entrada.toXDR("base64"), "base64").toXDR("base64")).toBe(entrada.toXDR("base64"));
});
