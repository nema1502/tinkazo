/**
 * Lo que dice la ventana de entrar, en español y en inglés. Viaja con ella, en su trozo aparte, y no en el diccionario de la página. Las reglas
 * son las de siempre y las mira `../textos.test.ts`: voseo, sin palabras técnicas ni nombres de proveedores, y el inglés solo en ASCII.
 */
import { gratisMesEnElBuild, sorteosDelGratisMes } from "../../alta-textos-con-cobro";
import { hablaDeEventos } from "../../evento-cuenta";
import { getLang } from "../../idioma";

const ES = {
  tEntrar: "Entrá y conocé a tu personaje",
  tMotivo: "Entrá para sellar tu lista",
  g1: "Hasta {n} sorteos gratis al mes",
  g1Prueba: "Practicar es gratis",
  g2: "Cada sorteo se guarda",
  g3: "Cualquiera lo comprueba",
  google: "Continuar con Google",
  correo: "Correo",
  billetera: "Billetera",
  legal: "Al entrar aceptás los",
  terminos: "términos",
  terminosAria: "Términos, en otra pestaña",
  prueba: "Cuenta de prueba",
  cargando: "Un momento…",
  noAbre: "¿No se abrió Google? Tocá otra vez.",
  noSalio: "No pudimos entrar. Probá de nuevo.",
  entrando: "Entrando…",
  tarda: "Tarda un poco más…",
  cancelar: "Cancelar",
  tSinred: "No hay internet",
  sinred: "Cuando vuelva, probá de nuevo.",
  probar: "Probar de nuevo",
  tFallo: "No pudimos entrar",
  fallo: "Probá de nuevo en un momento.",
  tApp: "Abrí Tinkazo en tu navegador",
  app: "Desde acá Google no deja entrar.",
  appCorreo: "Entrar con mi correo",
  tBilletera: "Elegí tu billetera",
  aca: "Listas en esta compu",
  acaCelular: "Listas en este celular",
  lasDemas: "Todas las demás",
  firma: "Tu billetera firma cada sorteo y paga la red con tus XLM.",
  falta: "{b} va con su extensión. Instalala y volvé.",
  instalar: "Instalar",
  alVolver: "Cuando la tengas, seguí por acá.",
  yaInstale: "Ya la instalé",
  no: "No aceptaste en {b}. Podés probar otra vez.",
  calla: "{b} no contesta. Fijate si está abierta.",
  probarla: "Probar",
  tAcepta: "Aceptá en {b}",
  acepta: "Abrimos su ventana. Aceptá ahí y volvé.",
  otraVez: "Abrir otra vez",
  tCorreo: "Con tu correo",
  escribiCorreo: "Escribí tu correo",
  llega: "Te mandamos un código de 6 números.",
  mandar: "Mandame el código",
  mandando: "Mandando…",
  correoMal: "A ese correo le falta algo.",
  esGmail: "Tu correo es de Google. Entrá con este botón.",
  esGmailApp: "Tu correo es de Google. Desde acá no deja entrar.",
  yaConCodigo: "Ya entraba con un código",
  tCodigo: "Poné tu código",
  codigoA: "Lo mandamos a {correo}",
  codigo: "El código de 6 números",
  otro: "Mandar otro",
  cambiar: "Cambiar correo",
  codigoMal: "Ese no es. Miralo otra vez.",
  codigoVencido: "Ese código ya venció. Pedí otro.",
  codigoMuchos: "Muchos intentos. Pedí otro código.",
  codigoOtro: "Listo, te mandamos otro.",
  tRenovar: "Confirmá que sos vos",
  renovar: "Así seguís adentro 30 días más.",
  ahoraNo: "Ahora no",
  renovarOtra: "Esa no es tu cuenta. Elegí la misma.",
  tCupon: "Entrá y usá tu cupón",
  cupon: "Suma sorteos a tu cuenta.",
  hola: "¡Hola,",
  holaSola: "¡Hola!",
  fin: "!",
  cerrar: "Cerrar",
  volver: "Volver",
} as const;

/** Lo que se dice si se pidió la huella para entrar y no salió (#557): qué botón tocar. Y para qué se confirma con Google después. Aparte, para que viaje solo con su bandera. */
const ES_HUELLA = {
  huellaNoSalio: "Esta vez no salió. Tocá Google.",
  huellaNoSalioOtra: "Esta vez no salió. Entrá como la primera vez.",
  huellaSacada: "Con esa ya no se entra. Tocá Google.",
  huellaFaltaGoogle: "Ya casi. Tocá Google una vez más y la próxima entrás directo.",
  huellaDolares: "Así abrimos tus dólares.",
  huellaComprar: "Así seguimos con tu compra.",
} as const;
const EN_HUELLA: Readonly<Record<keyof typeof ES_HUELLA, string>> = {
  huellaNoSalio: "It did not work this time. Tap Google.",
  huellaNoSalioOtra: "It did not work this time. Sign in the way you did the first time.",
  huellaSacada: "That one no longer opens your account. Tap Google.",
  huellaFaltaGoogle: "Almost there. Tap Google once more and next time you go straight in.",
  huellaDolares: "That way we can open your dollars.",
  huellaComprar: "That way we can go on with your purchase.",
};
export const TEXTOS_DE_LA_HUELLA = { es: ES_HUELLA as Readonly<Record<keyof typeof ES_HUELLA, string>>, en: EN_HUELLA };

type ClaveDeSiempre = keyof typeof ES;
export type ClaveDeLaEntrada = ClaveDeSiempre | keyof typeof ES_HUELLA;

const EN: Readonly<Record<ClaveDeSiempre, string>> = {
  tEntrar: "Sign in and meet your character",
  tMotivo: "Sign in to seal your list",
  g1: "Up to {n} free draws a month",
  g1Prueba: "Practice is free",
  g2: "Every draw is saved",
  g3: "Anyone can check it",
  google: "Continue with Google",
  correo: "Email",
  billetera: "Wallet",
  legal: "By signing in you accept the",
  terminos: "terms",
  terminosAria: "Terms, in a new tab",
  prueba: "Test account",
  cargando: "One moment...",
  noAbre: "Google did not open? Tap again.",
  noSalio: "We could not sign you in. Try again.",
  entrando: "Signing in...",
  tarda: "It is taking a bit longer...",
  cancelar: "Cancel",
  tSinred: "You are offline",
  sinred: "Try again when it is back.",
  probar: "Try again",
  tFallo: "We could not sign you in",
  fallo: "Try again in a moment.",
  tApp: "Open Tinkazo in your browser",
  app: "Google does not allow signing in from here.",
  appCorreo: "Sign in with my email",
  tBilletera: "Pick your wallet",
  aca: "Ready on this computer",
  acaCelular: "Ready on this phone",
  lasDemas: "All the others",
  firma: "Your wallet signs every draw and pays the network with your XLM.",
  falta: "{b} works with its extension. Install it and come back.",
  instalar: "Install",
  alVolver: "Once you have it, continue here.",
  yaInstale: "I installed it",
  no: "You did not accept in {b}. You can try again.",
  calla: "{b} is not answering. Check if it is open.",
  probarla: "Try",
  tAcepta: "Accept in {b}",
  acepta: "We opened its window. Accept there and come back.",
  otraVez: "Open it again",
  tCorreo: "With your email",
  escribiCorreo: "Type your email",
  llega: "We will send you a 6-digit code.",
  mandar: "Send me the code",
  mandando: "Sending...",
  correoMal: "That email is missing something.",
  esGmail: "Your email is from Google. Use this button.",
  esGmailApp: "Your email is from Google. It cannot sign in from here.",
  yaConCodigo: "I used to sign in with a code",
  tCodigo: "Enter your code",
  codigoA: "We sent it to {correo}",
  codigo: "The 6-digit code",
  otro: "Send another",
  cambiar: "Change email",
  codigoMal: "That is not it. Check it again.",
  codigoVencido: "That code expired. Ask for another.",
  codigoMuchos: "Too many tries. Ask for another code.",
  codigoOtro: "Done, we sent you another.",
  tRenovar: "Confirm it is you",
  renovar: "It keeps you signed in for 30 more days.",
  ahoraNo: "Not now",
  renovarOtra: "That is not your account. Choose the same one.",
  tCupon: "Sign in and use your coupon",
  cupon: "It adds draws to your account.",
  hola: "Hi,",
  holaSola: "Hi!",
  fin: "!",
  cerrar: "Close",
  volver: "Back",
};

/** Las que cuentan sorteos, dichas en eventos, si el servicio cuenta el evento entero como uno. */
const CON_EVENTOS: Readonly<Record<"es" | "en", Partial<Record<ClaveDeSiempre, string>>>> = {
  es: { g1: "Hasta {n} eventos gratis al mes", cupon: "Suma eventos a tu cuenta." },
  en: { g1: "Up to {n} free events a month", cupon: "It adds events to your account." },
};

export const TEXTOS_DE_LA_ENTRADA = { es: ES as Readonly<Record<ClaveDeSiempre, string>>, en: EN, conEventos: CON_EVENTOS };

/** Cuántos se reciben gratis cada mes en este armado, el mismo número que dicen las páginas. `null` si no se prometen. */
const cadaMes = (): number | null => {
  const n = gratisMesEnElBuild() ? sorteosDelGratisMes() : null;
  return n !== null && n > 1 ? n : null;
};
/** Qué se dice que es gratis: los de cada mes o, si este armado no los da, practicar. */
export const claveDeLoGratis = (): "g1" | "g1Prueba" => (cadaMes() === null ? "g1Prueba" : "g1");

export function tx(clave: ClaveDeLaEntrada): string {
  if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") {
    const dice = TEXTOS_DE_LA_HUELLA[getLang() === "en" ? "en" : "es"][clave as keyof typeof ES_HUELLA];
    if (dice) return dice;
  }
  const l = getLang() === "en" ? "en" : "es", dice = (hablaDeEventos() ? CON_EVENTOS[l][clave as ClaveDeSiempre] : undefined) ?? TEXTOS_DE_LA_ENTRADA[l][clave as ClaveDeSiempre];
  return clave === "g1" ? dice.replace("{n}", String(cadaMes() ?? "")) : dice;
}
