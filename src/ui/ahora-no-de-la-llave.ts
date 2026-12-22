/**
 * Si quien está adentro dijo Ahora no a la llave, para el camino del sello, la oferta con la página quieta y lo que se mira antes de
 * que baje la llave. Sin el piloto de la cuenta, el Ahora no de siempre (30 días, `ahoraNoVigente`). Con el piloto (#662), el de hoy
 * (`ahoraNoDeHoy`), que es el que anota su Ahora no: así todos los lugares que ofrecen la llave ven lo mismo, y la oferta vuelve
 * mañana.
 *
 * El piloto se mira solo en un armado con el ingreso propio, con el literal de la bandera: sin ella, el armado borra esa parte y no
 * trae ningún módulo de `src/ingreso/` (lo vigila `vite.config.ts`). Vive afuera de `src/llave/`: desde ahí solo se entra por la puerta
 * (`sin-resolver.ts`).
 */
import { ahoraNoDeHoy, correoSinLlave, pilotoDeLaCuenta } from "../ingreso/piloto-cuenta";
import { ahoraNoVigente } from "../llave/sin-resolver";

type SoloLeer = Pick<Storage, "getItem">;

/** `piloto`: si vale el piloto, cuando quien llama ya lo sabe. Por defecto, la marca de esta pestaña. */
export function ahoraNoALaLlave(red: string, ahora: number, persona: string | null, almacen: SoloLeer | null, piloto?: boolean): boolean {
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") {
    if (piloto ?? pilotoDeLaCuenta()) return ahoraNoDeHoy(red, persona, ahora, almacen);
  }
  return ahoraNoVigente(red, ahora, persona, almacen);
}

/**
 * Con el piloto de la cuenta (#662), quien entró con el correo (`etiqueta` de su cuenta: Email) nunca recibe la oferta de la llave, que
 * pide Google: el camino del sello y la oferta con la página quieta no lo cuentan como alguien a quien ofrecérsela. Sin el piloto, no.
 */
export function sinOfertaPorElCorreo(etiqueta: string | null | undefined): boolean {
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") return correoSinLlave(etiqueta);
  return false;
}

/**
 * Con el piloto de la cuenta (#662), Ahora no tiene vuelta en Tu cuenta: ahí se puede crear la llave igual (`seOfreceEnTuCuenta`). Sin el
 * piloto, como siempre: el Ahora no de los 30 días también vale en Tu cuenta.
 */
export function ahoraNoConVuelta(): boolean {
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") return pilotoDeLaCuenta();
  return false;
}
