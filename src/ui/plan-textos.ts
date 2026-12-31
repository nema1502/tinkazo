import { getLang, t } from "../i18n";

/** Lo que dice la ventana del plan (`plan.ts`), en los dos idiomas. Baja con ella, así la herramienta no lo lleva. */
const TEXTOS = {
  es: {
    planLead: "5 USDC por 30 días.",
    planIncluye: "Qué incluye",
    planI1: "30 días de plan en tu cuenta.",
    planI2: "50 monedas de regalo, una sola vez.",
    planPronto: "Próximamente: el nombre del equipo en el show.",
    planCuenta: "Cuenta de planes",
    planNota: "Nota (obligatoria)",
    planMonto: "Monto: 5 USDC",
    planNotaAyuda: "La nota liga el pago a tu cuenta de Tinkazo. Si falta o está mal escrita, no podemos activar el plan.",
    planQr: "Escaneá con tu billetera de Stellar: ya trae la cuenta, el monto y la nota.",
    planQrAlt: "Código QR para pagar el plan",
    planCopiarTodo: "Copiar los datos del pago",
    planTexto: "Pagá 5 USDC a {cuenta} con la nota {nota}",
    planYaPague: "Ya pagué",
    planBuscando: "Buscando tu pago…",
    planActivo: "Tu plan del equipo está activo hasta el {fecha}.",
    planGracias: "Sumaste {n} monedas de regalo.",
    planSinPago: "Todavía no vemos tu pago. Puede tardar unos minutos: probá de nuevo.",
    planYa: "Ese pago ya se usó.",
    planApagado: "El plan todavía no está disponible.",
    planVerPago: "Ver el pago",
  },
  en: {
    planLead: "5 USDC for 30 days.",
    planIncluye: "What it includes",
    planI1: "30 days of the plan on your account.",
    planI2: "50 coins as a gift, one time only.",
    planPronto: "Coming soon: the team name on the show.",
    planCuenta: "Plan account",
    planNota: "Note (required)",
    planMonto: "Amount: 5 USDC",
    planNotaAyuda: "The note ties the payment to your Tinkazo account. If it's missing or misspelled, we can't activate the plan.",
    planQr: "Scan with your Stellar wallet: it already has the account, the amount and the note.",
    planQrAlt: "QR code to pay for the plan",
    planCopiarTodo: "Copy the payment details",
    planTexto: "Pay 5 USDC to {cuenta} with the note {nota}",
    planYaPague: "I've paid",
    planBuscando: "Looking for your payment…",
    planActivo: "Your team plan is active until {fecha}.",
    planGracias: "You earned {n} coins as a gift.",
    planSinPago: "We don't see your payment yet. It can take a few minutes: try again.",
    planYa: "That payment was already used.",
    planApagado: "The plan isn't available yet.",
    planVerPago: "See the payment",
  },
};

/** Las dos lenguas dicen lo mismo: una clave que falte en una no compila. */
type Propia = keyof (typeof TEXTOS)["es"] | keyof (typeof TEXTOS)["en"];
const DE: Record<"es" | "en", Record<Propia, string>> = TEXTOS;

/** El de esta ventana, o el del diccionario de siempre si es de los que comparte con otras. */
export const textoDelPlan = (clave: string, lengua: "es" | "en" = getLang()): string => (DE[lengua] as Partial<Record<string, string>>)[clave] ?? t(clave);
