/**
 * Lo que se lee al verificar la cuenta (#849), en los dos idiomas: acá lo de Tu cuenta y el renglón, y en `textos-ventana.ts` lo
 * de la ventana, que baja con ella. Viajan con esta carpeta y no con los textos de todo el sitio.
 *
 * **Las palabras.** La cuenta se verifica y el sorteo se comprueba, nunca al revés. La invitación habla de lo que se abre. Lo que hace falta
 * se dice recién antes de empezar, corto y claro: un documento y una selfie, y ninguna otra palabra para eso.
 *
 * Donde hay varias frases, la primera es sin ningún juego para abrir, la segunda con uno y la tercera con más (`segun`): nunca se nombra
 * algo que todavía no está. Lo que escribe el servicio (los topes y las fechas) se muestra tal cual.
 */
import { getLang } from "../i18n";
import type { Dia, EnLosDos } from "./estado";
import { losQueSeAbren } from "./juegos";

export const T = {
  t: ["Verificá tu cuenta", "Verify your account"],
  p: [
    ["Estrená tu prendedor.", "Abrí un juego nuevo y estrená tu prendedor.", "Abrí juegos nuevos y estrená tu prendedor."],
    ["Get your pin.", "Open a new game and get your pin.", "Open new games and get your pin."],
  ],
  vamos: ["¡Vamos!", "Let's go!"],
  no: ["Ahora no", "Not now"],
  casi: ["¡Ya casi!", "Almost there!"],
  casip: ["Seguí en lo tuyo, te avisamos.", "Keep going, we'll tell you."],
  mitad: ["Quedó a la mitad", "You stopped halfway"],
  // Con su enlace todavía bueno. Vencido, o si se dejó allá, seguir es empezar otra: no se promete que siga donde estaba.
  mitadp: ["Seguí donde quedaste.", "Pick up where you left off."],
  mitad2p: ["Se empieza de nuevo.", "You start over."],
  seguir: ["Seguir", "Continue"],
  conf: ["Cuenta verificada", "Account verified"],
  cambiar: ["Cambiar o borrar", "Change or delete"],
  sinNombre: ["Tu nombre no se muestra", "Your name isn't shown"],
  poner: ["Poner mi nombre", "Add my name"],
  borrarTodo: ["Borrar todo", "Delete everything"],
  volver: ["Falta un paso", "One step left"],
  volverp: ["Entrá con tu cuenta donde sacaste las fotos.", "Sign in on the device where you took the photos."],
  volver2: ["Una vez más", "One more time"],
  volver2p: ["Probá de nuevo con otra conexión.", "Try again on another connection."],
  renglon: [
    ["¿Un prendedor nuevo? Verificá tu cuenta", "¿Una carrera de noche? Verificá tu cuenta", "¿Dos carreras nuevas? Verificá tu cuenta"],
    ["A new pin? Verify your account", "A night race? Verify your account", "Two new races? Verify your account"],
  ],
} as const;

export type Clave = keyof typeof T;
/** El español y el inglés. Con tres frases adentro, según cuántos juegos se abren. */
export type EnDos = readonly [string | readonly string[], string | readonly string[]];

export const idioma = (): "es" | "en" => (getLang() === "en" ? "en" : "es");

/** La frase en el idioma de la página, y la que va para los juegos que hay. */
export function segun(dos: EnDos, cuantos = losQueSeAbren().length): string {
  const x = dos[idioma() === "en" ? 1 : 0];
  return typeof x === "string" ? x : (x[Math.min(cuantos, 2)] as string);
}
export const tx = (clave: Clave): string => segun(T[clave]);

const MESES = [
  ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
] as const;

/** El mes de un día, su nombre y el día del mes, sin pasar por la hora del aparato: el día ya viene en la de Bolivia. */
export function partesDe(dia: Dia): { mes: string; numero: number; ano: string } {
  const [ano = "", mes = "1", d = "1"] = dia.split("-");
  return { mes: MESES[idioma() === "en" ? 1 : 0][Number(mes) - 1] ?? "", numero: Number(d), ano };
}

/** `1 de enero`, `January 1`. */
export const fecha = (dia: Dia): string => {
  const { mes, numero } = partesDe(dia);
  return idioma() === "en" ? `${mes} ${numero}` : `${numero} de ${mes}`;
};

/** `Diciembre de 2026`, `December 2026`. */
export const mesYAno = (dia: Dia): string => {
  const { mes, ano } = partesDe(dia);
  return idioma() === "en" ? `${mes} ${ano}` : `${mes.charAt(0).toUpperCase()}${mes.slice(1)} de ${ano}`;
};

export const deLosDos = (x: EnLosDos): string => x[idioma()];
