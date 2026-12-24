import { getLang } from "../idioma";

/**
 * Los textos del camino de una empresa, en los dos idiomas: el mapa de cuatro paradas, la prueba con su marca y la tarjeta de Tu cuenta.
 * Bajan con ellos y no están en el diccionario de la página. `textos-camino.test.ts` mira que los dos tengan las mismas claves.
 */
export const ES = {
  // Tu cuenta
  soy: "Soy una empresa", cuentaT: "¿Tenés un negocio?", cuentaB: "Sorteá con tu marca y tu propio código.",
  mediasT: "Tu campaña quedó a medias", mediasB: "Seguís donde la dejaste.", seguirla: "Seguir mi campaña",
  marchaT: "Tu campaña está en marcha", verMia: "Ver mi campaña",
  salioT: "Tu sorteo ya salió", salioB: "Entrá y entregá el premio.",
  // Las paradas
  marca: "Tu marca", premio: "El premio", cuando: "Cuándo y dónde", codigo: "Mandá tu código",
  hecha: "Lista", ahora: "Estás acá", falta: "Todavía no",
  // El mapa
  titulo: "Cuatro paradas y listo", tituloMarca: "El sorteo de {marca}", tituloHecha: "¡Tu campaña está en marcha!",
  nadaEscrito: "Se guarda sola. Podés volver otro día.",
  aEmpezar: "Tu gente se anota gratis y el sorteo sale con tu marca.",
  aMarca: "Poné tu nombre y tu logo. Después elegís el premio.",
  aPremio: "Elegí qué se lleva quien gana. Después decís cuándo.",
  aCuando: "Elegí el día y la hora. Después sale tu código.",
  aCodigo: "Entrás con Google, pagás y sale tu código para mandar por WhatsApp.",
  aVer: "Entrá y seguí con tu sorteo.",
  primero: "Primero va {parada}.",
  sinPagar: "Todavía no pagás nada.",
  cuesta: "Al abrir tu campaña pagás {servicio} dólares.",
  cuestaDesde: "Al abrir tu campaña pagás desde {servicio} dólares.",
  empezar: "Empezar", seguir: "Seguir", abrirla: "Sacar mi código", probar: "Verlo con mi marca", sortear: "Sortear ahora", tus: "Mis campañas", otra: "Hacer otra",
  // Adentro de cada parada
  volver: "Ver el camino", listo: "Listo", tituloCodigo: "Sacá tu código",
  despuesMarca: "Después elegís el premio. Todavía no pagás nada.",
  despuesPremio: "El premio lo mandás vos, después del sorteo.", despuesPremioMano: "El premio lo entregás vos, después del sorteo.",
  despuesCuando: "Después sale tu código. Todavía no pagás nada.",
  pagas: "Entrás con Google, pagás {servicio} dólares antes de las {abre} y sale tu código. El premio va después del sorteo.",
  pagasElDia: "Entrás con Google, pagás {servicio} dólares antes del {dia} a las {abre} y sale tu código. El premio va después del sorteo.",
  pedirSigan: "Pedir que te sigan", leerBases: "Leer las bases",
  // La prueba con su marca
  pruebaT: "Miralo con tu marca", pruebaB: "Tres pantallas, sin cuenta.", cerrar: "Cerrar", nombre: "¿Cómo se llama tu negocio?", logo: "Poner mi logo", logoOtro: "Cambiar el logo", logoMal: "Esa imagen no abre. Probá con otra.",
  ver: "Verlo", faltaNombre: "Escribí el nombre de tu negocio.",
  cartelT: "Tu cartel, a la vista de todos", celularT: "Así te ven en cada celular", ganaT: "Y así cuando alguien gana",
  escanea: "Escaneá y anotate gratis", sorteoDe: "Sorteo de {marca}", anotarme: "Anotarme gratis", gano: "Ganó con {marca}", escena: "{n} de 3", siguiente: "Seguir", otraVez: "Verlo otra vez", mia: "Hacer la mía",
};
export const EN: Record<keyof typeof ES, string> = {
  soy: "I'm a company", cuentaT: "Do you have a business?", cuentaB: "Run a draw with your brand and your own code.",
  mediasT: "Your campaign is half done", mediasB: "Pick up where you left off.", seguirla: "Continue my campaign",
  marchaT: "Your campaign is live", verMia: "See my campaign",
  salioT: "Your draw is done", salioB: "Go in and hand over the prize.",
  marca: "Your brand", premio: "The prize", cuando: "When and where", codigo: "Send your code",
  hecha: "Done", ahora: "You are here", falta: "Not yet",
  titulo: "Four stops and done", tituloMarca: "The {marca} draw", tituloHecha: "Your campaign is live!",
  nadaEscrito: "It saves itself. You can come back another day.",
  aEmpezar: "People sign up for free and the draw carries your brand.",
  aMarca: "Add your name and logo. Then you pick the prize.",
  aPremio: "Pick what the winner gets. Then you say when.",
  aCuando: "Pick the day and time. Then you get your code.",
  aCodigo: "Sign in with Google, pay and get your code to send on WhatsApp.",
  aVer: "Go in and carry on with your draw.",
  primero: "First comes {parada}.",
  sinPagar: "You don't pay anything yet.",
  cuesta: "You pay {servicio} dollars when you open your campaign.",
  cuestaDesde: "You pay from {servicio} dollars when you open your campaign.",
  empezar: "Start", seguir: "Continue", abrirla: "Get my code", probar: "See it with my brand", sortear: "Draw now", tus: "My campaigns", otra: "Make another one",
  volver: "See the path", listo: "Done", tituloCodigo: "Get your code",
  despuesMarca: "Next you pick the prize. You don't pay anything yet.",
  despuesPremio: "You send the prize yourself, after the draw.", despuesPremioMano: "You hand over the prize yourself, after the draw.",
  despuesCuando: "Next you get your code. You don't pay anything yet.",
  pagas: "Sign in with Google, pay {servicio} dollars before {abre} and get your code. The prize comes after the draw.",
  pagasElDia: "Sign in with Google, pay {servicio} dollars before {dia} at {abre} and get your code. The prize comes after the draw.",
  pedirSigan: "Ask people to follow you", leerBases: "Read the rules",
  pruebaT: "See it with your brand", pruebaB: "Three screens, no account.", cerrar: "Close", nombre: "What is your business called?", logo: "Add my logo", logoOtro: "Change the logo", logoMal: "That image does not open. Try another one.",
  ver: "Show me", faltaNombre: "Write the name of your business.",
  cartelT: "Your sign, where everyone sees it", celularT: "This is you on every phone", ganaT: "And this is when someone wins",
  escanea: "Scan and sign up for free", sorteoDe: "{marca} draw", anotarme: "Sign up for free", gano: "Won with {marca}", escena: "{n} of 3", siguiente: "Next", otraVez: "Watch it again", mia: "Make mine",
};
export type ClaveDelCamino = keyof typeof ES;
/** El texto en el idioma de ahora, con lo suyo puesto. */
export function tc(k: ClaveDelCamino, lleva: Readonly<Record<string, string>> = {}): string {
  let v = (getLang() === "en" ? EN : ES)[k];
  // Una sola pasada por hueco y con función: un nombre con un signo de pesos o con llaves queda tal cual.
  for (const [hueco, dice] of Object.entries(lleva)) v = v.split(`{${hueco}}`).join(dice);
  return v;
}
