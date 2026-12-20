/**
 * Los textos visibles del piloto de entrar y Tu cuenta (#662) que van con el ingreso: la ventana de entrar (con Google o con el correo),
 * la tecla y la fila de la llave en Tu cuenta. En español y en inglés, con el prefijo `cu`. Los de las pantallas de la llave van con
 * la llave (`src/llave/textos-cuenta.ts`).
 *
 * Viven acá, aparte de `textos.ts`, para que el piloto se pueda sacar o prender sin tocar los de siempre. La passkey se llama llave de
 * acceso, como la llaman Chrome, Android y Apple (en inglés, passkey), y después tu llave.
 *
 * Reglas (las vigila `textos-cuenta.test.ts`): las mismas claves en los dos idiomas y en el mismo orden; sin palabras técnicas; en
 * voseo; sin punto y coma, rayas largas, comillas angulares, punto medio ni flechas; y el inglés solo en ASCII.
 */

const ES = {
  // A1, la ventana de entrar.
  cuTitulo: "Entrá con Google",
  cuLinea: "Cada sorteo queda guardado y cualquiera lo puede comprobar.",
  cuConCorreo: "Entrar con mi correo",
  // A1, si el botón de Google no carga.
  cuSinGoogleTitulo: "No pudimos abrir Google",
  cuSinGoogleLinea: "Revisá tu conexión y probá de nuevo.",
  cuProbar: "Probar de nuevo",
  cuSeguirEnPrueba: "Seguir en Prueba, gratis",
  // A2, el correo en la misma ventana.
  cuCorreoTitulo: "Entrá con tu correo",
  cuTuCorreo: "Tu correo",
  cuMandame: "Mandame el código",
  cuMandando: "Mandando el código…",
  cuVolver: "Volver",
  cuCorreoMal: "A ese correo le falta algo.",
  cuGmail: "Con Gmail es mejor entrar con Google.",
  cuSeguirConCorreo: "Seguir con el correo",
  cuCodigoTitulo: "Escribí el código",
  cuCodigoLinea: "Te lo mandamos a {correo}.",
  cuCodigo: "Código",
  cuEntrar: "Entrar",
  cuRevisando: "Revisando…",
  cuOtroCodigo: "Mandar otro código",
  cuOtroMandado: "Listo, te mandamos otro.",
  // La tecla, antes del toque.
  cuTeclaCrear: "Crear llave de acceso",
  cuTeclaSinLlave: "Seguir sin llave",
  // Junto a la tecla: la llave se guarda con la pantalla escondida, y quedó guardada.
  cuGuardando: "Guardando tu llave…",
  cuGuardada: "Listo. Tu llave quedó guardada.",
  // Tu cuenta, la fila de la llave.
  cuLlave: "Llave de acceso",
  cuLlaveLista: "Llave de acceso lista",
  cuLlaveFaltaCelular: "Todavía no está en este celular.",
  cuLlaveFaltaCompu: "Todavía no está en esta compu.",
  // Tu cuenta, la fila de los dólares.
  cuDolares: "Tus dólares digitales",
  cuAbrirDolares: "Abrir mis dólares",
} as const;

export type ClaveDeLaCuenta = keyof typeof ES;

const EN: Readonly<Record<ClaveDeLaCuenta, string>> = {
  cuTitulo: "Sign in with Google",
  cuLinea: "Every draw is saved and anyone can check it.",
  cuConCorreo: "Use my email",
  cuSinGoogleTitulo: "We couldn't open Google",
  cuSinGoogleLinea: "Check your connection and try again.",
  cuProbar: "Try again",
  cuSeguirEnPrueba: "Continue in Test, free",
  cuCorreoTitulo: "Sign in with email",
  cuTuCorreo: "Your email",
  cuMandame: "Send the code",
  cuMandando: "Sending the code...",
  cuVolver: "Back",
  cuCorreoMal: "That email is missing something.",
  cuGmail: "With Gmail it's better to sign in with Google.",
  cuSeguirConCorreo: "Continue with email",
  cuCodigoTitulo: "Type the code",
  cuCodigoLinea: "We sent it to {correo}.",
  cuCodigo: "Code",
  cuEntrar: "Sign in",
  cuRevisando: "Checking...",
  cuOtroCodigo: "Send another code",
  cuOtroMandado: "Done, we sent another one.",
  cuTeclaCrear: "Create a passkey",
  cuTeclaSinLlave: "Continue without a passkey",
  cuGuardando: "Saving your passkey...",
  cuGuardada: "Done. Your passkey is saved.",
  cuLlave: "Passkey",
  cuLlaveLista: "Passkey ready",
  cuLlaveFaltaCelular: "Not on this phone yet.",
  cuLlaveFaltaCompu: "Not on this computer yet.",
  cuDolares: "Your digital dollars",
  cuAbrirDolares: "Open my dollars",
};

export const TEXTOS_DE_LA_CUENTA = { es: ES as Readonly<Record<ClaveDeLaCuenta, string>>, en: EN };

/** El texto de una clave en el idioma pedido. */
export const textoDeLaCuenta = (clave: ClaveDeLaCuenta, idioma: "es" | "en"): string => TEXTOS_DE_LA_CUENTA[idioma][clave];

/** Si una clave es de este diccionario. */
export const esClaveDeLaCuenta = (clave: string): clave is ClaveDeLaCuenta => Object.prototype.hasOwnProperty.call(ES, clave);
