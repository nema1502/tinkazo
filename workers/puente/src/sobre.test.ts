import { describe, expect, it } from "vitest";
import { leerSobre } from "./lector";
import { aHex, deHex } from "./octetos";
import { LLEGADAS, ORIGENES } from "./redes";
import { type Comision, datosDelPase, datosDelPermiso, numeroDe, sobreConFirma } from "./sobre";
import vectores from "./vectores-de-prueba.json";

/** Dos pases y un permiso que la red de prueba aceptó: lo que arma este código tiene que dar lo mismo, byte por byte. */
const ARC = ORIGENES["arc-de-prueba"];
const comisionDe = (t: (typeof vectores.permiso)["tx"]): Comision => ({ nonce: Number(t.nonce), propina: BigInt(t.maxPriorityFeePerGas), tope: BigInt(t.maxFeePerGas), gas: BigInt(t.gas) });
const enteraDe = (t: (typeof vectores.permiso)["tx"]) => sobreConFirma(Number(t.chainId), comisionDe(t), t.to, deHex(t.input), { paridad: Number(t.yParity), r: BigInt(t.r), s: BigInt(t.s) });
const destinoDe = (i: number) => (i === 0 ? vectores.cuentaStellar : Buffer.from((vectores.pases[1] as (typeof vectores.pases)[number]).tx.input.slice(-128), "hex").toString("latin1").replace(/\0+$/, ""));

describe("lo que se arma, contra lo que aceptó la red", () => {
  it("el permiso", () => {
    expect(aHex(datosDelPermiso(ARC, 3_000_000n))).toBe(vectores.permiso.tx.input);
  });

  it.each(vectores.pases.map((p, i) => [p.nombre, p, i] as const))("el pase %s", (_, p, i) => {
    const destino = destinoDe(i);
    expect(destino).toMatch(i === 0 ? /^G[A-Z2-7]{55}$/ : /^C[A-Z2-7]{55}$/);
    expect(aHex(datosDelPase(ARC, LLEGADAS.testnet, destino, BigInt(i === 0 ? 2_000_000 : 500_000)))).toBe(p.tx.input);
  });

  it("el número de cada transacción, que se sabe antes de mandarla", () => {
    for (const t of [vectores.permiso.tx, ...vectores.pases.map((p) => p.tx)]) expect(numeroDe(enteraDe(t))).toBe(t.hash);
  });

  it("el lector, que no comparte nada con quien arma, lee lo mismo y encuentra a quien firmó", () => {
    for (const t of [vectores.permiso.tx, ...vectores.pases.map((p) => p.tx)]) {
      const l = leerSobre(aHex(enteraDe(t)));
      expect(l).toMatchObject({ cadena: BigInt(t.chainId), nonce: BigInt(t.nonce), a: t.to, valor: 0n, gas: BigInt(t.gas), tope: BigInt(t.maxFeePerGas), propina: BigInt(t.maxPriorityFeePerGas), accesos: 0, firmante: vectores.cuentaEvm, numero: t.hash });
      expect(aHex(l.datos)).toBe(t.input);
    }
  });
});
