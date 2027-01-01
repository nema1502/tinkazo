/**
 * Lo que dice el panel a una empresa que entra con su cuenta de Tinkazo. Las del celular sin clave son las mismas que las de pagar un pack:
 * si cambian acá, cambian allá.
 */
export const TEXTOS_CON_SU_CUENTA = {
  es: {
    prepararCompu: "Prepará esta compu",
    prepararCelular: "Prepará este celular",
    prepararL: "Con tu huella, tu cara o tu clave cerrás la lista el día del sorteo. Es una sola vez.",
    compuNoPuede: "Esta compu no puede cerrar la lista: le falta huella o PIN. Hacelo desde tu celular.",
    seguirCelular: "Seguir en mi celular",
    celularSinClave: "A tu celular le falta una clave",
    celularSinClaveL: "Ponele una en Ajustes, en Seguridad. Después volvé acá y seguís donde estabas.",
    yaLaPuse: "Ya la puse",
    seguirOtroCelular: "Seguir en otro celular",
    enApp: "Abrí esta página en tu navegador para cerrar la lista el día del sorteo.",
    abrirEnNavegador: "Abrir en el navegador",
    escanea: "Escaneá este código con el otro celular. No se lo muestres a nadie más.",
    codigoAlt: "Código para seguir en otro celular",
    sinNombres: "Pediles que escaneen otra vez para ver sus nombres.",
    sesion: "Tu sesión venció.",
    entrar: "Entrar",
    abriendo: "Abriendo tu sorteo",
  },
  en: {
    prepararCompu: "Set up this computer",
    prepararCelular: "Set up this phone",
    prepararL: "You close the list with your fingerprint, face or passcode on the day of the draw. It is a one-time step.",
    compuNoPuede: "This computer cannot close the list: it has no fingerprint or PIN. Do it from your phone.",
    seguirCelular: "Continue on my phone",
    celularSinClave: "Your phone needs a screen lock",
    celularSinClaveL: "Add one in Settings, under Security. Then come back and pick up where you left off.",
    yaLaPuse: "I added it",
    seguirOtroCelular: "Continue on another phone",
    enApp: "Open this page in your browser to close the list on the day of the draw.",
    abrirEnNavegador: "Open in the browser",
    escanea: "Scan this code with the other phone. Do not show it to anyone else.",
    codigoAlt: "Code to continue on another phone",
    sinNombres: "Ask them to scan again to see their names.",
    sesion: "Your session expired.",
    entrar: "Sign in",
    abriendo: "Opening your draw",
  },
} as const;
