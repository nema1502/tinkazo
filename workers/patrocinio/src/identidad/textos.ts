/**
 * Lo que el servicio le dice a la persona, en las dos lenguas: qué saber antes de empezar, cuándo volver si ahora no se puede y qué falta. El
 * sitio lo muestra tal cual: así la fecha la escribe quien sabe cuándo se abren los lugares. En pantalla esto es verificar tu cuenta, con un
 * documento y una selfie. Corto y sin asustar a nadie.
 */
import { DESFASE_BOLIVIA_MS } from "../config";

export interface Texto {
  es: string;
  en: string;
}

const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export type Freno = "persona" | "mes" | "conexion" | "dia" | "hora";

/**
 * Lo que la persona acepta antes de empezar, por versión. Es lo que dice la casilla, tal cual, y con cada intento se guarda cuál fue. Una que no
 * está acá no abre nada. Si el texto cambia, se suma otra versión: las de antes no se tocan, porque hay quien aceptó esas.
 */
export const TEXTOS_ACEPTADOS: Readonly<Record<string, Texto>> = Object.freeze({
  "verificar-2026-12-24": { es: "Acepto que Didit revise mi documento y mi selfie", en: "I agree that Didit checks my ID and my selfie" },
});

/** Antes de empezar: enterarse después de las fotos sería tarde. */
export const TEXTO_ANTES: Texto = Object.freeze({
  es: "Hacelo vos, y todo en este aparato. Si seguís en otro, al terminar entrá ahí con tu cuenta.",
  en: "Do it yourself, all on this device. If you switch to another one, sign in to your account there when you finish.",
});

/** El tope del mes: `abre` es el primer instante del mes que viene en Bolivia. */
export function textoSinLugares(abre: number): Texto {
  const mes = new Date(abre - DESFASE_BOLIVIA_MS).getUTCMonth();
  return {
    es: `¡Se llenó este mes! Volvé el 1 de ${MESES_ES[mes]}.`,
    en: `Full this month! Come back on ${MESES_EN[mes]} 1.`,
  };
}

/** Con las aperturas apagadas a mano: sin una fecha, porque no la hay. */
export const TEXTO_EN_PAUSA: Texto = Object.freeze({
  es: "Por ahora no se verifican cuentas nuevas. Para anotarte y ganar no hace falta.",
  en: "New accounts can't be verified for now. You don't need this to sign up or win.",
});

/** Quien llega de una revisión que abrió otra cuenta. */
export const TEXTO_OTRA_CUENTA: Texto = Object.freeze({
  es: "Esto se empezó desde otra cuenta. Si fuiste vos, salí y entrá con la misma con la que empezaste. Si no era para vos, anulalo y tu nombre no queda ahí.",
  en: "This was started from another account. If that was you, sign out and sign in with the one you started with. If it wasn't meant for you, cancel it and your name won't stay there.",
});

/** Quien llega de Didit sin su sesión: puede ser la persona de la cuenta en otro aparato, o alguien a quien le mandaron el enlace. */
export const TEXTO_SIN_SESION: Texto = Object.freeze({
  es: "Para terminar, entrá con tu cuenta. Si esto no lo empezaste vos, anulalo y tu nombre no queda en otra cuenta.",
  en: "To finish, sign in to your account. If you didn't start this, cancel it and your name won't stay on another account.",
});

/** Salió bien, pero alguna foto se sacó desde una conexión donde no se vio a la persona con su cuenta. */
export const TEXTO_OTRA_CONEXION: Texto = Object.freeze({
  es: "¡Salió bien! Falta un paso: entrá con tu cuenta en el aparato donde sacaste las fotos. Si no podés, empezá de nuevo y hacé todo en uno solo.",
  en: "It worked! One step left: sign in to your account on the device where you took the photos. If you can't, start over and do it all on one device.",
});

/** Lo mismo, a quien ya le pasó este mes: con una conexión que cambia sola pudo haber entrado bien, así que va también la otra salida. */
export const TEXTO_OTRA_VEZ: Texto = Object.freeze({
  es: "¡Salió bien! Entrá con tu cuenta en el aparato donde sacaste las fotos. Si ya lo hiciste, empezá de nuevo con otro wifi.",
  en: "It worked! Sign in to your account on the device where you took the photos. If you already did, start over on another Wi-Fi.",
});

/** Salió bien y no hay con qué saber si fue desde ahí. Volver no lo arregla, así que no se le pide. */
export const TEXTO_SIN_COMPARAR: Texto = Object.freeze({
  es: "Salió bien, pero con esta conexión no pudimos terminar. No es por algo que hiciste. Probá de nuevo con otro wifi, con los datos del celular o con otro navegador.",
  en: "It worked, but we couldn't finish on this connection. You did nothing wrong. Try again on another Wi-Fi, on mobile data or in another browser.",
});

/** Salió bien y en un día no volvió: no es que haya dejado algo sin hacer allá. */
export const TEXTO_NO_VOLVISTE: Texto = Object.freeze({
  es: "Salió bien, pero faltó entrar con tu cuenta al terminar. Empezá de nuevo y hacé todo en un solo aparato.",
  en: "It worked, but you didn't sign in to your account when you finished. Start over and do it all on one device.",
});

/** Salió bien, y en un día entró solo desde una conexión que no es la de las fotos. */
export const TEXTO_OTRO_LUGAR: Texto = Object.freeze({
  es: "Salió bien, pero no pudimos ver que fuera desde el mismo lugar. Empezá de nuevo en un solo aparato y con la misma conexión.",
  en: "It worked, but we couldn't tell it was done from the same place. Start over on one device and one connection.",
});

/** Quien ya gastó sus intentos del mes: `abre` es el primer instante del que viene. */
export function textoDelMes(abre: number): Texto {
  const mes = new Date(abre - DESFASE_BOLIVIA_MS).getUTCMonth();
  return {
    es: `Este mes ya usaste tus intentos. Volvé el 1 de ${MESES_ES[mes]}.`,
    en: `You've used your tries for this month. Come back on ${MESES_EN[mes]} 1.`,
  };
}

export const TEXTO_DEL_FRENO: Readonly<Record<Exclude<Freno, "mes">, Texto>> = Object.freeze({
  persona: { es: "Por hoy ya probaste varias veces. Mañana podés intentar de nuevo.", en: "You've tried a few times today. You can try again tomorrow." },
  conexion: { es: "Hoy ya probaron muchas personas desde esta conexión. Mañana podés intentar de nuevo.", en: "Many people have tried from this connection today. You can try again tomorrow." },
  dia: { es: "¡Se llenó por hoy! Volvé mañana.", en: "Full for today! Come back tomorrow." },
  hora: { es: "Hay mucha gente en este momento. Probá de nuevo en una hora.", en: "Lots of people are here right now. Please try again in an hour." },
});
