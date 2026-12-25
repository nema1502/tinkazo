import type { NetworkName } from "../config";
import { esDireccionG } from "../direccion-g";
import { Albedo } from "./albedo";
import type { BilleteraPropia } from "./base";
import { aparatoDeAca, esBilletera, seOfrecen, type FichaDeBilletera, type NombreDeBilletera } from "./catalogo";
import { Lobstr } from "./lobstr";
import { OneKey } from "./onekey";
import { Rabet } from "./rabet";
import { XBull } from "./xbull";

/**
 * Las billeteras propias, además de Varial (que vive en `wallet-lite.ts`). Este trozo baja recién al tocar Billetera, o al volver con una que ya
 * había entrado. Cada una es una clase chica: no se usa ningún kit, que pesa diez veces más y trae licencias que no van con la nuestra.
 */
const HECHAS: Readonly<Record<Exclude<NombreDeBilletera, "Varial">, BilleteraPropia>> = { Albedo: new Albedo(), xBull: new XBull(), LOBSTR: new Lobstr(), Rabet: new Rabet(), OneKey: new OneKey() };

export type { BilleteraPropia } from "./base";

export interface BilleteraDeAca {
  ficha: FichaDeBilletera;
  lista: boolean;
  /** Sin ella es Varial. */
  propia?: BilleteraPropia;
}

/** Cuánto se espera a que las extensiones digan si están. La que conteste después no mueve nada bajo el dedo. */
export const ESPERA_MS = 400;

/** Las que se ofrecen en este aparato y en este modo, con las que ya están listas primero. No abre nada. */
export async function billeterasDeAca(red: NetworkName, varial: () => Promise<boolean>): Promise<BilleteraDeAca[]> {
  const todas = await Promise.all(
    seOfrecen(aparatoDeAca(), red).map(async (ficha): Promise<BilleteraDeAca> => {
      const propia = ficha.nombre === "Varial" ? undefined : HECHAS[ficha.nombre as keyof typeof HECHAS];
      const esta = (propia ? propia.esta() : varial()).catch(() => false);
      return { ficha, lista: await Promise.race([esta, new Promise<boolean>((r) => setTimeout(() => r(false), ESPERA_MS))]), ...(propia ? { propia } : {}) };
    }),
  );
  return [...todas.filter((b) => b.lista), ...todas.filter((b) => !b.lista)];
}

/** La billetera con la que ya había entrado, sin abrir ni preguntar nada. */
export function retomarBilletera(nombre: string, cuenta: string): BilleteraPropia | null {
  if (!esBilletera(nombre) || nombre === "Varial" || !esDireccionG(cuenta)) return null;
  const b = HECHAS[nombre];
  b.retomar(cuenta);
  return b;
}
