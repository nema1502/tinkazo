/**
 * Lo que dice la pantalla después de un sello pagado por el portero que entró a la cadena y falló ahí.
 *
 * Es lo que pasó el 13 de noviembre de 2026 en la red principal: la firma de la cuenta de Google tardó medio minuto, el
 * sello entró a un ledger con 25 s para su ronda, el contrato lo rechazó y el portero contó como gastado el único sorteo
 * oficial de la cuenta. El reintento encontró la cuenta en cero y la pantalla abrió Se te acabaron los sorteos oficiales,
 * como si la persona los hubiera usado. El portero nuevo devuelve ese sorteo solo, después de comprobar en la cadena que
 * fue por la ronda (`workers/patrocinio/src/sello-tarde.ts`), y lo anuncia en `/cupo`. Con ese anuncio la pantalla dice
 * qué pasó, que no fue un error de la persona, que el sorteo vuelve y a dónde escribir si no lo ve. Sin el anuncio dice
 * lo mismo sin prometer que vuelve. Lo técnico queda en el detalle plegado de siempre.
 *
 * Solo cuenta lo que entró a un ledger. Un sello que se frenó antes de mandarlo (`RondaMuyCerca` en `anchor.ts`) no dejó
 * nada en la cadena ni gastó ningún sorteo: después de ese, con cero sorteos, Se te acabaron sigue siendo cierto.
 */

/**
 * Lo que dice cada camino de un sello que entró a un ledger y falló ahí (`envio-sdk.ts`, el SDK de Stellar y Pollar, como
 * `ENTRO_Y_FALLO` de `stellar/errores.ts`). El error 5 del contrato suelto NO: también sale de la simulación, antes de
 * firmar, y del portero que rechaza antes de reservar, y ahí no entró nada ni se gastó ningún sorteo.
 */
const FALLO_EN_LA_CADENA = /tx-FAILED|Transaction failed!|txFailed|tx_failed|TX_CONTRACT_FAILED/;

/**
 * Si el error es de un sello que entró a un ledger y falló ahí. El que se frenó antes de mandar (`RondaMuyCerca`), el
 * que el portero rechazó (`ErrorPortero`) y el que falló en la simulación, no: ninguno gastó nada.
 */
export function entroYFalloEnLaCadena(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (e.name === "RondaMuyCerca" || e.name === "ErrorPortero") return false;
  if (/simulation/i.test(e.message)) return false;
  return FALLO_EN_LA_CADENA.test(e.message);
}

/** El portero dijo que la cuenta no tiene sorteos oficiales que alcancen (`ErrorPortero`, `sin-sorteos`). */
function sinSorteosDelPortero(e: unknown): boolean {
  const x = e as { name?: unknown; motivo?: unknown } | null;
  return !!x && typeof x === "object" && x.name === "ErrorPortero" && x.motivo === "sin-sorteos";
}

/**
 * Qué decir cuando el sello no se pudo terminar y antes algún intento entró a la cadena y falló, pagado por el portero.
 * Dos cosas que dice `/cupo`, y dicen cosas distintas:
 * - `devuelto`: el portero dijo, con el hash del sello que acaba de fallar, que el sorteo de ESE intento ya volvió a la
 *   cuenta (`devolucionDeEsteIntento`). Es lo que pasó, atado al intento: nunca de otro sorteo de la cuenta ni de una
 *   lectura de antes. Con un portero de antes no llega, y es `false`.
 * - `devuelve`: la promesa para un sello tardío que todavía no volvió. Solo `true` si uno nuevo volvería solo. Sin eso no
 *   se promete ninguna devolución: el sitio puede estar delante de un portero que no la hace, o de uno que ya sabe que
 *   no la va a hacer (un tope lleno, o un sorteo de la cuenta que ya tuvo su devolución en los últimos tres días).
 * `devuelto` pasa por encima de `devuelve`.
 *
 * - `"sin-sorteos-devuelto"`: con `devuelto`, el último intento encontró la cuenta sin sorteos. `selloTardeSinSorteosDevuelto`
 *   dice que el sorteo de ese intento ya volvió y que se puede sellar de nuevo (sin la invitación, si no se sabe que
 *   queden sorteos: `selloTardeSinSorteosDevueltoSinReintento`), sin prometer otro.
 * - `"sin-sorteos"`: con `devuelve`, el último intento encontró la cuenta sin sorteos. En lugar de Se te acabaron,
 *   `selloTardeSinSorteos`.
 * - `"sin-sorteos-sin-devolucion"`: lo mismo sin `devuelve`. Tampoco Se te acabaron: un intento que entró a la cadena y
 *   falló usó ese sorteo, y no fue la persona. Pasa con un portero de antes y con el portero nuevo con un tope lleno,
 *   que con una devolución por cuenta al día llega con dos intentos tardíos del mismo clic. Ese sorteo queda para
 *   devolverlo a mano: `selloTardeSinSorteosSinDevolucion` dice que la lista no quedó sellada, que un intento usó un
 *   sorteo oficial y a dónde escribir, sin afirmar por qué falló ni prometer que vuelve solo.
 * - `"aviso-devuelto"`: otro error, con `devuelto`. El mensaje de siempre y, a continuación, `selloTardeAvisoDevuelto`.
 * - `"aviso"`: otro error, con `devuelve`. Va el mensaje de siempre y, a continuación, `selloTardeAviso`.
 * - `"aviso-sin-devolucion"`: otro error, sin ninguno de los dos. El mensaje de siempre y `selloTardeAvisoSinDevolucion`, que
 *   no promete nada. Los avisos, solo con el cobro por uso: sin él (la billetera propia, la cuenta de prueba, la red
 *   de prueba) no hay sorteos oficiales que nombrar.
 * - `null`: ningún intento entró a la cadena. Todo como siempre.
 */
export function avisoTrasFallarEnLaCadena(
  e: unknown,
  o: { fallosEnLaCadena: number; cobroPorUso: boolean; devuelve: boolean; devuelto?: boolean },
): "sin-sorteos" | "sin-sorteos-sin-devolucion" | "sin-sorteos-devuelto" | "aviso" | "aviso-sin-devolucion" | "aviso-devuelto" | null {
  if (o.fallosEnLaCadena <= 0) return null;
  if (sinSorteosDelPortero(e)) return o.devuelto ? "sin-sorteos-devuelto" : o.devuelve ? "sin-sorteos" : "sin-sorteos-sin-devolucion";
  if (!o.cobroPorUso) return null;
  return o.devuelto ? "aviso-devuelto" : o.devuelve ? "aviso" : "aviso-sin-devolucion";
}
