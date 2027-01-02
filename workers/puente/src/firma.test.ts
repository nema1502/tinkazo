import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import * as modulo from "./firma";
import { FirmanteDeOrigen, type Intencion, TOPE_DEL_PERMISO } from "./firma";
import { type LoPedido, TECHO_DE_COMISION, leerSobre, revisarSobre } from "./lector";
import { COBROS, LLAVE_DE_PRUEBA } from "./mundo-falso";
import { aHex, deHex, juntar } from "./octetos";
import { LLEGADAS, ORIGENES } from "./redes";
import { type Comision, avisoPara, datosDelPase, datosDelPermiso, numeroDe, sobreConFirma, sobreSinFirma } from "./sobre";

const ARC = ORIGENES["arc-de-prueba"];
const OTRA = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3)).publicKey();
const TOPE = 400_000_000_000n;
const f = new FirmanteDeOrigen(LLAVE_DE_PRUEBA, "arc-de-prueba", COBROS, TOPE);
const C: Comision = { nonce: 4, propina: 1_000_000_000n, tope: 30_000_000_000n, gas: 100_000n };
const pedido = (x: Partial<LoPedido> = {}): LoPedido => ({ red: ARC, llegada: LLEGADAS.testnet, cuenta: f.cuenta, destino: COBROS, que: "pase", monto: 5_000_000n, nonce: 4, topeDeComision: TOPE, ...x });

/** Firma cualquier cosa con la llave de prueba, como no puede hacerlo el servicio. */
function firmarAfuera(a: string, datos: Uint8Array, c: Comision = C, cadena = ARC.cadena, llave = LLAVE_DE_PRUEBA): { numero: string; cruda: string } {
  const s = secp256k1.Signature.fromBytes(secp256k1.sign(keccak_256(sobreSinFirma(cadena, c, a, datos)), deHex(llave), { prehash: false, format: "recovered" }), "recovered");
  const b = sobreConFirma(cadena, c, a, datos, { paridad: s.recovery as number, r: s.r, s: s.s });
  return { numero: numeroDe(b), cruda: aHex(b) };
}
/** Lo mismo, con valor en moneda o con accesos: `sobre.ts` no sabe armar ninguna de las dos, así que se escribe acá a mano. */
function firmarRaro(valor: bigint, accesos: Uint8Array): { numero: string; cruda: string } {
  const entero = (n: bigint) => (n === 0n ? new Uint8Array(0) : deHex(n.toString(16).padStart(n.toString(16).length + (n.toString(16).length % 2), "0")));
  const cabeza = (largo: number, base: number) => (largo < 56 ? Uint8Array.of(base + largo) : juntar(Uint8Array.of(base + 55 + entero(BigInt(largo)).length), entero(BigInt(largo))));
  const campo = (b: Uint8Array) => (b.length === 1 && (b[0] as number) < 0x80 ? b : juntar(cabeza(b.length, 0x80), b));
  const lista = (b: Uint8Array) => juntar(cabeza(b.length, 0xc0), b);
  const pase = datosDelPase(ARC, LLEGADAS.testnet, COBROS, 5_000_000n);
  const campos = juntar(...[BigInt(ARC.cadena), BigInt(C.nonce), C.propina, C.tope, C.gas].map((n) => campo(entero(n))), campo(deHex(ARC.mensajero)), campo(entero(valor)), campo(pase), lista(accesos));
  const s = secp256k1.Signature.fromBytes(secp256k1.sign(keccak_256(juntar(Uint8Array.of(2), lista(campos))), deHex(LLAVE_DE_PRUEBA), { prehash: false, format: "recovered" }), "recovered");
  const b = juntar(Uint8Array.of(2), lista(juntar(campos, ...[BigInt(s.recovery as number), s.r, s.s].map((n) => campo(entero(n))))));
  return { numero: numeroDe(b), cruda: aHex(b) };
}
const mal = (x: { numero: string; cruda: string }, p = pedido()) => revisarSobre(x.cruda, x.numero, p);

describe("la firma de la cuenta de paso", () => {
  it("firma el permiso y el pase, y lo firmado dice exactamente eso", () => {
    const permiso = f.firmar({ que: "permiso", monto: TOPE_DEL_PERMISO }, C);
    const pase = f.firmar({ que: "pase", monto: 5_000_000n }, C);
    expect(mal(permiso, pedido({ que: "permiso", monto: TOPE_DEL_PERMISO }))).toBeNull();
    expect(mal(pase)).toBeNull();
    expect(leerSobre(pase.cruda)).toMatchObject({ firmante: f.cuenta, a: ARC.mensajero, valor: 0n, nonce: 4n });
    expect(leerSobre(permiso.cruda).a).toBe(ARC.dolar);
  });

  it("la misma intención da siempre la misma transacción", () => {
    expect(f.firmar({ que: "pase", monto: 5_000_000n }, C)).toEqual(f.firmar({ que: "pase", monto: 5_000_000n }, C));
  });

  it("no firma otra cosa ni otro monto", () => {
    for (const i of [{ que: "transferir", monto: 1n }, { que: "pase", monto: 0n }, { que: "pase", monto: -1n }, { que: "pase", monto: TOPE_DEL_PERMISO + 1n }, { que: "permiso", monto: TOPE_DEL_PERMISO + 1n }, { que: "pase", monto: 5 }])
      expect(() => f.firmar(i as unknown as Intencion, C), JSON.stringify(i, (_, v: unknown) => String(v))).toThrow(/^no-se-firma:(monto|intencion)$/);
  });

  it("no firma una comisión por encima del tope, sin gas o con un nonce raro", () => {
    for (const c of [{ tope: TOPE + 1n }, { gas: 0n }, { gas: 400_001n }, { propina: C.tope + 1n }, { nonce: -1 }, { nonce: 1.5 }]) expect(() => f.firmar({ que: "pase", monto: 1n }, { ...C, ...c })).toThrow("no-se-firma:comision");
    expect(() => f.firmar({ que: "permiso", monto: 1n }, { ...C, gas: 120_001n })).toThrow("no-se-firma:comision");
  });

  it("no nace con una llave, una red o un destino que no van", () => {
    const nacer = (llave: string, red: string, destino: string) => () => new FirmanteDeOrigen(llave, red as "polygon", destino, TOPE);
    expect(nacer("00".repeat(32), "arc-de-prueba", COBROS)).toThrow("no-se-firma:llave");
    expect(nacer("07", "arc-de-prueba", COBROS)).toThrow("no-se-firma:llave");
    expect(nacer("ff".repeat(32), "arc-de-prueba", COBROS)).toThrow("no-se-firma:llave");
    expect(nacer(LLAVE_DE_PRUEBA, "ethereum", COBROS)).toThrow("no-se-firma:red");
    expect(nacer(LLAVE_DE_PRUEBA, "arc-de-prueba", LLEGADAS.testnet.reenviador)).toThrow("no-se-firma:destino");
    expect(nacer(LLAVE_DE_PRUEBA, "arc-de-prueba", "")).toThrow("no-se-firma:destino");
  });

  it("en la red principal firma solo hacia la cuenta que está escrita en el código", () => {
    expect(() => new FirmanteDeOrigen(LLAVE_DE_PRUEBA, "polygon", COBROS, TOPE)).toThrow("no-se-firma:destino");
    const p = new FirmanteDeOrigen(LLAVE_DE_PRUEBA, "polygon", LLEGADAS.mainnet.destinoFijo as string, TOPE);
    const x = p.firmar({ que: "pase", monto: 50_000_000n }, C);
    expect(revisarSobre(x.cruda, x.numero, pedido({ red: ORIGENES.polygon, llegada: LLEGADAS.mainnet, destino: p.destino, monto: 50_000_000n }))).toBeNull();
    expect(leerSobre(x.cruda).cadena).toBe(137n);
  });

  it("el módulo no deja salir una firma suelta ni la llave", () => {
    expect(Object.keys(modulo).sort()).toEqual(["FirmanteDeOrigen", "NoSeFirma", "TOPE_DEL_PERMISO"]);
    expect(Object.getOwnPropertyNames(FirmanteDeOrigen.prototype).sort()).toEqual(["constructor", "firmar", "llamada", "revisar"]);
    expect(JSON.stringify(f, (_, v: unknown) => (typeof v === "bigint" ? String(v) : v))).not.toContain(LLAVE_DE_PRUEBA);
    expect(String(Object.values(f))).not.toContain(LLAVE_DE_PRUEBA);
  });
});

describe("el lector frena cada dato que no es el pedido", () => {
  const T = LLEGADAS.testnet;
  const pase = (red = ARC, llegada = T, destino = COBROS, monto = 5_000_000n) => datosDelPase(red, llegada, destino, monto);
  const con = (i: number, palabra: string) => {
    const d = Uint8Array.from(pase());
    d.set(deHex(palabra.padStart(64, "0")), 4 + 32 * i);
    return d;
  };
  const M = ARC.mensajero;

  it.each<[string, Uint8Array]>([
    ["monto", pase(ARC, T, COBROS, 5_000_001n)],
    ["dominio", con(1, "1a")],
    ["recibe", con(2, "aa".repeat(32))],
    ["moneda", con(3, "3c499c542cef5e3811e1192ce70d8cc03d5c3359")],
    // Quien llama en cero es "cualquiera": el reenviador no lo aceptaría.
    ["llama", con(4, "0")],
    ["comision-de-circle", con(5, "1")],
    ["firmeza", con(6, "3e8")],
    ["aviso", con(7, "120")],
    ["aviso", con(8, "57")],
    ["aviso", pase(ARC, T, OTRA)],
    ["recibe", pase(ARC, LLEGADAS.mainnet)],
    ["llamada", pase().slice(0, -32)],
    ["llamada", juntar(pase(), new Uint8Array(32))],
    ["llamada", juntar(deHex("8e0250ee"), pase().slice(4))],
  ])("%s", (palabra, datos) => {
    expect(mal(firmarAfuera(M, datos))).toBe(palabra);
  });

  it("un aviso con algo de más adentro del relleno o en los ceros del principio", () => {
    for (const donde of [-1, 4 + 32 * 9, 4 + 32 * 9 + 27]) {
      const d = Uint8Array.from(pase());
      d.set([1], donde < 0 ? d.length - 1 : donde);
      expect(mal(firmarAfuera(M, d))).toBe("aviso");
    }
  });

  it("un aviso que le paga a otra cuenta y lleva la nuestra atrás, de relleno", () => {
    const aviso = juntar(avisoPara(OTRA), new TextEncoder().encode(COBROS));
    const cabeza = Uint8Array.from(pase().slice(0, 4 + 32 * 9));
    cabeza.set(deHex(aviso.length.toString(16).padStart(64, "0")), 4 + 32 * 8);
    const largo = juntar(cabeza, aviso, new Uint8Array((32 - (aviso.length % 32)) % 32));
    expect(mal(firmarAfuera(M, largo))).toBe("llamada");
    // Y con el largo de siempre, lo que sigue al aviso no puede traer nada.
    const justo = Uint8Array.from(pase(ARC, T, OTRA));
    justo.set(new TextEncoder().encode(COBROS).slice(0, 8), justo.length - 8);
    expect(mal(firmarAfuera(M, justo))).toBe("aviso");
  });

  it("otra cadena, otra cuenta, otro nonce, otro contrato, otro número o una comisión por encima del tope", () => {
    expect(mal(firmarAfuera(M, pase(), C, 1))).toBe("cadena");
    expect(mal(firmarAfuera(M, pase(), C, ARC.cadena, "05".repeat(32)))).toBe("firmante");
    expect(mal(firmarAfuera(M, pase(), { ...C, nonce: 5 }))).toBe("nonce");
    expect(mal(firmarAfuera(ARC.dolar, pase()))).toBe("contrato");
    expect(mal(firmarAfuera(M, pase(), { ...C, tope: TOPE + 1n }))).toBe("comision");
    for (const gas of [0n, 400_001n, 30_000_000n]) expect(mal(firmarAfuera(M, pase(), { ...C, gas }))).toBe("gas");
    const bueno = firmarAfuera(M, pase());
    expect(mal({ ...bueno, numero: `0x${"00".repeat(32)}` })).toBe("numero");
    expect(mal(bueno)).toBeNull();
  });

  it("una que lleva moneda de la red, o una lista de accesos", () => {
    // Sin nada raro es la misma que arma el puente, byte por byte: lo escrito a mano está bien escrito.
    expect(firmarRaro(0n, new Uint8Array(0))).toEqual(firmarAfuera(M, pase()));
    expect(mal(firmarRaro(1n, new Uint8Array(0)))).toBe("valor");
    // Un acceso: el mensajero, sin ningún lugar de su memoria.
    const acceso = juntar(Uint8Array.of(0xd6, 0x94), deHex(M), Uint8Array.of(0xc0));
    expect(leerSobre(firmarRaro(0n, acceso).cruda)).toMatchObject({ accesos: 1, valor: 0n, firmante: f.cuenta });
    expect(mal(firmarRaro(0n, acceso))).toBe("valor");
  });

  it("para volver a mandarla vale el tope con el que se firmó, y ninguno pasa del techo", () => {
    const cara = firmarAfuera(M, pase(), { ...C, tope: TOPE + 5n });
    const i: Intencion = { que: "pase", monto: 5_000_000n };
    expect(f.revisar(cara, i, 4)).toBe("comision");
    expect(f.revisar(cara, i, 4, TOPE + 5n)).toBeNull();
    expect(f.revisar(cara, i, 4, TOPE + 4n)).toBe("comision");
    const altisima = firmarAfuera(M, pase(), { ...C, tope: TECHO_DE_COMISION + 1n });
    expect(f.revisar(altisima, i, 4, TECHO_DE_COMISION + 1n)).toBe("comision");
  });

  it("un permiso a otro contrato, por otro monto, o una transferencia", () => {
    const p = pedido({ que: "permiso", monto: TOPE_DEL_PERMISO });
    const D = ARC.dolar;
    expect(mal(firmarAfuera(D, datosDelPermiso({ ...ARC, mensajero: D }, TOPE_DEL_PERMISO)), p)).toBe("permitido");
    expect(mal(firmarAfuera(D, datosDelPermiso(ARC, 2n ** 256n - 1n)), p)).toBe("monto");
    expect(mal(firmarAfuera(D, juntar(deHex("a9059cbb"), datosDelPermiso(ARC, TOPE_DEL_PERMISO).slice(4))), p)).toBe("llamada");
    expect(mal(firmarAfuera(D, datosDelPermiso(ARC, TOPE_DEL_PERMISO)), p)).toBeNull();
  });

  it("lo que está cortado, lo que trae algo de más y lo que no es de este tipo", () => {
    const { cruda, numero } = firmarAfuera(M, pase());
    for (const x of [cruda.slice(0, -2), `${cruda}00`, `0x01${cruda.slice(4)}`, "0x", "", `${cruda.slice(0, -1)}`, cruda.toUpperCase()]) expect(revisarSobre(x, numero, pedido())).toBe("ilegible");
  });

  it("el aviso tiene la forma que pide el reenviador de Circle", () => {
    const a = avisoPara(COBROS);
    expect(a.length).toBe(32 + 56);
    expect(aHex(a.slice(0, 32))).toBe(`0x${"00".repeat(31)}38`);
    expect(new TextDecoder().decode(a.slice(32))).toBe(COBROS);
  });
});
