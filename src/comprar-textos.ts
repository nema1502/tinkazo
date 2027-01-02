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
  cdNombre: "Mis dólares",
  cdOtraApp: "Otra app",
  cdTotal: "Total {total}",
  cdTeQuedan: "Quedan {queda}.",
  cdTeFaltan: "Faltan {falta}.",
  cdElegi: "Elegí {correo}",
  cdSeAbre: "Se abre Google: elegí {correo}",
  cdValenUnAno: "Valen un año.",
  cdValenDias: "Valen {n} días.",
  cdGoogle: "Confirmá con Google",
  cdPagar: "Pagar {total}",
  cdPagarGoogle: "Pagar {total} con Google",
  cdCargar: "Cargar dólares",
  cdHayUna: "Hay una compra en camino.",
  // Si acá no se puede comprar, dónde están los de cada mes.
  cdDelMes: "Los gratis se piden una vez por mes, en Tu cuenta.",
  // La ventana de la compra.
  cdGoogleT: "Se abrió Google",
  cdGoogleL: "Elegí {correo} en su ventana y volvés acá.",
  cdGooglePagaL: "Elegí {correo} y se pagan {total}.",
  cdPagandoT: "Pagando {total}",
  cdPagandoL: "Un momento.",
  cdEnCaminoT: "Tu pago está en camino",
  cdEnCaminoL: "No pagues de nuevo. Seguimos mirando.",
  cdLlegoT: "Tu pago llegó",
  cdLlegoL: "Lo estamos sumando a tu cuenta.",
  cdListoT: "Listo, tenés {cuantos}.",
  cdListoL: "Lo que sumaste vale hasta el {fecha}.",
  cdListoSinVencer: "Lo que sumaste no vence.",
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
  cdOcupadaT: "Tu cuenta está en uso",
  cdOcupadaL: "No se cobró nada. Terminá el sorteo de la otra pestaña.",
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
  cdSinSaberL: "Compra {orden}, {total}. Si salió de Mis dólares, escribinos a hola@tinkazo.app.",
  cdEscribir: "Escribirnos",
  cdCartaT: "Mi compra {orden}",
  cdCartaL: "Hola. Pagué {total} por {cuantos} y no los veo en mi cuenta.",
  cdOtroPagoT: "Tenés otro pago en camino",
  cdOtroPagoL: "Este no se cobró. Esperá unos minutos.",
  cdNoEntroT: "El pago no salió",
  cdCerrar: "Cerrar",
  // Mis dólares en Tu cuenta: se vuelve sola a la sesión con la que estaba.
  cdVolves: "Al cerrarlos volvés acá, a tu cuenta.",
  cdVerlos: "Ver mis dólares",
  cdAbriendoT: "Abriendo tus dólares",
  cdCampanas: "Abrir mis campañas",
} as const;

export type ClaveDeComprar = keyof typeof ES;

const EN: Readonly<Record<ClaveDeComprar, string>> = {
  cdNombre: "My dollars",
  cdOtraApp: "Another app",
  cdTotal: "Total {total}",
  cdTeQuedan: "{queda} left.",
  cdTeFaltan: "{falta} short.",
  cdElegi: "Choose {correo}",
  cdSeAbre: "Google opens: choose {correo}",
  cdValenUnAno: "One-year validity.",
  cdValenDias: "{n}-day validity.",
  cdGoogle: "Confirm with Google",
  cdPagar: "Pay {total}",
  cdPagarGoogle: "Pay {total} with Google",
  cdCargar: "Add dollars",
  cdHayUna: "A purchase is on its way.",
  cdDelMes: "Get the free ones once a month, in Your account.",
  cdGoogleT: "Google is open",
  cdGoogleL: "Choose {correo} in its window and you come back here.",
  cdGooglePagaL: "Choose {correo} and {total} is paid.",
  cdPagandoT: "Paying {total}",
  cdPagandoL: "One moment.",
  cdEnCaminoT: "Your payment is on its way",
  cdEnCaminoL: "Do not pay again. We keep checking.",
  cdLlegoT: "Your payment arrived",
  cdLlegoL: "We are adding it to your account.",
  cdListoT: "Done, you have {cuantos}.",
  cdListoL: "What you added is good until {fecha}.",
  cdListoSinVencer: "What you added never expires.",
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
  cdOcupadaT: "Your account is in use",
  cdOcupadaL: "Nothing was charged. Finish the draw in the other tab.",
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
  cdSinSaberL: "Purchase {orden}, {total}. If it left My dollars, write to hola@tinkazo.app.",
  cdEscribir: "Write to us",
  cdCartaT: "My purchase {orden}",
  cdCartaL: "Hi. I paid {total} for {cuantos} and I do not see them.",
  cdOtroPagoT: "You have another payment on its way",
  cdOtroPagoL: "This one was not charged. Wait a few minutes.",
  cdNoEntroT: "The payment did not go through",
  cdCerrar: "Close",
  cdVolves: "Close them and you are back here, in your account.",
  cdVerlos: "See my dollars",
  cdAbriendoT: "Opening your dollars",
  cdCampanas: "Open my campaigns",
};

export const TEXTOS_DE_COMPRAR: Readonly<Record<IdiomaDeComprar, Readonly<Record<ClaveDeComprar, string>>>> = { es: ES, en: EN };

/** El texto en ese idioma, con cada `{clave}` puesta tal cual. */
export const textoDeComprar = (clave: ClaveDeComprar, idioma: IdiomaDeComprar, vars: Record<string, string> = {}): string =>
  Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), TEXTOS_DE_COMPRAR[idioma][clave]);

/** Por qué no se abrió la cuenta de los dólares. `elegir`: no se pudo sin ventana, hace falta otro toque que abra Google. */
export type SinLaCuenta = "cerrada" | "bloqueada" | "otra" | "elegir" | "ocupada" | "sin-red";
/** Lo que se dice en cada caso, lo mismo al comprar (`src/ui/comprar.ts`) y en Mis dólares. `boton` es el de Mis dólares: el que compra dice cuánto se paga. */
export const DE_LA_CUENTA: Readonly<Record<SinLaCuenta, { titulo: ClaveDeComprar; linea: ClaveDeComprar; boton: ClaveDeComprar }>> = {
  cerrada: { titulo: "cdCerradaT", linea: "cdNada", boton: "cdGoogle" },
  bloqueada: { titulo: "cdBloqueadaT", linea: "cdBloqueadaL", boton: "cdGoogle" },
  otra: { titulo: "cdOtraT", linea: "cdOtraL", boton: "cdElegir" },
  elegir: { titulo: "cdElegirT", linea: "cdElegirL", boton: "cdGoogle" },
  ocupada: { titulo: "cdOcupadaT", linea: "cdOcupadaL", boton: "cdOtraVez" },
  "sin-red": { titulo: "cdSinRedT", linea: "cdSinRedL", boton: "cdOtraVez" },
};
/** La línea de ese caso cuando no se estaba comprando nada: sin decir que no se cobró. Al cerrar Google, cuál elegir. */
export const lineaSinCobro = (que: SinLaCuenta, idioma: IdiomaDeComprar, correo: string): string =>
  textoDeComprar(DE_LA_CUENTA[que].linea, idioma, { correo }).replace(TEXTOS_DE_COMPRAR[idioma].cdNada, "").trim() || (correo ? textoDeComprar("cdElegi", idioma, { correo }) : "");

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
