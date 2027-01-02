/**
 * Lo que alguien manda por error a la cuenta de los depósitos: otro dólar, o el de Circle por una red que no se ofrece. La cuenta es la misma
 * dirección en todas, así que no se perdió, y se le dice dónde está. **Nada de esto se cobra ni da un pack.**
 *
 * Se reconoce por su contrato, nunca por su nombre: cualquiera hace una moneda que se llame USDC.
 */
import { aHex, deHex, juntar, palabra } from "../../../../src/cuenta-para-pagar/abi";
import { LLAMADAS, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { type Pedir, preguntar } from "../../../puente/src/rpc";
import type { OtraMoneda, RedDelCobro } from "./redes-cobro";
import { juntas, leerJuntas } from "./varias";

interface RedQueSeMira {
  nombre: string;
  numero: number;
  rpc: readonly string[];
  monedas: readonly OtraMoneda[];
}

/** Las redes que no se ofrecen y se miran igual. La primera es la que en una app grande sale gratis: es por donde más va a pasar. */
export const OTRAS_REDES: readonly RedQueSeMira[] = [
  { nombre: "BNB Smart Chain", numero: 56, rpc: ["https://bsc-rpc.publicnode.com", "https://bsc.drpc.org", "https://bsc-dataseed.bnbchain.org"], monedas: [{ que: "USDC", contrato: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", decimales: 18 }] },
  { nombre: "Ethereum", numero: 1, rpc: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://gateway.tenderly.co/public/mainnet"], monedas: [{ que: "USDC", contrato: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", decimales: 6 }] },
  { nombre: "Arbitrum", numero: 42161, rpc: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc", "https://arbitrum.drpc.org"], monedas: [{ que: "USDC", contrato: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimales: 6 }] },
  { nombre: "Optimism", numero: 10, rpc: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io", "https://optimism.drpc.org"], monedas: [{ que: "USDC", contrato: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", decimales: 6 }] },
  { nombre: "Avalanche", numero: 43114, rpc: ["https://avalanche-c-chain-rpc.publicnode.com", "https://api.avax.network/ext/bc/C/rpc", "https://avalanche.drpc.org"], monedas: [{ que: "USDC", contrato: "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e", decimales: 6 }] },
];

/** Menos que esto no es un pago: son las monedas que mandan a cualquier cuenta para hacerse ver. En millonésimas. */
const MINIMO = 100_000;
const QUE_RED = "3408e470";
const DOS = 2;

export interface Ajena {
  cuenta: string;
  /** El nombre de la red, y el de la moneda. */
  red: string;
  que: string;
  monto: number;
}

const aNumero = (b: Uint8Array): bigint => BigInt(b.length ? aHex(b) : "0x0");
/** A millonésimas de dólar, con los decimales que tenga esa moneda en esa red. */
export const enMillonesimas = (x: bigint, decimales: number): number => Number(decimales >= 6 ? x / 10n ** BigInt(decimales - 6) : x * 10n ** BigInt(6 - decimales));

async function enUnaRed(r: RedQueSeMira, cuentas: readonly string[], pedir: Pedir): Promise<Ajena[]> {
  const preguntas = cuentas.flatMap((cuenta) => r.monedas.map((m) => ({ cuenta, m })));
  if (!preguntas.length) return [];
  const llamadas = [{ a: VARIAS, datos: deHex(QUE_RED) }, ...preguntas.map((p) => ({ a: p.m.contrato, datos: juntar(deHex(LLAMADAS.saldo), palabra(p.cuenta)) }))];
  const dichos = await Promise.all(
    r.rpc.map(async (u) => {
      const c = await preguntar(pedir, u, "eth_call", [{ to: VARIAS, data: aHex(juntas(llamadas)) }, "latest"]).catch(() => null);
      const x = c?.bien ? leerJuntas(c.resultado, llamadas.length) : null;
      return x?.[0]?.bien && aNumero(x[0].datos) === BigInt(r.numero) ? x.slice(1).map((y) => (y.bien && y.datos.length === 32 ? aNumero(y.datos) : null)) : null;
    }),
  );
  return preguntas.flatMap(({ cuenta, m }, i) => {
    const suyos = dichos.flatMap((d) => d?.[i] ?? []);
    const firme = suyos.find((x) => suyos.filter((y) => y === x).length >= DOS);
    const monto = firme === undefined ? 0 : enMillonesimas(firme, m.decimales);
    return monto >= MINIMO ? [{ cuenta, red: r.nombre, que: m.que, monto }] : [];
  });
}

/** Lo que hay de más en esas cuentas, en todas las redes. Una que no contesta no dice nada. Nunca lanza. */
export async function mirarAjenas(cuentas: readonly string[], deposito: readonly RedDelCobro[], pedir: Pedir): Promise<Ajena[]> {
  const unas = cuentas.slice(0, 40);
  const redes: RedQueSeMira[] = [...deposito.map((r) => ({ nombre: r.nombre, numero: r.numero, rpc: r.rpc, monedas: r.otras })), ...OTRAS_REDES];
  return (await Promise.all(redes.map((r) => enUnaRed(r, unas, pedir).catch(() => [])))).flat();
}
