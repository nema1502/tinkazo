// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { USDC_MAINNET, stroopsDe } from "../stellar/pagos";
import type { DatosDelPago } from "../stellar/pagos-envio";
import { type Billetera, type ContextoDePago, type Dependencias, type PagoSolo, type PedidoDeLaCuenta, type ResultadoDelPremio, pagarPremioEn } from "./pagar-premio";

/**
 * El envío de un premio fuera de una campaña cobra lo mismo que dentro: la cuenta de Google que paga sola manda el premio
 * entero y, en el mismo pago, el costo del envío a la cuenta de cobros. Acá se mira la pantalla: el total que dice antes de
 * pagar es el premio más el costo de los datos con los que pide armar el pago, y lo que le pasa a la cuenta es lo armado con
 * ellos. Que esos mismos datos armen exactamente los dos pagos lo prueba `pagar-premio-armado.test.ts`, sin pantalla: el
 * navegador simulado de estas pruebas trae sus propios arreglos de bytes y el SDK de Stellar no los reconoce, así que acá no se
 * puede armar de verdad. Nada se firma ni se manda.
 */

const cuentaNueva = (): string => Keypair.random().publicKey();
const [ORG, GANA, COBROS] = [cuentaNueva(), cuentaNueva(), cuentaNueva()];
const STROOPS = 10_000_000n;
/** El costo de cada envío: 0,50, el de la configuración del build y el que exige el servicio de comisiones. */
const COSTO_ENVIO = { stroops: 5_000_000n, destino: COBROS };
const HASH = "ab".repeat(32);
const NOTA = "tk:premio:777:2";
const FILA = { puesto: 2, cuenta: GANA, nombre: "Ana", nota: NOTA };

/** Lo armado, de mentira: la pantalla lo pasa tal cual a la cuenta. */
const XDR = "AAAAArmado";

interface Armado {
  deps: Dependencias;
  /** Los datos con los que la pantalla pidió armar cada pago. */
  pedidos: DatosDelPago[];
  /** Lo que se le pasó a la cuenta para aprobar: lo armado y lo que la persona vio. */
  pasado: Array<{ xdr: string; pedido: PedidoDeLaCuenta }>;
}

function armar(saldo: string): Armado {
  const pedidos: DatosDelPago[] = [];
  const pasado: Armado["pasado"] = [];
  const sola: PagoSolo = {
    costo: COSTO_ENVIO,
    saldo: async () => stroopsDe(saldo),
    pagar: async (xdr, pedido): Promise<ResultadoDelPremio> => {
      pasado.push({ xdr, pedido });
      return { estado: "salio", hash: HASH };
    },
  };
  const billetera: Billetera = { direccion: ORG, firmaAdentro: true, mandaSola: sola, red: async () => null, firmar: vi.fn() };
  const deps: Dependencias = {
    buscar: async () => ({ tipo: "no-hay" }),
    preparar: async (d) => {
      pedidos.push(d);
      return { ok: true, xdr: XDR, nota: NOTA, monto: d.monto };
    },
    mandar: vi.fn(),
    billetera,
  };
  return { deps, pedidos, pasado };
}

function abrir(dep: Armado, premio: string): HTMLElement {
  const caja = document.createElement("div");
  document.body.append(caja);
  const ctx: ContextoDePago = {
    red: "mainnet",
    raffleId: "777",
    premio,
    activo: USDC_MAINNET,
    pagadoras: new Set([ORG]),
    desde: 1_800_000_000,
    dependencias: async () => dep.deps,
    destinoDe: (puesto) => (puesto === FILA.puesto ? GANA : null),
  };
  pagarPremioEn(ctx)(FILA, caja, () => undefined);
  return caja;
}

const explica = (caja: HTMLElement): string => caja.querySelector(".gan-explica")?.textContent ?? "";
const mensaje = (caja: HTMLElement): string => caja.querySelector(".gan-msg")?.textContent ?? "";
const botonCon = (caja: HTMLElement, rotulo: string): HTMLButtonElement =>
  [...caja.querySelectorAll("button")].find((b) => b.textContent === rotulo) as HTMLButtonElement;

/** El total que dice la pantalla ("… 40,50 en total." o "… 40.50 in total."), en stroops. */
function totalDicho(texto: string): bigint {
  const m = /([\d.,]+) (?:en total|in total)/.exec(texto);
  if (!m?.[1]) throw new Error(`la pantalla no dice el total: ${texto}`);
  const [e = "0", d = ""] = m[1].replace(",", ".").split(".");
  return BigInt(e) * STROOPS + BigInt(d.padEnd(7, "0"));
}

/** Lo que sale de la cuenta con los datos que pidió armar la pantalla: el premio y el costo del envío. */
const sale = (d: DatosDelPago): bigint => stroopsDe(d.monto) + (d.costo?.stroops ?? 0n);

beforeEach(() => {
  document.body.replaceChildren();
  setLang("es");
});

describe("el total que se muestra es el que se pide armar", () => {
  it("con un premio de 40: la pantalla dice 40,50 y pide armar los 40 enteros a quien ganó y 0,50 a la cuenta de cobros", async () => {
    const dep = armar("100.0000000");
    const caja = abrir(dep, "Beca de 40 USDC");
    await vi.waitFor(() => expect(explica(caja)).toBe("Pagás a Ana, más 0,50 del envío: 40,50 en total. Te quedan 59,50 dólares digitales."));
    const dicho = totalDicho(explica(caja));
    expect(dicho).toBe(405_000_000n);
    botonCon(caja, "Pagar").click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe("Listo, el pago salió."));
    expect(dep.pedidos).toEqual([
      { red: "mainnet", origen: ORG, destino: GANA, activo: USDC_MAINNET, monto: "40.0000000", raffleId: "777", puesto: 2, costo: COSTO_ENVIO },
    ]);
    expect(sale(dep.pedidos[0] as DatosDelPago)).toBe(dicho);
    // A la cuenta le llega lo armado tal cual y el premio que se vio: el costo lo pone ella con la configuración.
    expect(dep.pasado).toEqual([{ xdr: XDR, pedido: { cuenta: ORG, destino: GANA, monto: "40.0000000", nota: NOTA } }]);
  });

  it("con el contador: lo que se elige más el costo es el total dicho y lo que sale de la cuenta", async () => {
    const dep = armar("100.0000000");
    const caja = abrir(dep, "Una polera");
    // Sin monto en el premio el contador arranca sin valor: el primer toque elige un dólar.
    await vi.waitFor(() => expect(explica(caja)).toContain("Elegí cuánto"));
    const mas = botonCon(caja, "Un dólar más");
    mas.click();
    mas.click();
    mas.click();
    await vi.waitFor(() => expect(explica(caja)).toContain("en total"));
    const dicho = totalDicho(explica(caja));
    expect(dicho).toBe(35_000_000n);
    botonCon(caja, "Pagar").click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe("Listo, el pago salió."));
    expect(dep.pedidos).toHaveLength(1);
    expect(dep.pedidos[0]).toMatchObject({ monto: "3.0000000", costo: COSTO_ENVIO });
    expect(sale(dep.pedidos[0] as DatosDelPago)).toBe(dicho);
  });

  it("en inglés el total es el mismo, escrito con punto", async () => {
    setLang("en");
    const dep = armar("100.0000000");
    const caja = abrir(dep, "Beca de 12,5 USDC");
    await vi.waitFor(() => expect(explica(caja)).toBe("You pay Ana, plus 0.50 to send it: 13.00 in total. You'll have 87.00 digital dollars left."));
    const dicho = totalDicho(explica(caja));
    expect(dicho).toBe(130_000_000n);
    botonCon(caja, "Pay").click();
    await vi.waitFor(() => expect(dep.pasado).toHaveLength(1));
    expect(dep.pedidos[0]).toMatchObject({ monto: "12.5000000", costo: COSTO_ENVIO });
    expect(sale(dep.pedidos[0] as DatosDelPago)).toBe(dicho);
  });

  it("con el saldo justo para el premio pero no para el costo, no se arma nada y la pantalla dice cuánto falta", async () => {
    const dep = armar("40.0000000");
    const caja = abrir(dep, "Beca de 40 USDC");
    await vi.waitFor(() => expect(caja.querySelector(".gan-falta")?.textContent).toBe("Con el envío son 40,50. Te faltan 0,50 dólares digitales. Tenés 40,00."));
    expect(botonCon(caja, "Pagar").hidden).toBe(true);
    expect(dep.pedidos).toEqual([]);
    expect(dep.pasado).toEqual([]);
  });
});
