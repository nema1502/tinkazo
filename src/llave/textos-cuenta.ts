/**
 * Los textos visibles de las pantallas de la llave con el piloto de entrar y Tu cuenta (#662): A4 (la oferta), A5 (primero Google), A6
 * (guardando) y A7 (Listo). En español y en inglés, con el prefijo `lc`. Viajan con el módulo de la llave, como `textos.ts`.
 *
 * La passkey se llama llave de acceso, como la llaman Chrome, Android y Apple (en inglés, passkey), y después tu llave. Nunca aparato,
 * preparar ni sellar así, y el título de la oferta no dice sellar. Cada pantalla en 25 palabras o menos (`vista-cuenta.test.ts`).
 *
 * Reglas (las vigila `src/ingreso/textos-cuenta.test.ts`): las mismas claves en los dos idiomas y en el mismo orden; sin palabras
 * técnicas; en voseo; sin punto y coma, rayas largas, comillas angulares, punto medio ni flechas; y el inglés solo en ASCII.
 */

import { textoDeLaLlave, type ClaveDeLaLlave } from "./textos";

const ES = {
  // A4, la oferta, recién entrado.
  lcTituloCelular: "Usá tu huella o tu PIN",
  lcTituloCompu: "Usá tu PIN o tu huella",
  lcLineaCelular: "Es tu llave de acceso. Tinkazo nunca la ve.",
  lcLineaCompu: "Es tu llave de acceso. Tinkazo nunca la ve.",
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
  lcCasiListo: "Falta un paso de nuestro lado. Probá de nuevo en unos minutos.",
  lcCerrar: "Cerrar",
  lcEntendido: "Entendido",
  // A7, Listo.
  lcListo: "Listo",
  lcListoNombre: "Listo, {nombre}",
  lcGuardada: "Tu llave quedó guardada.",
  lcQuedan1: "Te queda 1 sorteo oficial.",
  lcQuedanN: "Te quedan {n} sorteos oficiales.",
  lcArmar: "Armar mi sorteo",
  // A7 cuando la cuenta de antes de este navegador es de otro correo y no se unió: sus sorteos siguen con ese correo.
  lcOtroCorreo: "Tus sorteos de antes siguen con tu otro correo.",
  // Al guardar la llave, cancelar el aviso del sistema (F1): no se creó, y nada de desbloqueo (#694).
  lcNoSeCreo: "No se creó tu llave de acceso",
  lcProbaCuandoQuieras: "Probá de nuevo cuando quieras.",
  // Los de siempre de la llave que hablan de preparar el aparato o de elegir tu cuenta, dichos con la llave (`EN_LUGAR_DE`).
  lcConfirmaConGoogle: "Confirmá con Google que sos vos.",
  lcTardo: "Tardó demasiado. Confirmá con Google otra vez.",
  lcHuerfanaLinea: "Quedó acá una llave que no sirve, con el nombre {nombre}.",
  lcHuerfanaDetalle: "Es la de las {hora}, termina en {fin}. Borrala desde las contraseñas de tu celular o tu compu.",
  lcTopeTitulo: "Por ahora no podemos crear más llaves",
  lcTopeDia: "Ya creaste una llave hace poco",
  lcTopeMes: "Ya creaste varias llaves este último mes",
  lcTopeFalta: "Vas a poder crear otra en {tiempo}. Mientras tanto podés sellar de otra forma.",
  lcTopeHora: "Hay mucha gente creando su llave",
  lcTopeConexion: "Ya se crearon varias llaves con esta conexión",
  lcTopeVarias: "Ya creaste varias llaves",
  lcTopeVariasLinea: "Usá una de ellas. Mientras tanto podés sellar de otra forma.",
  lcPerdidaLinea: "Podés crearla otra vez, o sellar de otra forma.",
  lcAjenaTitulo: "Acá se está guardando la llave de alguien más",
  lcDondeEsta: "Dónde está tu llave",
  lcSacar: "Sacar la llave de acá",
  lcSacarTitulo: "Confirmá que querés sacar la llave",
  lcSacarLinea: "Confirmá con Google. Con esta llave ya no se va a poder sellar.",
  lcSacada: "Listo. Con esa llave ya no se puede sellar.",
  lcPremios: "Los premios en dólares se pagan desde tus dólares digitales.",
  // Los sorteos gratis que ya pidió la cuenta de antes: la cuenta a la vista es una sola, nada de otra cuenta.
  lcRegaloOtro: "Tus sorteos gratis ya los recibiste antes.",
  lcRegaloOtroMes: "Tus sorteos gratis llegan a tu cuenta de antes. Los de cada mes se piden entrando con ella.",
} as const;

export type ClaveDeLaLlaveCuenta = keyof typeof ES;

const EN: Readonly<Record<ClaveDeLaLlaveCuenta, string>> = {
  lcTituloCelular: "Use your fingerprint or PIN",
  lcTituloCompu: "Use your PIN or fingerprint",
  lcLineaCelular: "It's your passkey. Tinkazo never sees it.",
  lcLineaCompu: "It's your passkey. Tinkazo never sees it.",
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
  lcCasiListo: "One step left on our side. Try again in a few minutes.",
  lcCerrar: "Close",
  lcEntendido: "Got it",
  lcListo: "Done",
  lcListoNombre: "Done, {nombre}",
  lcGuardada: "Your passkey is saved.",
  lcQuedan1: "You have 1 official draw left.",
  lcQuedanN: "You have {n} official draws left.",
  lcArmar: "Set up my draw",
  lcOtroCorreo: "Your earlier draws stay with your other email.",
  lcNoSeCreo: "Your passkey wasn't created",
  lcProbaCuandoQuieras: "Try again whenever you like.",
  lcConfirmaConGoogle: "Confirm with Google that it's you.",
  lcTardo: "That took too long. Confirm with Google again.",
  lcHuerfanaLinea: "A passkey that doesn't work was left here, named {nombre}.",
  lcHuerfanaDetalle: "It's the one from {hora}, ending in {fin}. Delete it from your phone or computer passwords.",
  lcTopeTitulo: "We can't create more passkeys right now",
  lcTopeDia: "You created a passkey not long ago",
  lcTopeMes: "You already created several passkeys this past month",
  lcTopeFalta: "You'll be able to create another one in {tiempo}. Meanwhile you can seal another way.",
  lcTopeHora: "Many people are creating their passkey",
  lcTopeConexion: "Several passkeys were already created on this connection",
  lcTopeVarias: "You already created several passkeys",
  lcTopeVariasLinea: "Use one of them. Meanwhile you can seal another way.",
  lcPerdidaLinea: "You can create it again, or seal another way.",
  lcAjenaTitulo: "A passkey for someone else is being saved here",
  lcDondeEsta: "Where your passkey is",
  lcSacar: "Remove the passkey from here",
  lcSacarTitulo: "Confirm you want to remove the passkey",
  lcSacarLinea: "Confirm with Google. This passkey won't seal anymore.",
  lcSacada: "Done. That passkey can't seal anymore.",
  lcPremios: "Prizes in dollars are paid from your digital dollars.",
  lcRegaloOtro: "You already got your free draws before.",
  lcRegaloOtroMes: "Your free draws go to your earlier account. Ask for each month's draws by signing in with it.",
};

export const TEXTOS_DE_LA_LLAVE_CUENTA = { es: ES as Readonly<Record<ClaveDeLaLlaveCuenta, string>>, en: EN };

/**
 * Con el piloto, los textos de siempre de la llave (`textos.ts`) que hablan de preparar el aparato o de elegir tu cuenta: en su lugar,
 * los del piloto. Los usan todas las pantallas de la llave y el panel de Tu cuenta (`palabras-del-piloto.test.ts` recorre todos).
 */
const EN_LUGAR_DE: Readonly<Partial<Record<ClaveDeLaLlave, ClaveDeLaLlaveCuenta>>> = {
  llP0aLinea: "lcConfirmaConGoogle",
  llErrOtraVez: "lcTardo",
  llP0TituloCelular: "lcTituloCelular",
  llP0TituloCompu: "lcTituloCompu",
  llP0BotonCelular: "lcCrear",
  llP0BotonCompu: "lcCrear",
  llP2TituloCelular: "lcGuardandoTitulo",
  llP2TituloCompu: "lcGuardandoTitulo",
  llP2Ocupado: "lcGuardandoBoton",
  llP2OtraPestana: "lcOtraPestana",
  llHuerfanaLinea: "lcHuerfanaLinea",
  llHuerfanaDetalle: "lcHuerfanaDetalle",
  llF4aTitulo: "lcTopeTitulo",
  llF4aDiaTitulo: "lcTopeDia",
  llF4aMesTitulo: "lcTopeMes",
  llF4aFalta: "lcTopeFalta",
  llF4aHoraTitulo: "lcTopeHora",
  llF4aConexionTitulo: "lcTopeConexion",
  llF4cTitulo: "lcTopeVarias",
  llF4cLinea: "lcTopeVariasLinea",
  llF5bPerdidaLinea: "lcPerdidaLinea",
  llOtraCuentaTitulo: "lcAjenaTitulo",
  llPanelAparatos: "lcDondeEsta",
  llYaNoUso: "lcSacar",
  llYaNoUsoTitulo: "lcSacarTitulo",
  llYaNoUsoLinea: "lcSacarLinea",
  llYaNoUsoHecho: "lcSacada",
  // Nada de la cuenta de siempre: la cuenta es una sola, y la plata son Tus dólares digitales.
  llCuentaDeSiempreOtra: "lcOtroCorreo",
  llPanelPremios: "lcPremios",
  llRegaloOtro: "lcRegaloOtro",
  llRegaloOtroMes: "lcRegaloOtroMes",
};

/** El texto de una clave de siempre de la llave: con el piloto, el del piloto si lo hay. */
export function textoDeLaLlaveConPiloto(clave: ClaveDeLaLlave, idioma: "es" | "en", piloto: boolean): string {
  const delPiloto = piloto ? EN_LUGAR_DE[clave] : undefined;
  return delPiloto ? textoDeLaLlaveCuenta(delPiloto, idioma) : textoDeLaLlave(clave, idioma);
}

/** El texto de una clave en el idioma pedido. */
export const textoDeLaLlaveCuenta = (clave: ClaveDeLaLlaveCuenta, idioma: "es" | "en"): string => TEXTOS_DE_LA_LLAVE_CUENTA[idioma][clave];
