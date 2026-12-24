/** Todo lo que se lee en la página, en español y en inglés. */
import type { Tipo } from "./aparato";
import type { Donde } from "./marcas";

export type Idioma = "es" | "en";

export const NOMBRE_DE_LA_HUELLA: Readonly<Record<Idioma, string>> = {
  es: "Prueba de Tinkazo, se puede borrar",
  en: "Tinkazo test, safe to delete",
};

interface Textos {
  titulo: string;
  vamos: string;
  noMueve: string;
  empezar: string;
  empezarCambia: string;
  yaLaHice: string;
  otraVez: string;
  unaMas: string;
  seguir: string;
  anda: Readonly<Record<Tipo, string>>;
  noSePuede: string;
  noSePuedeAparato: string;
  noAsi: string;
  noEsa: string;
  probarAndroid: string;
  probarIos: string;
  probarCompu: string;
  distintas: string;
  letras: string;
  comparar: string;
  noEsCopia: string;
  donde: Readonly<Record<Donde, string>>;
  sinTerminar: string;
  noAparece: string;
  otroAparato: string;
  noDeja: string;
  abrirEnOtro: string;
  mandar: string;
  copiar: string;
  mandarPagina: string;
  copiarPagina: string;
  deNuevo: string;
  copiado: string;
  aMano: string;
  paraElOtro: string;
  invitacion: string;
  invitacionAlOtro: string;
  rTitulo: string;
  rTituloOtro: string;
  rAparato: string;
  rNavegador: string;
  rResultado: string;
  rDonde: string;
  rLetras: string;
  rNoSeSabe: string;
  rAdentro: string;
  rSinLetras: string;
  rAnda: string;
  rNoDa: string;
  rDistintas: string;
  rPrestada: string;
  rNoEsCopia: string;
  rSinTerminar: Readonly<Record<"crear" | "usar", string>>;
  rSinMotivo: string;
  rOtroAparato: string;
}

export const TEXTOS: Readonly<Record<Idioma, Textos>> = {
  es: {
    titulo: "Probar tu huella en Tinkazo",
    vamos: "Vamos a probar tu huella.",
    noMueve: "No mueve dinero.",
    empezar: "Empezar",
    empezarCambia: "Si tocás Empezar, se cambia la huella del otro celular.",
    yaLaHice: "Ya la hice en otro celular",
    otraVez: "Otra vez, para comparar.",
    unaMas: "Una más y listo.",
    seguir: "Seguir",
    anda: { celular: "Anda en este celular.", compu: "Anda en esta compu.", aparato: "Anda en este aparato." },
    noSePuede: "En este celular no se puede. No pasa nada, Tinkazo sigue igual.",
    noSePuedeAparato: "En este aparato no se puede. No pasa nada, Tinkazo sigue igual.",
    noAsi: "Así no se puede. No pasa nada, Tinkazo sigue igual.",
    noEsa: "Esta huella no da la llave acá. No pasa nada, Tinkazo sigue igual.",
    probarAndroid: "Puede andar si abrís esta página en Chrome y guardás la huella con Google.",
    probarIos: "Puede andar si abrís esta página en Safari y guardás la huella en Contraseñas.",
    probarCompu: "Puede andar en tu celular.",
    distintas: "Salieron dos llaves distintas. No pasa nada, Tinkazo sigue igual.",
    letras: "Tus seis letras",
    comparar: "Mirá las letras del otro celular. Si son las mismas, anda.",
    noEsCopia: "Esta huella no llegó de otro celular.",
    donde: {
      google: "Se copia con tu cuenta de Google.",
      apple: "Se copia con tu cuenta de Apple.",
      samsung: "Se copia con tu cuenta de Samsung.",
      otra: "Se copia, pero no sabemos con qué cuenta.",
      "sin-nombre": "Se copia, pero no sabemos con qué cuenta.",
      "todavia-no": "Se puede copiar, pero todavía no se copió.",
      "solo-aca": "Quedó solo en este aparato.",
      "no-se-sabe": "No sabemos dónde quedó guardada.",
    },
    sinTerminar: "No se terminó. Probá otra vez.",
    noAparece: "No se terminó. Si la huella no aparece, puede tardar unos minutos en llegar.",
    otroAparato: "Usaste la huella de otro aparato. Probá con la de este.",
    noDeja: "Este navegador no deja usar la huella.",
    abrirEnOtro: "Abrí esta página en Chrome o en Safari.",
    mandar: "Mandar el resultado",
    copiar: "Copiar el resultado",
    mandarPagina: "Mandar esta página",
    copiarPagina: "Copiar la dirección",
    deNuevo: "Empezar de nuevo",
    copiado: "Copiado. Pegalo en un mensaje.",
    aMano: "Copiá este texto y mandalo.",
    paraElOtro: "Para probar en otro celular tuyo, mandate esta página y tocá ahí Ya la hice en otro celular.",
    invitacion: "Probá tu huella en Tinkazo. No mueve dinero.",
    invitacionAlOtro: "En tu otro celular, abrí esta página y tocá Ya la hice en otro celular.",
    rTitulo: "Prueba de la huella en Tinkazo",
    rTituloOtro: "Prueba de la huella en Tinkazo, en el otro celular",
    rAparato: "Aparato",
    rNavegador: "Navegador",
    rResultado: "Resultado",
    rDonde: "Dónde quedó",
    rLetras: "Seis letras",
    rNoSeSabe: "no se sabe",
    rAdentro: "adentro de otra aplicación",
    rSinLetras: "no hay",
    rAnda: "Anda. Dio siempre la misma llave.",
    rNoDa: "No da la llave.",
    rDistintas: "Dio dos llaves distintas.",
    rPrestada: "Dio una llave. Hay que comparar las letras.",
    rNoEsCopia: "No llegó de otro celular.",
    rSinTerminar: { crear: "No se pudo terminar al crearla.", usar: "No se pudo terminar al usarla." },
    rSinMotivo: "No sabemos por qué.",
    rOtroAparato: "Se usó la huella de otro aparato.",
  },
  en: {
    titulo: "Test your fingerprint on Tinkazo",
    vamos: "Let's test your fingerprint.",
    noMueve: "No money moves.",
    empezar: "Start",
    empezarCambia: "If you tap Start, the fingerprint from the other phone is replaced.",
    yaLaHice: "I already did it on another phone",
    otraVez: "Once more, to compare.",
    unaMas: "One more and done.",
    seguir: "Continue",
    anda: { celular: "It works on this phone.", compu: "It works on this computer.", aparato: "It works on this device." },
    noSePuede: "It does not work on this phone. That's fine, Tinkazo stays the same.",
    noSePuedeAparato: "It does not work on this device. That's fine, Tinkazo stays the same.",
    noAsi: "It does not work this way. That's fine, Tinkazo stays the same.",
    noEsa: "This fingerprint does not give the key here. That's fine, Tinkazo stays the same.",
    probarAndroid: "It may work if you open this page in Chrome and save the fingerprint with Google.",
    probarIos: "It may work if you open this page in Safari and save the fingerprint in Passwords.",
    probarCompu: "It may work on your phone.",
    distintas: "It gave two different keys. That's fine, Tinkazo stays the same.",
    letras: "Your six letters",
    comparar: "Look at the letters on the other phone. If they are the same, it works.",
    noEsCopia: "This fingerprint did not come from another phone.",
    donde: {
      google: "It is copied with your Google account.",
      apple: "It is copied with your Apple account.",
      samsung: "It is copied with your Samsung account.",
      otra: "It is copied, but we do not know with which account.",
      "sin-nombre": "It is copied, but we do not know with which account.",
      "todavia-no": "It can be copied, but it has not been copied yet.",
      "solo-aca": "It stayed only on this device.",
      "no-se-sabe": "We do not know where it was saved.",
    },
    sinTerminar: "It did not finish. Try again.",
    noAparece: "It did not finish. If the fingerprint does not show up, it can take a few minutes to arrive.",
    otroAparato: "You used the fingerprint of another device. Try with the one on this device.",
    noDeja: "This browser does not let you use your fingerprint.",
    abrirEnOtro: "Open this page in Chrome or Safari.",
    mandar: "Send the result",
    copiar: "Copy the result",
    mandarPagina: "Send this page",
    copiarPagina: "Copy the address",
    deNuevo: "Start over",
    copiado: "Copied. Paste it into a message.",
    aMano: "Copy this text and send it.",
    paraElOtro: "To test on another phone of yours, send yourself this page and tap I already did it on another phone there.",
    invitacion: "Test your fingerprint on Tinkazo. No money moves.",
    invitacionAlOtro: "On your other phone, open this page and tap I already did it on another phone.",
    rTitulo: "Fingerprint test on Tinkazo",
    rTituloOtro: "Fingerprint test on Tinkazo, on the other phone",
    rAparato: "Device",
    rNavegador: "Browser",
    rResultado: "Result",
    rDonde: "Where it was saved",
    rLetras: "Six letters",
    rNoSeSabe: "unknown",
    rAdentro: "inside another app",
    rSinLetras: "none",
    rAnda: "It works. It always gave the same key.",
    rNoDa: "It does not give the key.",
    rDistintas: "It gave two different keys.",
    rPrestada: "It gave a key. The letters have to be compared.",
    rNoEsCopia: "It did not come from another phone.",
    rSinTerminar: { crear: "It could not finish while creating it.", usar: "It could not finish while using it." },
    rSinMotivo: "We do not know why.",
    rOtroAparato: "The fingerprint of another device was used.",
  },
};
