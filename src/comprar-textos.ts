/**
 * Los textos de comprar eventos con Mis dólares (`src/ui/comprar.ts`, su fila en `src/ui/sumar-sorteos.ts` y la vuelta sola de Tu cuenta), en español y en inglés. Viven
 * acá para que el diccionario del sitio no crezca con la bandera apagada. Los montos, las cantidades y las fechas llegan ya dichos: acá no
 * hay ningún número. `{cuantos}` es lo que dice el contador (5 eventos).
 */
import { montoConCentavos } from "./campana/formato";
import { stroopsDe } from "./stellar/pagos";

export type IdiomaDeComprar = "es" | "en";

const ES = {
  // La fila en la hoja de sumar.
  cdNombre: "Con Mis dólares",
  cdOtraApp: "Otra app",
  cdTeQuedan: "Tenés {tiene}. Te quedan {queda}.",
  cdTeFaltan: "Tenés {tiene}. Te faltan {falta}.",
  cdElegi: "Elegí {correo}",
  cdValenUnAno: "Valen un año.",
  cdValenDias: "Valen {n} días.",
  cdGoogle: "Confirmá con Google",
  cdPagar: "Pagar {total}",
  cdCargar: "Cargar mi cuenta",
  // La ventana de la compra.
  cdGoogleT: "Se abrió Google",
  cdGoogleL: "Elegí {correo} en su ventana y volvés acá.",
  cdPagandoT: "Pagando {total}",
  cdPagandoL: "Un momento.",
  cdEnCaminoT: "Tu pago está en camino",
  cdEnCaminoL: "No pagues de nuevo. Seguimos mirando.",
  cdLlegoT: "Tu pago llegó",
  cdLlegoL: "Lo estamos sumando a tu cuenta.",
  cdListoT: "Listo, tenés {cuantos}.",
  cdListoL: "Lo que sumaste vale hasta el {fecha}.",
  cdListo: "Listo",
  // Lo que salió mal. En todas, primero que no se cobró nada.
  cdCerradaT: "Se cerró Google",
  cdNada: "No se cobró nada.",
  cdBloqueadaT: "No se abrió Google",
  cdBloqueadaL: "No se cobró nada. Dejá que tu navegador abra su ventana.",
  cdOtraT: "Esa es otra cuenta",
  cdOtraL: "No se cobró nada. Elegí {correo}.",
  cdElegirT: "Confirmá que sos vos",
  cdElegirL: "No se cobró nada. Se abre Google: elegí {correo}.",
  cdElegir: "Elegir mi cuenta de Google",
  cdCambioElSaldoT: "Tu saldo cambió",
  cdNoAlcanzaT: "No te alcanza",
  cdNoAlcanzaL: "No se cobró nada. Te faltan {falta}.",
  cdVencioT: "Se pasó el tiempo",
  cdOtraVez: "Probar de nuevo",
  cdPausaT: "Ahora no se puede",
  cdPausaL: "No se cobró nada. Probá más tarde.",
  cdSinRedT: "No hubo respuesta",
  cdSinRedL: "No se cobró nada. Revisá tu conexión.",
  cdCambioT: "El precio cambió",
  cdVerlo: "Ver el precio nuevo",
  cdParteT: "Ya pagaste una parte",
  cdParteL: "Te faltan {falta} para tus {cuantos}.",
  cdSinSaberT: "No pudimos confirmar tu pago",
  cdSinSaberL: "Mirá Mis dólares. Si salió, escribinos a hola@tinkazo.app.",
  cdOtroPagoT: "Tenés otro pago en camino",
  cdOtroPagoL: "Este no se cobró. Esperá unos minutos.",
  cdNoEntroT: "El pago no salió",
  cdCerrar: "Cerrar",
  // Mis dólares en Tu cuenta: se vuelve sola a la sesión con la que estaba.
  cdVolves: "Al cerrarlos volvés acá, a tu cuenta.",
  cdEstanEnGoogle: "Tus dólares están en tu cuenta de Google.",
  cdVerlos: "Ver mis dólares",
  cdCampanas: "Abrir mis campañas",
} as const;

export type ClaveDeComprar = keyof typeof ES;

const EN: Readonly<Record<ClaveDeComprar, string>> = {
  cdNombre: "With My dollars",
  cdOtraApp: "Another app",
  cdTeQuedan: "Balance {tiene}. {queda} left.",
  cdTeFaltan: "Balance {tiene}. {falta} short.",
  cdElegi: "Choose {correo}",
  cdValenUnAno: "Valid one year.",
  cdValenDias: "Valid {n} days.",
  cdGoogle: "Confirm with Google",
  cdPagar: "Pay {total}",
  cdCargar: "Add dollars",
  cdGoogleT: "Google is open",
  cdGoogleL: "Choose {correo} in its window and you come back here.",
  cdPagandoT: "Paying {total}",
  cdPagandoL: "One moment.",
  cdEnCaminoT: "Your payment is on its way",
  cdEnCaminoL: "Do not pay again. We keep checking.",
  cdLlegoT: "Your payment arrived",
  cdLlegoL: "We are adding it to your account.",
  cdListoT: "Done, you have {cuantos}.",
  cdListoL: "What you added is good until {fecha}.",
  cdListo: "Done",
  cdCerradaT: "Google was closed",
  cdNada: "Nothing was charged.",
  cdBloqueadaT: "Google did not open",
  cdBloqueadaL: "Nothing was charged. Let your browser open its window.",
  cdOtraT: "That is another account",
  cdOtraL: "Nothing was charged. Choose {correo}.",
  cdElegirT: "Confirm it's you",
  cdElegirL: "Nothing was charged. Google opens: choose {correo}.",
  cdElegir: "Choose my Google account",
  cdCambioElSaldoT: "Your balance changed",
  cdNoAlcanzaT: "Not enough dollars",
  cdNoAlcanzaL: "Nothing was charged. You need {falta} more.",
  cdVencioT: "Time ran out",
  cdOtraVez: "Try again",
  cdPausaT: "Not available right now",
  cdPausaL: "Nothing was charged. Try again later.",
  cdSinRedT: "No answer",
  cdSinRedL: "Nothing was charged. Check your connection.",
  cdCambioT: "The price changed",
  cdVerlo: "See the new price",
  cdParteT: "You already paid a part",
  cdParteL: "You need {falta} more for your {cuantos}.",
  cdSinSaberT: "We could not confirm your payment",
  cdSinSaberL: "Check My dollars. If it went out, write to hola@tinkazo.app.",
  cdOtroPagoT: "You have another payment on its way",
  cdOtroPagoL: "This one was not charged. Wait a few minutes.",
  cdNoEntroT: "The payment did not go through",
  cdCerrar: "Close",
  cdVolves: "Close them and you are back here, in your account.",
  cdEstanEnGoogle: "Your dollars are in your Google account.",
  cdVerlos: "See my dollars",
  cdCampanas: "Open my campaigns",
};

export const TEXTOS_DE_COMPRAR: Readonly<Record<IdiomaDeComprar, Readonly<Record<ClaveDeComprar, string>>>> = { es: ES, en: EN };

/** El texto en ese idioma, con cada `{clave}` puesta tal cual. */
export const textoDeComprar = (clave: ClaveDeComprar, idioma: IdiomaDeComprar, vars: Record<string, string> = {}): string =>
  Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), TEXTOS_DE_COMPRAR[idioma][clave]);

const siete = (m: string): string => {
  const [e = "0", d = ""] = m.split(".");
  return `${e}.${d.padEnd(7, "0").slice(0, 7)}`;
};
/** Un monto del servidor o de la red en la unidad más chica. */
export const enStroops = (m: string): bigint => stroopsDe(siete(m));
/** Lo que queda al sacarle un monto a otro, con siete decimales. Con más de lo que hay, cero. */
export function restarMonto(de: string, menos: string): string {
  const n = enStroops(de) - enStroops(menos);
  return n <= 0n ? "0.0000000" : `${n / 10_000_000n}.${(n % 10_000_000n).toString().padStart(7, "0")}`;
}
/** Solo el número, con dos decimales. Lo que falta va para arriba, para que alcance. */
export const montoDicho = (m: string, idioma: IdiomaDeComprar, redondeo: "abajo" | "arriba" = "abajo"): string => montoConCentavos(enStroops(m), idioma, redondeo);
/** Como se dice un precio: US$ y el número. */
export const precioDicho = (m: string, idioma: IdiomaDeComprar, redondeo: "abajo" | "arriba" = "arriba"): string => `US$ ${montoDicho(m, idioma, redondeo)}`;
