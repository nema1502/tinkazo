/**
 * La sala con sus premios (`mundo-premios.ts`) y una red de mentira donde los pagos entran o no (`cadena-de-prueba.ts`), para probar los
 * premios que van en camino (issue 804).
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { expect, vi } from "vitest";
import { CadenaDePrueba, type OpcionesDelPago, type PagoDePrueba, armarPago } from "./cadena-de-prueba";
import { type Apartado, type Comprobado, type PremioEnSala, apartarPremio, comprobarPremio, leerPremios } from "./campana-premios";
import { DOLARES, montarPremios } from "./mundo-premios";

export const AHORA = Date.UTC(2026, 11, 21, 15, 0, 0);
/** La misma hora, en segundos: así la cuenta la red. */
export const S = AHORA / 1000;
/** Dos ventanas de Mandar. */
export const V1 = "11".repeat(16);
export const V2 = "22".repeat(16);
export const ORGANIZA = Keypair.random().publicKey();
export const GANO = Keypair.random().publicKey();
/** Los premios de la campaña de prueba, en stroops: el del primer puesto y el del segundo. */
export const PREMIO = 50_000_000n;
export const OTRO_PREMIO = 30_000_000n;

const VARIABLES = { CUENTA_DEL_PREMIO: "1", COSTO_RETIRO: "0.50", RPC_MAINNET: "https://uno.example.org,https://dos.example.org" };

export async function montarEnLaRed(lectura: { valor: unknown }, variables: Record<string, string> = {}, red = "mainnet") {
  // Cada sala empieza a la misma hora, también la segunda de una prueba.
  vi.setSystemTime(AHORA);
  const m = await montarPremios(AHORA, lectura, { ...DOLARES, red }, { ...VARIABLES, ...variables });
  const ganadoras = await m.sortear();
  const cadena = new CadenaDePrueba(ORGANIZA, 700n);
  // La historia empieza una hora antes, con un bloque cada diez minutos.
  for (let t = S - 3600; t < S; t += 600) cadena.cerrar(t);
  vi.stubGlobal("fetch", cadena.pedir);

  const armar = (o: Partial<OpcionesDelPago> = {}): PagoDePrueba =>
    armarPago({ origen: ORGANIZA, secuencia: cadena.secuencia, destino: GANO, llega: PREMIO, vence: S + 240, ...o });
  const apartar = (p: PagoDePrueba, o: { puesto?: number; quien?: string; sinSobre?: boolean } = {}): Promise<Apartado> =>
    apartarPremio(m.delPanel, o.puesto ?? 0, { destino: GANO, tx: p.tx, quien: o.quien ?? V1, cuenta: null, ...(o.sinSobre ? {} : { sobre: p.sobre }) }, m.dep);
  const comprobar = (p: PagoDePrueba, puesto = 0): Promise<Comprobado> => comprobarPremio(m.delPanel, puesto, p.tx, m.dep);
  const premios = async (): Promise<PremioEnSala[]> => {
    const r = await leerPremios(m.delPanel, m.dep);
    if (typeof r === "string") throw new Error(r);
    return r;
  };
  const estado = async (puesto = 0): Promise<string> => (await premios())[puesto]?.estado ?? "libre";
  /** Pasan los segundos, contados desde `AHORA`, y la red cierra un bloque con esos pagos. Devuelve los que entraron. */
  const bloqueA = (segundos: number, pagos: PagoDePrueba[] = [], falla = false): string[] => {
    vi.setSystemTime(AHORA + segundos * 1000 + 500);
    return cadena.cerrar(S + segundos, pagos, falla);
  };
  /**
   * Quien organiza toca Mandar otra vez si la sala lo deja, y alguien insiste con el pago viejo en todos los bloques que siguen. Devuelve
   * cuántos pagos movieron plata en total.
   */
  const insistir = async (viejo: PagoDePrueba, desde: number): Promise<number> => {
    vi.setSystemTime(AHORA + desde * 1000);
    if ((await estado()) === "libre") {
      const nuevo = armar({ vence: S + desde + 240 });
      expect(await apartar(nuevo, { quien: V2 })).toBe("ok");
      bloqueA(desde + 5, [viejo, nuevo]);
    }
    for (let i = 2; i <= 6; i++) bloqueA(desde + i * 5, [viejo]);
    return cadena.pagados.length;
  };
  return { ...m, ganadoras, cadena, armar, apartar, comprobar, premios, estado, bloqueA, insistir };
}
