/**
 * Los textos visibles del ingreso propio (#557), en español y en inglés, con el prefijo `in`.
 *
 * Viven acá y no en `src/i18n.ts` a propósito, como los de la llave: el diccionario grande viaja en la entrada de la
 * herramienta, y sumarle una clave cambia el armado sin la bandera. Con `VITE_INGRESO_PROPIO` apagada nada de este archivo
 * viaja, y el sitio queda igual byte por byte.
 *
 * Reglas (las vigila `textos.test.ts`): las mismas claves en los dos idiomas y en el mismo orden; sin palabras técnicas; en
 * voseo; sin punto y coma, rayas largas, comillas angulares, punto medio ni flechas; y el inglés solo en ASCII.
 *
 * Si el servicio cuenta el evento entero como uno (`src/evento-textos.ts`), las que nombran los sorteos del mes o los que se suman
 * dicen eventos (`CON_EVENTOS`).
 */
import { hablaDeEventos } from "../evento-cuenta";

const ES = {
  // La ventana de entrar.
  inTitulo: "Entrá con tu cuenta de Google",
  inLinea: "En Oficial cada sorteo queda guardado y cualquiera lo puede comprobar.",
  inEspera: "Un momento…",
  inEntrando: "Entrando…",
  inTerminos: "Al continuar aceptás los {terminos}.",
  inTerminosEnlace: "términos",
  inTerminosEnlaceAria: "Términos, en otra pestaña",
  inMasFormas: "Más formas de entrar",
  inNoSePudo: "No pudimos entrar. Probá de nuevo.",
  inProbar: "Probar de nuevo",
  inSinInternet: "No tenés internet. Cuando vuelva, tocá Probar de nuevo.",
  inSinInternetGoogle: "No tenés internet. Cuando vuelva, tocá otra vez Continuar con Google.",
  inGoogleNoAbre: "¿No se abrió Google? Dejá que tu navegador abra su ventana y tocá otra vez Continuar con Google.",
  inOtraCuenta: "Esa no es la cuenta con la que entraste. Elegí la misma.",
  // El navegador de una app, al entrar.
  inAppTitulo: "Abrí Tinkazo en tu navegador",
  inAppLinea: "Google no deja entrar desde esta app. Abrí esta página en tu navegador.",
  inAppLineaCorreo: "Google no deja entrar desde esta app. Abrí esta página en tu navegador, o entrá acá con tu correo.",
  inAppConCorreo: "Con mi correo",
  inAppCopiar: "Copiar el enlace",
  inAppCopiado: "Listo, copiado. Pegalo en Chrome o Safari.",
  inAppNoCopio: "No se pudo copiar. Mantené apretado el enlace de abajo para copiarlo.",
  inAppEnlace: "El enlace de esta página",
  // La sesión por vencer, al abrir la herramienta.
  inRenovarTitulo: "Confirmá que sos vos",
  inRenovarLinea: "Para seguir adentro otros 30 días, elegí tu cuenta de Google.",
  inAhoraNo: "Ahora no",
  // La tecla de sellar, antes del toque.
  inTeclaPreparar: "Elegir tu cuenta para sellar",
  inTeclaCampana: "Elegir tu cuenta para sellar esta lista",
  inTeclaCelular: "Preparar este celular",
  inTeclaCompu: "Preparar esta compu",
  inTeclaNavegador: "Abrí Tinkazo en tu navegador",
  inTeclaRecibir: "Recibir mis sorteos del mes",
  inTeclaSumar: "Sumar sorteos",
  inTeclaPrueba: "Sortear en Prueba",
  inTeclaRetomando: "Retomando tu cuenta…",
  // Con la cuenta que se cerró en otra pestaña y sigue en esta por algo sin terminar.
  inTeclaGuardarAnterior: "Guardar el sorteo anterior",
  inTeclaGuardandoAnterior: "Guardando el sorteo anterior…",
  // Junto a la tecla.
  inCelularListo: "Listo. Ya podés sellar con este celular.",
  inCompuListo: "Listo. Ya podés sellar con esta compu.",
  inSinRedLinea: "Parece que no hay conexión. Podés probar igual.",
  inRetomandoLinea: "Estamos retomando tu cuenta. Un momento.",
  inNoLeimos: "No pudimos retomar tu cuenta. Revisá tu conexión y probá de nuevo.",
  inNoBajo: "No pudimos preparar tu desbloqueo. Revisá tu conexión y tocá Sellar otra vez.",
  inCuponNoAhora: "Ahora no se puede usar un cupón. Probá de nuevo más tarde.",
  inCampanaCuenta: "Esta lista es de una campaña y se sella con tu cuenta de Google.",
  inNoAbrio: "No pudimos abrir esto. Revisá tu conexión y probá de nuevo.",
  inSesionTermino: "Tu sesión terminó. Entrá de nuevo para sellar.",
  inCerradaGuardar: "Esta cuenta ya se cerró en otra pestaña. Guardá el sorteo anterior y después entrá de nuevo para sellar.",
  inCerradaNoSePudo: "Todavía no se pudo guardar el sorteo anterior. Si seguís sin guardarlo, queda en Mis sorteos de la cuenta que se cerró.",
  inSeguirSinGuardar: "Seguir sin guardarlo",
  inCerradaEspera: "Esta cuenta ya se cerró en otra pestaña. Cuando termine lo que quedó en esta, entrá de nuevo para sellar.",
  inRetomandoTarda: "Tu cuenta tarda en volver. Podés probar de nuevo o armar la lista mientras tanto.",
  // La llave de este aparato quedó marcada perdida desde otro aparato: se dice al abrir la herramienta, antes del toque (#608).
  inPerdidaCelular: "Este celular ya no puede sellar. Podés prepararlo otra vez.",
  inPerdidaCompu: "Esta compu ya no puede sellar. Podés prepararla otra vez.",
  // Lo mismo cuando la tecla ofrece otra cosa que preparar el aparato (Ahora no, o un aparato sin bloqueo de pantalla).
  inPerdidaCelularSola: "Este celular ya no puede sellar.",
  inPerdidaCompuSola: "Esta compu ya no puede sellar.",
  // Recibir mis sorteos del mes, junto a la tecla.
  inRecibiendo: "Pidiendo tus sorteos del mes…",
  inRegaloListo: "Listo. Ya tenés tus sorteos del mes.",
  inRegaloYa: "Los sorteos de este mes ya los recibiste.",
  inRegaloLleno: "Ahora no hay sorteos del mes para dar. Probá más tarde.",
  inRegaloNoSalio: "No pudimos pedir tus sorteos del mes. Revisá tu conexión y probá de nuevo.",
  // Tu cuenta.
  inCuentaTitulo: "Tu cuenta",
  inSalir: "Salir o cambiar de cuenta",
  inVolver: "Volver",
  // Lo que le queda, dicho una sola vez (#854): lo chico y, abajo, el número en grande.
  inTeQueda: "Te queda",
  inTeQuedan: "Te quedan",
  inCuantos1: "1 sorteo",
  inCuantosN: "{n} sorteos",
  inNoTeQuedan: "No te quedan sorteos",
  inDeRegalo: "Tenés sorteos de regalo",
  inEventoAbierto: "Tu evento de hoy sigue abierto",
  inNoVimos: "No pudimos ver tus sorteos",
  // El servicio pide confirmar quién es: para qué, y el botón dice que es Google.
  inParaVerlos: "Para ver cuántos sorteos te quedan",
  inRecibirPrimeros: "Recibir mis sorteos gratis",
  // Este aparato, chico y abajo, con los demás a un toque.
  inEsteCelularListo: "Este celular ya está listo para sortear",
  inEstaCompuLista: "Esta compu ya está lista para sortear",
  inTusAparatos: "Tus aparatos",
  // Las puertas de Tu cuenta: dos palabras cada una.
  inMisSorteos: "Mis sorteos",
  inMisDolares: "Mis dólares",
  // Al tocar Mis dólares, y no antes: qué va a pasar. No dice que haya dólares, porque no se sabe, y dice cómo se vuelve.
  // Debajo de la línea va su correo, para que elija ese y no otro.
  inPlataLinea: "Los dólares se abren aparte, con Google. Elegí esta misma cuenta.",
  inPlataVolver: "Tus sorteos siguen guardados. Para volver a ellos, salí y entrá de nuevo.",
  inPlataDespues: "Los dólares se pueden abrir cuando termine el sorteo.",
  inPlataEntrar: "Entrar con Google",
  // Mientras no esté la puerta Soy una empresa: por dónde se llega a las campañas.
  inPlataCampanas: "Si tenés campañas, también se abren con esa cuenta.",
  // En la puerta Mis sorteos, si le faltan los de una cuenta de antes: ahí adentro está cómo traerlos.
  inFaltanAlgunos: "Faltan algunos",
  // El premio y el pago: el botón que abre la cuenta del proveedor, donde está la plata. No es el de la tecla.
  inAbrirTuCuenta: "Elegir mi cuenta de Google",
  // Otra forma de sellar: la cuenta del proveedor, con su nombre porque ahí actúa (#694). Si este aparato se puede preparar, el texto lo
  // dice primero. Si no, el texto es `conLaCuentaDelProveedor` de `src/i18n.ts`.
  inProveedorTitulo: "Otra forma de sellar",
  inProveedorOCelular: "Prepará este celular y sellá con tu huella o tu PIN. O seguí con tu cuenta de Pollar, en su propia ventana de Google.",
  inProveedorOCompu: "Prepará esta compu y sellá con tu huella o tu PIN. O seguí con tu cuenta de Pollar, en su propia ventana de Google.",
  inProveedorSeguir: "Seguir con Pollar",
  // Mis sorteos: un sorteo de una cuenta de antes que se selló con esa cuenta.
  inGuardarConLaDeAntes: "Este sorteo se termina de guardar con tu cuenta de siempre.",
  inAbrirLaDeAntes: "Elegir mi cuenta de siempre",
  // Mis sorteos y Tu cuenta: hay otra cuenta de antes de la persona que todavía no se unió.
  inPorUnir: "Algunos de tus sorteos de antes están en tu cuenta de siempre.",
  // El resultado: pagar un premio.
  inPagarConTuCuenta: "El premio se paga desde tu cuenta de Google.",
  // El resultado: la cuenta que paga tarda en volver, con Probar de nuevo y el botón que la elige.
  inPagarTarda: "Tu cuenta de Google tarda en abrir. Podés probar de nuevo o elegirla.",
  // Quien ganó un premio y está adentro con el ingreso propio.
  inPremioConTuCuenta: "Tu premio llega a tu cuenta de Google.",
} as const;

export type ClaveDelIngreso = keyof typeof ES;

const EN: Readonly<Record<ClaveDelIngreso, string>> = {
  inTitulo: "Sign in with your Google account",
  inLinea: "In Live mode every draw is kept on record and anyone can check it.",
  inEspera: "One moment...",
  inEntrando: "Signing in...",
  inTerminos: "By continuing you accept the {terminos}.",
  inTerminosEnlace: "terms",
  inTerminosEnlaceAria: "Terms, in a new tab",
  inMasFormas: "More ways to sign in",
  inNoSePudo: "We could not sign you in. Try again.",
  inProbar: "Try again",
  inSinInternet: "You are offline. When you are back online, tap Try again.",
  inSinInternetGoogle: "You are offline. When you are back online, tap Continue with Google again.",
  inGoogleNoAbre: "Google did not open? Let your browser open its window, then tap Continue with Google again.",
  inOtraCuenta: "That is not the account you signed in with. Choose the same one.",
  inAppTitulo: "Open Tinkazo in your browser",
  inAppLinea: "Google does not allow signing in from this app. Open this page in your browser.",
  inAppLineaCorreo: "Google does not allow signing in from this app. Open this page in your browser, or sign in here with your email.",
  inAppConCorreo: "With my email",
  inAppCopiar: "Copy the link",
  inAppCopiado: "Done, copied. Paste it in Chrome or Safari.",
  inAppNoCopio: "It could not be copied. Press and hold the link below to copy it.",
  inAppEnlace: "This page's link",
  inRenovarTitulo: "Confirm it's you",
  inRenovarLinea: "To stay signed in for another 30 days, choose your Google account.",
  inAhoraNo: "Not now",
  inTeclaPreparar: "Choose your account to seal",
  inTeclaCampana: "Choose your account to seal this list",
  inTeclaCelular: "Set up this phone",
  inTeclaCompu: "Set up this computer",
  inTeclaNavegador: "Open Tinkazo in your browser",
  inTeclaRecibir: "Get my draws for this month",
  inTeclaSumar: "Add draws",
  inTeclaPrueba: "Run it in Test",
  inTeclaRetomando: "Getting your account back...",
  inTeclaGuardarAnterior: "Save the previous draw",
  inTeclaGuardandoAnterior: "Saving the previous draw...",
  inCelularListo: "Done. You can seal with this phone now.",
  inCompuListo: "Done. You can seal with this computer now.",
  inSinRedLinea: "It looks like there is no connection. You can try anyway.",
  inRetomandoLinea: "Getting your account back. One moment.",
  inNoLeimos: "We could not get your account back. Check your connection and try again.",
  inNoBajo: "We could not get your unlock ready. Check your connection and tap Seal again.",
  inCuponNoAhora: "You cannot use a coupon right now. Try again later.",
  inCampanaCuenta: "This list is from a campaign and is sealed with your Google account.",
  inNoAbrio: "We could not open this. Check your connection and try again.",
  inSesionTermino: "Your session ended. Sign in again to seal.",
  inCerradaGuardar: "This account was already closed in another tab. Save the previous draw, then sign in again to seal.",
  inCerradaNoSePudo: "The previous draw could not be saved yet. If you go on without saving it, it stays in My draws of the account that was closed.",
  inSeguirSinGuardar: "Go on without saving it",
  inCerradaEspera: "This account was already closed in another tab. When what is left in this one ends, sign in again to seal.",
  inRetomandoTarda: "Your account is taking a while to come back. You can try again or build the list meanwhile.",
  inPerdidaCelular: "This phone can no longer seal. You can set it up again.",
  inPerdidaCompu: "This computer can no longer seal. You can set it up again.",
  inPerdidaCelularSola: "This phone can no longer seal.",
  inPerdidaCompuSola: "This computer can no longer seal.",
  inRecibiendo: "Getting your draws for this month...",
  inRegaloListo: "Done. You have your draws for this month.",
  inRegaloYa: "You already got this month's draws.",
  inRegaloLleno: "There are no monthly draws to give right now. Try again later.",
  inRegaloNoSalio: "We could not get your draws for this month. Check your connection and try again.",
  inCuentaTitulo: "Your account",
  inSalir: "Sign out or switch accounts",
  inVolver: "Back",
  inTeQueda: "You have",
  inTeQuedan: "You have",
  inCuantos1: "1 draw left",
  inCuantosN: "{n} draws left",
  inNoTeQuedan: "You have no draws left",
  inDeRegalo: "You have free draws waiting",
  inEventoAbierto: "Today's event is still open",
  inNoVimos: "We could not see your draws",
  inParaVerlos: "To see how many draws you have left",
  inRecibirPrimeros: "Get my free draws",
  inEsteCelularListo: "This phone is ready to run draws",
  inEstaCompuLista: "This computer is ready to run draws",
  inTusAparatos: "Your devices",
  inMisSorteos: "My draws",
  inMisDolares: "My dollars",
  inPlataLinea: "Dollars open separately, with Google. Choose this same account.",
  inPlataVolver: "Your draws stay saved. To go back to them, sign out and sign in again.",
  inPlataDespues: "Dollars can be opened when the draw ends.",
  inPlataEntrar: "Sign in with Google",
  inPlataCampanas: "If you have campaigns, that account opens them too.",
  inFaltanAlgunos: "Some missing",
  inAbrirTuCuenta: "Choose my Google account",
  inProveedorTitulo: "Another way to seal",
  inProveedorOCelular: "Set up this phone and seal with your fingerprint or PIN. Or continue with your Pollar account, in its own Google window.",
  inProveedorOCompu: "Set up this computer and seal with your fingerprint or PIN. Or continue with your Pollar account, in its own Google window.",
  inProveedorSeguir: "Continue with Pollar",
  inGuardarConLaDeAntes: "This draw finishes saving with your usual account.",
  inAbrirLaDeAntes: "Choose my usual account",
  inPorUnir: "Some of your earlier draws are in your usual account.",
  inPagarConTuCuenta: "The prize is paid from your Google account.",
  inPagarTarda: "Your Google account is taking a while to open. You can try again or choose it.",
  inPremioConTuCuenta: "Your prize goes to your Google account.",
};

/** Las que cuentan sorteos, dichas en eventos. */
export const CON_EVENTOS: Readonly<Record<"es" | "en", Partial<Record<ClaveDelIngreso, string>>>> = {
  es: {
    inTeclaRecibir: "Dame mis eventos del mes",
    inTeclaSumar: "Sumar eventos",
    inRecibiendo: "Pidiendo tus eventos del mes…",
    inRegaloListo: "Listo. Ya tenés tus eventos del mes.",
    inRegaloYa: "Los eventos de este mes ya los recibiste.",
    inRegaloLleno: "Ahora no hay eventos del mes para dar. Probá más tarde.",
    inRegaloNoSalio: "No pudimos pedir tus eventos del mes. Revisá tu conexión y probá de nuevo.",
    inCuantos1: "1 evento",
    inCuantosN: "{n} eventos",
    inNoTeQuedan: "No te quedan eventos",
    inDeRegalo: "Tenés eventos de regalo",
    inNoVimos: "No pudimos ver tus eventos",
    inParaVerlos: "Para ver cuántos eventos te quedan",
    inRecibirPrimeros: "Recibir mis eventos gratis",
  },
  en: {
    inTeclaRecibir: "Get my events for this month",
    inTeclaSumar: "Add events",
    inRecibiendo: "Getting your events for this month...",
    inRegaloListo: "Done. You have your events for this month.",
    inRegaloYa: "You already got this month's events.",
    inRegaloLleno: "There are no monthly events to give right now. Try again later.",
    inRegaloNoSalio: "We could not get your events for this month. Check your connection and try again.",
    inCuantos1: "1 event left",
    inCuantosN: "{n} events left",
    inNoTeQuedan: "You have no events left",
    inDeRegalo: "You have free events waiting",
    inNoVimos: "We could not see your events",
    inParaVerlos: "To see how many events you have left",
    inRecibirPrimeros: "Get my free events",
  },
};

export const TEXTOS_DEL_INGRESO = { es: ES as Readonly<Record<ClaveDelIngreso, string>>, en: EN };

/** El texto de una clave en el idioma pedido. */
export const textoDelIngreso = (clave: ClaveDelIngreso, idioma: "es" | "en"): string =>
  (hablaDeEventos() ? CON_EVENTOS[idioma][clave] : undefined) ?? TEXTOS_DEL_INGRESO[idioma][clave];
