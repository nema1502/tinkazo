/**
 * Los textos del permiso por horas (issue 850), en los dos idiomas. Aparte de `textos.ts` para que viajen solo con `VITE_PERMISO`.
 * No prometen una huella: hay aparatos que miran la cara o piden la clave. Las mismas reglas: palabras de todos los días, sin nada técnico, y el inglés en ASCII (`permiso-textos.test.ts`).
 */
const ES = {
  llPmTitulo: "Confirmá una vez y sorteás todo el evento",
  llPmLineaCelular: "Con tu huella, tu cara o tu clave sabemos que sos vos. No sale de tu celular y no mueve tu dinero.",
  llPmLineaCompu: "Con tu huella, tu cara o tu clave sabemos que sos vos. No sale de tu compu y no mueve tu dinero.",
  llPmDuraCelular: "Vale por 12 horas en este celular. Se corta si cerrás sesión.",
  llPmDuraCompu: "Vale por 12 horas en esta compu. Se corta si cerrás sesión.",
  llPmBoton: "Confirmar que soy yo",
  llPmMomento: "Un momento",
  llPmEsperando: "Esperando tu huella, tu cara o tu clave",
  llPmGuardando: "Listo, sos vos. Un momento más.",
  llPmNoTitulo: "Esta vez no salió",
  llPmNoLinea: "No pasa nada. Confirmás que sos vos cuando sortees, como siempre.",
  llPmSeguir: "Seguir",
  llPmListo: "Listo, sos vos",
  llPmListoPronto: "En un momento sorteás sin volver a confirmar.",
  llPmManana: "{hora} de mañana",
  llPmPanel: "Sorteás sin volver a confirmar hasta las {hora}.",
  llPmPausa: "Por ahora confirmás en cada sorteo. Si querés que quede así, tocá el botón.",
  llPmQuitar: "Volver a confirmar en cada sorteo",
  llPmQuitado: "Listo. Desde ahora confirmás en cada sorteo.",
  llPmNoSeQuito: "No se pudo cambiar. Probá de nuevo.",
  llPmLleno: "Con esta cuenta confirmás que sos vos en cada sorteo.",
  llPmNoPuedeCelular: "En este celular confirmás que sos vos en cada sorteo.",
  llPmNoPuedeCompu: "En esta compu confirmás que sos vos en cada sorteo.",
  llPmPedir: "Confirmar una sola vez",
} as const;

export type ClaveDelPermiso = keyof typeof ES;

const EN: Record<ClaveDelPermiso, string> = {
  llPmTitulo: "Confirm once and draw for the whole event",
  llPmLineaCelular: "Your fingerprint, face or screen lock tells us it's you. It never leaves your phone and never moves your money.",
  llPmLineaCompu: "Your fingerprint, face or PIN tells us it's you. It never leaves your computer and never moves your money.",
  llPmDuraCelular: "It lasts 12 hours on this phone. Signing out ends it.",
  llPmDuraCompu: "It lasts 12 hours on this computer. Signing out ends it.",
  llPmBoton: "Confirm it's me",
  llPmMomento: "One moment",
  llPmEsperando: "Waiting for your fingerprint, face or PIN",
  llPmGuardando: "Done, it's you. One more moment.",
  llPmNoTitulo: "It didn't work this time",
  llPmNoLinea: "No problem. You confirm it's you when you draw, as always.",
  llPmSeguir: "Continue",
  llPmListo: "Done, it's you",
  llPmListoPronto: "In a moment you can draw without confirming again.",
  llPmManana: "{hora} tomorrow",
  llPmPanel: "You can draw without confirming again until {hora}.",
  llPmPausa: "For now you confirm on every draw. To keep it that way, tap the button.",
  llPmQuitar: "Confirm on every draw again",
  llPmQuitado: "Done. From now on you confirm on every draw.",
  llPmNoSeQuito: "We couldn't change it. Try again.",
  llPmLleno: "With this account you confirm it's you on every draw.",
  llPmNoPuedeCelular: "On this phone you confirm it's you on every draw.",
  llPmNoPuedeCompu: "On this computer you confirm it's you on every draw.",
  llPmPedir: "Confirm just once",
};

export const TEXTOS_PERMISO: Readonly<Record<"es" | "en", Readonly<Record<ClaveDelPermiso, string>>>> = { es: ES, en: EN };

export const textoDelPermiso = (clave: ClaveDelPermiso, idioma: "es" | "en"): string => TEXTOS_PERMISO[idioma][clave];

/** Hasta qué hora vale, en palabras: `23:40`, o `02:10 de mañana` si ya es otro día. Nunca promete de más: baja a los cinco minutos. */
export function horaDelPermiso(hastaMs: number, ahoraMs: number, idioma: "es" | "en"): string {
  const hasta = new Date(Math.floor(hastaMs / 300_000) * 300_000);
  const dos = (n: number): string => String(n).padStart(2, "0");
  const hora = `${dos(hasta.getHours())}:${dos(hasta.getMinutes())}`;
  return hasta.toDateString() === new Date(ahoraMs).toDateString() ? hora : textoDelPermiso("llPmManana", idioma).replace("{hora}", hora);
}
