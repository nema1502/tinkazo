import { describe, expect, it } from "vitest";
import casos from "./redes.casos.json";
import { aHex } from "./abi";
import { desafioPara, resumenDelPago } from "./autorizacion";
import { leerFirmado, leerPorFirmar } from "./contrato";
import { cuentaDe, direccionBienEscrita, llamadaDeAbrir } from "./direccion";
import { CAJA, DOLAR, RED } from "./red";
import { CUENTA_DEL_DEPOSITO, type ClaveDeRed, REDES, REDES_DE_DEPOSITO, esRedDeDeposito, redDe } from "./redes";

/** Las redes del depósito, contra números que se sacaron aparte, con otra cuenta (`redes.casos.json`). La primera cuenta se vio en la red. */

const claves = Object.keys(REDES) as ClaveDeRed[];

describe("las redes", () => {
  it("cada fila con su número y su dólar bien escrito, y sin decir cuál es Polygon", () => {
    expect(claves.map((c) => REDES[c].numero)).toEqual([8453, 137, 84532, 80002]);
    for (const c of claves) expect([REDES[c].clave, direccionBienEscrita(REDES[c].dolar)]).toEqual([c, true]);
    expect([redDe().clave, redDe().numero, redDe().dolar]).toEqual(["polygon", RED, DOLAR]);
  });
  it("se ofrecen solo las de verdad, con Base primero", () => {
    expect(REDES_DE_DEPOSITO).toEqual(["base", "polygon"]);
    for (const c of claves) expect(esRedDeDeposito(c)).toBe(REDES[c].deVerdad);
  });
});

describe("la segunda cuenta de la misma huella", () => {
  it("es otra dirección, y sin decir el número es la primera", () => {
    expect([0, 1, 2].map((n) => cuentaDe([casos.dueno], n))).toEqual(casos.cuentas);
    expect(cuentaDe([casos.dueno])).toBe(casos.cuentas[0]);
    expect([0, 1].map((n) => aHex(llamadaDeAbrir([casos.dueno], n)))).toEqual(casos.abrir);
  });
});

describe("lo que se firma en cada red", () => {
  const cuenta = casos.cuentas[CUENTA_DEL_DEPOSITO] as string;
  it.each(claves)("%s", (red) => {
    const que = resumenDelPago({ cuenta, destino: CAJA, ...casos.pago, red });
    expect([aHex(que), aHex(desafioPara(cuenta, que, red))]).toEqual([casos.redes[red].pedido, casos.redes[red].desafio]);
  });
  it("lo de una red no es lo de otra", () => expect(new Set(claves.map((c) => casos.redes[c].desafio)).size).toBe(4));
});

describe("lo que viaja de un depósito", () => {
  const pedido = { estado: "firmar", que: "pago", orden: "ABCD2345", producto: "eventos10", bs: "", precio: { forma: "dolares", moneda: "USD", monto: "4.49" }, red: "base", cual: 1, redes: ["base", "polygon"], porQue: null, descuento: 0, monto: 4_490_000, cuenta: casos.cuentas[1], destino: CAJA, numero: casos.pago.numero, desde: 0, hasta: 9, duenos: [{ credencial: "abc", pub: casos.dueno, aparato: "celular" }], texto: null, vale: 5, conSaldo: false, tiene: 0, puedeQr: false, otraVez: false };
  it("se lee entero, y lo que pide un servicio de antes es del QR", () => {
    expect(leerPorFirmar(pedido)).toEqual(pedido);
    const { precio: _p, red: _r, cual: _c, redes: _x, porQue: _q, descuento: _d, ...deAntes } = { ...pedido, bs: "50" };
    expect(leerPorFirmar(deAntes)).toMatchObject({ precio: { forma: "qr-bo", moneda: "BOB", monto: "50" }, red: "polygon", cual: 0, redes: [] });
  });
  it.each([["una red de prueba", { red: "base-de-prueba" }], ["otra red", { red: "bsc" }], ["la cuenta del QR", { cual: 0 }], ["otra cuenta", { cual: 2 }], ["otra moneda", { precio: { forma: "dolares", moneda: "BOB", monto: "4" } }], ["el QR en Base", { precio: undefined, cual: 0 }], ["el QR con la cuenta del depósito", { precio: undefined, red: "polygon" }]])("no se lee con %s", (_n, mal) => expect(leerPorFirmar({ ...pedido, ...mal })).toBeNull());
  it("lo firmado dice en qué red, y una que no se ofrece no entra", () => {
    const f = { orden: "ABCD2345", monto: 1, red: "base", credencial: "a", authenticatorData: "b", clientDataJSON: "c", firma: "d" };
    expect(leerFirmado(f)).toEqual(f);
    for (const red of ["base-de-prueba", "", 1, null]) expect(leerFirmado({ ...f, red })).toBeNull();
  });
});
