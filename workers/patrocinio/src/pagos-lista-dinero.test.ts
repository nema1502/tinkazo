/** Los envíos que arma `src/dinero/` son los que el portero ya paga: mismo orden, mismo costo, mismas notas, mismo vencimiento. */
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import type { Casa } from "../../../src/dinero/casa";
import type { Nota } from "../../../src/dinero/formas";
import { llaveDe } from "../../../src/dinero/llave";
import { armarMandar, firmarPapel } from "../../../src/dinero/papeles";
import { firmasDelPago, leerPago, type ReglasDePago, ventanaDelPago } from "./pagos-lista";

const [reservas, cobros, comisiones, destino] = [1, 2, 3, 4].map((n) => Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(n)).publicKey()) as [string, string, string, string];
const AHORA_S = 1_800_000_000;
const casa: Casa = { red: "mainnet", reservas, cobros, costo: 5_000_000n, otras: [comisiones] };
const reglas: ReglasDePago = { passphrase: Networks.PUBLIC, forma: "retiro", cuentaCobros: cobros, costo: 5_000_000, cuentasDelPortero: [reservas, cobros, comisiones] };
const llave = llaveDe(new Uint8Array(32).fill(9));

describe("mandar, contra el lector de pagos del portero", () => {
  it.each<[string, Nota]>([
    ["sin nota", null],
    ["con un número", { tipo: "id", valor: "12345" }],
    ["con un texto", { tipo: "texto", valor: "gracias" }],
  ])("%s, lo lee y sus firmas alcanzan", async (_que, nota) => {
    const papel = armarMandar(casa, { cuenta: llave.direccion, secuencia: "100", destino, monto: 30_000_000n, nota, ahoraS: AHORA_S });
    const sobre = firmarPapel(casa, papel.sobre, llave);
    const l = leerPago(sobre, reglas);
    if (!l.ok) throw new Error(`${l.razon}/${l.detalle}`);
    expect(l.pago).toMatchObject({
      hash: papel.hash,
      cuenta: llave.direccion,
      salidas: [{ destino, monto: 30_000_000n }, { destino: cobros, monto: 5_000_000n }],
      nota: nota ?? { tipo: "ninguna" },
    });
    expect(ventanaDelPago(l.pago, AHORA_S, 300)).toEqual({ ok: true });
    expect(await firmasDelPago(sobre, l.pago, null, Networks.PUBLIC)).toEqual({ ok: true });
  });

  it("firmado por quien ayuda, con los pesos que deja el segundo papel", async () => {
    const quienAyuda = llaveDe(new Uint8Array(32).fill(10));
    const papel = armarMandar(casa, { cuenta: llave.direccion, secuencia: "100", destino, monto: 30_000_000n, ahoraS: AHORA_S });
    const sobre = firmarPapel(casa, papel.sobre, quienAyuda);
    const l = leerPago(sobre, reglas);
    if (!l.ok) throw new Error(`${l.razon}/${l.detalle}`);
    const clave = (g: string) => StrKey.decodeEd25519PublicKey(g);
    const autoridad = { firmantes: [{ clave: clave(llave.direccion), peso: 2 }, { clave: clave(quienAyuda.direccion), peso: 1 }], umbral: 1 };
    expect(await firmasDelPago(sobre, l.pago, autoridad, Networks.PUBLIC)).toEqual({ ok: true });
    expect(await firmasDelPago(sobre, l.pago, null, Networks.PUBLIC)).toMatchObject({ ok: false });
  });
});
