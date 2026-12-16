import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { LARGO_DESAFIO, aBase64url, deBase64url } from "../../../../src/llave/contrato-portero";
import { DESAFIO_S, ETIQUETA_DESAFIO, emitirDesafio, leerDesafio } from "./desafio";

/** El desafío de la llave: 32 bytes firmados por el portero, que se emiten sin escribir nada. */

const SECRETO = "s".repeat(40);
const T = Date.UTC(2026, 11, 8, 12, 0, 0) + 789;
const azar = (b: number) => (n: number) => new Uint8Array(n).fill(b);

/** Un byte del desafío cambiado. */
function conByte(desafio: string, i: number): string {
  const b = deBase64url(desafio) as Uint8Array;
  b[i] = (b[i] as number) ^ 0x01;
  return aBase64url(b);
}

describe("emitir un desafío", () => {
  it("16 bytes al azar, 4 con el vencimiento en segundos y 12 del HMAC con la clave derivada de la etiqueta", async () => {
    const d = await emitirDesafio("entrar", T, SECRETO, azar(7));
    const venceS = Math.floor(T / 1000) + DESAFIO_S;
    expect(d.vence).toBe(venceS * 1000);
    const b = Buffer.from(d.desafio, "base64url");
    expect(b).toHaveLength(LARGO_DESAFIO);
    expect([...b.subarray(0, 16)]).toEqual(Array(16).fill(7));
    expect(b.readUInt32BE(16)).toBe(venceS);
    // La clave es el HMAC de la etiqueta con SESION_SECRETO, nunca SESION_SECRETO tal cual (la que firma las sesiones).
    const datos = Buffer.concat([b.subarray(0, 20), Buffer.from("entrar")]);
    const derivada = createHmac("sha256", SECRETO).update(ETIQUETA_DESAFIO).digest();
    expect(b.subarray(20)).toEqual(createHmac("sha256", derivada).update(datos).digest().subarray(0, 12));
    expect(b.subarray(20)).not.toEqual(createHmac("sha256", SECRETO).update(datos).digest().subarray(0, 12));
  });

  it("cada pedido da uno nuevo; vive 5 minutos desde el segundo del pedido", async () => {
    const a = await emitirDesafio("entrar", T, SECRETO);
    const b = await emitirDesafio("entrar", T, SECRETO);
    expect(a.desafio).not.toBe(b.desafio);
    expect(a.vence).toBe(b.vence);
    expect(a.vence - T).toBeGreaterThan(299_000);
    expect(a.vence - T).toBeLessThanOrEqual(300_000);
  });
});

describe("leer un desafío", () => {
  it("el emitido para un propósito se lee con su vencimiento; con otro propósito u otro secreto, no", async () => {
    const d = await emitirDesafio("perdida", T, SECRETO);
    expect(await leerDesafio(d.desafio, "perdida", SECRETO)).toEqual({ vence: d.vence });
    expect(await leerDesafio(d.desafio, "entrar", SECRETO)).toBeNull();
    expect(await leerDesafio(d.desafio, "crear", SECRETO)).toBeNull();
    expect(await leerDesafio(d.desafio, "perdida", "o".repeat(40))).toBeNull();
  });

  it("un byte cambiado en cualquier parte no pasa: ni en el azar, ni en el vencimiento, ni en la firma", async () => {
    const d = await emitirDesafio("entrar", T, SECRETO, azar(3));
    for (const i of [0, 15, 16, 19, 20, 31]) expect(await leerDesafio(conByte(d.desafio, i), "entrar", SECRETO), `byte ${i}`).toBeNull();
  });

  it("lo que no tiene la forma no pasa: otro largo, otro alfabeto o una escritura no canónica", async () => {
    const d = await emitirDesafio("entrar", T, SECRETO);
    const b = deBase64url(d.desafio) as Uint8Array;
    for (const malo of ["", "no-es-un-desafio", aBase64url(b.subarray(0, 31)), aBase64url(new Uint8Array([...b, 0])), `${d.desafio.slice(0, -1)}=`, d.desafio.replace(/-/g, "+")]) {
      if (malo === d.desafio) continue;
      expect(await leerDesafio(malo, "entrar", SECRETO), malo).toBeNull();
    }
    // El último carácter con bits de más: mismos bytes, otra escritura.
    const ultimo = d.desafio.at(-1) as string;
    const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const otro = `${d.desafio.slice(0, -1)}${alfabeto[(alfabeto.indexOf(ultimo) + 1) % 64]}`;
    expect(await leerDesafio(otro, "entrar", SECRETO)).toBeNull();
  });
});
