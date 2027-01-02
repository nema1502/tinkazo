/**
 * El ensayo de los depósitos en las redes de prueba, sin dinero de verdad: el motor entero, con una huella imitada que firma de verdad, contra Base
 * de prueba y Polygon de prueba. Lo arranca a mano `scripts/ensayo-deposito.mjs`, y su prueba lo corre contra las redes de mentira. No entra en el
 * Worker, y no le habla a ninguna red con dinero de verdad: las filas de prueba son las únicas que conoce.
 *
 * En cada red, una persona nueva por caso: paga justo, le descuentan 20 centavos, manda la mitad y después el resto, manda de más, y manda dos veces.
 */
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { aHex, deHex, resumen } from "../../../../src/cuenta-para-pagar/abi";
import { llamadaDeCobrar, resumenDelPago } from "../../../../src/cuenta-para-pagar/autorizacion";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { conMayusculas } from "../../../../src/cuenta-para-pagar/direccion";
import { CAJA, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import type { ClaveDeRed } from "../../../../src/cuenta-para-pagar/redes";
import { OrigenPorRpc } from "../../../puente/src/origen";
import { numeroDe, sobreConFirma, sobreSinFirma } from "../../../puente/src/sobre";
import { cuentaDeLaLlave } from "./firma-cobro";
import { cuentaDelFondo } from "./fondo";
import { ENV_DEPOSITO, cuerpoDe, montarPacks } from "./montaje-prueba";
import { RedDePagos, pruebanElPago } from "./polygon";
import { COBROS, comoOrigen, redDelCobro } from "./redes-cobro";
import { juntas } from "./varias";

export const REDES_DEL_ENSAYO = ["base-de-prueba", "polygon-de-prueba"] as const;
export type RedDelEnsayo = (typeof REDES_DEL_ENSAYO)[number];
/** El pack del ensayo cuesta un dólar de prueba, y se ponen hasta 25 centavos. */
const PRECIO = 1_000_000;
const PACK = "eventos2";
const SEGUNDO = 1_000;
const CADA_MS = 4 * SEGUNDO;
/** Lo más que se espera cada cosa. Los bloques firmes de Polygon de prueba a veces tardan. */
const TOPE_MS = 15 * 60 * SEGUNDO;
const GAS = 200_000n;

export const CASOS: ReadonlyArray<{ nombre: string; manda: readonly number[]; pone: number; sobra: number }> = [
  { nombre: "justo", manda: [PRECIO], pone: 0, sobra: 0 },
  { nombre: "20 centavos menos", manda: [PRECIO - 200_000], pone: 200_000, sobra: 0 },
  { nombre: "la mitad, y después el resto", manda: [PRECIO / 2, PRECIO / 2], pone: 0, sobra: 0 },
  { nombre: "de más", manda: [PRECIO + 300_000], pone: 0, sobra: 300_000 },
  { nombre: "dos veces", manda: [PRECIO, PRECIO], pone: 0, sobra: PRECIO },
];
/** Cuántos dólares de prueba gasta quien paga en una red, en millonésimas. */
export const CUESTA_UNA_RED = CASOS.reduce((n, c) => n + c.manda.reduce((a, b) => a + b, 0), 0);

export interface OpcionesDelEnsayo {
  /** Las dos cuentas del ensayo, solo de las redes de prueba: la que cobra (con comisión) y la que paga (con comisión y USDC). El fondo lleva algo de USDC. */
  llaveCobro: string;
  llavePaga: string;
  pedir: (url: string, i?: RequestInit) => Promise<Response>;
  ahora: () => number;
  esperar: (ms: number) => Promise<void>;
  decir: (linea: string) => void;
  redes?: readonly RedDelEnsayo[];
}

const dicho = (n: number): string => (n / 1e6).toFixed(2);
const numeroAlAzar = (): string => aHex(crypto.getRandomValues(new Uint8Array(32)));

/** Quien paga manda dólares de prueba a una cuenta. Espera a que dos servidores la vean entrar. */
async function mandar(red: ClaveDeRed, a: string, monto: number, o: OpcionesDelEnsayo): Promise<string> {
  const fila = redDelCobro(red, false);
  if (fila.deVerdad) throw new Error("esto es solo para redes de prueba");
  const cuenta = cuentaDeLaLlave(o.llavePaga) as string;
  const llave = deHex(o.llavePaga);
  const origen = new OrigenPorRpc(comoOrigen(fila), cuenta, o.pedir, o.ahora);
  const firmar = (que: Uint8Array) => secp256k1.Signature.fromBytes(secp256k1.sign(que, llave, { prehash: false, format: "recovered" }), "recovered");
  const pago = { cuenta, destino: a, monto, numero: numeroAlAzar(), hasta: Math.floor(o.ahora() / SEGUNDO) + 3_600, red };
  const f = firmar(resumenDelPago(pago));
  const palabra = (n: bigint): string => n.toString(16).padStart(64, "0");
  const datos = juntas([{ a: fila.dolar, datos: llamadaDeCobrar(pago, `0x${palabra(f.r)}${palabra(f.s)}${(27 + (f.recovery as number)).toString(16)}`) }], false);
  const [precio, turno] = await Promise.all([origen.precio(), origen.nonce()]);
  const c = { nonce: turno.usado, gas: GAS, propina: precio.propina, tope: precio.base * 2n + precio.propina };
  const e = firmar(resumen(sobreSinFirma(fila.numero, c, VARIAS, datos)));
  const b = sobreConFirma(fila.numero, c, VARIAS, datos, { paridad: e.recovery as number, r: e.r, s: e.s });
  await origen.mandar({ numero: numeroDe(b), cruda: aHex(b) });
  const lee = new RedDePagos({ pedir: o.pedir, reloj: o.ahora, desde: cuenta, red: fila });
  for (const fin = o.ahora() + TOPE_MS; o.ahora() < fin; await o.esperar(CADA_MS)) {
    const x = await lee.firme(numeroDe(b), { que: "segundos", cuantos: 2 });
    if (x?.bueno && pruebanElPago(x.avisos, pago)) return numeroDe(b);
    if (x) throw new Error("el envío de prueba entró y no movió nada");
  }
  throw new Error("el envío de prueba no entró");
}

/** Corre todo. Devuelve lo que salió mal, o nada. */
export async function ensayar(o: OpcionesDelEnsayo): Promise<string[]> {
  const mal: string[] = [];
  const [cobra, paga] = [o.llaveCobro, o.llavePaga].map(cuentaDeLaLlave);
  if (!cobra || !paga || cobra === paga) return ["hacen falta dos llaves distintas y bien escritas"];
  const m = montarPacks(
    { ...ENV_DEPOSITO, PACKS_QR: "0", PACKS_QR_PRECIOS: "", PACKS_DEPOSITO_PERDONA: "0.25", PACKS_DEPOSITO_CAJA_TOPE: "99999", PACKS_XLM_GUARDAR: `${PACK}:1`, PACKS_QR_LLAVE_COBRO: o.llaveCobro, PACKS_QR_CUENTA_COBRO: conMayusculas(cobra) },
    { delPortero: { PACKS: `${PACK}:1:2:6:0` }, ensayo: o.pedir },
  );
  const fondoDe = cuentaDelFondo(cobra);
  const alDia = (): void => void m.mover(Math.max(0, o.ahora() - m.hora()));
  const exigir = (bien: boolean, que: string): void => {
    o.decir(`  ${bien ? "bien" : "MAL "} ${que}`);
    if (!bien) mal.push(que);
  };
  /** Espera haciendo sonar la alarma, como el servicio. */
  const hasta = async (que: string, f: () => boolean | Promise<boolean>): Promise<boolean> => {
    for (const fin = o.ahora() + TOPE_MS; o.ahora() < fin; await o.esperar(CADA_MS)) {
      alDia();
      await m.esta.venta.vuelta();
      if (await f()) return true;
    }
    exigir(false, `${que}: no pasó a tiempo`);
    return false;
  };
  let n = 0;
  for (const red of o.redes ?? REDES_DEL_ENSAYO) {
    const fila = COBROS[red];
    const lee = new RedDePagos({ pedir: o.pedir, reloj: o.ahora, desde: cobra, red: fila });
    o.decir(`${fila.nombre}:`);
    const tiene = async (cuenta: string): Promise<number> => {
      for (let i = 0; i < 20; i++, await o.esperar(CADA_MS)) {
        const s = await lee.saldoFirme(cuenta);
        if (s !== null) return s;
      }
      throw new Error("los servidores no dicen el saldo");
    };
    if ((await tiene(paga)) < CUESTA_UNA_RED) {
      exigir(false, `la cuenta que paga (${conMayusculas(paga)}) necesita ${dicho(CUESTA_UNA_RED)} USDC de prueba en ${fila.nombre}`);
      continue;
    }
    const ponemos = CASOS.reduce((x, c) => x + c.pone, 0);
    if ((await tiene(fondoDe)) < ponemos) {
      exigir(false, `el fondo (${conMayusculas(fondoDe)}) necesita ${dicho(ponemos)} USDC de prueba en ${fila.nombre}`);
      continue;
    }
    for (const caso of CASOS) {
      const quien = `p${++n}`;
      m.persona(quien);
      alDia();
      const [caja, fondo] = [await tiene(CAJA), await tiene(fondoDe)];
      const p = cuerpoDe(await m.preparar(quien, PACK, { con: "deposito", red }));
      if (p.estado !== "firmar") {
        exigir(false, `${caso.nombre}: no se pudo preparar (${p.motivo}). Mirá la comisión de la cuenta que cobra, ${conMayusculas(cobra)}`);
        break;
      }
      const v = cuerpoDe(await m.firmar(quien, m.huella(quien, p as unknown as PorFirmar)));
      if (v.estado !== "deposito" || v.red !== red) {
        exigir(false, `${caso.nombre}: la huella no valió (${v.motivo ?? v.estado})`);
        continue;
      }
      // Lo primero que no alcanza se ve llegar antes de mandar lo que sigue.
      for (const [i, monto] of caso.manda.entries()) {
        o.decir(`  mandados ${dicho(monto)}: ${await mandar(red, v.cuenta, monto, o)}`);
        if (i === 0 && monto < PRECIO && caso.manda.length > 1) await hasta(`${caso.nombre}: ver la primera parte`, async () => cuerpoDe(await m.ver(quien)).falta === (dicho(PRECIO - monto).replace(/0+$/, "") as never));
      }
      if (!(await hasta(`${caso.nombre}: el pack`, () => m.tiene(quien) === 2))) continue;
      const c = m.compra(v.orden);
      const f = c?.cobro ? await lee.firme(c.cobro, { que: "segundos", cuantos: 2 }) : null;
      exigir(!!f && !!c && pruebanElPago(f.avisos, { cuenta: v.cuenta, destino: CAJA, monto: PRECIO, numero: c.numero }), `${caso.nombre}: el cobro dejó sus dos avisos, ${c?.cobro}`);
      const [hoyCaja, hoyFondo, queda] = [await tiene(CAJA), await tiene(fondoDe), await tiene(v.cuenta)];
      exigir(hoyCaja - caja === PRECIO, `${caso.nombre}: entraron ${dicho(hoyCaja - caja)} a la caja`);
      exigir(fondo - hoyFondo === caso.pone, `${caso.nombre}: pusimos ${dicho(fondo - hoyFondo)}`);
      exigir(queda === caso.sobra, `${caso.nombre}: en su cuenta quedaron ${dicho(queda)}`);
    }
  }
  return mal;
}
