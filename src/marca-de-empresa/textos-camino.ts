import { getLang } from "../idioma";
import type { LoQueCuesta } from "./camino";

/**
 * Los textos del camino de una empresa, en los dos idiomas: el mapa de cuatro paradas, la prueba con su marca y la puerta de Tu cuenta.
 * Bajan con ellos y no están en el diccionario de la página. `textos-camino.test.ts` mira que los dos tengan las mismas claves.
 */
export const ES = {
  // Tu cuenta
  soy: "Soy una empresa", seguirla: "Seguir mi campaña", verMia: "Ver mi campaña", entregar: "Entregar el premio",
  salioT: "Tu sorteo ya salió", salioB: "Entrá y entregá el premio.",
  // Las paradas
  marca: "Tu marca", premio: "El premio", cuando: "Cuándo y dónde", codigo: "Mostrá tu código",
  hecha: "Lista", ahora: "Estás acá", falta: "Todavía no",
  // El mapa
  titulo: "Cuatro paradas y listo", tituloMarca: "El sorteo de {marca}", tituloHecha: "¡Tu campaña está en marcha!",
  nadaEscrito: "Se guarda sola. Podés volver otro día.",
  aEmpezar: "Tu gente se anota gratis y el sorteo sale con tu marca.",
  aMarca: "Poné tu nombre y tu logo. Después elegís el premio.",
  aPremio: "Elegí qué se lleva quien gana. Después decís cuándo.",
  aCuando: "Elegí el día y la hora. Después sale tu código.",
  aCodigo: "Entrás con Google, pagás y sale tu código, para mostrarlo en una pantalla.",
  aVer: "Entrá y seguí con tu sorteo.",
  primero: "Primero va {parada}.",
  sinPagar: "Todavía no pagás nada.",
  cuestaEnElMapa: "Organizarlo: {servicio} dólares, más tus premios.",
  cuestaEnElMapaConEnvio: "Cuesta {servicio} dólares, más premios y su envío.",
  cuesta: "Organizarlo cuesta {servicio} dólares. Los premios van aparte.",
  cuestaMano: "Organizarlo cuesta {servicio} dólares, y nada más.",
  cuestaConEnvio: "Organizarlo: {servicio} dólares. Mandar cada premio: {envio} más.",
  cuestaTotal: "Ponés {total} dólares en total.",
  empezar: "Empezar", seguir: "Seguir", abrirla: "Sacar mi código", probar: "Verlo con mi marca", sortear: "Sortear con mi marca", tus: "Mis campañas", otra: "Hacer otra",
  // Adentro de cada parada
  volver: "Ver el camino", listo: "Listo", tituloCodigo: "Sacá tu código",
  despuesMarca: "Después elegís el premio. Todavía no pagás nada.",
  despuesPremio: "El premio lo mandás vos, después del sorteo.", despuesPremioMano: "El premio lo entregás vos, después del sorteo.",
  ponesPremio: "Ponés {total} dólares en total. El premio lo mandás vos.", ponesPremioMano: "Ponés {total} dólares en total. El premio lo entregás vos.",
  despuesCuando: "Después sale tu código. Todavía no pagás nada.",
  pagas: "Entrás con Google, ponés {total} dólares antes de las {abre} y sale tu código. El premio va después del sorteo.",
  pagasElDia: "Entrás con Google, ponés {total} dólares antes del {dia} a las {abre} y sale tu código. El premio va después del sorteo.",
  // La empresa que organiza con su cuenta de Tinkazo y el premio en mano: no paga nada.
  despuesMarcaGratis: "Después elegís el premio.", despuesCuandoGratis: "Después sale tu código.", saleCodigo: "Sale tu código, para mostrarlo en una pantalla.",
  pedirSigan: "Pedir que te sigan", leerBases: "Leer las bases",
  // La prueba con su marca
  pruebaT: "Miralo con tu marca", pruebaB: "Tres pantallas, sin cuenta.", cerrar: "Cerrar", nombre: "¿Cómo se llama tu negocio?", logo: "Poner mi logo", logoOtro: "Cambiar el logo", logoMal: "Esa imagen no abre. Probá con otra.", editorNo: "El editor no abrió. Revisá la conexión y tocá otra vez.",
  ver: "Verlo", faltaNombre: "Escribí el nombre de tu negocio.",
  cartelT: "Tu cartel, a la vista de todos", celularT: "Así te ven en cada celular", ganaT: "Y así cuando alguien gana",
  escanea: "Escaneá y anotate gratis", sorteoDe: "Sorteo de {marca}", anotarme: "Anotarme gratis", gano: "Ganó con {marca}", escena: "{n} de 3", siguiente: "Seguir", otraVez: "Verlo otra vez", mia: "Hacer la mía",
};
export const EN: Record<keyof typeof ES, string> = {
  soy: "I'm a company", seguirla: "Continue my campaign", verMia: "See my campaign", entregar: "Hand over the prize",
  salioT: "Your draw is done", salioB: "Go in and hand over the prize.",
  marca: "Your brand", premio: "The prize", cuando: "When and where", codigo: "Show your code",
  hecha: "Done", ahora: "You are here", falta: "Not yet",
  titulo: "Four stops and done", tituloMarca: "The {marca} draw", tituloHecha: "Your campaign is live!",
  nadaEscrito: "It saves itself. You can come back another day.",
  aEmpezar: "People sign up for free and the draw carries your brand.",
  aMarca: "Add your name and logo. Then you pick the prize.",
  aPremio: "Pick what the winner gets. Then you say when.",
  aCuando: "Pick the day and time. Then you get your code.",
  aCodigo: "Sign in with Google, pay and get your code, to show on a screen.",
  aVer: "Go in and carry on with your draw.",
  primero: "First comes {parada}.",
  sinPagar: "You don't pay anything yet.",
  cuestaEnElMapa: "Organizing it: {servicio} dollars, plus prizes.",
  cuestaEnElMapaConEnvio: "It costs {servicio} dollars, plus prizes and sending.",
  cuesta: "Organizing it costs {servicio} dollars. Prizes are separate.",
  cuestaMano: "Organizing it costs {servicio} dollars, and nothing else.",
  cuestaConEnvio: "Organizing it: {servicio} dollars. Sending each prize: {envio} more.",
  cuestaTotal: "You put in {total} dollars in total.",
  empezar: "Start", seguir: "Continue", abrirla: "Get my code", probar: "See it with my brand", sortear: "Draw with my brand", tus: "My campaigns", otra: "Make another one",
  volver: "See the path", listo: "Done", tituloCodigo: "Get your code",
  despuesMarca: "Next you pick the prize. You don't pay anything yet.",
  despuesPremio: "You send the prize yourself, after the draw.", despuesPremioMano: "You hand over the prize yourself, after the draw.",
  ponesPremio: "It is {total} dollars in total. You send the prize.", ponesPremioMano: "It is {total} dollars in total. You hand over the prize.",
  despuesCuando: "Next you get your code. You don't pay anything yet.",
  pagas: "Sign in with Google, put in {total} dollars before {abre} and get your code. The prize comes after the draw.",
  pagasElDia: "Sign in with Google, put in {total} dollars before {dia} at {abre} and get your code. The prize comes after the draw.",
  despuesMarcaGratis: "Next you pick the prize.", despuesCuandoGratis: "Next you get your code.", saleCodigo: "You get your code, to show on a screen.",
  pedirSigan: "Ask people to follow you", leerBases: "Read the rules",
  pruebaT: "See it with your brand", pruebaB: "Three screens, no account.", cerrar: "Close", nombre: "What is your business called?", logo: "Add my logo", logoOtro: "Change the logo", logoMal: "That image does not open. Try another one.", editorNo: "The editor did not open. Check your connection and tap again.",
  ver: "Show me", faltaNombre: "Write the name of your business.",
  cartelT: "Your sign, where everyone sees it", celularT: "This is you on every phone", ganaT: "And this is when someone wins",
  escanea: "Scan and sign up for free", sorteoDe: "{marca} draw", anotarme: "Sign up for free", gano: "Won with {marca}", escena: "{n} of 3", siguiente: "Next", otraVez: "Watch it again", mia: "Make mine",
};
export type ClaveDelCamino = keyof typeof ES;
/**
 * Cuánto pone la empresa, en el mapa: un solo número, desde que se sabe el premio. De qué se compone lo dice en renglones la última parada.
 */
export function loQuePone(c: LoQueCuesta): string {
  if (c.total === undefined) return tc(c.envio === undefined ? "cuestaEnElMapa" : "cuestaEnElMapaConEnvio", { servicio: c.servicio });
  return c.total === c.servicio ? tc("cuestaMano", { servicio: c.servicio }) : tc("cuestaTotal", { total: c.total });
}
/** Lo que dice el pie de la parada del premio antes de elegir de cuánto es: lo del sorteo y, si se manda en dólares, lo de mandar cada uno. */
export const loQueCuestaSinPremio = (c: LoQueCuesta): string =>
  c.envio === undefined ? tc("cuesta", { servicio: c.servicio }) : tc("cuestaConEnvio", { servicio: c.servicio, envio: c.envio });
/** El texto en el idioma de ahora, con lo suyo puesto. */
export function tc(k: ClaveDelCamino, lleva: Readonly<Record<string, string>> = {}): string {
  let v = (getLang() === "en" ? EN : ES)[k];
  // Una sola pasada por hueco y con función: un nombre con un signo de pesos o con llaves queda tal cual.
  for (const [hueco, dice] of Object.entries(lleva)) v = v.split(`{${hueco}}`).join(dice);
  return v;
}
