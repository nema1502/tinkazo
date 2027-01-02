import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vectores from "../../docs/vectores-cuenta-para-pagar.json";
import { aHex, deHex, resumen } from "./abi";
import { desafioPara, llamadaDeCobrar, resumenDelPago, sobre } from "./autorizacion";
import { leerFirmado, leerPorFirmar } from "./contrato";
import { conMayusculas, cuentaDe, direccionBienEscrita, duenoDe, llamadaDeAbrir, mismaCuenta } from "./direccion";
import { AVISO_MOVIO, AVISO_USADO, CAJA, DOLAR, FABRICA, INICIO, LLAMADAS, RED, VARIAS } from "./red";

/** La cuenta para pagar, byte por byte contra los vectores, que se comprobaron en la red. */

const llaves = vectores.llaves as Record<string, string>;
const de = (ds: readonly string[]) => ds.map((d) => llaves[d] as string);

describe("las constantes", () => {
  it("son las de los vectores", () => {
    expect([RED, DOLAR, FABRICA, INICIO, CAJA]).toEqual([vectores.cadena, vectores.dolar, vectores.fabrica, vectores.initCodeHash, vectores.caja]);
    expect([AVISO_MOVIO, AVISO_USADO]).toEqual([vectores.avisos.Transfer, vectores.avisos.AuthorizationUsed]);
    const s = vectores.selectores;
    expect([LLAMADAS.abrir, LLAMADAS.vale, LLAMADAS.cobrar, LLAMADAS.usado].map((x) => `0x${x}`)).toEqual([s.createAccount, s.isValidSignature, s.transferWithAuthorization, s.authorizationState]);
  });

  it("cada llamada es el principio del resumen de su nombre", () => {
    const nombres = { saldo: "balanceOf(address)", juntas: "aggregate3((address,bool,bytes)[])", bloque: "getBlockNumber()" } as const;
    for (const [k, nombre] of Object.entries(nombres)) expect(LLAMADAS[k as keyof typeof nombres]).toBe(aHex(resumen(nombre)).slice(2, 10));
  });

  it("todas las direcciones están bien escritas", () => {
    for (const a of [DOLAR, FABRICA, VARIAS, CAJA]) expect(direccionBienEscrita(a)).toBe(true);
  });

  it("la caja es la cuenta del puente", () => {
    const toml = readFileSync(new URL("../../workers/puente/wrangler.toml", import.meta.url), "utf8");
    const dicha = /\[env\.mainnet\.vars\][\s\S]*?^PUENTE_CUENTA = "(0x[0-9a-fA-F]{40})"/m.exec(toml)?.[1] ?? "";
    expect(mismaCuenta(dicha, CAJA)).toBe(true);
  });
});

describe("la cuenta sale de las huellas", () => {
  it.each(vectores.cuentas)("con $duenos", (c) => {
    expect(cuentaDe(de(c.duenos))).toBe(c.direccion);
    expect(aHex(llamadaDeAbrir(de(c.duenos)))).toBe(c.abrir);
  });

  it("con otro orden es otra cuenta, y sin huellas no hay", () => {
    expect(cuentaDe(de(["dos", "uno"]))).not.toBe(cuentaDe(de(["uno", "dos"])));
    expect(() => cuentaDe([])).toThrow();
    expect(() => cuentaDe(["0x12"])).toThrow();
  });

  it("una huella es dueña con su llave sin el primer byte", () => {
    const uno = llaves.uno as string;
    expect(duenoDe(Uint8Array.from([4, ...deHex(uno)]))).toBe(uno);
    expect(() => duenoDe(deHex(uno))).toThrow();
  });
});

describe("lo que firma la huella", () => {
  it.each(vectores.autorizaciones)("el pago de $valor", (a) => {
    const pago = { cuenta: a.de, destino: a.a, monto: Number(a.valor), numero: a.numero, hasta: a.hasta };
    const pedido = resumenDelPago(pago);
    expect(aHex(pedido)).toBe(a.pedido);
    expect(aHex(desafioPara(a.de, pedido))).toBe(a.desafio);
    const firma = sobre({ authenticatorData: deHex(a.autenticador), clientDataJSON: new TextEncoder().encode(a.cliente), firma: deHex(a.r + a.s.slice(2)) }, a.indice);
    expect(firma).toBe(a.firma);
    expect(aHex(llamadaDeCobrar(pago, firma))).toBe(a.llamada);
  });

  it("los lugares del texto se buscan: otro navegador lo escribe en otro orden", () => {
    const f = { authenticatorData: new Uint8Array(37), firma: new Uint8Array(64) };
    const uno = sobre({ ...f, clientDataJSON: new TextEncoder().encode('{"type":"webauthn.get","challenge":"x"}') }, 0);
    const otro = sobre({ ...f, clientDataJSON: new TextEncoder().encode('{"challenge":"x","type":"webauthn.get"}') }, 0);
    const lugares = (s: string) => [7, 8].map((i) => Number(BigInt(`0x${s.slice(2 + 64 * i, 66 + 64 * i)}`)));
    expect([lugares(uno), lugares(otro)]).toEqual([[23, 1], [1, 17]]);
    expect(() => sobre({ ...f, clientDataJSON: new TextEncoder().encode("{}") }, 0)).toThrow();
  });
});

describe("una dirección bien escrita", () => {
  it("se acepta solo con sus mayúsculas", () => {
    expect(direccionBienEscrita("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed")).toBe(true);
    for (const x of ["0x5aAeb6053F3E94C9b9A09f33669435E7Ef1Beaed", CAJA.toLowerCase(), CAJA.slice(0, -1), "", null]) expect(direccionBienEscrita(x)).toBe(false);
    expect(conMayusculas(CAJA.toLowerCase())).toBe(CAJA);
  });
});

describe("lo que viaja", () => {
  const pedido = { estado: "firmar", que: "pago", orden: "ABCD2345", producto: "eventos10", bs: "50", monto: 4_100_000, cuenta: vectores.cuentas[0]?.direccion, destino: CAJA, numero: `0x${"a".repeat(64)}`, desde: 0, hasta: 9, duenos: [{ credencial: "abc", pub: llaves.uno, aparato: "celular" }], texto: null, vale: 5, conSaldo: false, tiene: 0, puedeQr: false, otraVez: false, ahora: 4, sueltos: false };
  it("se lee entero", () => expect(leerPorFirmar(pedido)).toEqual(pedido));
  it("sin la hora del servicio, o con una que no lo es, se lee igual", () => expect(leerPorFirmar({ ...pedido, ahora: "ayer" })?.ahora).toBeNull());
  it.each([["sin dueños", { duenos: [] }], ["un dueño raro", { duenos: [{ credencial: "abc", pub: "0x1", aparato: "celular" }] }], ["sin monto", { monto: 0 }], ["un monto con decimales", { monto: 1.5 }], ["una cuenta rara", { cuenta: "x" }], ["un número corto", { numero: "0x12" }], ["otro desde", { desde: 1 }], ["un pago con texto", { texto: "hola" }], ["una constancia con monto", { que: "constancia", texto: "hola" }], ["otro estado", { estado: "listo" }]])("no se lee a medias: %s", (_n, mal) => expect(leerPorFirmar({ ...pedido, ...mal })).toBeNull());
  it("lo firmado, también", () => {
    const f = { orden: "ABCD2345", monto: 1, credencial: "a", authenticatorData: "b", clientDataJSON: "c", firma: "d" };
    expect(leerFirmado({ ...f, destino: "otro" })).toEqual(f);
    for (const mal of [{ orden: "x" }, { monto: "1" }, { firma: "" }, { credencial: "ñ" }]) expect(leerFirmado({ ...f, ...mal })).toBeNull();
  });
});
