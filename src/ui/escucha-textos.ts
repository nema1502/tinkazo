import type { RitmoId } from "../ritmos/elegidos";
import type { Estilo } from "../ritmos/estilo";

/**
 * Lo que dice la página de escucha (`escucha.html`), en su propio diccionario y no en el de
 * `src/i18n.ts`: esa página es la mesa de trabajo para elegir la música juego por juego,
 * no parte del sitio, y el diccionario global es lo más pesado que baja la herramienta (`vite.config.ts`).
 * Paridad es/en, probada en `escucha-textos.test.ts`.
 */

export type IdiomaEscucha = "es" | "en";

export const IDIOMAS_ESCUCHA: readonly IdiomaEscucha[] = ["es", "en"];

export const TEXTOS_ESCUCHA = {
  es: {
    titulo: "Elegí la música de Tinkazo",
    subtitulo: "Candidatas de música por juego. Ninguna se prende en el sitio sin que alguien la escuche y elija.",
    apagada: "La página de escucha está apagada.",
    capaEspera: "Espera",
    capaTension: "Tensión",
    capaGanador: "Ganador",
    capaFestejo: "Festejo",
    btnTodo: "Todo el show",
    tempo: "Velocidad en la largada, el grupo y la recta",
    ritmos: "Ritmos",
    instrumentos: "Instrumentos",
    etiquetaTexto: "Las etiquetas dicen lo que busca cada estilo. Los sonidos se arman en el momento, no son grabaciones.",
    votar: "Voto",
    quitar: "Quitar",
    votos: "votos",
    votosSinGuardar: "Este navegador no deja guardar los votos. Se cuentan mientras esta página siga abierta.",
    sinAudio: "Este navegador no puede reproducir audio. Probalo en un celular, una tablet o el parlante del proyector.",
    parar: "Parar",
    otroIdioma: "English",
    notaSemilla: "Cada pieza suena igual cada vez que se escucha.",
    fueraDelSelector: "Juegos que ya no están en el selector",
    voto: "voto",
    escuchaNoArmo: "el sonido no arrancó. Tocá otra vez, o probá en otro aparato.",
    suena: "Suena",
    noSeOye: "¿No se oye? Subí el volumen o sacá el silencio.",
    armando: "Armando",
    ritmosPara: "Escuchá los ocho ritmos y votá cuáles van en los juegos.",
    estiloElegir: "Elegí el estilo",
    estiloTambores: "Con tambores",
    estilo8bits: "En 8 bits",
    estiloMezcla: "Mezcla",
    ritmoEscuchar: "Escuchar",
    ritmoEnJuego: "Escucharlo en un juego",
    ritmoVa: "Sí va",
    ritmoNoVa: "No va",
    ritmoPorQue: "Si querés, decí por qué",
    ritmoDeshacer: "Quitar mi voto",
    ritmoSinVoto: "Sin tu voto todavía",
    ritmoOtraVez: "Lo hicimos de nuevo. Escuchalo y volvé a votar.",
    ritmoVotoVa: "Tu voto, {estilo}: va.",
    ritmoVotoNo: "Tu voto, {estilo}: no va.",
    ritmoFalta: "Falta mandarlo.",
    ritmoTocar: "Tocá para escuchar",
    ritmoVolver: "Volver a votar",
    ritmoFin: "¿Te gustó este ritmo?",
    motivoCosa: "Otra cosa",
    motivoOtro: "Suena a otro ritmo",
    motivoRapido: "Va muy rápido",
    motivoLento: "Va muy lento",
    motivoMelodia: "La melodía no gusta",
    motivoInstrumento: "Un instrumento molesta",
    motivoParlante: "Se oye mal en este parlante",
    mandarRegistro: "Mandar los votos",
    mandarA: "Mandáselos a quien te pasó este enlace.",
    registroCopiado: "WhatsApp no se abrió. Los votos quedaron copiados: pegalos en un mensaje a quien te pasó este enlace.",
    registroNoSalio: "No se pudo mandar. Tocá otra vez, o probá en otro navegador.",
    registroTitulo: "Votos de los ocho ritmos de Tinkazo",
    registroSinVotar: "Sin votar",
    registroVersionNueva: "versión nueva",
    porJuego: "La música de cada juego",
    probarAdelgazado: "Abrir un show de prueba donde la música se aligera cuando el equipo va lento",
  },
  en: {
    titulo: "Choose the music of Tinkazo",
    subtitulo: "Music candidates per game. None goes live on the site until someone hears it and picks it.",
    apagada: "The listening page is off.",
    capaEspera: "Waiting",
    capaTension: "Tension",
    capaGanador: "Winner",
    capaFestejo: "Celebration",
    btnTodo: "The whole show",
    tempo: "Speed at the start, the pack and the straight",
    ritmos: "Rhythms",
    instrumentos: "Instruments",
    etiquetaTexto: "The tags say what each style is going for. The sounds are made on the spot, they are not recordings.",
    votar: "Vote",
    quitar: "Remove",
    votos: "votes",
    votosSinGuardar: "This browser will not save the votes. They count while this page stays open.",
    sinAudio: "This browser cannot play audio. Try it on a phone, a tablet or the projector speaker.",
    parar: "Stop",
    otroIdioma: "Español",
    notaSemilla: "Each piece sounds the same every time you play it.",
    fueraDelSelector: "Games no longer in the selector",
    voto: "vote",
    escuchaNoArmo: "the sound did not start. Tap again, or try another device.",
    suena: "Playing",
    noSeOye: "No sound? Turn the volume up or silent mode off.",
    armando: "Building",
    ritmosPara: "Listen to the eight rhythms and vote for the ones that belong in the games.",
    estiloElegir: "Choose the style",
    estiloTambores: "With drums",
    estilo8bits: "In 8 bits",
    estiloMezcla: "Mix",
    ritmoEscuchar: "Listen",
    ritmoEnJuego: "Hear it in a game",
    ritmoVa: "It is good",
    ritmoNoVa: "Not this one",
    ritmoPorQue: "Say why, if you like",
    ritmoDeshacer: "Remove my vote",
    ritmoSinVoto: "No vote from you yet",
    ritmoOtraVez: "We made it again. Listen and vote once more.",
    ritmoVotoVa: "Your vote, {estilo}: it is good.",
    ritmoVotoNo: "Your vote, {estilo}: not this one.",
    ritmoFalta: "Not sent yet.",
    ritmoTocar: "Tap to listen",
    ritmoVolver: "Back to voting",
    ritmoFin: "Did you like this rhythm?",
    motivoCosa: "Something else",
    motivoOtro: "It sounds like another rhythm",
    motivoRapido: "Too fast",
    motivoLento: "Too slow",
    motivoMelodia: "The tune is not good",
    motivoInstrumento: "One instrument is annoying",
    motivoParlante: "It sounds bad on this speaker",
    mandarRegistro: "Send the votes",
    mandarA: "Send them to whoever gave you this link.",
    registroCopiado: "WhatsApp did not open. The votes were copied: paste them in a message to whoever gave you this link.",
    registroNoSalio: "It could not be sent. Tap again, or try another browser.",
    registroTitulo: "Votes on the eight Tinkazo rhythms",
    registroSinVotar: "Not voted",
    registroVersionNueva: "new version",
    porJuego: "The music of each game",
    probarAdelgazado: "Open a test show where the music thins out when the device is slow",
  },
} as const;

export type ClaveEscucha = keyof typeof TEXTOS_ESCUCHA.es;

/** Cómo se llama cada estilo en la página. */
export const ESTILOS_ESCUCHA: Readonly<Record<Estilo, ClaveEscucha>> = { tambores: "estiloTambores", "8bits": "estilo8bits", mezcla: "estiloMezcla" };

/**
 * Cada ritmo en la página: su nombre, que es propio y no se traduce, y lo que hay que oír en él para saber si está bien.
 */
export const RITMOS_ESCUCHA: Readonly<Record<RitmoId, { nombre: string; es: string; en: string }>> = {
  caporal: { nombre: "Caporal", es: "Bombo que empuja al segundo tiempo, redoblante a contratiempo y cascabeles de las botas.", en: "A bass drum that pushes into the second beat, a snare on the offbeat and the bells of the boots." },
  taquirari: { nombre: "Taquirari", es: "Saltarín, con galope de caja y la palma en el segundo tiempo.", en: "Bouncy, with a galloping snare and a clap on the second beat." },
  morenada: { nombre: "Morenada", es: "Lenta y pesada: una matraca por paso, tubas y bronces.", en: "Slow and heavy: one ratchet per step, tubas and brass." },
  kullawada: { nombre: "Kullawada", es: "Paso saltado y elegante, con flautas y platillos.", en: "An elegant hopping step, with flutes and cymbals." },
  cueca: { nombre: "Cueca", es: "Guitarra y bombo que se cruzan, para bailar con pañuelo.", en: "Guitar and drum crossing each other, to dance with a handkerchief." },
  saya: { nombre: "Saya", es: "Tambores que preguntan y contestan, voces, y la cuancha en el coro.", en: "Drums that ask and answer, voices, and the scraper in the chorus." },
  cumbia: { nombre: "Cumbia", es: "La güira que no para y el tambor a contratiempo.", en: "The scraper that never stops and the drum on the offbeat." },
  marinera: { nombre: "Marinera", es: "Cajón, palmas y guitarra, ligera y coqueta.", en: "Cajon box, claps and guitar, light and flirty." },
};

/** Un texto de la página, en el idioma dado. */
export const texto = (lang: IdiomaEscucha, clave: ClaveEscucha): string => TEXTOS_ESCUCHA[lang][clave];

/** Un estilo adentro de una frase, en minúscula, y un ritmo con el suyo: `Taquirari, en 8 bits`. */
export const estiloDicho = (lang: IdiomaEscucha, e: Estilo): string => texto(lang, ESTILOS_ESCUCHA[e]).toLowerCase();
export const ritmoConEstilo = (lang: IdiomaEscucha, r: RitmoId, e: Estilo): string => `${RITMOS_ESCUCHA[r].nombre}, ${estiloDicho(lang, e)}`;

/**
 * El idioma del que escucha: el de `?lang=`, y si no viene, el que ya eligió en el sitio (`tinkazo.lang`). Sin nada, español.
 */
export const idiomaDeLaEscucha = (search: string = typeof location === "undefined" ? "" : location.search): IdiomaEscucha => {
  const pedido = new URLSearchParams(search).get("lang");
  if (pedido === "en" || pedido === "es") return pedido;
  try {
    return localStorage.getItem("tinkazo.lang") === "en" ? "en" : "es";
  } catch {
    return "es";
  }
};

/**
 * El nombre de cada juego, en el idioma de quien elige. Los ids son los del show
 * (`Game`, en `src/state.ts`); su llave u orden lo pone `IDENTIDADES` en music.ts.
 */
export const NOMBRES_ESCUCHA: Readonly<Record<string, { es: string; en: string }>> = {
  // Los diez del selector, con el nombre con que el selector los muestra.
  race: { es: "Carrera de llamas", en: "Llama race" },
  sapo: { es: "Sapo", en: "Sapo" },
  trompo: { es: "Trompo", en: "Spinning tops" },
  chovena: { es: "Chovena", en: "Chovena" },
  pinata: { es: "Piñata", en: "Piñata" },
  wheel: { es: "Ruleta", en: "Wheel" },
  teleferico: { es: "Teleférico", en: "Cable car" },
  oruro: { es: "La Entrada", en: "La Entrada" },
  guajojo: { es: "Guajojó", en: "Guajojó" },
  toborochi: { es: "El Toborochi", en: "The Toborochi" },
  bolillas: { es: "Bolillas", en: "Bolillas" },
  salar: { es: "La carrera de noche", en: "The night race" },
  // Los que salieron del selector y siguen abriendo con ?demo=.
  stellar: { es: "Constelación Stellar", en: "Stellar Constellation" },
  ledger: { es: "Cierre de Libro", en: "Ledger Close" },
  rockets: { es: "Carrera de cohetes", en: "Rocket race" },
  pasanaku: { es: "Aguayo", en: "Aguayo" },
  tombola: { es: "Tómbola", en: "Ball drum" },
  totora: { es: "Balsas de totora", en: "Reed boats" },
  luz: { es: "Luz roja, luz verde", en: "Red light, green light" },
  quien: { es: "De pie", en: "Stand up" },
  trueque: { es: "El Trueque", en: "El Trueque" },
};

/** El nombre de un juego en el idioma dado; si el id no tiene nombre, el id. */
export const nombreDeJuego = (id: string, lang: IdiomaEscucha): string => NOMBRES_ESCUCHA[id]?.[lang] ?? id;

/**
 * Los ritmos y los instrumentos que nombran las identidades de los juegos (`IDENTIDADES` en `music.ts`), en el idioma de
 * quien elige. Los ritmos son nombres propios y quedan como se escriben. Los instrumentos se traducen.
 */
export const ETIQUETAS_ESCUCHA: Readonly<Record<string, { es: string; en: string }>> = {
  huayño: { es: "huayño", en: "huayño" },
  huayno: { es: "huayño", en: "huayño" },
  caporal: { es: "caporal", en: "caporal" },
  taquirari: { es: "taquirari", en: "taquirari" },
  cueca: { es: "cueca", en: "cueca" },
  chovena: { es: "chovena", en: "chovena" },
  saya: { es: "saya", en: "saya" },
  morenada: { es: "morenada", en: "morenada" },
  kullawada: { es: "kullawada", en: "kullawada" },
  charango: { es: "charango", en: "charango" },
  zampoña: { es: "zampoña", en: "panpipes" },
  quena: { es: "quena", en: "quena flute" },
  bombo: { es: "bombo", en: "bass drum" },
  guitarra: { es: "guitarra", en: "guitar" },
};

/** Un ritmo o un instrumento en el idioma dado; si no tiene traducción, se deja como viene. */
export const nombreDeEtiqueta = (etiqueta: string, lang: IdiomaEscucha): string => ETIQUETAS_ESCUCHA[etiqueta]?.[lang] ?? etiqueta;
