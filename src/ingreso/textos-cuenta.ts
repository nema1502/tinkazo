/**
 * Los textos visibles del piloto de entrar y Tu cuenta (#662) que van con el ingreso: la ventana de entrar (con Google o con el correo),
 * la tecla y la fila de la llave en Tu cuenta. En español y en inglés, con el prefijo `cu`. Los de las pantallas de la llave van con
 * la llave (`src/llave/textos-cuenta.ts`).
 *
 * Viven acá, aparte de `textos.ts`, para que el piloto se pueda sacar o prender sin tocar los de siempre. La passkey se llama llave de
 * acceso, como la llaman Chrome, Android y Apple (en inglés, passkey), y después tu llave.
 *
 * Reglas (las vigila `textos-cuenta.test.ts`): las mismas claves en los dos idiomas y en el mismo orden; sin palabras técnicas (billetera
 * solo en Tengo una billetera, que es para quien ya tiene una); en voseo; sin punto y coma, rayas largas, comillas angulares, punto medio
 * ni flechas; y el inglés solo en ASCII.
 */

import { pilotoDeLaCuenta } from "./piloto-cuenta";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";

const ES = {
  // A1, la ventana de entrar.
  cuTitulo: "Entrá con Google",
  cuLinea: "Sorteos guardados que cualquiera puede comprobar.",
  cuConCorreo: "Entrar con mi correo",
  // A1, la salida de quien entra con una billetera de Stellar, con su texto a la vista.
  cuTengoBilletera: "Tengo una billetera",
  // La ventana dentro de una app: qué pasa, en una línea. Cómo seguir lo dicen el título y los botones.
  cuAppLinea: "Google no deja entrar desde esta app.",
  // A1, si el botón de Google no carga.
  cuSinGoogleTitulo: "No pudimos abrir Google",
  cuSinGoogleLinea: "Revisá tu conexión.",
  cuProbar: "Probar de nuevo",
  cuSeguirEnPrueba: "Seguir en Prueba, gratis",
  // A2, el correo en la misma ventana.
  cuCorreoTitulo: "Entrá con tu correo",
  cuTuCorreo: "Tu correo",
  cuMandame: "Mandame el código",
  cuMandando: "Mandando el código…",
  cuVolver: "Volver",
  cuCorreoMal: "Revisá la @ y el final, como .com.",
  cuGmail: "Con Gmail, mejor entrá con Google.",
  cuIrAGoogle: "Entrar con Google",
  cuCodigoTitulo: "Escribí el código",
  cuCodigoLinea: "Te lo mandamos a {correo}.",
  cuCodigo: "Código",
  cuCodigoCorto: "Al código le faltan números.",
  cuEntrar: "Entrar",
  cuRevisando: "Revisando…",
  cuOtroCodigo: "Mandar otro código",
  cuOtroMandado: "Listo, te mandamos otro.",
  // La tecla, antes del toque.
  cuTeclaCrear: "Crear llave de acceso",
  cuTeclaSinLlave: "Seguir sin llave",
  cuTeclaCampana: "Seguir con Google para esta lista",
  cuTeclaEntrando: "Entrando a tu cuenta…",
  // Junto a la tecla, en lugar de los de siempre que hablan de retomar o de preparar.
  cuEntrandoLinea: "Estamos entrando a tu cuenta. Un momento.",
  cuNoEntramos: "No pudimos entrar a tu cuenta. Revisá tu conexión y probá de nuevo.",
  cuNoAbrioLaLlave: "No pudimos abrir tu llave. Revisá tu conexión y tocá Sellar otra vez.",
  // La otra forma de sellar cuando acá se puede crear la llave: la llave primero y la cuenta del proveedor, con su nombre, después (#694).
  cuLlaveOProveedor: "Sellá con tu huella o PIN. Pollar usa otra ventana de Google.",
  // La ventana de renovar.
  cuRenovarLinea: "Para seguir adentro otros 30 días, confirmá con Google que sos vos.",
  // Junto a la tecla: la llave se guarda con la pantalla escondida, y quedó guardada.
  cuGuardando: "Guardando tu llave…",
  cuGuardada: "Listo. Tu llave quedó guardada.",
  // Junto a la tecla: la pantalla de guardar está escondida, la persona arma su lista y la llave necesita algo de ella.
  cuFaltaUnPaso: "Falta un paso para tu llave. Tocá Crear llave de acceso.",
  // Junto a la tecla: la llave de este aparato quedó marcada perdida desde otro (#608), y acá se puede crear otra.
  cuPerdida: "Tu llave ya no está acá. Podés crearla otra vez.",
  // Tu cuenta, la fila de la llave.
  cuLlave: "Llave de acceso",
  cuLlaveLista: "Llave de acceso lista",
  cuLlaveFaltaCelular: "Falta en este celular.",
  cuLlaveFaltaCompu: "Falta en esta compu.",
  // Tu cuenta, la fila de los dólares.
  cuDolares: "Tus dólares digitales",
  // Dónde están, con el nombre del proveedor (#694): su botón abre la ventana de Google de esa cuenta.
  cuDolaresDonde: "Están en Pollar.",
  // El botón dice con qué cuenta se abre (#694): se entra con Google a la cuenta que tiene la plata.
  cuAbrirDolares: "Abrir mis dólares con Google",
  // El premio y su pago, con la plata en Tus dólares digitales. Nombran al proveedor, porque ahí actúa (#694): el botón de al lado abre
  // su ventana de Google, que no es la cuenta con que se entró.
  cuPremioEnTusDolares: "Tu premio llega a tus dólares digitales, en tu cuenta de Pollar.",
  cuPagarDesdeTusDolares: "El premio se paga desde tus dólares digitales, en tu cuenta de Pollar.",
  cuPagarTarda: "Tus dólares digitales tardan en abrir. Probá de nuevo o entrá con Google.",
  // Los sorteos de antes que todavía no se unieron (en lugar de la cuenta de siempre): se termina entrando con la cuenta que los selló.
  cuPorUnir: "Algunos de tus sorteos de antes todavía no están acá.",
  cuGuardarDeAntes: "Para terminar de guardar este sorteo, entrá con la cuenta con que lo sellaste.",
  cuAbrirDeAntes: "Entrar con mi cuenta de antes",
} as const;

export type ClaveDeLaCuenta = keyof typeof ES;

const EN: Readonly<Record<ClaveDeLaCuenta, string>> = {
  cuTitulo: "Sign in with Google",
  cuLinea: "Saved draws that anyone can check.",
  cuConCorreo: "Use my email",
  cuTengoBilletera: "Use my wallet",
  cuAppLinea: "Google does not allow signing in from this app.",
  cuSinGoogleTitulo: "We couldn't open Google",
  cuSinGoogleLinea: "Check your connection.",
  cuProbar: "Try again",
  cuSeguirEnPrueba: "Continue in Test, free",
  cuCorreoTitulo: "Sign in with email",
  cuTuCorreo: "Your email",
  cuMandame: "Send the code",
  cuMandando: "Sending the code...",
  cuVolver: "Back",
  cuCorreoMal: "Check the @ and the ending, like .com.",
  cuGmail: "Gmail? Use Google.",
  cuIrAGoogle: "Sign in with Google",
  cuCodigoTitulo: "Type the code",
  cuCodigoLinea: "We sent it to {correo}.",
  cuCodigo: "Code",
  cuCodigoCorto: "The code is missing some numbers.",
  cuEntrar: "Sign in",
  cuRevisando: "Checking...",
  cuOtroCodigo: "Send another code",
  cuOtroMandado: "Sent another one.",
  cuTeclaCrear: "Create a passkey",
  cuTeclaSinLlave: "Continue without a passkey",
  cuTeclaCampana: "Continue with Google for this list",
  cuTeclaEntrando: "Signing you in...",
  cuEntrandoLinea: "Signing you in. One moment.",
  cuNoEntramos: "We could not open your account. Check your connection and try again.",
  cuNoAbrioLaLlave: "We could not open your passkey. Check your connection and tap Seal again.",
  cuLlaveOProveedor: "Seal with your fingerprint or PIN. Pollar uses another Google window.",
  cuRenovarLinea: "To stay signed in for another 30 days, confirm with Google that it's you.",
  cuGuardando: "Saving your passkey...",
  cuGuardada: "Done. Your passkey is saved.",
  cuFaltaUnPaso: "Your passkey needs one more step. Tap Create a passkey.",
  cuPerdida: "Your passkey is no longer here. You can create it again.",
  cuLlave: "Passkey",
  cuLlaveLista: "Passkey ready",
  cuLlaveFaltaCelular: "Missing on this phone.",
  cuLlaveFaltaCompu: "Missing on this computer.",
  cuDolares: "Your digital dollars",
  cuDolaresDonde: "They're in Pollar.",
  cuAbrirDolares: "Open my dollars with Google",
  cuPremioEnTusDolares: "Your prize goes to your digital dollars, in your Pollar account.",
  cuPagarDesdeTusDolares: "The prize is paid from your digital dollars, in your Pollar account.",
  cuPagarTarda: "Your digital dollars are taking a while to open. Try again or sign in with Google.",
  cuPorUnir: "Some of your earlier draws are not here yet.",
  cuGuardarDeAntes: "To finish saving this draw, sign in with the account you sealed it with.",
  cuAbrirDeAntes: "Sign in with my earlier account",
};

export const TEXTOS_DE_LA_CUENTA = { es: ES as Readonly<Record<ClaveDeLaCuenta, string>>, en: EN };

/** El texto de una clave en el idioma pedido. */
export const textoDeLaCuenta = (clave: ClaveDeLaCuenta, idioma: "es" | "en"): string => TEXTOS_DE_LA_CUENTA[idioma][clave];

/**
 * Con el piloto, los textos de siempre del ingreso (`textos.ts`) que hablan de preparar el aparato, de retomar la cuenta o de elegir tu
 * cuenta: en su lugar, los del piloto. Así la tecla, la línea junto a ella y las ventanas de seguir sin llave y de renovar dicen lo
 * mismo que las pantallas de la llave (`palabras-del-piloto.test.ts` recorre todos).
 */
const EN_LUGAR_DE: Readonly<Partial<Record<ClaveDelIngreso, ClaveDeLaCuenta>>> = {
  inRenovarLinea: "cuRenovarLinea",
  inTeclaPreparar: "cuTeclaSinLlave",
  inTeclaCampana: "cuTeclaCampana",
  inTeclaCelular: "cuTeclaCrear",
  inTeclaCompu: "cuTeclaCrear",
  inTeclaRetomando: "cuTeclaEntrando",
  inCelularListo: "cuGuardada",
  inCompuListo: "cuGuardada",
  inRetomandoLinea: "cuEntrandoLinea",
  inNoLeimos: "cuNoEntramos",
  inNoBajo: "cuNoAbrioLaLlave",
  inPerdidaCelular: "cuPerdida",
  inPerdidaCompu: "cuPerdida",
  inProveedorOCelular: "cuLlaveOProveedor",
  inProveedorOCompu: "cuLlaveOProveedor",
  inAppLinea: "cuAppLinea",
  inAppLineaCorreo: "cuAppLinea",
  // La plata es Tus dólares digitales, y lo de antes son tus sorteos de antes: nada de Elegir mi cuenta ni de la cuenta de siempre.
  inAbrirTuCuenta: "cuAbrirDolares",
  inPagarConTuCuenta: "cuPagarDesdeTusDolares",
  inPagarTarda: "cuPagarTarda",
  inPremioConTuCuenta: "cuPremioEnTusDolares",
  inPorUnir: "cuPorUnir",
  inGuardarConLaDeAntes: "cuGuardarDeAntes",
  inAbrirLaDeAntes: "cuAbrirDeAntes",
};

/** El texto de una clave del ingreso de siempre: con el piloto, el del piloto si lo hay. */
export function textoDelIngresoConPiloto(clave: ClaveDelIngreso, idioma: "es" | "en", piloto: boolean = pilotoDeLaCuenta()): string {
  const delPiloto = piloto ? EN_LUGAR_DE[clave] : undefined;
  return delPiloto ? textoDeLaCuenta(delPiloto, idioma) : textoDelIngreso(clave, idioma);
}

/** Si una clave es de este diccionario. */
export const esClaveDeLaCuenta = (clave: string): clave is ClaveDeLaCuenta => Object.prototype.hasOwnProperty.call(ES, clave);
