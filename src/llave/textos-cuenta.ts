/**
 * Los textos visibles de las pantallas de la llave con el piloto de entrar y Tu cuenta (#662): A4 (la oferta), A5 (primero Google), A6
 * (guardando) y A7 (Listo). En español y en inglés, con el prefijo `lc`. Viajan con el módulo de la llave, como `textos.ts`.
 *
 * La passkey se llama llave de acceso, como la llaman Chrome, Android y Apple (en inglés, passkey), y después tu llave. Nunca aparato,
 * preparar ni sellar así. Cada pantalla en 25 palabras o menos (`vista-cuenta.test.ts`).
 *
 * Reglas (las vigila `src/ingreso/textos-cuenta.test.ts`): las mismas claves en los dos idiomas y en el mismo orden; sin palabras
 * técnicas; en voseo; sin punto y coma, rayas largas, comillas angulares, punto medio ni flechas; y el inglés solo en ASCII.
 */

const ES = {
  // A4, la oferta, recién entrado.
  lcTituloCelular: "Sellá como desbloqueás tu celular",
  lcTituloCompu: "Sellá como desbloqueás tu compu",
  lcLineaCelular: "Con tu huella, tu cara o tu PIN. Tinkazo nunca los ve.",
  lcLineaCompu: "Con tu PIN, tu huella o tu cara. Tinkazo nunca los ve.",
  lcCrear: "Crear llave de acceso",
  lcAhoraNo: "Ahora no",
  // A5, primero Google: antes, o porque pasó el rato con la pantalla abierta, o porque venció justo al tocar.
  lcPrimero: "Primero confirmá con Google que sos vos.",
  lcPorSeguridad: "Por seguridad, confirmá con Google otra vez.",
  lcConfirmado: "Ya confirmaste.",
  // A6, guardando.
  lcGuardandoTitulo: "Guardando tu llave",
  lcGuardandoLinea: "Son unos segundos.",
  lcGuardandoBoton: "Guardando…",
  lcTarda: "Está tardando. Probá de nuevo.",
  lcProbar: "Probar de nuevo",
  lcOtraPestana: "Ya se está guardando en otra pestaña. Seguí ahí.",
  lcCasiListo: "Falta un último paso de nuestro lado. No tenés que hacer nada.",
  lcCerrar: "Cerrar",
  // A7, Listo.
  lcListo: "Listo",
  lcListoNombre: "Listo, {nombre}",
  lcGuardada: "Tu llave quedó guardada.",
  lcQuedan1: "Te queda 1 sorteo oficial.",
  lcQuedanN: "Te quedan {n} sorteos oficiales.",
  lcArmar: "Armar mi sorteo",
} as const;

export type ClaveDeLaLlaveCuenta = keyof typeof ES;

const EN: Readonly<Record<ClaveDeLaLlaveCuenta, string>> = {
  lcTituloCelular: "Seal the way you unlock your phone",
  lcTituloCompu: "Seal the way you unlock your computer",
  lcLineaCelular: "With your fingerprint, face or PIN. Tinkazo never sees them.",
  lcLineaCompu: "With your PIN, fingerprint or face. Tinkazo never sees them.",
  lcCrear: "Create a passkey",
  lcAhoraNo: "Not now",
  lcPrimero: "First, confirm it's you with Google.",
  lcPorSeguridad: "For your safety, confirm with Google again.",
  lcConfirmado: "You're confirmed.",
  lcGuardandoTitulo: "Saving your passkey",
  lcGuardandoLinea: "Just a few seconds.",
  lcGuardandoBoton: "Saving...",
  lcTarda: "It's taking a while. Try again.",
  lcProbar: "Try again",
  lcOtraPestana: "It's already being saved in another tab. Keep going there.",
  lcCasiListo: "One last step on our side. You don't need to do anything.",
  lcCerrar: "Close",
  lcListo: "Done",
  lcListoNombre: "Done, {nombre}",
  lcGuardada: "Your passkey is saved.",
  lcQuedan1: "You have 1 official draw left.",
  lcQuedanN: "You have {n} official draws left.",
  lcArmar: "Set up my draw",
};

export const TEXTOS_DE_LA_LLAVE_CUENTA = { es: ES as Readonly<Record<ClaveDeLaLlaveCuenta, string>>, en: EN };

/** El texto de una clave en el idioma pedido. */
export const textoDeLaLlaveCuenta = (clave: ClaveDeLaLlaveCuenta, idioma: "es" | "en"): string => TEXTOS_DE_LA_LLAVE_CUENTA[idioma][clave];
