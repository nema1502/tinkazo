import { hablaDeEventos } from "./evento-cuenta";

/**
 * Los textos de la hoja Sumar sorteos (`ui/sumar-sorteos.ts`), en español y en inglés. La hoja los lee de acá, sin pasar
 * por el diccionario del sitio: solo son datos. Los que ya existían (el título, el cupón, Prueba, el contador) se leen
 * de donde estaban.
 *
 * Con el servicio contando el evento entero como uno (`evento-cuenta.ts`), lo que se pide y se compra son eventos: esas claves salen de
 * `SUMAR_CON_EVENTOS`, y las demás dicen lo mismo de siempre.
 *
 * Muy pronto va siempre suelto y con su mayúscula, nunca dentro de una frase. `{n}` es lo que dice el servidor, y
 * `{total}`, `{primera}` y `{siguientes}` son montos ya dichos como un precio (`precioVisible`).
 */

export type IdiomaDeSumar = "es" | "en";

export const TEXTOS_SUMAR = {
  es: {
    sumarRegaloFila: "Tus {n} del mes",
    sumarRegaloTecla: "Dame mis {n} sorteos",
    sumarRegaloPidiendo: "Pidiendo {n}",
    sumarRegaloLlegaron: "Llegaron tus sorteos",
    sumarRegaloNoHay: "Ahora no hay",
    sumarRegaloYa: "Ya los pediste",
    sumarRegaloSinRespuesta: "No hubo respuesta",
    sumarListo: "Listo",
    sumarDolares: "Dólares digitales",
    sumarSorteo1: "1 sorteo",
    sumarSorteosN: "{n} sorteos",
    sumarPagar: "Pagar {total}",
    sumarPagarSinMonto: "Pagar",
    sumarQr: "QR de tu banco",
    sumarMuyPronto: "Muy pronto",
    sumarQrIdentidad: "Tu identidad, una vez",
    sumarQrPrimera: "Primera vez: {primera} más y {regalo} sorteos de regalo",
    sumarQrDespues: "Después: {siguientes} más",
    sumarQrLector: "QR de tu banco. Muy pronto. Todavía no se puede pagar así.",
    sumarVolver: "Volver",
    sumarValen: "Valen",
    sumarUnAnio: "1 año",
    sumarDias: "{n} días",
  },
  en: {
    sumarRegaloFila: "Your {n} this month",
    sumarRegaloTecla: "Get my {n} draws",
    sumarRegaloPidiendo: "Asking for {n}",
    sumarRegaloLlegaron: "Your draws are here",
    sumarRegaloNoHay: "None right now",
    sumarRegaloYa: "Already got them",
    sumarRegaloSinRespuesta: "No answer",
    sumarListo: "Done",
    sumarDolares: "Digital dollars",
    sumarSorteo1: "1 draw",
    sumarSorteosN: "{n} draws",
    sumarPagar: "Pay {total}",
    sumarPagarSinMonto: "Pay",
    sumarQr: "Your bank's QR",
    sumarMuyPronto: "Coming soon",
    sumarQrIdentidad: "Your ID, just once",
    sumarQrPrimera: "First time: {primera} more and {regalo} gift draws",
    sumarQrDespues: "After that: {siguientes} more",
    sumarQrLector: "Your bank's QR. Coming soon. You can't pay this way yet.",
    sumarVolver: "Back",
    sumarValen: "Valid for",
    sumarUnAnio: "1 year",
    sumarDias: "{n} days",
  },
} as const satisfies Record<IdiomaDeSumar, Record<string, string>>;

export type ClaveDeSumar = keyof (typeof TEXTOS_SUMAR)["es"];

/** Las que cuentan sorteos oficiales, dichas en eventos. */
export const SUMAR_CON_EVENTOS: Readonly<Record<IdiomaDeSumar, Readonly<Partial<Record<ClaveDeSumar, string>>>>> = {
  es: {
    sumarRegaloTecla: "Dame mis {n} eventos",
    sumarRegaloLlegaron: "Llegaron tus eventos",
    sumarSorteo1: "1 evento",
    sumarSorteosN: "{n} eventos",
    sumarQrPrimera: "Primera vez: {primera} más y {regalo} eventos de regalo",
  },
  en: {
    sumarRegaloTecla: "Get my {n} events",
    sumarRegaloLlegaron: "Your events are here",
    sumarSorteo1: "1 event",
    sumarSorteosN: "{n} events",
    sumarQrPrimera: "First time: {primera} more and {regalo} gift events",
  },
};

/** El texto en ese idioma, con cada `{clave}` reemplazada tal cual. */
export function textoDeSumar(clave: ClaveDeSumar, idioma: string, vars: Record<string, string | number> = {}): string {
  const l: IdiomaDeSumar = idioma === "en" ? "en" : "es";
  const base: string = (hablaDeEventos() ? SUMAR_CON_EVENTOS[l][clave] : undefined) ?? TEXTOS_SUMAR[l][clave];
  return Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), base);
}
