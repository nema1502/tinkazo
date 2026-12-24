/**
 * El piso de los premios en dólares de los precios nuevos (`VITE_PREMIO_MINIMO`), en el panel de quien organiza. Vale solo para lo que
 * todavía no se pagó: se dice en el lugar del pago, cuando la red ya contestó que no llegó nada. Con algo pagado, o mientras no se sabe,
 * la campaña sigue como siempre: quien pagó con el piso de antes la abre, y su borrador no se toca.
 */
import type { EstadoDeComision } from "../campana/comision-panel";
import type { Campana } from "../campana/modelo";
import { esDePersonasConDolares } from "../campana/personas-dolares";
import { losPrecios } from "../stellar/empresa-config";
import { montoEnTexto } from "../stellar/retiro-config";
import { entornoDelBuild } from "../stellar/venta-piloto";

const PREMIO_CHICO = {
  es: "Cada premio en dólares tiene que ser de US$ {monto} o más. Armala de nuevo con premios más grandes.",
  en: "Each prize in dollars has to be US$ {monto} or more. Build it again with bigger prizes.",
};

/** Si con lo que se ve del cobro se le ofrecería pagar. */
const sePagaria = (e: EstadoDeComision): boolean => e.tipo === "falta-cargar" || e.tipo === "lista" || e.tipo === "ahora-no" || (e.tipo === "otra-billetera" && !e.entrar);

/** Lo que se dice en lugar de ofrecer el pago de una campaña con un premio menor al piso, o `null` si sigue como siempre. */
export function premioChicoSinPagar(campana: Campana | null, cobro: EstadoDeComision, llegado: bigint, idioma: "es" | "en"): string | null {
  if (campana === null || !esDePersonasConDolares(campana) || llegado > 0n || !sePagaria(cobro)) return null;
  const piso = losPrecios(entornoDelBuild())?.premioMinimo;
  return piso !== undefined && campana.premios.some((p) => p < piso) ? PREMIO_CHICO[idioma].replace("{monto}", montoEnTexto(piso, idioma)) : null;
}
