import { getLang } from "../idioma";

/**
 * Los textos de Tu marca, en los dos idiomas. Bajan con ella: no están en el diccionario de la página, que se carga siempre.
 * `ventana.test.ts` mira que los dos tengan las mismas claves y que el inglés vaya sin tildes.
 */
export const ES = {
  titulo: "Tu marca", cerrar: "Cerrar", listo: "Listo", sortear: "Sortear con mi marca", campana: "Hacer una campaña", sinMarca: "Sin mi marca",
  ponerLogo: "Poner tu logo", editarLogo: "Editar el logo", nombre: "Nombre de tu empresa", color: "Color", redes: "Tus redes", bases: "Tus bases guardadas", quitar: "Quitar",
  rojo: "Rosa", naranja: "Naranja", amarillo: "Amarillo", verde: "Verde", azul: "Azul", morado: "Morado",
  pega: "Pegá el enlace o tu usuario", mal: "Ese enlace no abre. Copialo de nuevo desde {red}.", falta: "Poné el nombre o el logo de tu empresa.",
  noGuarda: "Este navegador no deja guardar. Tu marca queda hasta que lo cierres.", noAbre: "No se pudo abrir el editor. Revisá la conexión y tocá otra vez.",
  sorteasCon: "Sorteás con {marca}. Tocá para cambiarlo o sacarlo.", tuMarca: "tu marca", espera: "Tu logo te espera en Tu marca", ver: "Ver",
  siguePuesto: "Tu logo sigue puesto. Lo cambiás en Tu marca.", sigue: "Seguís sorteando con {marca}.", deNuevo: "Probar otra vez",
  ajena: "El logo de este aparato es de otra cuenta.", usarla: "Usarlo acá", sacada: "El próximo sorteo va sin tu marca.", deshacer: "Deshacer",
  enlace: "Tu página",
};
export const EN: Record<keyof typeof ES, string> = {
  titulo: "Your brand", cerrar: "Close", listo: "Done", sortear: "Draw with my brand", campana: "Make a campaign", sinMarca: "Without my brand",
  ponerLogo: "Add your logo", editarLogo: "Edit the logo", nombre: "Your company name", color: "Color", redes: "Your social media", bases: "Your saved rules", quitar: "Remove",
  rojo: "Pink", naranja: "Orange", amarillo: "Yellow", verde: "Green", azul: "Blue", morado: "Purple",
  pega: "Paste the link or your username", mal: "That link does not open. Copy it again from {red}.", falta: "Add your company name or logo.",
  noGuarda: "This browser does not allow saving. Your brand stays until you close it.", noAbre: "The editor did not open. Check your connection and tap again.",
  sorteasCon: "You are drawing with {marca}. Tap to change it or remove it.", tuMarca: "your brand", espera: "Your logo is waiting in Your brand", ver: "See it",
  siguePuesto: "Your logo is still on. Change it in Your brand.", sigue: "You are still drawing with {marca}.", deNuevo: "Try again",
  ajena: "The logo on this device belongs to another account.", usarla: "Use it here", sacada: "The next draw goes without your brand.", deshacer: "Undo",
  enlace: "Your website",
};
export type ClaveDeMarca = keyof typeof ES;
/** El texto en el idioma de ahora. */
export const tx = (k: ClaveDeMarca): string => (getLang() === "en" ? EN : ES)[k];
/** Los nombres de las redes, que son iguales en los dos idiomas. */
export const NOMBRE_DE_RED: Readonly<Record<string, string>> = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", whatsapp: "WhatsApp", x: "X", youtube: "YouTube" };
